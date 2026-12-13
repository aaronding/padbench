using System.Buffers.Binary;
using System.Text.Json;
using System.Text.Json.Nodes;
using Engine.Core;
using Engine.Core.Hid;

namespace Engine.Tests;

/// <summary>The engine's DualSense decoder, against reports built from its layout, as
/// web/src/lib/input/hid/dualsense.test.ts tests WebHID's. Captures from real pads are checked in
/// <see cref="CaptureTests"/>.</summary>
[TestClass]
public sealed class DualSenseTests
{
    /// <summary>The body USB's report and Bluetooth's full one share, at rest: sticks centred, the
    /// hat centred (8), nothing held.</summary>
    private static byte[] Body()
    {
        var bytes = new byte[63];
        bytes[0] = bytes[1] = bytes[2] = bytes[3] = 128;
        bytes[7] = 0x08;
        return bytes;
    }

    /// <summary>A full Bluetooth report around <paramref name="inner"/>: a leading byte, the
    /// body, padding and the CRC.</summary>
    private static byte[] BluetoothReport(byte[] inner)
    {
        var bytes = new byte[77];
        bytes[0] = 0x10;
        inner.CopyTo(bytes, 1);
        uint crc = SonyCrc.Compute(SonyCrc.InputSeed, 0x31, bytes.AsSpan(0, 73));
        BitConverter.GetBytes(crc).CopyTo(bytes, 73);
        return bytes;
    }

    /// <summary>The ids of the buttons held and every axis's raw value, or null for a report the
    /// format refuses.</summary>
    private static (string[] Held, long[] Axes)? Read(ReportFormat format, byte[] data)
    {
        var buttons = new bool[format.Buttons.Count];
        var axes = new long[format.Axes.Count];
        if (!format.Read(data, buttons, axes))
        {
            return null;
        }

        return ([.. format.Buttons.Where((_, i) => buttons[i]).Select(b => b.Id).Order(StringComparer.Ordinal)], axes);
    }

    private static string[] Sorted(params string[] ids) => [.. ids.Order(StringComparer.Ordinal)];

    /// <summary>A report's touch, motion and battery, as JSON in the form a device line's state
    /// gives them.</summary>
    private static JsonObject Extras(ReportFormat format, byte[] data)
    {
        IReportExtras extras = format.Extras!;
        var touch = new long[extras.Touch!.Contacts * 3];
        var motion = new long[7];
        long level = 0;
        BatteryStatus status = BatteryStatus.Unknown;
        extras.Read(data, touch, motion, ref level, ref status);
        return new JsonObject
        {
            ["touch"] = new JsonArray([.. touch.Select(v => JsonValue.Create(v))]),
            ["motion"] = new JsonArray([.. motion.Select(v => JsonValue.Create(v))]),
            ["battery"] = JsonNode.Parse(JsonSerializer.Serialize(new BatteryState { Level = level, Status = status }, ProtocolJson.Default.BatteryState)),
        };
    }

    [TestMethod]
    public void UsbDeclaresSdlNamesWithWhereEachSits()
    {
        ReportFormat usb = DualSense.Usb;
        Assert.AreEqual(Bus.Usb, usb.Bus);
        Assert.AreEqual("[7].5", usb.Buttons.Single(b => b.Id == "south").Raw);
        Assert.AreEqual("[9].2", usb.Buttons.Single(b => b.Id == "misc1").Raw);
        Assert.AreEqual("[7].0-3", usb.Buttons.Single(b => b.Id == "dpad_left").Raw);
        Expect.Strings(usb.Axes.Select(a => $"{a.Id} {a.Raw} {a.Center}").ToArray(), "leftx [0] 128", "lefty [1] 128", "rightx [2] 128", "righty [3] 128", "left_trigger [4] 0", "right_trigger [5] 0");
    }

