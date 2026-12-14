using System.Buffers.Binary;
using System.Runtime.Versioning;
using Engine.Core;
using Engine.Core.Hid;
using Engine.Windows;

namespace Engine.Tests;

/// <summary>
/// The Steam Controller's decoder against reports built from SDL's reading of the pad, its
/// SDL_hidapi_steam_triton.c and steam/controller_structs.h (docs/plan.md, The Steam Controller),
/// and from what a player's pad showed of it, since no pad is on hand to capture, as
/// web/src/lib/input/hid/steam.test.ts checks WebHID's; and which of its collections the Windows
/// reader opens.
/// </summary>
[TestClass]
public sealed class SteamTests
{
    /// <summary>The trackpads' touch bits, the left's and the right's.</summary>
    internal const uint LeftTouch = 1u << 25;
    internal const uint RightTouch = 1u << 21;

    /// <summary>The touches of its sticks, trackpads and grips, and the triggers' full pull, by
    /// their bits among the buttons.</summary>
    private static readonly int[] TouchBits = [20, 21, 23, 24, 25, 27, 28, 29];

    private static readonly PadModel Usb = Steam.Models[0];
    private static readonly PadModel Bluetooth = Steam.Models[1];
    private static readonly PadModel Proteus = Steam.Models[2];
    private static readonly PadModel Nereid = Steam.Models[3];

    /// <summary>
    /// A state report, 45 bytes after its id, as SDL's TritonMTUNoQuat_t lays it out, or with
    /// <paramref name="timed"/>, as its TritonMTUFull_t does report 0x47: a trackpad clock before
    /// the trackpads, and a 16-bit motion clock, so the motion stays where it was. The trackpads,
    /// <paramref name="pads"/>, are each one's x, y and pressure, the left's then the right's.
    /// </summary>
    internal static byte[] StateReport(
        uint buttons = 0,
        short[]? triggers = null,
        short[]? sticks = null,
        short[]? pads = null,
        short[]? accel = null,
        short[]? gyro = null,
        bool timed = false)
    {
        byte[] data = new byte[45];
        data[0] = 7;
        BinaryPrimitives.WriteUInt32LittleEndian(data.AsSpan(1), buttons);
        Write(data, 5, triggers);
        Write(data, 9, sticks);
        if (timed)
        {
            BinaryPrimitives.WriteUInt16LittleEndian(data.AsSpan(17), 4321);
        }

        Write(data, timed ? 19 : 17, pads);
        if (timed)
        {
            BinaryPrimitives.WriteUInt16LittleEndian(data.AsSpan(31), 1234);
        }
        else
        {
            BinaryPrimitives.WriteUInt32LittleEndian(data.AsSpan(29), 123_456);
        }

        Write(data, 33, accel);
        Write(data, 39, gyro);
        return data;
    }

    /// <summary>Report 0x43, as SDL's TritonBatteryStatus_t lays it out.</summary>
    internal static byte[] BatteryReport(byte charge, byte level)
    {
        byte[] data = new byte[14];
        data[0] = charge;
        data[1] = level;
        BinaryPrimitives.WriteUInt16LittleEndian(data.AsSpan(2), 3900);
        return data;
    }

    [TestMethod]
    public void IsValvesAtEachOfItsIdsEachCarryingItOneWay()
    {
        Assert.AreEqual(
            "28de:1302 Usb, 28de:1303 Bluetooth, 28de:1304 Dongle, 28de:1305 Dongle",
            string.Join(", ", new[] { Usb, Bluetooth, Proteus, Nereid }.Select(m => $"{m.Vendor:x4}:{m.Product:x4} {m.BusOf(new Dictionary<byte, int>())}")));
        foreach (PadModel model in Steam.Models)
        {
            Assert.AreSame(model, Decoders.For(model.Vendor, model.Product));
            Assert.IsTrue(model.VendorCollection);
        }

        // The first Steam Controller, which padbench does not read.
        Assert.IsNull(Decoders.For(Steam.Vendor, 0x1102));
    }

