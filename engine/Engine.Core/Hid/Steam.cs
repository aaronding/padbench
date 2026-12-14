using System.Buffers.Binary;

namespace Engine.Core.Hid;

/// <summary>
/// Valve's Steam Controller of 2026, from SDL's SDL_hidapi_steam_triton.c and its
/// steam/controller_structs.h and controller_constants.h, where SDL calls it Triton (docs/plan.md,
/// The Steam Controller), as web/src/lib/input/hid/steam.ts reads it through WebHID: 28de:1302
/// over USB, 28de:1303 over Bluetooth LE, and 28de:1304 and 28de:1305, the dongles SDL names
/// Proteus and Nereid, through which the Puck carries it, a pad through each of its interfaces 2 to
/// 5. Its controls are in a vendor-defined collection, beside the keyboard and mouse it acts as, so
/// the reader opens that collection by these ids. Built from SDL's reading, as no pad is on hand
/// to capture, and checked against a player's pad, read through its Puck.
///
/// It acts as a mouse and keyboard, and keeps its motion to itself, until a host asks otherwise,
/// which its link does and keeps doing (see <see cref="SteamLink"/>). Then its state comes about
/// every 4 ms in report 0x42, or over Bluetooth 0x45, 45 bytes after the id that padbench reads: a
/// counter at 0; 32 bits of buttons at 1 to 4; the triggers at 5 and 7, each signed 16-bit from 0
/// to 32767; the sticks' x and y at 9 to 16, each signed 16-bit, up growing; the left trackpad's x,
/// y and pressure at 17 to 22 and the right's at 23 to 28; and the motion from 29, a 32-bit clock,
/// then the accelerometer's x, y and z, at 2 g full scale, and the gyroscope's, at 2000 degrees a
/// second, each signed 16-bit, little-endian like every field. The player's Puck declared it at 53
/// bytes, its orientation after the motion, a quaternion's w, x, y and z, each signed 16-bit, as
/// SDL's TritonMTUFull_t lays it out, which padbench leaves to the raw reports. Report 0x47, which
/// SDL also reads, is 45 bytes too, with a 16-bit trackpad clock at 17 that moves the trackpads two
/// bytes on, and a 16-bit motion clock at 31, so its motion sits where 0x42's does. Report 0x43,
/// which came every 3.5 seconds, holds its battery: its charge state at 0, and its level, from 0 to
/// 100, at 1. The Puck declared every input report at 53 bytes, and filled what a report leaves of
/// them with bytes of earlier reports. It also sent report 0x7b every half second and 0x44 now and
/// then, which SDL reads neither of, and declared 0x79, which SDL reads to know whether a pad is on
/// its slot; padbench reads none of them, and each is passed on raw as it comes.
///
/// The buttons, by bit from the first byte's lowest: A, B, X, Y, Quick Access, the right stick's
/// click, Start, R4, R5, R, the d-pad's down, right, left and up, Back, the left stick's click, the
/// Steam button, L4, L5 and L; then a touch of the right stick, of the right trackpad, the right
/// trackpad's click and the right trigger pulled all the way, and the same four on the left; and
/// last a touch of the right grip and of the left. SDL's header calls Start's bit View and Back's
/// Menu, yet SDL reads Back from the bit it calls Menu and Start from the one it calls View, as
/// padbench does: the player, asked to press View and then Menu, set bit 14 and then bit 6, so
/// SDL's reading is right and its header's names are swapped. The touches of the sticks and the
/// grips, which no control of the contract names, and the triggers' full pull, which their travel
/// shows, are left to the Raw tab.
///
/// Its trackpads are declared as two touch surfaces of one contact each, the left's then the
/// right's, each finger's x and y from the top left of 65536 by 65536, as SDL places it: x is the
/// pad's x from its least, and y its y from its most, since the pad's grows upwards. The pad
/// numbers no fingers, so each contact's id is its own, 0 on the left and 1 on the right, and −1
/// while the trackpad's touch bit says no finger is on it. The pressure each trackpad reports
/// beside its place shows in the Raw tab.
///
/// The motion is turned into the DualSense's axes as SDL turns it, as the Switch 2 Pro
/// Controller's is: x is the sensors' x, y their z and z their −y. The player's pad, at rest, read
/// about 16400 in all, 1 g at 2 g full scale, most of it on the sensors' z, up from its face. Its
/// clocks count differently in the two reports (SDL), so padbench leaves them out and times the
/// motion by its reports.
///
/// Every format declares the same controls, the very same lists, so the pad reads a report of
/// another format, its battery's among them, without being declared again (see
/// <see cref="HidPad"/>).
/// </summary>
public static class Steam
{
    /// <summary>Valve's vendor id, and the product ids of the Steam Controller, by how each carries
    /// it.</summary>
    public const ushort Vendor = 0x28de;