    /// <summary>The engine and WebHID declare the DualSense alike: both match the device line in
    /// shared/protocol/messages/hid.jsonl, which the website's tests hold WebHID's decoder
    /// to.</summary>
    [TestMethod]
    public void UsbDeclaresWhatTheSampleDeviceLineDoes()
    {
        List<JsonObject> lines = [.. Samples.TextLines(Samples.PathOf("messages/hid.jsonl")).Select(line => JsonNode.Parse(line)!.AsObject())];
        JsonObject device = lines.First(line => line["type"]!.GetValue<string>() == "device");
        IReportExtras extras = DualSense.Usb.Extras!;
        JsonNode declared = new JsonObject
        {
            ["buttons"] = JsonNode.Parse(JsonSerializer.Serialize(DualSense.Usb.Buttons.ToArray(), ProtocolJson.Default.ButtonInfoArray)),
            ["axes"] = JsonNode.Parse(JsonSerializer.Serialize(DualSense.Usb.Axes.ToArray(), ProtocolJson.Default.AxisInfoArray)),
            ["touch"] = JsonNode.Parse(JsonSerializer.Serialize(extras.Touch!, ProtocolJson.Default.TouchInfo)),
            ["motion"] = JsonNode.Parse(JsonSerializer.Serialize(extras.Motion!, ProtocolJson.Default.MotionInfo)),
            ["battery"] = JsonNode.Parse(JsonSerializer.Serialize(extras.Battery!, ProtocolJson.Default.BatteryInfo)),
        };
        JsonNode sample = new JsonObject
        {
            ["buttons"] = device["buttons"]!.DeepClone(),
            ["axes"] = device["axes"]!.DeepClone(),
            ["touch"] = device["touch"]!.DeepClone(),
            ["motion"] = device["motion"]!.DeepClone(),
            ["battery"] = device["battery"]!.DeepClone(),
        };
        Assert.IsTrue(JsonNode.DeepEquals(sample, declared), $"declares {declared.ToJsonString()}");

        // And the state the sample gives, from the report at rest the USB capture holds, which
        // the sample passes on raw.
        JsonObject rest = lines.First(line => line["type"]!.GetValue<string>() == "batch" && line["r"]?[0]?["t"]?.GetValue<long>() == device["t"]!.GetValue<long>());
        JsonObject state = device["state"]!.AsObject();
        JsonNode expected = new JsonObject
        {
            ["touch"] = state["touch"]!.DeepClone(),
            ["motion"] = state["motion"]!.DeepClone(),
            ["battery"] = state["battery"]!.DeepClone(),
        };
        JsonObject read = Extras(DualSense.Usb, Convert.FromHexString(rest["r"]![0]!["data"]!.GetValue<string>()));
        Assert.IsTrue(JsonNode.DeepEquals(expected, read), $"reads {read.ToJsonString()}");
    }

    [TestMethod]
    public void UsbReadsTheTouchpadTheMotionSensorsAndTheBattery()
    {
        byte[] bytes = Body();

        // Contact 0 lifted, last at 1919, 1079; contact 1 down as finger 127 at 0, 0.
        new byte[] { 0x80 | 3, 0x7f, 0x77, 0x43, 0x7f, 0, 0, 0 }.CopyTo(bytes, 32);
        short[] motion = [short.MinValue, short.MaxValue, 1, -1, 8192, -8192];
        for (int i = 0; i < 6; i++)
        {
            BinaryPrimitives.WriteInt16LittleEndian(bytes.AsSpan(15 + (2 * i)), motion[i]);
        }

        BinaryPrimitives.WriteUInt32LittleEndian(bytes.AsSpan(27), uint.MaxValue);
        bytes[52] = 0x1f;

        // A level above 10 is taken as 10, so it never passes the declared most.
        Assert.AreEqual(
            """{"touch":[-1,1919,1079,127,0,0],"motion":[-32768,32767,1,-1,8192,-8192,4294967295],"battery":{"level":10,"status":"charging"}}""",
            Extras(DualSense.Usb, bytes).ToJsonString());
    }