    [TestMethod]
    [SupportedOSPlatform("windows")]
    [OSCondition(OperatingSystems.Windows)]
    public void IsOpenedByItsVendorCollectionAndThroughItsPuckOnlyOnInterfaces2To5()
    {
        const string UsbPath = @"\\?\hid#vid_28de&pid_1302&mi_02#8&1a2b3c4d&0&0000#{4d1e55b2-f16f-11cf-88cb-001111000030}";
        const string BlePath = @"\\?\hid#{00001812-0000-1000-8000-00805f9b34fb}_dev_vid&0228de_pid&1303_rev&0001_0123456789ab#9&2b3c4d5e&0&0000#{4d1e55b2-f16f-11cf-88cb-001111000030}";
        static string Puck(ushort product, int number) =>
            $@"\\?\HID#VID_28DE&PID_{product:X4}&MI_{number:X2}&Col01#8&3c4d5e6f&0&0000#{{4d1e55b2-f16f-11cf-88cb-001111000030}}";

        // Its vendor-defined collection, by its ids, and not the keyboard and mouse it acts as, nor
        // a gamepad's collection, had it one.
        Assert.IsTrue(HidBackend.ReadsThrough(UsbPath, Steam.Vendor, 0x1302, 0xff00, 0x01));
        Assert.IsTrue(HidBackend.ReadsThrough(BlePath, Steam.Vendor, 0x1303, 0xff00, 0x01));
        Assert.IsFalse(HidBackend.ReadsThrough(UsbPath, Steam.Vendor, 0x1302, 0x01, 0x06));
        Assert.IsFalse(HidBackend.ReadsThrough(UsbPath, Steam.Vendor, 0x1302, 0x01, 0x02));
        Assert.IsFalse(HidBackend.ReadsThrough(UsbPath, Steam.Vendor, 0x1302, 0x01, 0x05));

        // Through either dongle, each of interfaces 2 to 5, as SDL reads them, and none other.
        foreach (ushort product in new ushort[] { 0x1304, 0x1305 })
        {
            Assert.AreEqual(
                "False False True True True True False",
                string.Join(' ', Enumerable.Range(0, 7).Select(n => HidBackend.ReadsThrough(Puck(product, n), Steam.Vendor, product, 0xff00, 0x01))));
        }

        // A vendor's collection of a pad read by its descriptor is not, and its gamepad is.
        Assert.IsFalse(HidBackend.ReadsThrough(UsbPath, 0x0f0d, 0x00c1, 0xff00, 0x01));
        Assert.IsTrue(HidBackend.ReadsThrough(UsbPath, 0x0f0d, 0x00c1, 0x01, 0x05));
    }

    [TestMethod]
    [SupportedOSPlatform("windows")]
    [OSCondition(OperatingSystems.Windows)]
    public void ReadsTheInterfaceAPathNamesInEitherCase()
    {
        Assert.AreEqual(2, HidBackend.InterfaceOf(@"\\?\hid#vid_28de&pid_1304&mi_02#8&0&0000#{x}"));
        Assert.AreEqual(5, HidBackend.InterfaceOf(@"\\?\HID#VID_28DE&PID_1305&MI_05&Col02#8&0&0001#{x}"));
        Assert.AreEqual(10, HidBackend.InterfaceOf(@"\\?\hid#vid_28de&pid_1304&mi_0a#8&0&0000#{x}"));
        Assert.IsNull(HidBackend.InterfaceOf(@"\\?\hid#vid_28de&pid_1302#8&0&0000#{x}"));
        Assert.IsNull(HidBackend.InterfaceOf(@"\\?\hid#vid_28de&pid_1302&mi_"));
    }

    [TestMethod]
    public void ReadsEachButtonByItsBitAsSdlDoes()
    {
        (string Id, int Bit)[] bits =
        [
            ("south", 0),
            ("east", 1),
            ("west", 2),
            ("north", 3),
            ("misc1", 4),
            ("right_stick", 5),
            ("start", 6),
            ("right_paddle1", 7),
            ("right_paddle2", 8),
            ("right_shoulder", 9),
            ("dpad_down", 10),
            ("dpad_right", 11),
            ("dpad_left", 12),
            ("dpad_up", 13),
            ("back", 14),
            ("left_stick", 15),
            ("guide", 16),
            ("left_paddle1", 17),
            ("left_paddle2", 18),
            ("left_shoulder", 19),
            ("misc2", 22),
            ("touchpad", 26),
        ];
        foreach ((string id, int bit) in bits)
        {
            Assert.AreEqual(id, Read(State(), StateReport(buttons: 1u << bit)).Held);
        }
    }

    [TestMethod]
    public void ReadsNoButtonFromTheTouchesOfItsSticksTrackpadsAndGripsNorTheTriggersFullPull()
    {
        uint touches = TouchBits.Aggregate(0u, (all, bit) => all | (1u << bit));
        Assert.AreEqual(string.Empty, Read(State(), StateReport(buttons: touches)).Held);
    }

