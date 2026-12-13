using System.Buffers.Binary;
using Engine.Core;
using Engine.Core.Hid;

namespace Engine.Tests;

/// <summary>
/// The Switch 2 Pro Controller's decoder, as web/src/lib/input/hid/switch2pro.test.ts checks
/// WebHID's: its report 0x09 is checked against a genuine pad's capture in
/// shared/fixtures/hid/057e-2069-usb/ (CaptureTests); here, what that capture does not hold: report
/// 0x05, as SDL's SDL_hidapi_switch2.c reads it, the buttons of 0x09's the capture leaves out, as
/// ndeadly's switch2_controller_research gives them, and each report's battery and motion.
/// </summary>
[TestClass]
public sealed class Switch2ProTests
{
    private static readonly ReportFormat Plain = Switch2Pro.Model.FormatOf(Switch2Pro.Plain, 63, Bus.Usb)!;
    private static readonly ReportFormat Chosen = Switch2Pro.Model.FormatOf(Switch2Pro.Chosen, 63, Bus.Usb)!;

    [TestMethod]
    public void IsThePadsOwnReadOverUsb()
    {
        Assert.AreSame(Switch2Pro.Model, Decoders.For(0x057e, 0x2069));
        Assert.AreEqual(Bus.Usb, Switch2Pro.Model.BusOf(new Dictionary<byte, int> { [0x05] = 63 }));
        Assert.IsNull(Switch2Pro.Model.BusOf(new Dictionary<byte, int>()));
        Assert.IsFalse(Switch2Pro.Model.Formats.Any(format => format.Continuous));
    }

    [TestMethod]
    public void DeclaresTheSameControlsInBothItsReports()
    {
        static string Ids(ReportFormat format) =>
            string.Join(' ', format.Buttons.Select(b => b.Id).Concat(format.Axes.Select(a => a.Id)));
        Assert.AreEqual(Ids(Plain), Ids(Chosen));
    }

    [TestMethod]
    public void ReadsHomeCaptureGrGlAndCInReport9AsNdeadlysNotesGiveThem()
    {
        (string Id, byte Bit)[] byte4 = [("guide", 0x01), ("misc1", 0x02), ("right_paddle1", 0x04), ("left_paddle1", 0x08), ("misc2", 0x10)];
        foreach ((string id, byte bit) in byte4)
        {
            Assert.AreEqual(id, string.Join(' ', Read(Plain, Report((4, bit))).Held));
        }
    }

    [TestMethod]
    public void ReadsReport5AsSdlDoesEachButtonByItsBitZlAndZrAsTriggersTheSticks()
    {
        // SDL's HandleSwitchProState, whose data[n] is byte n - 1 here, after the id.
        (string Id, int Byte, byte Bit)[] bits =
        [
            ("west", 4, 0x01),
            ("north", 4, 0x02),
            ("south", 4, 0x04),
            ("east", 4, 0x08),
            ("right_shoulder", 4, 0x40),
            ("back", 5, 0x01),
            ("start", 5, 0x02),
            ("right_stick", 5, 0x04),
            ("left_stick", 5, 0x08),
            ("guide", 5, 0x10),
            ("misc1", 5, 0x20),
            ("misc2", 5, 0x40),
            ("dpad_down", 6, 0x01),
            ("dpad_up", 6, 0x02),
            ("dpad_right", 6, 0x04),
            ("dpad_left", 6, 0x08),
            ("left_shoulder", 6, 0x40),
            ("right_paddle1", 7, 0x01),
            ("left_paddle1", 7, 0x02),
        ];
        foreach ((string id, int at, byte bit) in bits)
        {
            Assert.AreEqual(id, string.Join(' ', Read(Chosen, Report((at, bit))).Held));
        }

        // A Joy-Con's SR and SL, which this pad has none of, light nothing.
        Assert.IsEmpty(Read(Chosen, Report((4, 0x30), (6, 0x30))).Held);

        // ZL and ZR pulled; the left stick at 310 and 3791, the right at 3734 and 377, each two
        // 12-bit values packed in three bytes, x then y.
        (string[] _, Dictionary<string, long> axes) = Read(
            Chosen,
            Report((4, 0x80), (6, 0x80), (10, 0x36), (11, 0xf1), (12, 0xec), (13, 0x96), (14, 0x9e), (15, 0x17)));
        Assert.AreEqual("leftx 310 lefty 3791 rightx 3734 righty 377 left_trigger 1 right_trigger 1", string.Join(' ', axes.Select(a => $"{a.Key} {a.Value}")));
    }

