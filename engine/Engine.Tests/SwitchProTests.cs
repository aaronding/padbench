using System.Diagnostics.CodeAnalysis;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Engine.Core;
using Engine.Core.Hid;

namespace Engine.Tests;

/// <summary>
/// The Switch Pro Controller's decoder against the reports built from its layout in
/// shared/fixtures/hid/switch-pro-input.json, read in place, as web/src/lib/input/hid/switchpro.test.ts
/// reads them for WebHID; and a pad declared with what its link read, through its handshake. No
/// genuine pad has been captured, and the copies at hand are captured over USB alone, so its
/// Bluetooth reports are built ones alone.
/// </summary>
[TestClass]
public sealed class SwitchProTests
{
    private static JsonArray Reports() => OutputFixtures.Read("switch-pro-input.json")["reports"]!.AsArray();

    [TestMethod]
    public void EveryBuiltReportReadsAsTheFixtureSays()
    {
        var problems = new List<string>();
        foreach (JsonNode? entry in Reports())
        {
            string about = entry!["about"]!.GetValue<string>();
            byte[] data = Convert.FromHexString(entry["data"]!.GetValue<string>());
            byte id = (byte)entry["id"]!.GetValue<int>();
            ReportFormat? format = SwitchPro.Model.FormatOf(id, data.Length, OutputFixtures.BusOf(entry));
            if (format is null)
            {
                problems.Add($"{about}: no format.");
                continue;
            }

            bool[] buttons = new bool[format.Buttons.Count];
            long[] axes = new long[format.Axes.Count];
            Assert.IsTrue(format.Read(data, buttons, axes), about);
            string held = string.Join(",", format.Buttons.Where((_, i) => buttons[i]).Select(b => b.Id).Order(StringComparer.Ordinal));
            string expected = string.Join(",", entry["held"]!.AsArray().Select(b => b!.GetValue<string>()).Order(StringComparer.Ordinal));
            if (held != expected)
            {
                problems.Add($"{about}: held {held}, not {expected}.");
            }

            string read = string.Join(",", axes);
            string axesExpected = string.Join(",", entry["axes"]!.AsArray().Select(a => a!.GetValue<long>()));
            if (read != axesExpected)
            {
                problems.Add($"{about}: axes {read}, not {axesExpected}.");
            }

            if (entry["motion"] is JsonArray motionExpected)
            {
                long[] motion = new long[6];
                long level = 0;
                BatteryStatus status = BatteryStatus.Unknown;
                format.Extras!.Read(data, [], motion, ref level, ref status);
                if (string.Join(",", motion) != string.Join(",", motionExpected.Select(m => m!.GetValue<long>())))
                {
                    problems.Add($"{about}: motion {string.Join(",", motion)}.");
                }

                JsonNode battery = entry["battery"]!;
                if (level != battery["level"]!.GetValue<long>()
                    || status != Enum.Parse<BatteryStatus>(battery["status"]!.GetValue<string>(), ignoreCase: true))
                {
                    problems.Add($"{about}: battery {level}, {status}.");
                }
            }
        }

        Assert.IsEmpty(problems, string.Join("\n", problems));
    }

    [TestMethod]
    public void ItDeclaresSdlNamesZlAndZrAsTriggersOfOneBitAndItsSticksWithUpInverted()
    {
        ReportFormat usb = SwitchPro.Model.Formats[0];
        Assert.AreEqual("[2].3", usb.Buttons.Single(b => b.Id == "east").Raw);
        Assert.AreEqual("[3].5", usb.Buttons.Single(b => b.Id == "misc1").Raw);
        Assert.AreEqual(
            "leftx [5].0-[6].3 615 2048 3481 False|lefty [6].4-[7].7 615 2048 3481 True|"
            + "rightx [8].0-[9].3 615 2048 3481 False|righty [9].4-[10].7 615 2048 3481 True|"
            + "left_trigger [4].7 0 0 1 False|right_trigger [2].7 0 0 1 False",
            string.Join("|", usb.Axes.Select(a => $"{a.Id} {a.Raw} {a.Min} {a.Center} {a.Max} {a.Inverted}")));
        Assert.AreEqual(new MotionInfo { Raw = "[12]-[47]", GyroRange = 2294, AccelRange = 8 }, usb.Extras!.Motion);
        Assert.AreEqual(new BatteryInfo { Raw = "[1]", Max = 4 }, usb.Extras.Battery);
        Assert.IsNull(usb.Extras.Touch);

        ReportFormat simple = SwitchPro.Model.Formats[2];
        Assert.AreEqual(
            "leftx [3]-[4] 32768|lefty [5]-[6] 32768|rightx [7]-[8] 32768|righty [9]-[10] 32768|"
            + "left_trigger [0].6 0|right_trigger [0].7 0",
            string.Join("|", simple.Axes.Select(a => $"{a.Id} {a.Raw} {a.Center}")));
        Assert.IsNull(simple.Extras);
        Assert.IsFalse(simple.Reduced);
    }