    [TestMethod]
    public void ReadsTheSticksUpGrowingAndTheTriggersFrom0To32767()
    {
        (_, string axes) = Read(State(), StateReport(triggers: [32767, 1200], sticks: [-32768, 32767, 1500, -900]));
        Assert.AreEqual("leftx -32768, lefty 32767, rightx 1500, righty -900, left_trigger 32767, right_trigger 1200", axes);
        Dictionary<string, AxisInfo> declared = State().Axes.ToDictionary(axis => axis.Id);
        Assert.AreEqual(new AxisInfo { Id = "lefty", Raw = "[11]-[12]", Min = -32768, Max = 32767, Center = 0, Inverted = true }, declared["lefty"]);
        Assert.IsFalse(declared["leftx"].Inverted);
        Assert.AreEqual(new AxisInfo { Id = "left_trigger", Raw = "[5]-[6]", Min = 0, Max = 32767, Center = 0, Inverted = false }, declared["left_trigger"]);
    }

    [TestMethod]
    public void ReadsTheMotionInTheDualSensesAxesAsSdlTurnsIt()
    {
        ReportFormat format = State();
        Assert.AreEqual(new MotionInfo { Raw = "[33]-[44]", GyroRange = 2000, AccelRange = 2 }, format.Extras!.Motion);
        byte[] data = StateReport(accel: [100, -200, 16384], gyro: [10, 20, -30]);
        Assert.AreEqual("10,-30,-20,100,16384,200", string.Join(",", Extras(format, data).Motion));
    }

    [TestMethod]
    public void ReadsEachTrackpadAsATouchSurfaceOfItsOwnFromTheTopLeftAsSdlPlacesIt()
    {
        ReportFormat format = State();
        Assert.AreEqual(new TouchInfo { Raw = "[17]-[28]", Contacts = 2, Surfaces = 2, Width = 65536, Height = 65536 }, format.Extras!.Touch);

        // A finger on each: the left's at the pad's least x and most y, its top left; the right's in
        // the middle, a little right and down. Each contact's id is its own, and the pressure is left
        // to the Raw tab.
        byte[] both = StateReport(buttons: LeftTouch | RightTouch, pads: [-32768, 32767, 900, 100, -200, 30000]);
        Assert.AreEqual("0,0,0,1,32868,32967", string.Join(",", Extras(format, both).Touch));

        // The right one lifted: its contact says so, with its place as the pad still sends it.
        byte[] left = StateReport(buttons: LeftTouch, pads: [32767, -32768, 0, 100, -200, 0]);
        Assert.AreEqual("0,65535,65535,-1,32868,32967", string.Join(",", Extras(format, left).Touch));

        // A trackpad clicked is pressed only as its button, not touched unless its bit says so.
        byte[] clicked = StateReport(buttons: 1u << 26);
        Assert.AreEqual("-1,32768,32767,-1,32768,32767", string.Join(",", Extras(format, clicked).Touch));
    }

    [TestMethod]
    public void ReadsItsTouchSensorsTheSticksTopsAndTheGripsByTheirBitsAsSdlsCapsenseDoes()
    {
        IReportExtras extras = State().Extras!;
        Assert.AreEqual("[3].4-[4].5", extras.CapSense!.Raw);
        Assert.AreEqual("LeftStick RightStick LeftGrip RightGrip", string.Join(' ', extras.CapSense.Sensors));

        // Each sensor alone, by its bit, then all four, with the trackpads' touches and the
        // triggers' full pull, which are none of them.
        foreach ((int bit, int touched) in new[] { (24, 0b0001), (20, 0b0010), (29, 0b0100), (28, 0b1000) })
        {
            Assert.AreEqual(touched, Touched(extras, StateReport(buttons: 1u << bit)));
        }

        Assert.AreEqual(0b1111, Touched(extras, StateReport(buttons: (1u << 20) | (1u << 24) | (1u << 28) | (1u << 29))));
        Assert.AreEqual(0, Touched(extras, StateReport(buttons: (1u << 21) | (1u << 23) | (1u << 25) | (1u << 27))));

        // The battery's report declares them too, and reads none, so they stay as they were.
        IReportExtras battery = Usb.FormatOf(Steam.Battery, 14, Bus.Usb)!.Extras!;
        Assert.AreSame(extras.CapSense, battery.CapSense);
        int kept = 0b0101;
        battery.ReadCapSense(BatteryReport(1, 64), ref kept);
        Assert.AreEqual(0b0101, kept);
    }