    [TestMethod]
    public void ReadsReport9sBatteryFromItsPowerByteAsNdeadlysNotesGiveIt()
    {
        Assert.AreEqual(new BatteryInfo { Raw = "[1]", Max = 9 }, Plain.Extras!.Battery);
        Assert.IsNull(Plain.Extras.Motion);

        // Its level in bits 2 to 5 and charging in bit 1; not charging, on the cable every pad read
        // here is on, it is full, whether or not bit 0 says a cable powers it, as the pad captured
        // on one read 0x20.
        Assert.AreEqual((8L, BatteryStatus.Full), Battery(0x20));
        Assert.AreEqual((9L, BatteryStatus.Full), Battery(0x25));
        Assert.AreEqual((5L, BatteryStatus.Charging), Battery(0x16));
        Assert.AreEqual((5L, BatteryStatus.Charging), Battery(0x17));

        // A level past 9, which the notes do not give, reads as 9.
        Assert.AreEqual((9L, BatteryStatus.Full), Battery(0x3c));
    }

    [TestMethod]
    public void ReadsReport5sMotionInTheDualSensesAxesAsSdlTurnsIt()
    {
        Assert.AreEqual(new MotionInfo { Raw = "[48]-[59]", GyroRange = 2000, AccelRange = 8 }, Chosen.Extras!.Motion);
        Assert.IsNull(Chosen.Extras.Battery);

        // The accelerometer's x, y and z from 0x30, then the gyroscope's, little-endian signed.
        byte[] data = Report();
        short[] values = [100, -200, 4096, 10, -20, 30];
        for (int i = 0; i < values.Length; i++)
        {
            BinaryPrimitives.WriteInt16LittleEndian(data.AsSpan(0x30 + (2 * i)), values[i]);
        }

        long[] motion = new long[6];
        long level = 0;
        BatteryStatus status = BatteryStatus.Unknown;
        Chosen.Extras.Read(data, [], motion, ref level, ref status);

        // The gyroscope's x, z and −y, then the accelerometer's.
        CollectionAssert.AreEqual(new long[] { 10, 30, 20, 100, 4096, 200 }, motion);
    }

    [TestMethod]
    public void DeclaresEachStickWithThePadsOwnCalibrationUpGrowing()
    {
        AxisRange[] ranges = [new(310, 2000, 3700), new(544, 2194, 3794), new(579, 2224, 3734), new(379, 2079, 3669)];
        string[] sticks = ["leftx", "lefty", "rightx", "righty"];
        foreach (ReportFormat format in Switch2Pro.Model.Calibrate!(ranges).Formats)
        {
            for (int i = 0; i < sticks.Length; i++)
            {
                AxisInfo axis = format.Axes[i];
                Assert.AreEqual(sticks[i], axis.Id);
                Assert.AreEqual(ranges[i], new AxisRange(axis.Min, axis.Center, axis.Max));
                Assert.AreEqual(sticks[i].EndsWith('y'), axis.Inverted);
                Assert.IsNull(axis.Assumed);
                Assert.AreEqual(true, axis.Calibrated);
            }

            // ZL and ZR, a bit each, have no calibration.
            Assert.IsNull(format.Axes[sticks.Length].Calibrated);
        }

        // Uncalibrated, as a Switch Pro Controller's default, its range assumed.
        AxisInfo plain = Plain.Axes[0];
        Assert.AreEqual(SwitchProLink.DefaultRange, new AxisRange(plain.Min, plain.Center, plain.Max, plain.Assumed == true));
        Assert.AreEqual(true, plain.Assumed);
        Assert.IsNull(plain.Calibrated);
    }

    /// <summary>A report's 63 bytes after its id, those given set, the rest 0.</summary>
    private static byte[] Report(params (int At, byte Value)[] set)
    {
        byte[] bytes = new byte[63];
        foreach ((int at, byte value) in set)
        {
            bytes[at] = value;
        }

        return bytes;
    }

    /// <summary>What a format reads of a report: the buttons held, by id, and each axis's raw
    /// value.</summary>
    private static (string[] Held, Dictionary<string, long> Axes) Read(ReportFormat format, byte[] data)
    {
        bool[] held = new bool[format.Buttons.Count];
        long[] axes = new long[format.Axes.Count];
        Assert.IsTrue(format.Read(data, held, axes));
        return (
            [.. format.Buttons.Where((_, i) => held[i]).Select(button => button.Id)],
            format.Axes.Select((axis, i) => (axis.Id, Value: axes[i])).ToDictionary(pair => pair.Id, pair => pair.Value));
    }

    private static (long Level, BatteryStatus Status) Battery(byte power)
    {
        byte[] data = Report((1, power));
        long level = 0;
        BatteryStatus status = BatteryStatus.Unknown;
        Plain.Extras!.Read(data, [], [], ref level, ref status);
        return (level, status);
    }
}