    [TestMethod]
    public void UsbReadsTheBatteryStatusAndLevelAsLinuxsDriverDoes()
    {
        static string Battery(int bits)
        {
            byte[] bytes = Body();
            bytes[52] = (byte)((bits << 4) | 5);
            JsonNode battery = Extras(DualSense.Usb, bytes)["battery"]!;
            return $"{battery["status"]!.GetValue<string>()} {battery["level"]!.GetValue<long>()}";
        }

        // Full is the most whatever the level bits say, and a fault, or a status Linux does not
        // know, has no level.
        int[] bits = [0x0, 0x1, 0x2, 0xa, 0xb, 0xf, 0x3, 0xe];
        Expect.Strings(
            [.. bits.Select(Battery)],
            "discharging 5",
            "charging 5",
            "full 10",
            "error 0",
            "error 0",
            "error 0",
            "unknown 0",
            "unknown 0");
    }

    [TestMethod]
    public void BluetoothReadsTheExtrasOneByteLaterTooAndTheReducedReportHasNone()
    {
        byte[] bytes = Body();
        new byte[] { 0x02, 0x10, 0x20, 0x03 }.CopyTo(bytes, 32); // finger 2 at 16, 50
        BinaryPrimitives.WriteInt16LittleEndian(bytes.AsSpan(23), 8192);
        bytes[52] = 0x08;
        Assert.AreEqual(
            """{"touch":[2,16,50,0,0,0],"motion":[0,0,0,0,8192,0,0],"battery":{"level":8,"status":"discharging"}}""",
            Extras(DualSense.Bluetooth, BluetoothReport(bytes)).ToJsonString());
        IReportExtras extras = DualSense.Bluetooth.Extras!;
        Expect.Strings([extras.Touch!.Raw, extras.Motion!.Raw, extras.Battery!.Raw], "[33]-[40]", "[16]-[31]", "[53]");
        Assert.IsNull(DualSense.BluetoothReduced.Extras);
    }

    [TestMethod]
    public void UsbReadsNothingHeldAtRest()
    {
        (string[] held, long[] axes) = Read(DualSense.Usb, Body())!.Value;
        Assert.IsEmpty(held);
        CollectionAssert.AreEqual(new long[] { 128, 128, 128, 128, 0, 0 }, axes);
    }

    [TestMethod]
    public void UsbReadsEveryButtonTheHatAsTwoDirectionsAndTheAxes()
    {
        byte[] bytes = Body();
        new byte[] { 0, 255, 200, 30, 12, 255 }.CopyTo(bytes, 0);
        bytes[7] = 0xf0 | 1; // □ ✕ ○ △, and the hat up and right
        bytes[8] = 0xff; // L1 R1, L2 R2's bits, Create Options, L3 R3
        bytes[9] = 0x07; // PS, the touchpad's click, Mute
        (string[] held, long[] axes) = Read(DualSense.Usb, bytes)!.Value;
        CollectionAssert.AreEqual(
            Sorted("west", "south", "east", "north", "left_shoulder", "right_shoulder", "back", "start", "left_stick", "right_stick", "guide", "touchpad", "misc1", "dpad_up", "dpad_right"),
            held);
        CollectionAssert.AreEqual(new long[] { 0, 255, 200, 30, 12, 255 }, axes);
    }

    [TestMethod]
    public void UsbReadsEachHatValueAsItsDirectionsAndAnythingPast7AsNone()
    {
        string[][] expected =
        [
            ["dpad_up"],
            ["dpad_up", "dpad_right"],
            ["dpad_right"],
            ["dpad_right", "dpad_down"],
            ["dpad_down"],
            ["dpad_down", "dpad_left"],
            ["dpad_left"],
            ["dpad_up", "dpad_left"],
            [],
            [],
        ];
        for (int hat = 0; hat < expected.Length; hat++)
        {
            byte[] bytes = Body();
            bytes[7] = (byte)(hat == 9 ? 0x0f : hat);
            CollectionAssert.AreEqual(Sorted(expected[hat]), Read(DualSense.Usb, bytes)!.Value.Held, $"hat {hat}");
        }
    }