    [TestMethod]
    public void ItTakesItsBusFromTheDescriptorTheSimpleReportOnlyOverBluetooth()
    {
        Dictionary<byte, int> Declared(params byte[] ids) => ids.ToDictionary(id => id, _ => 63);
        Assert.AreEqual(Bus.Bluetooth, SwitchPro.Model.BusOf(Declared(0x21, 0x30, 0x31, 0x3f)));
        Assert.AreEqual(Bus.Usb, SwitchPro.Model.BusOf(Declared(0x21, 0x30, 0x81)));
        Assert.IsNull(SwitchPro.Model.BusOf(Declared()));
    }

    [TestMethod]
    public void ItPassesItsRepliesOnRawAndReadsAReportAtItsOwnLengthHoweverWindowsPadsIt()
    {
        Assert.IsNull(SwitchPro.Model.FormatOf(0x21, 63, Bus.Usb));
        Assert.AreSame(SwitchPro.Model.Formats[1], SwitchPro.Model.FormatOf(0x30, 361, Bus.Bluetooth));
        Assert.AreSame(SwitchPro.Model.Formats[2], SwitchPro.Model.FormatOf(0x3f, 361, Bus.Bluetooth));
        Assert.AreSame(SwitchPro.Model, Decoders.For(0x057e, 0x2009));
        Assert.IsNull(Decoders.For(0x057e, 0x2006));
    }

    /// <summary>A genuine pad over USB is declared on its first report after its handshake, with
    /// what its link read: its sticks' calibration, its colours and grips, and its player lights,
    /// all out; and it can be written to through its link alone.</summary>
    [TestMethod]
    public void APadIsDeclaredWithWhatItsLinkRead()
    {
        var clock = new ManualClock();
        var output = new RecordingOutput();
        var session = new EngineSession(output, clock, "5e55", "1.2.3");
        session.Handle(new CommandLine(0, LineStatus.Complete, Encoding.UTF8.GetBytes("""{"type":"attach","req":1}""")));
        _ = output.Take();

        HidPad pad = OverUsb();
        Played.Shake(SwitchProLinkTests.FirstPad(), pad.Link);
        clock.Now = 1_000_000;
        pad.Take(session, clock.Now, 0x30, Convert.FromHexString(Reports()[0]!["data"]!.GetValue<string>()));
        DeviceMessage device = Json.As<DeviceMessage>(output.Take().OfType<DeviceMessage>().Single());
        Assert.AreEqual(Bus.Usb, device.Bus);
        Assert.AreEqual(
            "510 1980 3540|575 2105 3595|510 2010 3530|470 1950 3510",
            string.Join("|", device.Axes.Take(4).Select(a => $"{a.Min} {a.Center} {a.Max}")));
        Assert.AreEqual(ExtraSupport.Read, device.Caps.Motion);
        Assert.AreEqual(ExtraSupport.Read, device.Caps.Battery);
        Assert.AreEqual(ExtraSupport.None, device.Caps.Touch);
        Assert.AreEqual(ExtraSupport.Read, device.Caps.PlayerLights);
        Expect.Strings(
            new[] { device.Caps.Rumble, device.Caps.Players, device.Caps.Home, device.Caps.Tones, device.Caps.Light, device.Caps.Triggers }.Select(support => $"{support}"),
            "Write",
            "Write",
            "Write",
            "Write",
            "None",
            "None");
        Assert.AreEqual(
            """{"body":[50,50,50],"buttons":[230,230,230],"grips":[[30,30,30],[40,40,40]]}""",
            JsonSerializer.Serialize(device.Colours!, ProtocolJson.Default.PadColours));
        Assert.AreEqual(4, device.PlayerLights!.Count);
        Assert.AreEqual(new PlayerLightsState { Lit = 0, Flashing = 0 }, device.State.PlayerLights);
        Assert.AreEqual(new BatteryState { Level = 4, Status = BatteryStatus.Charging }, device.State.Battery);
    }

