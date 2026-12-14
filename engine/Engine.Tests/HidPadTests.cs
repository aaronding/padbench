using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Engine.Core;
using Engine.Core.Hid;

namespace Engine.Tests;

/// <summary>
/// A HID pad, from raw reports to the lines a page reads: the real DualSense captures in
/// shared/fixtures/hid/ played through <see cref="HidPad"/> into a session, as the Windows reader
/// plays what <c>ReadFile</c> returns.
/// </summary>
[TestClass]
public sealed class HidPadTests
{
    private readonly ManualClock _clock = new();
    private readonly RecordingOutput _output = new();
    private readonly EngineSession _session;

    public HidPadTests()
    {
        _session = new EngineSession(_output, _clock, "5e55", "1.2.3");
        _session.Handle(new CommandLine(0, LineStatus.Complete, Encoding.UTF8.GetBytes("""{"type":"attach","req":1}""")));
        _ = _output.Take();
    }

    private static JsonObject Capture(string name) =>
        JsonNode.Parse(File.ReadAllText(Path.Combine(Samples.Root, "..", "fixtures", "hid", name)))!.AsObject();

    /// <summary>A pad as the reader would open it, from a capture's device, read by the decoder the
    /// reader would choose for it.</summary>
    private static HidPad Open(JsonObject capture)
    {
        JsonObject device = capture["device"]!.AsObject();
        HidTopLevel[] collections = JsonSerializer.Deserialize(device["collections"], ProtocolJson.Default.HidTopLevelArray)!;
        string name = device["name"]!.GetValue<string>();
        ushort Id(string key) => ushort.Parse(device[key]!.GetValue<string>(), NumberStyles.HexNumber, CultureInfo.InvariantCulture);
        return new HidPad(
            Decoders.Of(Id("vendor"), Id("product"), collections)!,
            name,
            new HidDescription { ProductName = name, Collections = collections });
    }

    /// <summary>Plays every report of a capture, a millisecond apart, and returns, for each step,
    /// the buttons held at its end, as the session's lines tell them; and into
    /// <paramref name="declarations"/>, where given, every device line.</summary>
    private List<(string Key, string[] Held)> Play(HidPad pad, JsonObject capture, List<DeviceMessage>? declarations = null)
    {
        var held = new SortedSet<string>(StringComparer.Ordinal);
        DeviceMessage? declared = null;
        var steps = new List<(string, string[])>();
        foreach (JsonNode? step in capture["steps"]!.AsArray())
        {
            foreach (JsonNode? report in step!["reports"]!.AsArray())
            {
                _clock.Now += 1000;
                pad.Take(_session, _clock.Now, (byte)report!["id"]!.GetValue<int>(), Convert.FromHexString(report["data"]!.GetValue<string>()));
                _session.Tick();
            }

            _clock.Now += EngineSession.BatchIntervalUs;
            _session.Tick();
            foreach (EngineMessage message in _output.Take())
            {
                if (message is DeviceMessage device)
                {
                    declared = device;
                    declarations?.Add(device);
                    held = new SortedSet<string>(device.State.Held.Select(i => device.Buttons[i].Id), StringComparer.Ordinal);
                }
                else if (message is BatchMessage batch)
                {
                    foreach (long[] change in batch.B)
                    {
                        string id = declared!.Buttons[change[1]].Id;
                        if (change[2] == 1)
                        {
                            held.Add(id);
                        }
                        else
                        {
                            held.Remove(id);
                        }
                    }
                }
            }

            steps.Add((step["key"]!.GetValue<string>(), [.. held]));
        }

        return steps;
    }

    [TestMethod]
    public void TheUsbCaptureDeclaresTheDualSenseOnceAndHoldsWhatEachStepHeld()
    {
        JsonObject capture = Capture("054c-0ce6-usb/054c-0ce6-usb-2026-09-27.json");
        HidPad pad = Open(capture);
        Assert.AreEqual(Bus.Usb, pad.Bus);
        List<(string Key, string[] Held)> steps = Play(pad, capture);

        foreach ((string key, string[] held) in steps)
        {
            string[] expected = key switch
            {
                "rest" or "left_trigger_max" or "right_trigger_max" => [],
                _ when key.EndsWith("_min", StringComparison.Ordinal) || key.EndsWith("_max", StringComparison.Ordinal) => [],
                _ => [key],
            };
            CollectionAssert.AreEqual(expected, held, key);
        }
    }

    [TestMethod]
    public void TheBluetoothCaptureIsReadAsTheReducedReportThoughWindowsPaddedIt()
    {
        JsonObject capture = Capture("054c-0ce6-bluetooth/054c-0ce6-bluetooth-2026-09-27.json");
        HidPad pad = Open(capture);
        Assert.AreEqual(Bus.Bluetooth, pad.Bus);
        List<(string Key, string[] Held)> steps = Play(pad, capture);
        Assert.IsEmpty(steps.Single(step => step.Key == "rest").Held);
        Expect.Strings(steps.Single(step => step.Key == "south").Held, "south");
        Expect.Strings(steps.Single(step => step.Key == "guide").Held, "guide");
        // The reduced report has no Mute, so its step holds nothing.
        Assert.IsEmpty(steps.Single(step => step.Key == "misc1").Held);
    }