    [TestMethod]
    public void BluetoothReadsTheFullReportAsUsbsBodyOneByteLater()
    {
        byte[] bytes = Body();
        bytes[1] = 0; // left stick up
        bytes[7] = 0x20 | 0x08; // ✕
        bytes[9] = 0x04; // Mute
        (string[] held, long[] axes) = Read(DualSense.Bluetooth, BluetoothReport(bytes))!.Value;
        CollectionAssert.AreEqual(Sorted("south", "misc1"), held);
        CollectionAssert.AreEqual(new long[] { 128, 0, 128, 128, 0, 0 }, axes);
        Assert.AreEqual("[8].5", DualSense.Bluetooth.Buttons.Single(b => b.Id == "south").Raw);
        Assert.AreEqual("[1]", DualSense.Bluetooth.Axes[0].Raw);
    }

    [TestMethod]
    public void BluetoothReadsNothingFromAFullReportWhoseChecksumDoesNotMatch()
    {
        byte[] report = BluetoothReport(Body());
        report[8] = 0x20 | 0x08;
        Assert.IsNull(Read(DualSense.Bluetooth, report));
    }

    [TestMethod]
    public void BluetoothReadsTheReducedReportWhichHasNoMuteAndItsTriggersLast()
    {
        Assert.IsTrue(DualSense.BluetoothReduced.Reduced);
        Assert.IsFalse(DualSense.BluetoothReduced.Buttons.Any(b => b.Id == "misc1"));
        byte[] bytes = [128, 128, 255, 128, 0x40 | 0x08, 0x02, 0x01 | 0xfc, 0, 99];
        (string[] held, long[] axes) = Read(DualSense.BluetoothReduced, bytes)!.Value;
        CollectionAssert.AreEqual(Sorted("east", "right_shoulder", "guide"), held);
        CollectionAssert.AreEqual(new long[] { 128, 128, 255, 128, 0, 99 }, axes);
    }

    [TestMethod]
    public void AReportTooShortForItsFormatIsRefused() =>
        Assert.IsNull(Read(DualSense.Usb, new byte[62]));

    [TestMethod]
    public void TheBusComesFromTheReportsTheDescriptorDeclares()
    {
        Assert.AreEqual(Bus.Usb, DualSense.Model.BusOf(new Dictionary<byte, int> { [0x01] = 63 }));
        Assert.AreEqual(Bus.Bluetooth, DualSense.Model.BusOf(new Dictionary<byte, int> { [0x01] = 9, [0x31] = 77 }));
        Assert.IsNull(DualSense.Model.BusOf(new Dictionary<byte, int>()));
    }

    [TestMethod]
    public void TheFormatGoesByReportIdAndLengthOnThatBus()
    {
        PadModel model = DualSense.Model;
        Assert.AreSame(DualSense.Usb, model.FormatOf(0x01, 63, Bus.Usb));
        Assert.AreSame(DualSense.BluetoothReduced, model.FormatOf(0x01, 9, Bus.Bluetooth));
        Assert.AreSame(DualSense.Bluetooth, model.FormatOf(0x31, 77, Bus.Bluetooth));
        Assert.IsNull(model.FormatOf(0x31, 20, Bus.Bluetooth));
        Assert.IsNull(model.FormatOf(0x02, 63, Bus.Usb));
    }

    [TestMethod]
    public void AReducedReportWindowsPaddedIsReadAsReduced()
    {
        Assert.AreSame(DualSense.BluetoothReduced, DualSense.Model.FormatOf(0x01, 77, Bus.Bluetooth));
        var bytes = new byte[77];
        new byte[] { 128, 128, 128, 128, 0x20 | 0x08, 0, 0, 40, 0 }.CopyTo(bytes, 0);
        (string[] held, long[] axes) = Read(DualSense.BluetoothReduced, bytes)!.Value;
        Expect.Strings(held, "south");
        CollectionAssert.AreEqual(new long[] { 128, 128, 128, 128, 40, 0 }, axes);
    }