    /// <summary>While its handshake runs, every report is its link's alone: nothing is declared,
    /// and the pad is known to have answered.</summary>
    [TestMethod]
    public void WhileItsHandshakeRunsEveryReportIsItsLinksAlone()
    {
        var output = new RecordingOutput();
        var session = new EngineSession(output, new ManualClock(), "5e55", "1.2.3");
        session.Handle(new CommandLine(0, LineStatus.Complete, Encoding.UTF8.GetBytes("""{"type":"attach","req":1}""")));
        _ = output.Take();

        HidPad pad = OverUsb();
        Assert.IsFalse(pad.Heard);
        pad.Take(session, 1000, 0x30, Convert.FromHexString(Reports()[0]!["data"]!.GetValue<string>()));
        Assert.IsTrue(pad.Heard);
        Assert.AreEqual(0, pad.Id);
        Assert.IsEmpty(output.Take());
    }

    /// <summary>
    /// shared/protocol/messages/switch-pro.jsonl is what the engine sends: a genuine pad over USB
    /// after Chrome's handshake, which lit its first player light, and a copy that stores no
    /// colours and never answered its player lights' read, each shaken hands with as its case in
    /// shared/fixtures/hid/switch-pro-handshake.json plays it, beside an XInput pad; then the
    /// answers to their lights and tones, the player lights each pad then says, and the genuine
    /// pad declared again for its full stream.
    /// </summary>
    [TestMethod]
    public void TheSampleSessionIsWhatTheEngineSends()
    {
        List<string> sample = Samples.TextLines(Samples.PathOf("messages/switch-pro.jsonl"));
        JsonObject hello = JsonNode.Parse(sample[0])!.AsObject();
        var clock = new ManualClock();
        var output = new RecordingOutput();
        var session = new EngineSession(
            output,
            clock,
            hello["session"]!.GetValue<string>(),
            hello["engine"]!.GetValue<string>(),
            outputs: new Writable());

        HidPad genuine = OverUsb();
        Played.Shake(Case("A pad over USB already sending its full report"), genuine.Link);
        HidPad copy = OverUsb();
        Played.Shake(Case("A copy with blank memory and no motion sensors"), copy.Link);

        // Declared before the attach, from a report at rest each: the genuine pad's from
        // switch-pro-input.json, and the copy's centred, its motion zeros, as it has no sensors.
        clock.Now = 990;
        genuine.Take(session, clock.Now, 0x30, Convert.FromHexString(Reports()[0]!["data"]!.GetValue<string>()));
        clock.Now = 995;
        copy.Take(session, clock.Now, 0x30, SwitchProLinkTests.FullReport(new byte[12]));
        _ = session.AddDevice(XInputPad, 998, [], new long[6]);

        clock.Now = 1000;
        Command(session, clock, """{"type":"attach","req":1}""");
        Command(session, clock, """{"type":"light","req":2,"id":1,"players":3,"flashing":4}""");
        Command(session, clock, """{"type":"tone","req":3,"id":1,"side":"right","hz":1253,"amplitude":500,"durationUs":1000000}""");

        // Each pad says its player lights, the copy for the first time: their read's replies, the
        // flashing ones in the high four bits.
        clock.Now = 1500;
        genuine.Take(session, clock.Now, 0x21, Reply(0x43));
        clock.Now += EngineSession.BatchIntervalUs;
        session.Tick();
        Command(session, clock, """{"type":"light","req":4,"id":2,"players":1,"home":8}""");
        clock.Now = 20_000;
        copy.Take(session, clock.Now, 0x21, Reply(0x01));
        clock.Now += EngineSession.BatchIntervalUs;
        session.Tick();

        // The XInput pad has no tones or Home ring.
        Command(session, clock, """{"type":"tone","req":5,"id":3,"side":"left","hz":160,"amplitude":800,"durationUs":500000}""");
        Command(session, clock, """{"type":"light","req":6,"id":3,"home":8}""");

        // The genuine pad's full stream, as the Timing tab asks for it: declared again under its
        // id, with the colours it stores.
        Command(session, clock, """{"type":"stream","req":7,"id":1,"stream":"full"}""");

        // The sample's hello says the protocol it was written at, and the session the engine's
        // own, which EngineSessionTests pins.
        List<EngineMessage> sent = output.Take();
        Assert.HasCount(sample.Count, sent);
        JsonObject expected = JsonNode.Parse(sample[0])!.AsObject();
        expected["protocol"] = EngineProtocol.Version;
        sample[0] = expected.ToJsonString();
        for (int index = 0; index < sent.Count; index++)
        {
            Assert.IsTrue(
                JsonNode.DeepEquals(JsonNode.Parse(sample[index]), JsonNode.Parse(Json.Serialize(sent[index]))),
                $"line {index + 1} is {Json.Serialize(sent[index])}");
        }
    }