    [TestMethod]
    public void TheDeviceLineCarriesTheDescriptorAndTheBatchesTheLatestRawReport()
    {
        JsonObject capture = Capture("054c-0ce6-usb/054c-0ce6-usb-2026-09-27.json");
        HidPad pad = Open(capture);
        JsonArray reports = capture["steps"]![0]!["reports"]!.AsArray();
        for (int i = 0; i < 3; i++)
        {
            _clock.Now += 1000;
            pad.Take(_session, _clock.Now, 1, Convert.FromHexString(reports[i]!["data"]!.GetValue<string>()));
        }

        _clock.Now += EngineSession.BatchIntervalUs;
        _session.Tick();
        List<EngineMessage> sent = _output.Take();
        DeviceMessage device = Json.As<DeviceMessage>(sent[0]);
        Assert.AreEqual("DualSense Wireless Controller", device.Hid!.ProductName);
        Assert.AreEqual("1,63", string.Join(",", device.Hid.Collections[0].InputReports[0]));
        Assert.AreEqual(Bus.Usb, device.Bus);

        // Three reports went by, and only the latest of report 1 is in the batch, as sent.
        BatchMessage batch = Json.As<BatchMessage>(sent.Single(message => message is BatchMessage));
        Assert.HasCount(1, batch.R!);
        Assert.AreEqual(reports[2]!["data"]!.GetValue<string>(), batch.R![0].Data);
        Assert.AreEqual(3000, batch.R[0].T);
        _ = Json.Deserialize(Json.Serialize(batch));
    }

    [TestMethod]
    public void AUsbPadDeclaresItsTouchpadMotionAndBatteryAndSendsWhatChanges()
    {
        JsonObject capture = Capture("054c-0ce6-usb/054c-0ce6-usb-2026-09-27.json");
        HidPad pad = Open(capture);
        byte[] Report(string key, int n) => Convert.FromHexString(
            capture["steps"]!.AsArray().Single(step => step!["key"]!.GetValue<string>() == key)!["reports"]![n]!["data"]!.GetValue<string>());

        _clock.Now = 1000;
        pad.Take(_session, _clock.Now, 1, Report("rest", 0));
        DeviceMessage device = Json.As<DeviceMessage>(_output.Take().OfType<DeviceMessage>().Single());
        Assert.AreEqual(ExtraSupport.Read, device.Caps.Touch);
        Assert.AreEqual(ExtraSupport.Read, device.Caps.Motion);
        Assert.AreEqual(ExtraSupport.Read, device.Caps.Battery);
        Assert.AreEqual(WriteSupport.Write, device.Caps.Rumble);
        Assert.AreEqual(2, device.Touch!.Contacts);
        Assert.AreEqual(4, device.Motion!.AccelRange);
        Assert.AreEqual(10, device.Battery!.Max);

        // At rest: no finger down, the pad lying still, the battery full, which is 10 of 10
        // whatever its level bits say, and they say 9.
        Assert.AreEqual("-1,296,485,-1,0,0", string.Join(",", device.State.Touch!));
        Assert.AreEqual("-4,-43,-37,793,7103,-3795,4206767005", string.Join(",", device.State.Motion!));
        Assert.AreEqual(new BatteryState { Level = 10, Status = BatteryStatus.Full }, device.State.Battery);

        // The touchpad pressed, with a finger on it that then moves by one: a touch row for each,
        // and a motion row for each new report, since the sensors' clock moves with every one; a
        // report sent twice changes nothing. The press goes out at once, with its report's rows.
        // The battery did not change, so no reading goes.
        _clock.Now = 2000;
        pad.Take(_session, _clock.Now, 1, Report("touchpad", 0));
        BatchMessage pressed = Json.As<BatchMessage>(_output.Take().OfType<BatchMessage>().Single());
        Assert.AreEqual("[2000,4,968,661,-1,0,0]", string.Join(" ", pressed.C!.Select(row => $"[{string.Join(",", row)}]")));
        Assert.AreEqual(2000, pressed.M!.Single()[0]);
        _clock.Now = 3000;
        pad.Take(_session, _clock.Now, 1, Report("touchpad", 0));
        _clock.Now = 4000;
        pad.Take(_session, _clock.Now, 1, Report("touchpad", 1));
        _clock.Now += EngineSession.BatchIntervalUs;
        _session.Tick();
        BatchMessage batch = Json.As<BatchMessage>(_output.Take().OfType<BatchMessage>().Single());
        Assert.AreEqual("[4000,4,968,660,-1,0,0]", string.Join(" ", batch.C!.Select(row => $"[{string.Join(",", row)}]")));
        Assert.AreEqual("4000", string.Join(" ", batch.M!.Select(row => row[0])));
        Assert.IsNull(batch.P);

        // The battery starts charging: its reading goes, once.
        byte[] charging = Report("touchpad", 1);
        charging[52] = 0x17;
        _clock.Now += 1000;
        pad.Take(_session, _clock.Now, 1, charging);
        _clock.Now += EngineSession.BatchIntervalUs;
        _session.Tick();
        batch = Json.As<BatchMessage>(_output.Take().OfType<BatchMessage>().Last());
        Assert.AreEqual(new BatteryReading { T = _clock.Now - EngineSession.BatchIntervalUs, Level = 7, Status = BatteryStatus.Charging }, batch.P);
        Assert.IsNull(batch.C);
    }

