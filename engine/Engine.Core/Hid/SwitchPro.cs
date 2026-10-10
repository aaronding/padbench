using System.Buffers.Binary;

namespace Engine.Core.Hid;

/// <summary>
/// The Switch Pro Controller, from Linux's hid-nintendo driver, SDL's Switch driver, Chromium's
/// nintendo_controller.cc and dekuNukem's Nintendo_Switch_Reverse_Engineering notes, as
/// web/src/lib/input/hid/switchpro.ts reads it through WebHID: Nintendo's 057e:2009, which copies
/// present too, such as GameSir's G7 Pro 8K in its Switch mode and GP2040-CE in its Switch Pro mode.
///
/// It sends its full report, 0x30, only once a host has shaken hands with it (see
/// <see cref="SwitchProLink"/>, which also writes to it after): over USB nothing at all until then,
/// and over Bluetooth a simple report, 0x3F. Only the Bluetooth descriptor declares 0x3F, which gives the bus. Windows
/// pads every report to the length of the longest its descriptor declares, so a report is read at
/// its own length.
///
/// The full report: a timer at 0; the battery and the connection at 1; three button bytes, 2
/// holding Y X B A, SR SL and R ZR, 3 holding − +, the right and left stick clicks, Home, Capture
/// and the charging grip's bit, and 4 holding the d-pad's down, up, right and left, SR SL and L ZL;
/// the left stick at 5 to 7 and the right at 8 to 10, each two 12-bit values, x then y, up growing;
/// a byte for the rumble at 11; and three motion samples, 12 bytes each from 12, each the
/// accelerometer's x, y and z, then the gyroscope's, little-endian signed 16-bit. ZL and ZR are
/// buttons, declared as triggers of one bit. A stick is declared with the pad's own calibration,
/// which the link's handshake reads, up running the other way from SDL's. The latest motion sample, the
/// third as Linux and dekuNukem's notes order them, is the report's motion row, in the
/// DualSense's axes as SDL turns it, at full scales of 8 g and 2294 degrees a second. The
/// battery's high nibble holds its level from 0 to 4 and whether it is charging, and its low bit
/// whether a cable powers the pad, read as Linux reads them.
///
/// The simple report: B A Y X L R ZL ZR at 0; − +, the left and right stick clicks, Home and
/// Capture at 1; a hat at 2; then the left stick's x and y and the right's, each little-endian
/// unsigned 16-bit, centred at 0x8000 and growing downward.
/// </summary>
public static class SwitchPro
{
    public const ushort Vendor = 0x057e;
    public const ushort Product = 0x2009;

    /// <summary>The bytes of the full report read, after its id.</summary>
    private const int FullLength = 48;
    private const int SimpleLength = 11;

    /// <summary>The full report's buttons: id, byte, bit.</summary>
    private static readonly (string Id, int Byte, int Bit)[] FullButtons =
    [
        ("west", 2, 0),
        ("north", 2, 1),
        ("south", 2, 2),
        ("east", 2, 3),
        ("right_shoulder", 2, 6),
        ("back", 3, 0),
        ("start", 3, 1),
        ("right_stick", 3, 2),
        ("left_stick", 3, 3),
        ("guide", 3, 4),
        ("misc1", 3, 5),
        ("dpad_down", 4, 0),
        ("dpad_up", 4, 1),
        ("dpad_right", 4, 2),
        ("dpad_left", 4, 3),
        ("left_shoulder", 4, 6),
    ];

    /// <summary>Where the full report's sticks start, by bit, and its ZL and ZR.</summary>
    private static readonly (string Id, int Bit)[] Sticks = [("leftx", 40), ("lefty", 52), ("rightx", 64), ("righty", 76)];
    private static readonly (string Id, int Bit)[] FullTriggers = [("left_trigger", 39), ("right_trigger", 23)];

    /// <summary>The simple report's buttons and hat, from its first byte, its sticks by byte and its
    /// ZL and ZR by bit.</summary>
    private static readonly Layout Simple = new()
    {
        Bits =
        [
            ("south", 0, 0),
            ("east", 0, 1),
            ("west", 0, 2),
            ("north", 0, 3),
            ("left_shoulder", 0, 4),
            ("right_shoulder", 0, 5),
            ("back", 1, 0),
            ("start", 1, 1),
            ("left_stick", 1, 2),
            ("right_stick", 1, 3),
            ("guide", 1, 4),
            ("misc1", 1, 5),
        ],
        Hat = 2,
        Bytes = [],
    };

