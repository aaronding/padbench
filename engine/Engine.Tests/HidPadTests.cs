using System.Text;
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

    /// <summary>A pad as the reader would open it, from a capture's device.</summary>
    private static HidPad Open(JsonObject capture)
    {
        JsonObject device = capture["device"]!.AsObject();
        HidTopLevel[] collections =
        [
            .. device["collections"]!.AsArray().Select(c => new HidTopLevel
            {
                UsagePage = c!["usagePage"]!.GetValue<ushort>(),
                Usage = c["usage"]!.GetValue<ushort>(),
                InputReports = [.. c["inputReports"]!.AsArray().Select(r => new[] { r![0]!.GetValue<int>(), r[1]!.GetValue<int>() })],
            }),
        ];
        return new HidPad(
            DualSense.Model,
            device["name"]!.GetValue<string>(),
            new HidDescription { ProductName = device["name"]!.GetValue<string>(), Collections = collections });
    }

    /// <summary>Plays every report of a capture, a millisecond apart, and returns, for each step,
    /// the buttons held at its end, as the session's lines tell them.</summary>
    private List<(string Key, string[] Held)> Play(HidPad pad, JsonObject capture)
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
}