    [TestMethod]
    public void AReportInAnotherFormatDeclaresThePadAgainUnderANewId()
    {
        JsonObject capture = Capture("054c-0ce6-bluetooth/054c-0ce6-bluetooth-2026-09-27.json");
        HidPad pad = Open(capture);
        _clock.Now = 1000;
        pad.Take(_session, _clock.Now, 1, Convert.FromHexString(capture["steps"]![0]!["reports"]![0]!["data"]!.GetValue<string>()));
        long first = pad.Id;

        // The reduced report carries no touchpad, motion or battery, which the full one does, and a
        // rumble would switch the pad to the full one.
        DeviceMessage reduced = _output.Take().OfType<DeviceMessage>().Single();
        Assert.AreEqual(ExtraSupport.AfterSwitch, reduced.Caps.Touch);
        Assert.AreEqual(ExtraSupport.AfterSwitch, reduced.Caps.Motion);
        Assert.AreEqual(ExtraSupport.AfterSwitch, reduced.Caps.Battery);
        Assert.AreEqual(WriteSupport.AfterSwitch, reduced.Caps.Rumble);
        Assert.IsNull(reduced.Touch);
        Assert.IsNull(reduced.State.Touch);

        // The pad switched to its full report, with a good checksum.
        var full = new byte[77];
        full[1] = full[2] = full[3] = full[4] = 128;
        full[8] = 0x28;
        uint crc = SonyCrc.Compute(SonyCrc.InputSeed, 0x31, full.AsSpan(0, 73));
        BitConverter.GetBytes(crc).CopyTo(full, 73);
        _clock.Now = 2000;
        pad.Take(_session, _clock.Now, 0x31, full);

        Assert.AreNotEqual(first, pad.Id);
        List<EngineMessage> sent = _output.Take();
        Assert.IsTrue(sent.OfType<RemovedMessage>().Any(removed => removed.Id == first));
        DeviceMessage again = sent.OfType<DeviceMessage>().Last();
        Assert.AreEqual(pad.Id, again.Id);
        Assert.IsTrue(again.Buttons.Any(button => button.Id == "misc1"), "the full report has Mute");
        Assert.AreEqual("1", string.Join(",", again.State.Held), "✕ held, from the report that declared it");
        Assert.AreEqual(ExtraSupport.Read, again.Caps.Touch);
        Assert.AreEqual(WriteSupport.Write, again.Caps.Rumble);
        Assert.AreEqual("[33]-[40]", again.Touch!.Raw);
        Assert.HasCount(7, again.State.Motion!);
    }

    /// <summary>A pad with no decoder of its own, read by the one its descriptor makes: the HORI
    /// Fighting Stick α in its PS4 mode, from its capture, declared once, on no bus a descriptor
    /// tells, and holding in each step the control numbered where the step's control sits, the
    /// d-pad by its hat, and L2 and R2 by the buttons that repeat their axes.</summary>
    [TestMethod]
    public void AGenericPadIsDeclaredOnceAndHoldsInEachStepTheNumberedControlHeld()
    {
        JsonObject capture = Capture("0f0d-01fa-usb/0f0d-01fa-usb-2026-10-11.json");
        HidPad pad = Open(capture);
        var declarations = new List<DeviceMessage>();
        List<(string Key, string[] Held)> steps = Play(pad, capture, declarations);
        DeviceMessage device = declarations.Single();
        Assert.AreEqual(Bus.Unknown, device.Bus);
        Assert.AreEqual(WriteSupport.None, device.Caps.Rumble);
        Assert.AreEqual(ExtraSupport.None, device.Caps.Touch);
        Assert.AreEqual("1,63", string.Join(",", device.Hid!.Collections[0].InputReports.Single()));
        Assert.HasCount(10, device.Hid.Collections[0].Items!);
        Expect.Strings(
            steps.Select(step => $"{step.Key} {string.Join("+", step.Held)}"),
            "rest ",
            "south button1",
            "east button2",
            "west button0",
            "north button3",
            "dpad_up dpad_up",
            "dpad_right dpad_right",
            "dpad_down dpad_down",
            "dpad_left dpad_left",
            "left_shoulder button4",
            "right_shoulder button5",
            "left_trigger_max button6",
            "right_trigger_max button7",
            "left_stick button10",
            "right_stick button11",
            "back button8",
            "start button9",
            "guide button12");
    }

    /// <summary>A generic pad's report ids declare the same controls, each reading its own: the pad
    /// is declared on its first, an axis only another carries resting at its centre, and a report
    /// of the other is read as the same pad.</summary>
    [TestMethod]
    public void AGenericPadsOtherReportIdsAreReadAsTheSamePad()
    {
        HidItem Item(byte report, int size, int count) => new()
        {
            ReportId = report,
            ReportSize = size,
            ReportCount = count,
            LogicalMinimum = 0,
            LogicalMaximum = 255,
            IsConstant = false,
            IsArray = false,
            IsAbsolute = true,
            HasNull = false,
        };
        var collection = new HidTopLevel
        {
            UsagePage = 1,
            Usage = 5,
            InputReports = [[1, 2], [2, 2]],
            Items =
            [
                Item(1, 1, 8) with { UsageMinimum = 0x9_0001, UsageMaximum = 0x9_0008 },
                Item(1, 8, 1) with { Usages = [0x1_0030] },
                Item(2, 1, 4) with { UsageMinimum = 0x9_0009, UsageMaximum = 0x9_000c },
                Item(2, 4, 1) with { IsConstant = true, IsArray = true },
                Item(2, 8, 1) with { Usages = [0x1_0031] },
            ],
        };
        var pad = new HidPad(Generic.ModelOf(1, 2, [collection])!, "Pad", new HidDescription { ProductName = "Pad", Collections = [collection] });
        _clock.Now = 1000;
        pad.Take(_session, _clock.Now, 1, [0x01, 200]);
        DeviceMessage device = _output.Take().OfType<DeviceMessage>().Single();
        Assert.HasCount(12, device.Buttons);
        Assert.AreEqual("0", string.Join(",", device.State.Held));
        Assert.AreEqual("200,128", string.Join(",", device.State.Axes));

        // Button 9 and Y, from the other report, with Button 1 still held from the first.
        _clock.Now = 2000;
        pad.Take(_session, _clock.Now, 2, [0x01, 50]);
        _clock.Now += EngineSession.BatchIntervalUs;
        _session.Tick();
        List<EngineMessage> sent = _output.Take();
        Assert.IsFalse(sent.OfType<DeviceMessage>().Any());
        BatchMessage[] batches = [.. sent.OfType<BatchMessage>()];
        Assert.AreEqual("[2000,8,1]", string.Join(" ", batches.SelectMany(batch => batch.B).Select(change => $"[{string.Join(",", change)}]")));
        Assert.AreEqual("[2000,200,50]", string.Join(" ", batches.SelectMany(batch => batch.A).Select(row => $"[{string.Join(",", row)}]")));
    }

