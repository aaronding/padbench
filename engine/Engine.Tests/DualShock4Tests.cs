using System.Buffers.Binary;
using System.Text.Json.Nodes;
using Engine.Core;
using Engine.Core.Hid;

namespace Engine.Tests;

/// <summary>The engine's DualShock 4 decoder, against reports built from its layout, as
/// web/src/lib/input/hid/dualshock4.test.ts tests WebHID's. The Tarantula Pro's USB capture is
/// checked in <see cref="CaptureTests"/>; no genuine DualShock 4 has been captured, so its
/// Bluetooth reports are built ones alone.</summary>
[TestClass]
public sealed class DualShock4Tests
{
    /// <summary>The body USB's report and Bluetooth's full one share, with USB's touch reports
    /// after it, at rest: sticks centred, the hat centred (8), nothing held, no finger on the
    /// touchpad.</summary>
    internal static byte[] Body()
    {
        var bytes = new byte[63];
        bytes[0] = bytes[1] = bytes[2] = bytes[3] = 128;
        bytes[4] = 0x08;
        bytes[32] = 1;
        bytes[34] = bytes[38] = 0x80;
        return bytes;
    }

    /// <summary>A full Bluetooth report around <paramref name="inner"/>, <paramref name="length"/>
    /// long as Windows may pad it: the two leading bytes, the HID flag set, the body and its touch
    /// reports, and the CRC in bytes 73 to 76.</summary>
    internal static byte[] BluetoothReport(byte[] inner, int length = 77, byte flags = 0xc0)
    {
        var bytes = new byte[length];
        bytes[0] = flags;
        inner.CopyTo(bytes, 2);
        uint crc = SonyCrc.Compute(SonyCrc.InputSeed, 0x11, bytes.AsSpan(0, 73));
        BinaryPrimitives.WriteUInt32LittleEndian(bytes.AsSpan(73), crc);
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

    /// <summary>A report's touch, motion and battery.</summary>
    private static (long[] Touch, long[] Motion, long Level, BatteryStatus Status) Extras(ReportFormat format, byte[] data)
    {
        var touch = new long[6];
        var motion = new long[7];
        long level = 0;
        BatteryStatus status = BatteryStatus.Unknown;
        format.Extras!.Read(data, touch, motion, ref level, ref status);
        return (touch, motion, level, status);
    }

    [TestMethod]
    public void UsbDeclaresSdlNamesWithWhereEachSitsAndNoMute()
    {
        ReportFormat usb = DualShock4.Usb;
        Assert.AreEqual(Bus.Usb, usb.Bus);
        Assert.AreEqual("[4].5", usb.Buttons.Single(b => b.Id == "south").Raw);
        Assert.AreEqual("[6].1", usb.Buttons.Single(b => b.Id == "touchpad").Raw);
        Assert.AreEqual("[4].0-3", usb.Buttons.Single(b => b.Id == "dpad_left").Raw);
        Assert.IsFalse(usb.Buttons.Any(b => b.Id == "misc1"));
        Expect.Strings(
            usb.Axes.Select(a => $"{a.Id} {a.Raw} {a.Center}"),
            "leftx [0] 128",
            "lefty [1] 128",
            "rightx [2] 128",
            "righty [3] 128",
            "left_trigger [7] 0",
            "right_trigger [8] 0");
        Assert.AreEqual(new TouchInfo { Raw = "[34]-[41]", Contacts = 2, Width = 1920, Height = 942 }, usb.Extras!.Touch);
        Assert.AreEqual("[9]-[23]", usb.Extras.Motion!.Raw);
        Assert.AreEqual(new MotionClock { Hz = 187_500, Bits = 16 }, usb.Extras.Motion.Clock);
        Assert.AreEqual(new BatteryInfo { Raw = "[29]", Max = 10 }, usb.Extras.Battery);
    }

    [TestMethod]
    public void UsbReadsNothingHeldAtRest()
    {
        (string[] held, long[] axes) = Read(DualShock4.Usb, Body())!.Value;
        Assert.IsEmpty(held);
        CollectionAssert.AreEqual(new long[] { 128, 128, 128, 128, 0, 0 }, axes);
    }

    [TestMethod]
    public void UsbReadsEveryButtonTheHatAsTwoDirectionsAndTheAxes()
    {
        byte[] bytes = Body();
        bytes[0] = 0;
        bytes[1] = 255;
        bytes[2] = 200;
        bytes[3] = 30;
        bytes[4] = 0xf0 | 3;
        bytes[5] = 0xff;
        bytes[6] = 0xff;
        bytes[7] = 12;
        bytes[8] = 255;
        (string[] held, long[] axes) = Read(DualShock4.Usb, bytes)!.Value;
        CollectionAssert.AreEqual(
            Sorted("west", "south", "east", "north", "left_shoulder", "right_shoulder", "back", "start", "left_stick", "right_stick", "guide", "touchpad", "dpad_right", "dpad_down"),
            held);
        CollectionAssert.AreEqual(new long[] { 0, 255, 200, 30, 12, 255 }, axes);
    }

    [TestMethod]
    public void UsbReadsTheTouchpadTheMotionSensorsAndTheirClockAndTheBattery()
    {
        byte[] bytes = Body();

        // Contact 0 down as finger 5 at 960, 540; contact 1 lifted, last at 1919, 941.
        new byte[] { 0x05, 0xc0, 0xc3, 0x21, 0x80 | 3, 0x7f, 0xd7, 0x3a }.CopyTo(bytes, 34);
        short[] motion = [-32768, 32767, 1, -1, 8192, -8192];
        for (int i = 0; i < 6; i++)
        {
            BinaryPrimitives.WriteInt16LittleEndian(bytes.AsSpan(12 + (2 * i)), motion[i]);
        }

        BinaryPrimitives.WriteUInt16LittleEndian(bytes.AsSpan(9), 0xffff);
        bytes[29] = 0x08;
        (long[] touch, long[] read, long level, BatteryStatus status) = Extras(DualShock4.Usb, bytes);
        CollectionAssert.AreEqual(new long[] { 5, 960, 540, -1, 1919, 941 }, touch);
        CollectionAssert.AreEqual(new long[] { -32768, 32767, 1, -1, 8192, -8192, 0xffff }, read);
        Assert.AreEqual((8L, BatteryStatus.Discharging), (level, status));
    }

    /// <summary>By its level, unless a cable is in: then charging up to 10, full at 11, its
    /// faults at 14 and 15, and nothing it reads between.</summary>
    [TestMethod]
    [DataRow(0x00, 0, BatteryStatus.Discharging)]
    [DataRow(0x0f, 10, BatteryStatus.Discharging)]
    [DataRow(0x13, 3, BatteryStatus.Charging)]
    [DataRow(0x1a, 10, BatteryStatus.Charging)]
    [DataRow(0x1b, 10, BatteryStatus.Full)]
    [DataRow(0x1e, 0, BatteryStatus.Error)]
    [DataRow(0x1f, 0, BatteryStatus.Error)]
    [DataRow(0x1c, 0, BatteryStatus.Unknown)]
    public void UsbReadsTheBatteryAsLinuxsDriverDoes(int value, int level, BatteryStatus status)
    {
        byte[] bytes = Body();
        bytes[29] = (byte)value;
        (_, _, long read, BatteryStatus readStatus) = Extras(DualShock4.Usb, bytes);
        Assert.AreEqual((level, status), ((int)read, readStatus));
    }

    [TestMethod]
    public void BluetoothReadsTheFullReportAsUsbsBodyTwoBytesLater()
    {
        byte[] bytes = Body();
        bytes[1] = 0;
        bytes[4] = 0x20 | 0x08;
        bytes[6] = 0x02;
        (string[] held, long[] axes) = Read(DualShock4.Bluetooth, BluetoothReport(bytes))!.Value;
        CollectionAssert.AreEqual(Sorted("south", "touchpad"), held);
        CollectionAssert.AreEqual(new long[] { 128, 0, 128, 128, 0, 0 }, axes);
        Assert.AreEqual("[6].5", DualShock4.Bluetooth.Buttons.Single(b => b.Id == "south").Raw);
        Assert.AreEqual("[2]", DualShock4.Bluetooth.Axes[0].Raw);
    }

    [TestMethod]
    public void BluetoothReadsTheExtrasTwoBytesLaterToo()
    {
        byte[] bytes = Body();
        new byte[] { 0x02, 0x10, 0x20, 0x03 }.CopyTo(bytes, 34);
        BinaryPrimitives.WriteInt16LittleEndian(bytes.AsSpan(20), 8192);
        bytes[29] = 0x1b;
        (long[] touch, long[] motion, long level, BatteryStatus status) = Extras(DualShock4.Bluetooth, BluetoothReport(bytes));
        CollectionAssert.AreEqual(new long[] { 2, 16, 50, -1, 0, 0 }, touch);
        CollectionAssert.AreEqual(new long[] { 0, 0, 0, 0, 8192, 0, 0 }, motion);
        Assert.AreEqual((10L, BatteryStatus.Full), (level, status));
        Assert.AreEqual("[36]-[43]", DualShock4.Bluetooth.Extras!.Touch!.Raw);
        Assert.AreEqual("[11]-[25]", DualShock4.Bluetooth.Extras.Motion!.Raw);
        Assert.AreEqual("[31]", DualShock4.Bluetooth.Extras.Battery!.Raw);
    }

    [TestMethod]
    public void BluetoothReadsNothingFromAFullReportWhoseChecksumFailsOrThatHasNoControls()
    {
        byte[] report = BluetoothReport(Body());
        report[6] = 0x20 | 0x08;
        Assert.IsNull(Read(DualShock4.Bluetooth, report));
        Assert.IsNull(Read(DualShock4.Bluetooth, BluetoothReport(Body(), flags: 0x40)));
    }

    /// <summary>Windows pads every Bluetooth report to the longest the descriptor declares, so the
    /// checksum is where the report's own length puts it.</summary>
    [TestMethod]
    public void FindsTheChecksumAtTheReportsOwnLengthWhenWindowsPadsIt()
    {
        byte[] bytes = Body();
        bytes[4] = 0x40 | 0x08;
        byte[] padded = BluetoothReport(bytes, 546);
        Assert.AreSame(DualShock4.Bluetooth, DualShock4.Model.FormatOf(0x11, 546, Bus.Bluetooth));
        (string[] held, _) = Read(DualShock4.Bluetooth, padded)!.Value;
        CollectionAssert.AreEqual(Sorted("east"), held);
    }

    [TestMethod]
    public void BluetoothReadsTheReducedReportTheBodysFirstNineBytes()
    {
        Assert.IsTrue(DualShock4.BluetoothReduced.Reduced);
        Assert.IsNull(DualShock4.BluetoothReduced.Extras);
        CollectionAssert.AreEqual(DualShock4.Usb.Buttons.ToArray(), DualShock4.BluetoothReduced.Buttons.ToArray());
        byte[] bytes = [128, 128, 255, 128, 0x40 | 0x08, 0x02, 0x01 | 0xfc, 0, 99];
        (string[] held, long[] axes) = Read(DualShock4.BluetoothReduced, bytes)!.Value;
        CollectionAssert.AreEqual(Sorted("east", "right_shoulder", "guide"), held);
        CollectionAssert.AreEqual(new long[] { 128, 128, 255, 128, 0, 99 }, axes);
    }

    [TestMethod]
    public void TheBusComesFromTheReportsTheDescriptorDeclares()
    {
        Assert.AreEqual(Bus.Usb, DualShock4.Model.BusOf(new Dictionary<byte, int> { [0x01] = 63 }));
        Assert.AreEqual(Bus.Bluetooth, DualShock4.Model.BusOf(new Dictionary<byte, int> { [0x01] = 546, [0x11] = 546, [0x19] = 546 }));
        Assert.IsNull(DualShock4.Model.BusOf(new Dictionary<byte, int>()));
    }

    [TestMethod]
    public void TheFormatGoesByReportIdAndLengthOnThatBusAPaddedReducedReportIncluded()
    {
        Assert.AreSame(DualShock4.Usb, DualShock4.Model.FormatOf(0x01, 63, Bus.Usb));
        Assert.AreSame(DualShock4.BluetoothReduced, DualShock4.Model.FormatOf(0x01, 9, Bus.Bluetooth));
        Assert.AreSame(DualShock4.BluetoothReduced, DualShock4.Model.FormatOf(0x01, 546, Bus.Bluetooth));
        Assert.AreSame(DualShock4.Bluetooth, DualShock4.Model.FormatOf(0x11, 77, Bus.Bluetooth));
        Assert.IsNull(DualShock4.Model.FormatOf(0x11, 20, Bus.Bluetooth));
        Assert.IsNull(DualShock4.Model.FormatOf(0x05, 63, Bus.Usb));
    }

    /// <summary>Sony's first and second alike, and pads presenting either.</summary>
    [TestMethod]
    public void TheDecodersListFindsBothOfSonysIds()
    {
        Assert.AreSame(DualShock4.Model, Decoders.For(0x054c, 0x05c4));
        Assert.AreSame(DualShock4.SecondModel, Decoders.For(0x054c, 0x09cc));
        CollectionAssert.AreEqual(DualShock4.Model.Formats.ToArray(), DualShock4.SecondModel.Formats.ToArray());
    }

    /// <summary>Only the full Bluetooth report, which Sony's own sends all the time, takes a
    /// silent pad as gone; a pad presenting its ids may send its reduced report only on a
    /// change.</summary>
    [TestMethod]
    public void OnlyTheFullBluetoothReportIsSentAllTheTime()
    {
        Assert.IsTrue(DualShock4.Bluetooth.Continuous);
        Assert.IsFalse(DualShock4.BluetoothReduced.Continuous);
        Assert.IsFalse(DualShock4.Usb.Continuous);
    }

    /// <summary>The reports in shared/fixtures/hid/dualshock4-output.json, byte for byte, which
    /// WebHID's are held to as well.</summary>
    [TestMethod]
    public void WritesTheReportsTheFixtureGives()
    {
        JsonArray reports = OutputFixtures.Read("dualshock4-output.json")["reports"]!.AsArray();
        Assert.HasCount(12, reports);
        foreach (JsonNode? entry in reports)
        {
            Bus bus = OutputFixtures.BusOf(entry!);
            var report = new byte[DualShock4.OutputLength(bus)!.Value];
            DualShock4.WriteOutput(report, bus, OutputFixtures.StateOf(entry!), OutputFixtures.PartsOf(entry!));
            Assert.AreEqual(entry!["report"]!.GetValue<string>(), Convert.ToHexStringLower(report), entry["about"]!.GetValue<string>());
        }
    }

    [TestMethod]
    public void SetsTheMotorsAndTheLightBarButNoPlayerLightsOrTriggerEffects()
    {
        IOutputReport output = DualShock4.Model.Output!;
        Assert.AreEqual(new OutputSets(Light: true, Players: false, Triggers: false, Setup: false), output.Sets);
        Assert.IsNull(output.Feature);
        Assert.AreEqual(32, output.Length(Bus.Usb));
        Assert.AreEqual(78, output.Length(Bus.Bluetooth));
        Assert.IsNull(output.Length(Bus.Unknown));
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(
            () => DualShock4.WriteOutput(new byte[78], Bus.Unknown, new OutputState(), OutputParts.Light));
    }
}