    private static readonly (ushort Product, Bus Bus)[] Products =
    [
        (0x1302, Bus.Usb),
        (0x1303, Bus.Bluetooth),
        (0x1304, Bus.Dongle),
        (0x1305, Bus.Dongle),
    ];

    /// <summary>The Puck's interfaces that each carry a pad, as SDL reads them.</summary>
    private static readonly int[] DongleInterfaces = [2, 3, 4, 5];

    /// <summary>Its reports: its state, over USB and through its dongles, over Bluetooth, and with
    /// the trackpads' clock; and its battery.</summary>
    public const byte State = 0x42;
    public const byte StateBluetooth = 0x45;
    public const byte StateTimed = 0x47;
    public const byte Battery = 0x43;

    /// <summary>How much of its state reports and its battery's padbench reads after the id: a
    /// report as long or longer, as the Puck's are, is read by its format.</summary>
    private const int StateLength = 45;
    private const int BatteryLength = 14;

    /// <summary>Where the buttons' 32 bits start, after the id.</summary>
    private const int ButtonsAt = 1;

    /// <summary>The buttons, each by its bit among the 32.</summary>
    private static readonly (string Id, int Bit)[] Buttons =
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

    /// <summary>Its touch sensors, in SDL's order, each by its bit among the buttons' 32.</summary>
    private static readonly (CapSense Sensor, int Bit)[] Sensors =
    [
        (CapSense.LeftStick, 24),
        (CapSense.RightStick, 20),
        (CapSense.LeftGrip, 29),
        (CapSense.RightGrip, 28),
    ];

    /// <summary>The triggers and the sticks, each by the byte its signed 16 bits start
    /// at.</summary>
    private static readonly (string Id, int Byte)[] Triggers = [("left_trigger", 5), ("right_trigger", 7)];

    private static readonly (string Id, int Byte)[] Sticks = [("leftx", 9), ("lefty", 11), ("rightx", 13), ("righty", 15)];

    /// <summary>The most a trigger reads.</summary>
    private const int TriggerMax = 32767;

    /// <summary>Where the trackpads start in reports 0x42 and 0x45, and in 0x47, after its
    /// trackpads' clock: the left's x, y and pressure, then the right's, each 16 bits.</summary>
    private const int Trackpads = 17;
    private const int TrackpadsTimed = 19;
    private const int TrackpadBytes = 6;

    /// <summary>Each trackpad's touch bit among the buttons, in the order the pad's touch declares
    /// them.</summary>
    private static readonly int[] TrackpadTouches = [25, 21];

    /// <summary>How far a finger's x and y run, and where the pad's least x and most y fall on
    /// them.</summary>
    private const int TrackpadSize = 65536;
    private const int TrackpadHalf = 32768;

    /// <summary>Where the motion is read from, the accelerometer's x, y and z, then the
    /// gyroscope's, and where it ends: the same in each state report.</summary>
    private const int MotionAt = 33;
    private const int MotionEnd = 45;

    /// <summary>Where the battery's charge state and level sit in report 0x43, and the most its
    /// level reads.</summary>
    private const int Charge = 0;
    private const int Level = 1;
    private const int LevelMax = 100;

    /// <summary>The buttons' bits in a report, from its first byte.</summary>
    private static readonly int[] ButtonBits = [.. Buttons.Select(button => (ButtonsAt * 8) + button.Bit)];