    [TestMethod]
    public void APadCalibratedApartFromItsReportsIsDeclaredByItAndDeclaredAgainByItsNextReport()
    {
        // A Switch 2 Pro Controller, whose setup reads its sticks' calibration from its memory.
        var pad = new HidPad(
            Switch2Pro.Model,
            "If_Hid",
            new HidDescription
            {
                ProductName = "If_Hid",
                Collections = [new HidTopLevel { UsagePage = 1, Usage = 5, InputReports = [[5, 63], [9, 63]] }],
            });
        pad.Calibrate([new(310, 2000, 3700), new(544, 2194, 3794), new(579, 2224, 3734), new(379, 2079, 3669)]);
        _clock.Now = 1000;
        pad.Take(_session, _clock.Now, Switch2Pro.Plain, new byte[63]);
        long first = pad.Id;
        DeviceMessage declared = _output.Take().OfType<DeviceMessage>().Single();
        Assert.AreEqual("310 2000 3700", $"{declared.Axes[0].Min} {declared.Axes[0].Center} {declared.Axes[0].Max}");
        Assert.AreEqual("379 2079 3669", $"{declared.Axes[3].Min} {declared.Axes[3].Center} {declared.Axes[3].Max}");
        Assert.IsNull(declared.Axes[0].Assumed);
        Assert.AreEqual(true, declared.Axes[0].Calibrated);

        // Calibrated anew, as by a setup after the pad was declared: its next report declares it
        // again, under a new id.
        pad.Calibrate([SwitchProLink.DefaultRange, SwitchProLink.DefaultRange, SwitchProLink.DefaultRange, SwitchProLink.DefaultRange]);
        _clock.Now = 2000;
        pad.Take(_session, _clock.Now, Switch2Pro.Plain, new byte[63]);
        Assert.AreNotEqual(first, pad.Id);
        List<EngineMessage> sent = _output.Take();
        Assert.IsTrue(sent.OfType<RemovedMessage>().Any(removed => removed.Id == first));
        DeviceMessage again = sent.OfType<DeviceMessage>().Last();
        Assert.AreEqual("615 2048 3481", $"{again.Axes[0].Min} {again.Axes[0].Center} {again.Axes[0].Max}");
        Assert.AreEqual(true, again.Axes[0].Assumed);
        Assert.IsNull(again.Axes[0].Calibrated);
    }

    /// <summary>A Switch 2 Pro Controller, whose player lights its link cannot set: declared
    /// without them, then, once its reader reaches its second interface, with them under the same
    /// id; and told the same again, nothing is sent.</summary>
    [TestMethod]
    public void PlayerLightsSetBesideItsReportsAndItsLinkChangeThePadsCaps()
    {
        var pad = new HidPad(
            Switch2Pro.Model,
            "If_Hid",
            new HidDescription
            {
                ProductName = "If_Hid",
                Collections = [new HidTopLevel { UsagePage = 1, Usage = 5, InputReports = [[5, 63], [9, 63]] }],
            },
            new Dictionary<byte, int> { [0x02] = 63 });
        _clock.Now = 1000;
        pad.Take(_session, _clock.Now, Switch2Pro.Plain, new byte[63]);
        DeviceMessage declared = _output.Take().OfType<DeviceMessage>().Single();
        Assert.AreEqual(WriteSupport.None, declared.Caps.Players);
        Assert.AreEqual(WriteSupport.Write, declared.Caps.Rumble);

        _clock.Now = 2000;
        pad.SetPlayers(_session, WriteSupport.Write, _clock.Now);
        List<EngineMessage> sent = _output.Take();
        Assert.IsEmpty(sent.OfType<RemovedMessage>());
        DeviceMessage again = sent.OfType<DeviceMessage>().Single();
        Assert.AreEqual(declared.Id, again.Id);
        Assert.AreEqual(WriteSupport.Write, again.Caps.Players);
        Assert.AreEqual(WriteSupport.Write, again.Caps.Rumble);

        pad.SetPlayers(_session, WriteSupport.Write, 3000);
        Assert.IsEmpty(_output.Take());
    }