    [TestMethod]
    public void ReadsItsControlsTrackpadsAndMotionInTheSamePlacesInReports42And45AndIn47PastItsClock()
    {
        byte[] Report(bool timed) => StateReport(buttons: 1 | LeftTouch, sticks: [5, 6, 7, 8], pads: [10, 20, 30, 40, 50, 60], gyro: [1, 2, 3], timed: timed);
        byte[] data = Report(timed: false);
        foreach ((byte id, byte[] report) in new[] { (Steam.StateBluetooth, data), (Steam.StateTimed, Report(timed: true)) })
        {
            ReportFormat other = Usb.FormatOf(id, 45, Bus.Usb)!;
            AssertSameControls(State(), other);
            Assert.AreEqual(Read(State(), data), Read(other, report));
            Assert.AreEqual(Show(Extras(State(), data)), Show(Extras(other, report)));
        }

        Assert.AreEqual("[19]-[30]", Usb.FormatOf(Steam.StateTimed, 45, Bus.Usb)!.Extras!.Touch!.Raw);
    }

    [TestMethod]
    public void ReadsItsBatteryFromReport43WithTheControlsAndTrackpadsLeftAsTheyWere()
    {
        ReportFormat format = Usb.FormatOf(Steam.Battery, 14, Bus.Usb)!;
        AssertSameControls(State(), format);
        Assert.AreEqual(State().Extras!.Touch, format.Extras!.Touch);
        Assert.AreEqual("0,100,200,-1,0,0", string.Join(",", Extras(format, BatteryReport(1, 64), touch: [0, 100, 200, -1, 0, 0]).Touch));
        Assert.AreEqual(new BatteryInfo { Raw = "[1]", Max = 100 }, format.Extras.Battery);
        Assert.AreEqual((64L, BatteryStatus.Discharging), Battery(format, BatteryReport(1, 64)));
        Assert.AreEqual((30L, BatteryStatus.Charging), Battery(format, BatteryReport(2, 30)));
        Assert.AreEqual((100L, BatteryStatus.Full), Battery(format, BatteryReport(4, 100)));
        Assert.AreEqual((50L, BatteryStatus.Unknown), Battery(format, BatteryReport(3, 50)));

        // Its controls, which it carries none of, are left as they were.
        bool[] held = [.. Enumerable.Repeat(true, format.Buttons.Count)];
        long[] axes = [.. Enumerable.Repeat(7L, format.Axes.Count)];
        Assert.IsTrue(format.Read(BatteryReport(1, 64), held, axes));
        Assert.IsTrue(held.All(b => b));
        Assert.IsTrue(axes.All(a => a == 7));
    }

    [TestMethod]
    public void NamesTheChargeStatesSdlNamesAndNoOther()
    {
        Assert.AreEqual(
            "Unknown Discharging Charging Unknown Full Unknown",
            string.Join(' ', Enumerable.Range(0, 6).Select(Steam.ChargeStatus)));
    }

    [TestMethod]
    public void LeavesItsBatteryToReport43WhichItsStateReportsNeverChange()
    {
        long[] touch = [-1, 0, 0, -1, 0, 0];
        long[] motion = new long[6];
        long level = 0;
        BatteryStatus status = BatteryStatus.Unknown;
        State().Extras!.Read(StateReport(), touch, motion, ref level, ref status);
        Assert.AreEqual((0L, BatteryStatus.Unknown), (level, status));
        Usb.FormatOf(Steam.Battery, 14, Bus.Usb)!.Extras!.Read(BatteryReport(1, 64), touch, motion, ref level, ref status);
        State().Extras!.Read(StateReport(), touch, motion, ref level, ref status);
        Assert.AreEqual((64L, BatteryStatus.Discharging), (level, status));
    }

    [TestMethod]
    public void DeclaresEachFormatOnItsOwnBusAndTheReportsADonglePassesOn()
    {
        Assert.AreEqual(Bus.Bluetooth, Bluetooth.FormatOf(Steam.StateBluetooth, 45, Bus.Bluetooth)?.Bus);
        Assert.AreEqual(Bus.Dongle, Proteus.FormatOf(Steam.State, 64, Bus.Dongle)?.Bus);
        Assert.IsNull(Usb.FormatOf(Steam.State, 45, Bus.Bluetooth));

        // Its state reports come all the time; its battery's do not.
        Assert.AreEqual(
            "42 True, 45 True, 47 True, 43 False",
            string.Join(", ", Usb.Formats.Select(f => $"{f.Id:x2} {f.Continuous}")));
    }