    /// <summary>The controls every report declares, one list of each for all, so a battery report
    /// reads with the controls a state report declared.</summary>
    private static readonly ButtonInfo[] DeclaredButtons =
        [.. Buttons.Select((button, i) => new ButtonInfo { Id = button.Id, Raw = Generic.FieldName(ButtonBits[i], 1) })];

    private static readonly AxisInfo[] DeclaredAxes =
    [
        .. Sticks.Select(stick => new AxisInfo
        {
            Id = stick.Id,
            Raw = Generic.FieldName(stick.Byte * 8, 16),
            Min = -32768,
            Max = 32767,
            Center = 0,
            Inverted = stick.Id is "lefty" or "righty",
        }),
        .. Triggers.Select(trigger => new AxisInfo
        {
            Id = trigger.Id,
            Raw = Generic.FieldName(trigger.Byte * 8, 16),
            Min = 0,
            Max = TriggerMax,
            Center = 0,
            Inverted = false,
        }),
    ];

    /// <summary>What every report declares beside its controls: the motion, which a state report
    /// carries, and the battery, which report 0x43 does. The trackpads, which a state report
    /// carries too, are declared by <see cref="TouchOf"/>.</summary>
    private static readonly MotionInfo MotionDeclared = new()
    {
        Raw = Generic.FieldName(MotionAt * 8, (MotionEnd - MotionAt) * 8),
        GyroRange = 2000,
        AccelRange = 2,
    };

    private static readonly BatteryInfo BatteryDeclared = new() { Raw = Generic.FieldName(Level * 8, 8), Max = LevelMax };

    /// <summary>Its touch sensors, which every format declares, and only a state report carries:
    /// the bits from the right stick's to the left grip's.</summary>
    private static readonly CapSenseInfo CapSenseDeclared = new()
    {
        Raw = Generic.FieldName((ButtonsAt * 8) + 20, 10),
        Sensors = [.. Sensors.Select(sensor => sensor.Sensor)],
    };

    /// <summary>Its models, one for each of its ids, in the order USB, Bluetooth, then the
    /// dongles.</summary>
    public static IReadOnlyList<PadModel> Models { get; } = [.. Products.Select(product => ModelOf(product.Product, product.Bus))];

    /// <summary>The battery's status from report 0x43's charge state, as SDL names them: 1
    /// discharging, 2 charging, 4 charged; the rest, a reset and a check of the power source, say
    /// nothing padbench shows.</summary>
    public static BatteryStatus ChargeStatus(int state) => state switch
    {
        1 => BatteryStatus.Discharging,
        2 => BatteryStatus.Charging,
        4 => BatteryStatus.Full,
        _ => BatteryStatus.Unknown,
    };

    /// <summary>The model for <paramref name="product"/>, carried on <paramref name="bus"/>.</summary>
    private static PadModel ModelOf(ushort product, Bus bus) => new()
    {
        Vendor = Vendor,
        Product = product,
        Formats =
        [
            StateOf(State, bus, Trackpads),
            StateOf(StateBluetooth, bus, Trackpads),
            StateOf(StateTimed, bus, TrackpadsTimed),
            BatteryOf(bus),
        ],

        // Each product id is one way of carrying it.
        BusOf = _ => bus,
        VendorCollection = true,
        Interfaces = bus == Bus.Dongle ? DongleInterfaces : null,
        Link = (_, outputs) => new SteamLink(outputs),
    };

    /// <summary>The trackpads, as a report whose trackpads start at <paramref name="at"/> declares
    /// them: a surface each, of one contact.</summary>
    private static TouchInfo TouchOf(int at) => new()
    {
        Raw = Generic.FieldName(at * 8, TrackpadTouches.Length * TrackpadBytes * 8),
        Contacts = TrackpadTouches.Length,
        Surfaces = TrackpadTouches.Length,
        Width = TrackpadSize,
        Height = TrackpadSize,
    };