    [TestMethod]
    public void APadThatStopsReportingIsRemovedAndComesBackUnderANewIdWhenItReportsAgain()
    {
        JsonObject capture = Capture("054c-0ce6-bluetooth/054c-0ce6-bluetooth-2026-09-27.json");
        HidPad pad = Open(capture);

        // Turned off by holding PS: its last report holds it, then nothing comes, and the read
        // never fails, as Windows keeps a paired Bluetooth pad's device.
        byte[] guide = Convert.FromHexString(capture["steps"]!.AsArray()
            .Single(step => step!["key"]!.GetValue<string>() == "guide")!["reports"]![0]!["data"]!.GetValue<string>());
        _clock.Now = 1000;
        pad.Take(_session, _clock.Now, 1, guide);
        long first = pad.Id;
        DeviceMessage declared = _output.Take().OfType<DeviceMessage>().Single();
        Assert.AreEqual("guide", declared.Buttons[declared.State.Held.Single()].Id);

        Assert.IsFalse(pad.RemoveIfSilent(_session, 1000 + HidPad.SilentUs - 1), "not yet silent for a second");
        Assert.IsTrue(pad.RemoveIfSilent(_session, 1000 + HidPad.SilentUs));
        RemovedMessage removed = _output.Take().OfType<RemovedMessage>().Single();
        Assert.AreEqual(first, removed.Id);
        Assert.AreEqual(1000 + HidPad.SilentUs, removed.T);
        Assert.IsFalse(pad.RemoveIfSilent(_session, 10 * HidPad.SilentUs), "gone already");

        // Turned on again: its next report declares it under a new id, holding nothing.
        byte[] rest = Convert.FromHexString(capture["steps"]![0]!["reports"]![0]!["data"]!.GetValue<string>());
        _clock.Now = 3 * HidPad.SilentUs;
        pad.Take(_session, _clock.Now, 1, rest);
        DeviceMessage again = _output.Take().OfType<DeviceMessage>().Single();
        Assert.AreNotEqual(first, again.Id);
        Assert.IsEmpty(again.State.Held);
        Assert.AreEqual(0, again.N);
    }

    /// <summary>A Bluetooth DualShock 4 in its full report, which Sony's own sends all the time,
    /// is gone once silent for a second, as a DualSense is; in its reduced report, which a pad
    /// presenting its ids may send only on a change, a silent one stays, and so does one over
    /// USB, whose read fails once it is unplugged.</summary>
    [TestMethod]
    public void ADualShock4IsGoneWhenSilentOnlyInItsFullBluetoothReport()
    {
        HidPad Sony(params int[][] reports) => new(
            DualShock4.SecondModel,
            "Wireless Controller",
            new HidDescription { ProductName = "Wireless Controller", Collections = [new HidTopLevel { UsagePage = 1, Usage = 5, InputReports = reports }] });

        HidPad usb = Sony([0x01, 63]);
        _clock.Now = 1000;
        usb.Take(_session, _clock.Now, 0x01, DualShock4Tests.Body());
        Assert.IsFalse(usb.RemoveIfSilent(_session, 10 * HidPad.SilentUs), "over USB");

        HidPad bluetooth = Sony([0x01, 546], [0x11, 546]);
        bluetooth.Take(_session, _clock.Now, 0x01, DualShock4Tests.Body().AsSpan(0, 9));
        Assert.IsFalse(bluetooth.RemoveIfSilent(_session, 10 * HidPad.SilentUs), "in its reduced report");
        Assert.HasCount(2, _output.Take().OfType<DeviceMessage>());

        // Switched to its full report, which declares it again, then turned off.
        _clock.Now = 20 * HidPad.SilentUs;
        bluetooth.Take(_session, _clock.Now, 0x11, DualShock4Tests.BluetoothReport(DualShock4Tests.Body(), 546));
        long full = _output.Take().OfType<DeviceMessage>().Single().Id;
        Assert.AreEqual(full, bluetooth.Id);
        Assert.IsFalse(bluetooth.RemoveIfSilent(_session, _clock.Now + HidPad.SilentUs - 1), "not yet silent for a second");
        Assert.IsTrue(bluetooth.RemoveIfSilent(_session, _clock.Now + HidPad.SilentUs));
        Assert.AreEqual(full, _output.Take().OfType<RemovedMessage>().Single().Id);
        Assert.IsFalse(usb.RemoveIfSilent(_session, 30 * HidPad.SilentUs), "the USB pad stays");
    }

    /// <summary>A DualSense over USB whose reader finds its audio plays tones on its actuators, as
    /// its device line says: told before its first report, it is declared with them; told after,
    /// its caps change under the same id, holding what it held; and told the same again, or
    /// nothing new, nothing is sent.</summary>
    [TestMethod]
    public void TonesFoundBesideItsReportsAreDeclaredAndAChangeChangesThePadsCaps()
    {
        JsonObject capture = Capture("054c-0ce6-usb/054c-0ce6-usb-2026-09-27.json");
        byte[] rest = Convert.FromHexString(capture["steps"]![0]!["reports"]![0]!["data"]!.GetValue<string>());
        byte[] cross = Convert.FromHexString(capture["steps"]!.AsArray()
            .Single(step => step!["key"]!.GetValue<string>() == "south")!["reports"]![0]!["data"]!.GetValue<string>());

        HidPad early = Open(capture);
        early.SetTones(_session, WriteSupport.Write, _clock.Now);
        Assert.IsEmpty(_output.Take(), "nothing to say before its first report");
        _clock.Now = 1000;
        early.Take(_session, _clock.Now, 1, rest);
        Assert.AreEqual(WriteSupport.Write, _output.Take().OfType<DeviceMessage>().Single().Caps.Tones);

        HidPad pad = Open(capture);
        _clock.Now = 2000;
        pad.Take(_session, _clock.Now, 1, cross);
        DeviceMessage declared = _output.Take().OfType<DeviceMessage>().Single();
        Assert.AreEqual(WriteSupport.None, declared.Caps.Tones);
        long first = pad.Id;

        _clock.Now = 3000;
        pad.SetTones(_session, WriteSupport.Write, _clock.Now);
        List<EngineMessage> sent = _output.Take();
        Assert.IsEmpty(sent.OfType<RemovedMessage>());
        DeviceMessage again = sent.OfType<DeviceMessage>().Single();
        Assert.AreEqual(first, again.Id);
        Assert.AreEqual(pad.Id, again.Id);
        Assert.AreEqual(3000, again.T);
        Assert.AreEqual(WriteSupport.Write, again.Caps.Tones);
        Assert.AreEqual(WriteSupport.Write, again.Caps.Rumble);
        CollectionAssert.AreEqual(declared.State.Held.ToArray(), again.State.Held.ToArray(), "✕ still held");

        pad.SetTones(_session, WriteSupport.Write, 4000);
        Assert.IsEmpty(_output.Take());
        pad.SetTones(_session, WriteSupport.None, 5000);
        Assert.AreEqual(WriteSupport.None, _output.Take().OfType<DeviceMessage>().Single().Caps.Tones);
    }