    private static readonly (string Id, int Byte)[] SimpleSticks = [("leftx", 3), ("lefty", 5), ("rightx", 7), ("righty", 9)];
    private static readonly (string Id, int Bit)[] SimpleTriggers = [("left_trigger", 6), ("right_trigger", 7)];

    /// <summary>The simple report's buttons and hat, read as a layout's.</summary>
    private static readonly ReportFormat SimpleButtons = new(0x3f, SimpleLength, Bus.Bluetooth, Simple, 0);

    private static readonly ReportFormat SimpleFormat = new(
        0x3f,
        SimpleLength,
        Bus.Bluetooth,
        SimpleButtons.Buttons,
        [
            .. SimpleSticks.Select(stick => new AxisInfo
            {
                Id = stick.Id,
                Raw = $"[{stick.Byte}]-[{stick.Byte + 1}]",
                Min = 0,
                Max = 0xffff,
                Center = 0x8000,
                Inverted = false,
            }),
            .. SimpleTriggers.Select(trigger => TriggerAxis(trigger.Id, trigger.Bit)),
        ],
        ReadSimple);

    public static PadModel Model { get; } = ModelOf(
        [SwitchProLink.DefaultRange, SwitchProLink.DefaultRange, SwitchProLink.DefaultRange, SwitchProLink.DefaultRange]);

    /// <summary>The model with its sticks declared by <paramref name="sticks"/>, each axis's range
    /// in the order leftx, lefty, rightx, righty.</summary>
    private static PadModel ModelOf(IReadOnlyList<AxisRange> sticks) => new()
    {
        Vendor = Vendor,
        Product = Product,
        Formats = [FullFormat(Bus.Usb, sticks), FullFormat(Bus.Bluetooth, sticks), SimpleFormat],

        // Only the Bluetooth descriptor declares the simple report; anything else is taken as USB.
        BusOf = declared => declared.ContainsKey(0x3f) ? Bus.Bluetooth : declared.Count > 0 ? Bus.Usb : null,

        // Each output report at the length its descriptor declares: 63 bytes over USB and 48 over
        // Bluetooth, as Chrome writes them where a copy's descriptor declares none.
        Link = (bus, outputs) => new SwitchProLink(bus, outputs),
        Calibrate = ModelOf,
        PlayerLights = new PlayerLightsInfo { Count = 4 },
    };

    private static AxisInfo TriggerAxis(string id, int bit) => new()
    {
        Id = id,
        Raw = $"[{bit >> 3}].{bit & 7}",
        Min = 0,
        Max = 1,
        Center = 0,
        Inverted = false,
    };

    /// <summary>A field of <paramref name="size"/> bits from bit <paramref name="at"/>, as HID packs
    /// them: from the least significant bit of each byte, and from the least significant
    /// byte.</summary>
    private static long ReadBits(ReadOnlySpan<byte> data, int at, int size)
    {
        long value = 0;
        for (int i = 0; i < size; i++)
        {
            int bit = at + i;
            value |= (long)((data[bit >> 3] >> (bit & 7)) & 1) << i;
        }

        return value;
    }

    /// <summary>A field's raw name, as the raw report view numbers bytes, for a 12-bit
    /// stick.</summary>
    private static string FieldName(int at, int size)
    {
        int last = at + size - 1;
        return (at & 7) == 0 && (last & 7) == 7
            ? $"[{at >> 3}]-[{last >> 3}]"
            : $"[{at >> 3}].{at & 7}-[{last >> 3}].{last & 7}";
    }