    [TestMethod]
    public void WithNoBusOnlyAnExactLengthIsPlaced()
    {
        Assert.AreSame(DualSense.Usb, DualSense.Model.FormatOf(0x01, 63, null));
        Assert.AreSame(DualSense.BluetoothReduced, DualSense.Model.FormatOf(0x01, 9, null));
        Assert.IsNull(DualSense.Model.FormatOf(0x01, 77, null));
    }

    [TestMethod]
    public void TheDecodersListFindsTheDualSenseByItsIds()
    {
        Assert.AreSame(DualSense.Model, Decoders.For(0x054c, 0x0ce6));
        Assert.IsNull(Decoders.For(0x054c, 0x0000));
    }

    /// <summary>The reports in shared/fixtures/hid/dualsense-output.json, byte for byte, which
    /// WebHID's are held to as well: the rumbles, the lights, the trigger effects and the
    /// actuators' hand-back to the pad's audio. Their Bluetooth CRCs were checked with zlib when
    /// they were written, so this checks <see cref="SonyCrc"/>'s output seed too.</summary>
    [TestMethod]
    public void WritesTheReportsTheFixtureGives()
    {
        JsonObject fixture = OutputFixtures.Read("dualsense-output.json");
        Assert.HasCount(14, fixture["reports"]!.AsArray());
        Assert.HasCount(6, fixture["lights"]!.AsArray());
        Assert.HasCount(4, fixture["triggers"]!.AsArray());
        Assert.HasCount(2, fixture["audio"]!.AsArray());
        foreach (string list in (string[])["reports", "lights", "triggers", "audio"])
        {
            foreach (JsonNode? entry in fixture[list]!.AsArray())
            {
                Bus bus = OutputFixtures.BusOf(entry!);
                var report = new byte[DualSense.OutputLength(bus)!.Value];
                DualSense.WriteOutput(
                    report,
                    bus,
                    OutputFixtures.StateOf(entry!),
                    OutputFixtures.PartsOf(entry!),
                    entry!["vibration2"]?.GetValue<bool>() ?? true,
                    entry["sequence"]!.GetValue<int>());
                Assert.AreEqual(entry["report"]!.GetValue<string>(), Convert.ToHexStringLower(report), entry["about"]!.GetValue<string>());
            }
        }
    }

    [TestMethod]
    public void AnOutputReportIs48BytesOverUsbAnd78OverBluetooth()
    {
        Assert.AreEqual(48, DualSense.OutputLength(Bus.Usb));
        Assert.AreEqual(78, DualSense.OutputLength(Bus.Bluetooth));
        Assert.IsNull(DualSense.OutputLength(Bus.Unknown));
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(
            () => DualSense.WriteOutput(new byte[78], Bus.Unknown, new OutputState(), OutputParts.Motors, true, 0));
    }

    /// <summary>A part the state has not set is not flagged, so the pad keeps its own.</summary>
    [TestMethod]
    public void FlagsNothingTheStateHasNotSet()
    {
        var report = new byte[48];
        DualSense.WriteOutput(report, Bus.Usb, new OutputState { Light = (1, 2, 3) }, OutputParts.Motors | OutputParts.Left | OutputParts.Players, true, 0);
        Assert.AreEqual(-1, report.AsSpan(1).IndexOfAnyExcept((byte)0));
    }