    /// <summary>A pad whose model has no rumble report, or none on its bus, cannot be
    /// rumbled.</summary>
    [TestMethod]
    public void APadWithNoRumbleReportCannotBeRumbled()
    {
        JsonObject capture = Capture("054c-0ce6-usb/054c-0ce6-usb-2026-09-27.json");
        byte[] rest = Convert.FromHexString(capture["steps"]![0]!["reports"]![0]!["data"]!.GetValue<string>());
        HidPad usb = Open(capture);
        var silent = new HidPad(
            DualSense.Model with { Output = null },
            "Silent pad",
            new HidDescription { ProductName = "Silent pad", Collections = [new HidTopLevel { UsagePage = 1, Usage = 5, InputReports = [[1, 63]] }] });
        var unknown = new HidPad(
            DualSense.Model with { BusOf = _ => null },
            "Pad on no bus",
            new HidDescription { ProductName = "Pad on no bus", Collections = [] });
        foreach (HidPad pad in new[] { usb, silent, unknown })
        {
            _clock.Now += 1000;
            pad.Take(_session, _clock.Now, 1, rest);
        }

        Expect.Strings(
            _output.Take().OfType<DeviceMessage>().Select(device => $"{device.Bus} {device.Caps.Rumble}"),
            "Usb Write",
            "Usb None",
            "Unknown None");
    }

    [TestMethod]
    public void AReportTheDecoderCannotReadIsPassedOnRawAndCounted()
    {
        JsonObject capture = Capture("054c-0ce6-usb/054c-0ce6-usb-2026-09-27.json");
        HidPad pad = Open(capture);
        _clock.Now = 1000;
        pad.Take(_session, _clock.Now, 1, Convert.FromHexString(capture["steps"]![0]!["reports"]![0]!["data"]!.GetValue<string>()));
        for (int i = 0; i < 4; i++)
        {
            _clock.Now += 1000;
            pad.Take(_session, _clock.Now, 0x05, [1, 2, 3]);
        }

        _clock.Now = EngineSession.RateIntervalUs + 1000;
        _session.Tick();
        List<EngineMessage> sent = _output.Take();
        BatchMessage batch = sent.OfType<BatchMessage>().Single();
        Assert.AreEqual("010203", batch.R!.Single(report => report.Id == 5).Data);
        Assert.IsGreaterThan(0, sent.OfType<RateMessage>().Single().Hz);
    }

    /// <summary>A pad with a link declares what the link read, its colours and what its player
    /// lights show, how many it has, and what the link can write, which is no light bar or
    /// triggers.</summary>
    [TestMethod]
    public void APadWithALinkDeclaresWhatItReadAndWhatItCanWrite()
    {
        var link = new FakeLink
        {
            Colours = new PadColours { Body = [49, 49, 49], Buttons = [15, 15, 15] },
            PlayerLights = new PlayerLightsState { Lit = 1, Flashing = 0 },
        };
        HidPad pad = Linked(link);
        _clock.Now = 1000;
        pad.Take(_session, _clock.Now, 0x30, SwitchProLinkTests.FullReport(Played.Still));
        DeviceMessage device = _output.Take().OfType<DeviceMessage>().Single();
        Assert.AreEqual("""{"body":[49,49,49],"buttons":[15,15,15]}""", JsonSerializer.Serialize(device.Colours!, ProtocolJson.Default.PadColours));
        Assert.AreEqual(4, device.PlayerLights!.Count);
        Assert.AreEqual(new PlayerLightsState { Lit = 1, Flashing = 0 }, device.State.PlayerLights);
        Assert.AreEqual(ExtraSupport.Read, device.Caps.PlayerLights);
        Assert.AreEqual(
            "rumble Write players Write home Write tones Write light None triggers None",
            $"rumble {device.Caps.Rumble} players {device.Caps.Players} home {device.Caps.Home} tones {device.Caps.Tones} light {device.Caps.Light} triggers {device.Caps.Triggers}");
    }

    /// <summary>A link that cannot rumble, as where the descriptor declares no report 0x10, leaves
    /// the motors and the tones unwritable, and the lights it can set writable; and a pad whose
    /// player lights have not answered has them declared, with nothing in its state.</summary>
    [TestMethod]
    public void WhatTheLinkCannotWriteTheCapsSayAndUnansweredLightsAreAbsentFromTheState()
    {
        var link = new FakeLink();
        link.Writable.Remove(LinkWrites.Motors);
        link.Writable.Remove(LinkWrites.Tones);
        HidPad pad = Linked(link);
        _clock.Now = 1000;
        pad.Take(_session, _clock.Now, 0x30, SwitchProLinkTests.FullReport(Played.Still));
        DeviceMessage device = _output.Take().OfType<DeviceMessage>().Single();
        Assert.AreEqual(
            "rumble None players Write home Write tones None",
            $"rumble {device.Caps.Rumble} players {device.Caps.Players} home {device.Caps.Home} tones {device.Caps.Tones}");
        Assert.IsNull(device.Colours);
        Assert.AreEqual(4, device.PlayerLights!.Count);
        Assert.IsNull(device.State.PlayerLights);
    }