    /// <summary>A state report, <paramref name="id"/>, on <paramref name="bus"/>, whose trackpads
    /// start at <paramref name="trackpads"/>.</summary>
    private static ReportFormat StateOf(byte id, Bus bus, int trackpads) => new(
        id,
        StateLength,
        bus,
        DeclaredButtons,
        DeclaredAxes,
        (data, held, axes) =>
        {
            for (int i = 0; i < ButtonBits.Length; i++)
            {
                held[i] = Generic.ReadBits(data, ButtonBits[i], 1) == 1;
            }

            for (int i = 0; i < Sticks.Length; i++)
            {
                axes[i] = BinaryPrimitives.ReadInt16LittleEndian(data[Sticks[i].Byte..]);
            }

            for (int i = 0; i < Triggers.Length; i++)
            {
                axes[Sticks.Length + i] = BinaryPrimitives.ReadInt16LittleEndian(data[Triggers[i].Byte..]);
            }

            return true;
        })
    {
        Continuous = true,
        Extras = new StateExtras(trackpads),
    };

    /// <summary>Report 0x43 on <paramref name="bus"/>, which holds the battery alone and leaves the
    /// controls, the trackpads and the motion as they were. Until it comes, the battery's status is
    /// unknown (see <see cref="HidPad"/>).</summary>
    private static ReportFormat BatteryOf(Bus bus) => new(
        Battery,
        BatteryLength,
        bus,
        DeclaredButtons,
        DeclaredAxes,
        (_, _, _) => true)
    {
        Extras = new BatteryExtras(),
    };

    /// <summary>A state report's trackpads, motion and touch sensors, its trackpads starting at
    /// <paramref name="trackpads"/>; its battery is report 0x43's to change.</summary>
    private sealed class StateExtras(int trackpads) : IReportExtras
    {
        public TouchInfo? Touch { get; } = TouchOf(trackpads);

        public MotionInfo? Motion => MotionDeclared;

        public BatteryInfo? Battery => BatteryDeclared;

        public CapSenseInfo? CapSense => CapSenseDeclared;

        public void ReadCapSense(ReadOnlySpan<byte> data, ref int touched)
        {
            touched = 0;
            for (int i = 0; i < Sensors.Length; i++)
            {
                touched |= (int)Generic.ReadBits(data, (ButtonsAt * 8) + Sensors[i].Bit, 1) << i;
            }
        }

        public void Read(ReadOnlySpan<byte> data, Span<long> touch, Span<long> motion, ref long level, ref BatteryStatus status)
        {
            for (int k = 0; k < TrackpadTouches.Length; k++)
            {
                int from = trackpads + (k * TrackpadBytes);
                touch[3 * k] = Generic.ReadBits(data, (ButtonsAt * 8) + TrackpadTouches[k], 1) == 1 ? k : -1;
                touch[(3 * k) + 1] = TrackpadHalf + BinaryPrimitives.ReadInt16LittleEndian(data[from..]);
                touch[(3 * k) + 2] = TrackpadHalf - 1 - BinaryPrimitives.ReadInt16LittleEndian(data[(from + 2)..]);
            }

            // In the DualSense's axes: the gyroscope's x, z and −y, then the accelerometer's.
            motion[0] = Word(data, 3);
            motion[1] = Word(data, 5);
            motion[2] = -Word(data, 4);
            motion[3] = Word(data, 0);
            motion[4] = Word(data, 2);
            motion[5] = -Word(data, 1);
        }

        /// <summary>The accelerometer's x, y and z, then the gyroscope's, by
        /// <paramref name="n"/>.</summary>
        private static long Word(ReadOnlySpan<byte> data, int n) => BinaryPrimitives.ReadInt16LittleEndian(data[(MotionAt + (2 * n))..]);
    }

    /// <summary>Report 0x43's battery, the trackpads, motion and touch sensors left as the state
    /// reports left them.</summary>
    private sealed class BatteryExtras : IReportExtras
    {
        public TouchInfo? Touch { get; } = TouchOf(Trackpads);

        public MotionInfo? Motion => MotionDeclared;

        public BatteryInfo? Battery => BatteryDeclared;

        public CapSenseInfo? CapSense => CapSenseDeclared;

        public void Read(ReadOnlySpan<byte> data, Span<long> touch, Span<long> motion, ref long level, ref BatteryStatus status)
        {
            level = Math.Min(data[Level], (byte)LevelMax);
            status = ChargeStatus(data[Charge]);
        }
    }
}