    [TestMethod]
    public void ReadsTheReportsItsPuckPassesOnAtThe53BytesItDeclaresThemAtAsAPlayersPadShowed()
    {
        // The state carries its orientation after its motion, as SDL's TritonMTUFull_t lays it out,
        // and the battery's report bytes of earlier reports after its own: both are passed over.
        byte[] shortState = StateReport(buttons: 1 | LeftTouch, sticks: [5, 6, 7, 8], pads: [10, 20, 30, 40, 50, 60], accel: [1, 2, 16384], gyro: [3, 4, 5]);
        byte[] longState = new byte[53];
        shortState.CopyTo(longState, 0);
        Write(longState, 45, [32767, 0, 0, 0]);
        ReportFormat format = Proteus.FormatOf(Steam.State, 53, Bus.Dongle)!;
        Assert.AreEqual(Read(State(), shortState), Read(format, longState));
        Assert.AreEqual(Show(Extras(State(), shortState)), Show(Extras(format, longState)));
        byte[] battery = [.. Enumerable.Repeat((byte)0xa5, 53)];
        BatteryReport(1, 94).CopyTo(battery, 0);
        Assert.AreEqual((94L, BatteryStatus.Discharging), Battery(Proteus.FormatOf(Steam.Battery, 53, Bus.Dongle)!, battery));

        // Reports 0x44 and 0x7b, which it also sends and SDL reads neither of, are read by no format.
        Assert.IsNull(Proteus.FormatOf(0x44, 53, Bus.Dongle));
        Assert.IsNull(Proteus.FormatOf(0x7b, 53, Bus.Dongle));
    }

    [TestMethod]
    public void KeepsItsMouseAndKeyboardOffThroughItsLinkOnEveryBus()
    {
        foreach (PadModel model in Steam.Models)
        {
            IPadLink link = model.Link!(Bus.Usb, new Dictionary<byte, int> { [0x80] = 9 });
            Assert.IsTrue(link.Done);
            LinkWrite write = link.Advance(0).Write!;
            Assert.AreEqual(((byte)0x01, true), (write.Id, write.Feature));
            Assert.IsTrue(link.Can(LinkWrites.Motors));
        }
    }

    private static ReportFormat State(byte id = Steam.State) => Usb.FormatOf(id, 45, Bus.Usb)!;

    /// <summary>Each value from <paramref name="at"/> on, little-endian signed 16-bit.</summary>
    private static void Write(byte[] data, int at, short[]? values)
    {
        for (int i = 0; i < (values?.Length ?? 0); i++)
        {
            BinaryPrimitives.WriteInt16LittleEndian(data.AsSpan(at + (2 * i)), values![i]);
        }
    }

    /// <summary>What a format reads from a report: the buttons held, by id, and each axis's raw
    /// value.</summary>
    private static (string Held, string Axes) Read(ReportFormat format, byte[] data)
    {
        bool[] held = new bool[format.Buttons.Count];
        long[] axes = [.. format.Axes.Select(axis => axis.Center)];
        Assert.IsTrue(format.Read(data, held, axes));
        return (
            string.Join(' ', format.Buttons.Where((_, i) => held[i]).Select(b => b.Id)),
            string.Join(", ", format.Axes.Select((a, i) => $"{a.Id} {axes[i]}")));
    }

    /// <summary>What a format reads beside its controls, into arrays as the pad keeps them: the
    /// touch from no finger down and the battery from unknown, as the pad starts them.</summary>
    private static (long[] Touch, long[] Motion, long Level, BatteryStatus Status) Extras(ReportFormat format, byte[] data, long[]? touch = null)
    {
        touch ??= [-1, 0, 0, -1, 0, 0];
        long[] motion = new long[6];
        long level = 0;
        BatteryStatus status = BatteryStatus.Unknown;
        format.Extras!.Read(data, touch, motion, ref level, ref status);
        return (touch, motion, level, status);
    }

    private static (long Level, BatteryStatus Status) Battery(ReportFormat format, byte[] data)
    {
        (_, _, long level, BatteryStatus status) = Extras(format, data);
        return (level, status);
    }

    private static string Show((long[] Touch, long[] Motion, long Level, BatteryStatus Status) extras) =>
        $"{string.Join(",", extras.Touch)} {string.Join(",", extras.Motion)} {extras.Level} {extras.Status}";

    /// <summary>The touch sensors a format reads as touched in a report.</summary>
    private static int Touched(IReportExtras extras, byte[] data)
    {
        int touched = -1;
        extras.ReadCapSense(data, ref touched);
        return touched;
    }

    /// <summary>Two formats that declare the very same controls, so the pad reads either without
    /// being declared again.</summary>
    private static void AssertSameControls(ReportFormat format, ReportFormat other)
    {
        Assert.AreSame(format.Buttons, other.Buttons);
        Assert.AreSame(format.Axes, other.Axes);
    }
}