    /// <summary>What the player lights show goes once each time the pad says something new: with
    /// the reply that said it, passed on raw, or with a press, which goes out at once.</summary>
    [TestMethod]
    public void WhatThePlayerLightsShowIsSentOnceEachTimeThePadSaysItChanged()
    {
        var link = new FakeLink();
        HidPad pad = Linked(link);
        byte[] rest = SwitchProLinkTests.FullReport(Played.Still);
        _clock.Now = 1000;
        pad.Take(_session, _clock.Now, 0x30, rest);
        _ = _output.Take();

        // The reply to a read of its player lights, which the decoder does not read.
        link.PlayerLights = new PlayerLightsState { Lit = 3, Flashing = 0 };
        byte[] reply = new byte[63];
        reply[12] = 0xb0;
        reply[13] = 0x31;
        reply[14] = 0x03;
        _clock.Now = 2000;
        pad.Take(_session, _clock.Now, 0x21, reply);
        _clock.Now = 3000;
        pad.Take(_session, _clock.Now, 0x30, rest);
        link.PlayerLights = new PlayerLightsState { Lit = 3, Flashing = 0 };
        _clock.Now = 4000;
        pad.Take(_session, _clock.Now, 0x30, rest);
        _clock.Now += EngineSession.BatchIntervalUs;
        _session.Tick();
        BatchMessage batch = _output.Take().OfType<BatchMessage>().Single();
        Assert.AreEqual(new PlayerLightsReading { T = 2000, Lit = 3, Flashing = 0 }, batch.L);
        Assert.IsTrue(batch.R!.Any(report => report.Id == 0x21));

        // A press goes out at once, with what the same report's lights say.
        link.PlayerLights = new PlayerLightsState { Lit = 0, Flashing = 15 };
        byte[] pressed = (byte[])rest.Clone();
        pressed[2] = 0x04;
        _clock.Now += 1000;
        pad.Take(_session, _clock.Now, 0x30, pressed);
        batch = _output.Take().OfType<BatchMessage>().Single();
        Assert.AreEqual(new PlayerLightsReading { T = _clock.Now, Lit = 0, Flashing = 15 }, batch.L);
        Assert.HasCount(1, batch.B);
    }

    /// <summary>A pad without a link reads no player lights and stores no colours the engine reads,
    /// and has no Home ring or tones to write.</summary>
    [TestMethod]
    public void APadWithoutALinkReadsNoPlayerLights()
    {
        JsonObject capture = Capture("054c-0ce6-usb/054c-0ce6-usb-2026-09-27.json");
        HidPad pad = Open(capture);
        Assert.IsNull(pad.Link);
        _clock.Now = 1000;
        pad.Take(_session, _clock.Now, 1, Convert.FromHexString(capture["steps"]![0]!["reports"]![0]!["data"]!.GetValue<string>()));
        DeviceMessage device = _output.Take().OfType<DeviceMessage>().Single();
        Assert.AreEqual(ExtraSupport.None, device.Caps.PlayerLights);
        Assert.AreEqual(WriteSupport.None, device.Caps.Home);
        Assert.AreEqual(WriteSupport.None, device.Caps.Tones);
        Assert.IsNull(device.PlayerLights);
        Assert.IsNull(device.Colours);
        Assert.IsNull(device.State.PlayerLights);
    }

    [TestMethod]
    public void NoRawReportGoesOutWhileDetached()
    {
        _session.Handle(new CommandLine(0, LineStatus.Complete, Encoding.UTF8.GetBytes("""{"type":"detach"}""")));
        JsonObject capture = Capture("054c-0ce6-usb/054c-0ce6-usb-2026-09-27.json");
        HidPad pad = Open(capture);
        _clock.Now = 1000;
        pad.Take(_session, _clock.Now, 1, Convert.FromHexString(capture["steps"]![0]!["reports"]![0]!["data"]!.GetValue<string>()));
        _clock.Now += EngineSession.BatchIntervalUs;
        _session.Tick();
        Assert.IsFalse(_output.Take().OfType<BatchMessage>().Any());
    }

    /// <summary>A Steam Controller's battery report, which comes before its state: nothing yet says
    /// a finger is on either trackpad, so the pad is declared with none down, and its state, with a
    /// finger on the left trackpad, then reads as it comes.</summary>
    [TestMethod]
    public void APadDeclaredFromAReportThatCarriesNoTouchHasNoFingerDown()
    {
        HidPad pad = SteamUsb();
        _clock.Now = 1000;
        pad.Take(_session, _clock.Now, Steam.Battery, Padded(SteamTests.BatteryReport(1, 64)));
        DeviceMessage device = _output.Take().OfType<DeviceMessage>().Single();
        Assert.AreEqual((2, 2), (device.Touch!.Contacts, device.Touch.Surfaces));
        Assert.AreEqual("-1,0,0,-1,0,0", string.Join(",", device.State.Touch!));
        Assert.AreEqual(new BatteryState { Level = 64, Status = BatteryStatus.Discharging }, device.State.Battery);
        Assert.AreEqual(
            "touch Read motion Read battery Read rumble Write",
            $"touch {device.Caps.Touch} motion {device.Caps.Motion} battery {device.Caps.Battery} rumble {device.Caps.Rumble}");

        _clock.Now = 1004;
        pad.Take(_session, _clock.Now, Steam.State, SteamTests.StateReport(buttons: SteamTests.LeftTouch, pads: [-32768, 32767, 0, 0, 0, 0]));
        _clock.Now += EngineSession.BatchIntervalUs;
        _session.Tick();
        BatchMessage batch = _output.Take().OfType<BatchMessage>().Single();
        Assert.AreEqual("[1004,0,0,0,-1,32768,32767]", string.Join(" ", batch.C!.Select(row => $"[{string.Join(",", row)}]")));
        Assert.IsNull(batch.P);
    }