    /// <summary>The full report on <paramref name="bus"/>, its sticks' ranges from
    /// <paramref name="sticks"/>. A copy may send it only on a change, as GP2040-CE does, so it is
    /// not <see cref="ReportFormat.Continuous"/>: one that goes silent is kept rather than taken
    /// as gone.</summary>
    private static ReportFormat FullFormat(Bus bus, IReadOnlyList<AxisRange> sticks) => new(
        0x30,
        FullLength,
        bus,
        [.. FullButtons.Select(button => new ButtonInfo { Id = button.Id, Raw = $"[{button.Byte}].{button.Bit}" })],
        [
            .. Sticks.Select((stick, i) => new AxisInfo
            {
                Id = stick.Id,
                Raw = FieldName(stick.Bit, 12),
                Min = sticks[i].Min,
                Max = sticks[i].Max,
                Center = sticks[i].Center,
                Inverted = stick.Id is "lefty" or "righty",
                Assumed = sticks[i].Assumed ? true : null,
                Calibrated = sticks[i].Assumed ? null : true,
            }),
            .. FullTriggers.Select(trigger => TriggerAxis(trigger.Id, trigger.Bit)),
        ],
        ReadFull)
    {
        Extras = new Extras(),
    };

    private static bool ReadFull(ReadOnlySpan<byte> data, Span<bool> buttons, Span<long> axes)
    {
        for (int i = 0; i < FullButtons.Length; i++)
        {
            buttons[i] = ((data[FullButtons[i].Byte] >> FullButtons[i].Bit) & 1) == 1;
        }

        for (int i = 0; i < Sticks.Length; i++)
        {
            axes[i] = ReadBits(data, Sticks[i].Bit, 12);
        }

        for (int i = 0; i < FullTriggers.Length; i++)
        {
            axes[Sticks.Length + i] = ReadBits(data, FullTriggers[i].Bit, 1);
        }

        return true;
    }

    private static bool ReadSimple(ReadOnlySpan<byte> data, Span<bool> buttons, Span<long> axes)
    {
        // The buttons and the hat, as a layout reads them; it has no axes of its own.
        SimpleButtons.Read(data, buttons, []);
        for (int i = 0; i < SimpleSticks.Length; i++)
        {
            axes[i] = BinaryPrimitives.ReadUInt16LittleEndian(data[SimpleSticks[i].Byte..]);
        }

        for (int i = 0; i < SimpleTriggers.Length; i++)
        {
            axes[SimpleSticks.Length + i] = (data[0] >> SimpleTriggers[i].Bit) & 1;
        }

        return true;
    }

    /// <summary>The full report's motion sensors and battery, as switchpro.ts reads them: the
    /// latest motion sample, at 36, turned into the DualSense's axes as SDL turns it, its x the
    /// sensors' −y, its y their z, its z their −x; and the battery's byte, at 1.</summary>
    private sealed class Extras : IReportExtras
    {
        private const int LatestSample = 36;
        private const int BatteryAt = 1;

        public TouchInfo? Touch => null;

        public MotionInfo? Motion { get; } = new() { Raw = "[12]-[47]", GyroRange = 2294, AccelRange = 8 };

        public BatteryInfo? Battery { get; } = new() { Raw = $"[{BatteryAt}]", Max = 4 };

        public void Read(ReadOnlySpan<byte> data, Span<long> touch, Span<long> motion, out long level, out BatteryStatus status)
        {
            ReadOnlySpan<byte> sample = data.Slice(LatestSample, 12);
            motion[0] = -Value(sample, 4);
            motion[1] = Value(sample, 5);
            motion[2] = -Value(sample, 3);
            motion[3] = -Value(sample, 1);
            motion[4] = Value(sample, 2);
            motion[5] = -Value(sample, 0);
            (level, status) = ReadBattery(data[BatteryAt]);
        }

        /// <summary>A sample's value: the accelerometer's x, y and z, then the gyroscope's.</summary>
        private static long Value(ReadOnlySpan<byte> sample, int n) => BinaryPrimitives.ReadInt16LittleEndian(sample[(2 * n)..]);

        /// <summary>Its level in the top three bits, charging, and on a cable, as Linux reads them:
        /// full at its most on a cable once it stops charging.</summary>
        private static (long Level, BatteryStatus Status) ReadBattery(byte value)
        {
            int level = value >> 5;
            if ((value & 0x10) != 0)
            {
                return (level, BatteryStatus.Charging);
            }

            return (level, level == 4 && (value & 0x01) != 0 ? BatteryStatus.Full : BatteryStatus.Discharging);
        }
    }
}