    /// <summary>An XInput pad, as the engine declares one through XInputGetStateEx.</summary>
    private static readonly DeviceDescription XInputPad = new()
    {
        Vendor = 0x045e,
        Product = 0x028e,
        Bus = Bus.Unknown,
        Buttons =
        [
            .. new[] { ("south", "0x1000"), ("east", "0x2000"), ("west", "0x4000"), ("north", "0x8000"), ("back", "0x0020"), ("start", "0x0010"), ("left_stick", "0x0040"), ("right_stick", "0x0080"), ("left_shoulder", "0x0100"), ("right_shoulder", "0x0200"), ("dpad_up", "0x0001"), ("dpad_down", "0x0002"), ("dpad_left", "0x0004"), ("dpad_right", "0x0008"), ("guide", "0x0400") }
                .Select(button => new ButtonInfo { Id = button.Item1, Raw = button.Item2 }),
        ],
        Axes =
        [
            new AxisInfo { Id = "leftx", Raw = "sThumbLX", Min = -32768, Max = 32767, Center = 0, Inverted = false },
            new AxisInfo { Id = "lefty", Raw = "sThumbLY", Min = -32768, Max = 32767, Center = 0, Inverted = true },
            new AxisInfo { Id = "rightx", Raw = "sThumbRX", Min = -32768, Max = 32767, Center = 0, Inverted = false },
            new AxisInfo { Id = "righty", Raw = "sThumbRY", Min = -32768, Max = 32767, Center = 0, Inverted = true },
            new AxisInfo { Id = "left_trigger", Raw = "bLeftTrigger", Min = 0, Max = 255, Center = 0, Inverted = false },
            new AxisInfo { Id = "right_trigger", Raw = "bRightTrigger", Min = 0, Max = 255, Center = 0, Inverted = false },
        ],
        Caps = new Capabilities
        {
            ButtonChanges = new SampledButtonChanges { IntervalUs = 1000 },
            ReportRate = ReportRate.StateChanges,
            Touch = ExtraSupport.None,
            Motion = ExtraSupport.None,
            Battery = ExtraSupport.None,
            PlayerLights = ExtraSupport.None,
            Rumble = WriteSupport.Write,
            Light = WriteSupport.None,
            Players = WriteSupport.None,
            Triggers = WriteSupport.None,
            Home = WriteSupport.None,
            Tones = WriteSupport.None,
        },
    };

    /// <summary>A Switch Pro Controller over USB, as the HID reader opens one: its descriptor's
    /// input reports, and its output reports, each at the length Windows gives them.</summary>
    private static HidPad OverUsb() => new(
        SwitchPro.Model,
        "Pro Controller",
        new HidDescription
        {
            ProductName = "Pro Controller",
            Collections = [new HidTopLevel { UsagePage = 1, Usage = 4, InputReports = [[0x21, 63], [0x30, 63], [0x81, 63]] }],
        },
        new Dictionary<byte, int> { [0x01] = 63, [0x10] = 63, [0x80] = 63, [0x82] = 63 });

    /// <summary>The pad of the handshake fixture's case whose description starts so.</summary>
    private static JsonNode Case(string about) =>
        OutputFixtures.Read("switch-pro-handshake.json")["cases"]!.AsArray()
            .Single(c => c!["about"]!.GetValue<string>().StartsWith(about, StringComparison.Ordinal))!["pad"]!;

    /// <summary>A pad's reply to a read of its player lights, which show as
    /// <paramref name="lights"/> says.</summary>
    private static byte[] Reply(byte lights)
    {
        byte[] data = new byte[63];
        byte[] reply = [.. Played.Head, 0xb0, 0x31, lights];
        reply.CopyTo(data, 0);
        return data;
    }

    private static void Command(EngineSession session, ManualClock clock, string json) =>
        session.Handle(new CommandLine(clock.Now, LineStatus.Complete, Encoding.UTF8.GetBytes(json)));

    /// <summary>Pads that take every write, as a Switch Pro Controller's link takes what is asked
    /// of it; the session refuses by the caps first.</summary>
    private sealed class Writable : IPadOutputs, IPadOutput
    {
        public IPadOutput? Find(long id) => this;

        public bool TrySetMotors(ushort strong, ushort weak, [NotNullWhen(false)] out string? failure)
        {
            failure = null;
            return true;
        }

        public bool TrySetLights(
            (byte Red, byte Green, byte Blue)? light,
            byte? players,
            byte? flashing,
            byte? home,
            [NotNullWhen(false)] out string? failure)
        {
            failure = null;
            return true;
        }

        public bool TrySetTone(ToneSide side, int hz, int amplitude, [NotNullWhen(false)] out string? failure)
        {
            failure = null;
            return true;
        }
    }
}