    /// <summary>A Steam Controller's state first: its battery, which report 0x43 carries, is not
    /// known, rather than empty and discharging, until that comes.</summary>
    [TestMethod]
    public void APadDeclaredFromAReportThatCarriesNoBatteryHasItsBatteryUnknown()
    {
        HidPad pad = SteamUsb();
        _clock.Now = 1000;
        pad.Take(_session, _clock.Now, Steam.State, SteamTests.StateReport());
        DeviceMessage device = _output.Take().OfType<DeviceMessage>().Single();
        Assert.AreEqual(new BatteryState { Level = 0, Status = BatteryStatus.Unknown }, device.State.Battery);

        _clock.Now = 1004;
        pad.Take(_session, _clock.Now, Steam.Battery, Padded(SteamTests.BatteryReport(2, 30)));
        _clock.Now += EngineSession.BatchIntervalUs;
        _session.Tick();
        BatchMessage batch = _output.Take().OfType<BatchMessage>().Single();
        Assert.AreEqual(new BatteryReading { T = 1004, Level = 30, Status = BatteryStatus.Charging }, batch.P);
        Assert.AreEqual(device.Id, batch.Id);
    }

    /// <summary>A Steam Controller's touch sensors, declared with what its first state says, and
    /// sent each time those touched change, the battery's report leaving them as they were, as
    /// web/src/lib/input/hid/reader.test.ts checks WebHID's.</summary>
    [TestMethod]
    public void ASteamControllersTouchSensorsAreDeclaredAndSentAsTheyChange()
    {
        HidPad pad = SteamUsb();
        _clock.Now = 1000;
        pad.Take(_session, _clock.Now, Steam.State, SteamTests.StateReport(buttons: 1u << 29));
        DeviceMessage device = _output.Take().OfType<DeviceMessage>().Single();
        Assert.AreEqual(ExtraSupport.Read, device.Caps.CapSense);
        Assert.AreEqual("LeftStick RightStick LeftGrip RightGrip", string.Join(' ', device.CapSense!.Sensors));
        Assert.AreEqual(0b0100, device.State.CapSense);

        foreach ((long t, byte id, byte[] report) in new[]
        {
            (1004L, Steam.State, SteamTests.StateReport(buttons: 1u << 29)),
            (1008L, Steam.State, SteamTests.StateReport(buttons: (1u << 29) | (1u << 20))),
            (1010L, Steam.Battery, Padded(SteamTests.BatteryReport(1, 64))),
            (1012L, Steam.State, SteamTests.StateReport(buttons: 1u << 20)),
        })
        {
            _clock.Now = t;
            pad.Take(_session, t, id, report);
        }

        _clock.Now += EngineSession.BatchIntervalUs;
        _session.Tick();
        BatchMessage batch = _output.Take().OfType<BatchMessage>().Single();
        Assert.AreEqual("[1008,6] [1012,2]", string.Join(" ", batch.K!.Select(row => $"[{string.Join(",", row)}]")));
    }

    /// <summary>A Steam Controller over USB, its vendor-defined collection declaring its state and
    /// battery reports and its rumble, as Windows gives them.</summary>
    private static HidPad SteamUsb() => new(
        Steam.Models[0],
        "Steam Controller",
        new HidDescription
        {
            ProductName = "Steam Controller",
            Collections = [new HidTopLevel { UsagePage = 0xff00, Usage = 1, InputReports = [[0x42, 45], [0x43, 45]] }],
        },
        new Dictionary<byte, int> { [0x80] = 9 });

    /// <summary>A report padded to the length of the longest, as Windows reads every input report
    /// of the Steam Controller's collection.</summary>
    private static byte[] Padded(byte[] report) => [.. report, .. new byte[45 - report.Length]];

    /// <summary>A Switch Pro Controller over USB whose link is <paramref name="link"/>.</summary>
    private static HidPad Linked(FakeLink link) => new(
        SwitchPro.Model with { Link = (_, _) => link },
        "Pro Controller",
        new HidDescription
        {
            ProductName = "Pro Controller",
            Collections = [new HidTopLevel { UsagePage = 1, Usage = 4, InputReports = [[0x21, 63], [0x30, 63], [0x81, 63]] }],
        });

    /// <summary>A link whose handshake has ended, which read what the test gives it and can write
    /// what <see cref="Writable"/> holds.</summary>
    private sealed class FakeLink : IPadLink
    {
        public bool Done => true;

        public IReadOnlyList<AxisRange>? Sticks => null;

        public MotionCalibration? Motion => null;

        public PadColours? Colours { get; init; }

        public PlayerLightsState? PlayerLights { get; set; }

        public HashSet<LinkWrites> Writable { get; } = [LinkWrites.Motors, LinkWrites.Players, LinkWrites.Home, LinkWrites.Tones];

        public void Take(long t, byte id, ReadOnlySpan<byte> data)
        {
        }

        public LinkStep Advance(long t) => default;

        public bool Can(LinkWrites part) => Writable.Contains(part);

        public void Rumble(int strong, int weak)
        {
        }

        public void Tone(ToneSide side, int hz, int amplitude)
        {
        }

        public void SetPlayerLights(int lit, int flashing)
        {
        }

        public void SetHome(int brightness)
        {
        }

        public void PutBack()
        {
        }
    }
}
