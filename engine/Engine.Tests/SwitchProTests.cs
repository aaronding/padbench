using System.Text;
using System.Text.Json.Nodes;
using Engine.Core;
using Engine.Core.Hid;

namespace Engine.Tests;

/// <summary>
/// The Switch Pro Controller's decoder against the reports built from its layout in
/// shared/fixtures/hid/switch-pro-input.json, read in place, as web/src/lib/input/hid/switchpro.test.ts
/// reads them for WebHID; and a pad declared with the calibration its handshake read. No genuine
/// pad has been captured, and the copies at hand are captured over USB alone, so its Bluetooth
/// reports are built ones alone.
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
                format.Extras!.Read(data, [], motion, out long level, out BatteryStatus status);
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

    [TestMethod]
    public void APadIsDeclaredWithTheCalibrationItsHandshakeReadAndNoRumble()
    {
        var clock = new ManualClock();
        var output = new RecordingOutput();
        var session = new EngineSession(output, clock, "5e55", "1.2.3");
        session.Handle(new CommandLine(0, LineStatus.Complete, Encoding.UTF8.GetBytes("""{"type":"attach","req":1}""")));
        _ = output.Take();

        var pad = new HidPad(
            SwitchPro.Model,
            "Pro Controller",
            new HidDescription
            {
                ProductName = "Pro Controller",
                Collections = [new HidTopLevel { UsagePage = 1, Usage = 4, InputReports = [[0x21, 63], [0x30, 63], [0x81, 63]] }],
            });
        pad.Calibrate([new AxisRange(510, 1980, 3540), new AxisRange(575, 2105, 3595), new AxisRange(510, 2010, 3530), new AxisRange(470, 1950, 3510)]);
        byte[] report = Convert.FromHexString(Reports()[0]!["data"]!.GetValue<string>());
        clock.Now = 1000;
        pad.Take(session, clock.Now, 0x30, report);
        DeviceMessage device = Json.As<DeviceMessage>(output.Take().OfType<DeviceMessage>().Single());
        Assert.AreEqual(Bus.Usb, device.Bus);
        Assert.AreEqual(
            "510 1980 3540|575 2105 3595|510 2010 3530|470 1950 3510",
            string.Join("|", device.Axes.Take(4).Select(a => $"{a.Min} {a.Center} {a.Max}")));
        Assert.AreEqual(ExtraSupport.Read, device.Caps.Motion);
        Assert.AreEqual(ExtraSupport.Read, device.Caps.Battery);
        Assert.AreEqual(ExtraSupport.None, device.Caps.Touch);
        Assert.AreEqual(WriteSupport.None, device.Caps.Rumble);
        Assert.AreEqual(new BatteryState { Level = 4, Status = BatteryStatus.Charging }, device.State.Battery);
    }
}