    /// <summary>The second rumble from update version 0x0224, read little-endian from bytes 44 and
    /// 45 of the firmware report; a report that could not be read counts as the
    /// second's.</summary>
    [TestMethod]
    [DataRow(0x0223, 64, false)]
    [DataRow(0x0224, 64, true)]
    [DataRow(0x0310, 64, true)]
    [DataRow(0x0100, 46, false)]
    [DataRow(0x0100, 45, true, DisplayName = "too short to hold the version")]
    [DataRow(0x0100, 0, true, DisplayName = "not read")]
    public void TakesTheSecondRumbleFromUpdateVersion0x0224(int update, int length, bool second) =>
        Assert.AreEqual(second, DualSense.TakesVibration2(Firmware((ushort)update).AsSpan(0, length)));

    /// <summary>
    /// Through the model, as the HID reader writes it: the firmware report the pad gave decides
    /// the rumble, the sequence number is taken in its low four bits, and a report as long as
    /// Windows may ask for is the DualSense's own with zeros after it.
    /// </summary>
    [TestMethod]
    public void TheModelWritesTheRumbleItsFirmwareTakes()
    {
        IOutputReport output = DualSense.Model.Output!;
        Assert.AreEqual<byte?>(DualSense.FirmwareReport, output.Feature);
        Assert.AreEqual(new OutputSets(Light: true, Players: true, Triggers: true, Setup: true), output.Sets);
        JsonArray reports = OutputFixtures.Read("dualsense-output.json")["reports"]!.AsArray();

        var usb = new byte[48];
        output.Write(usb, Bus.Usb, new OutputState { Motors = (0x66, 0xcc) }, OutputParts.Motors, Firmware(0x0223), 0);
        Assert.AreEqual(reports[1]!["report"]!.GetValue<string>(), Convert.ToHexStringLower(usb));
        Array.Clear(usb);
        output.Write(usb, Bus.Usb, new OutputState { Motors = (0xff, 0x33) }, OutputParts.Motors, [], 0);
        Assert.AreEqual(reports[0]!["report"]!.GetValue<string>(), Convert.ToHexStringLower(usb));

        var padded = new byte[547];
        output.Write(padded, Bus.Bluetooth, new OutputState { Motors = (0xcc, 0x80) }, OutputParts.Motors, Firmware(0x0224), 16 + 5);
        Assert.AreEqual(reports[2]!["report"]!.GetValue<string>(), Convert.ToHexStringLower(padded.AsSpan(0, 78)));
        Assert.AreEqual(-1, padded.AsSpan(78).IndexOfAnyExcept((byte)0));
    }

    /// <summary>The firmware feature report, 0x20, of a pad with this update version.</summary>
    private static byte[] Firmware(ushort update)
    {
        var report = new byte[64];
        report[0] = DualSense.FirmwareReport;
        BinaryPrimitives.WriteUInt16LittleEndian(report.AsSpan(44), update);
        return report;
    }
}

/// <summary>Sony's checksum, as crc32.test.ts tests the website's.</summary>
[TestClass]
public sealed class SonyCrcTests
{
    [TestMethod]
    public void IsTheStandardCrc32OfTheSeedTheIdAndTheData() =>
        // CRC-32's check value: the CRC of the ASCII digits 1 to 9 is cbf43926.
        Assert.AreEqual(0xcbf43926u, SonyCrc.Compute((byte)'1', (byte)'2', "3456789"u8));

    [TestMethod]
    public void MatchesAReportWhoseLastFourBytesAreItsChecksum()
    {
        var report = new byte[12];
        for (int i = 0; i < 8; i++)
        {
            report[i] = (byte)(i * 17);
        }

        BitConverter.GetBytes(SonyCrc.Compute(SonyCrc.InputSeed, 0x31, report.AsSpan(0, 8))).CopyTo(report, 8);
        Assert.IsTrue(SonyCrc.Matches(0x31, report));
        report[3] ^= 1;
        Assert.IsFalse(SonyCrc.Matches(0x31, report));
        report[3] ^= 1;
        Assert.IsFalse(SonyCrc.Matches(0x11, report));
    }

    [TestMethod]
    public void NeverMatchesAReportTooShortToHoldOne() =>
        Assert.IsFalse(SonyCrc.Matches(0x31, [1, 2, 3]));
}
