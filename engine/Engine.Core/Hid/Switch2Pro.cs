using System.Buffers.Binary;

namespace Engine.Core.Hid;

/// <summary>
/// The Switch 2 Pro Controller, from ndeadly's switch2_controller_research, SDL's
/// SDL_hidapi_switch2.c and padbench's captures of a genuine pad, as
/// web/src/lib/input/hid/switch2pro.ts reads it through WebHID: Nintendo's 057e:2069, read over USB
/// alone. It sends nothing until its setup through its second interface starts its reports (see
/// <see cref="Switch2Setup"/>); then one every 4 ms, report 0x09 where nothing chose another, or
/// 0x05, which SDL's setup, and so padbench's, chooses.
///
/// Report 0x09, 63 bytes after the id: a counter at 0; its power at 1; three button bytes, 2
/// holding B A Y X, R ZR, + and the right stick's click, 3 holding the d-pad's down, right, left
/// and up, L ZL, − and the left stick's click, and 4 holding Home, Capture, GR, GL and C; then the
/// left stick at 5 to 7 and the right at 8 to 10, each two 12-bit values, x then y, up growing; and
/// motion, packed in a form nobody has decoded. The power byte holds, as ndeadly's notes give it,
/// whether a cable powers the pad in bit 0, whether it is charging in bit 1, and the battery's
/// level from 0 to 9 in bits 2 to 5: the level and the charging are read as they say, and a pad
/// not charging as full, since read over USB alone it is always on a cable, though the pad captured
/// on one read 0x20, level 8 with bit 0 clear.
///
/// Report 0x05, 63 vendor-defined bytes after the id: a 32-bit counter at 0 to 3; four button
/// bytes, 4 holding Y X B A, a Joy-Con's SR and SL, R and ZR, 5 holding − +, the right and left
/// stick clicks, Home, Capture and C, 6 holding the d-pad's down, up, right and left, a Joy-Con's
/// SR and SL, L and ZL, and 7 holding GR and GL; then the sticks at 10 to 15, as in 0x09. Its
/// battery, a voltage that charging lifts, is not read. Its motion, from 0x2A, is a clock, the
/// temperature, then the accelerometer's x, y and z, at 8 g full scale, and the gyroscope's, at
/// 2000 degrees a second, each little-endian signed 16-bit, turned into the DualSense's axes as
/// SDL turns them: x is the sensors' x, y their z and z their −y. The clock counts microseconds,
/// though not on every pad, so it is left out, and the motion timed by its reports.
///
/// ZL and ZR are buttons, declared as triggers of one bit. Each stick is declared with the pad's
/// own calibration, which the setup reads from its memory, and failing one with a Switch Pro
/// Controller's default.
/// </summary>
public static class Switch2Pro
{
    public const ushort Vendor = 0x057e;
    public const ushort Product = 0x2069;

    /// <summary>The report it sends where nothing chose another, and the one SDL
    /// chooses.</summary>
    public const byte Plain = 0x09;
    public const byte Chosen = 0x05;

    /// <summary>The buttons, each by where it sits in report 0x09 and in report 0x05: byte, then
    /// bit.</summary>
    private static readonly (string Id, (int Byte, int Bit) Plain, (int Byte, int Bit) Chosen)[] Buttons =
    [
        ("south", (2, 0), (4, 2)),
        ("east", (2, 1), (4, 3)),
        ("west", (2, 2), (4, 0)),
        ("north", (2, 3), (4, 1)),
        ("right_shoulder", (2, 4), (4, 6)),
        ("start", (2, 6), (5, 1)),
        ("right_stick", (2, 7), (5, 2)),
        ("dpad_down", (3, 0), (6, 0)),
        ("dpad_right", (3, 1), (6, 2)),
        ("dpad_left", (3, 2), (6, 3)),
        ("dpad_up", (3, 3), (6, 1)),
        ("left_shoulder", (3, 4), (6, 6)),
        ("back", (3, 6), (5, 0)),
        ("left_stick", (3, 7), (5, 3)),
        ("guide", (4, 0), (5, 4)),
        ("misc1", (4, 1), (5, 5)),
        ("right_paddle1", (4, 2), (7, 0)),
        ("left_paddle1", (4, 3), (7, 1)),
        ("misc2", (4, 4), (5, 6)),
    ];

    /// <summary>ZL and ZR, each by where it sits in report 0x09 and in report 0x05.</summary>
    private static readonly (string Id, (int Byte, int Bit) Plain, (int Byte, int Bit) Chosen)[] Triggers =
    [
        ("left_trigger", (3, 5), (6, 7)),
        ("right_trigger", (2, 5), (4, 7)),
    ];

    /// <summary>The sticks' axes, in the order their 12-bit fields follow each other.</summary>
    private static readonly string[] Sticks = ["leftx", "lefty", "rightx", "righty"];

    /// <summary>Report 0x09's power byte, and the most its battery's level reads.</summary>
    private const int Power = 1;
    private const int Levels = 9;

    /// <summary>Where report 0x05's motion is read from, the accelerometer's x, y and z, then the
    /// gyroscope's, and where it ends.</summary>
    private const int MotionAt = 0x30;
    private const int MotionEnd = 0x3c;

    public static PadModel Model { get; } = ModelOf(
        [SwitchProLink.DefaultRange, SwitchProLink.DefaultRange, SwitchProLink.DefaultRange, SwitchProLink.DefaultRange]);

    /// <summary>The model with its sticks declared by <paramref name="sticks"/>, each axis's range
    /// in the order leftx, lefty, rightx, righty.</summary>
    private static PadModel ModelOf(IReadOnlyList<AxisRange> sticks) => new()
    {
        Vendor = Vendor,
        Product = Product,
        Formats = [FormatOf(Plain, sticks), FormatOf(Chosen, sticks)],

        // Over USB alone: over Bluetooth it speaks Bluetooth LE through services of its own, not
        // HID.
        BusOf = declared => declared.Count > 0 ? Bus.Usb : null,

        // What rumbles it, as SDL does, through output report 0x02.
        Link = (_, outputs) => new Switch2ProLink(outputs),
        Calibrate = ModelOf,
    };

    /// <summary>The battery's level and status from report 0x09's power byte, as ndeadly's notes
    /// give it: charging in bit 1 and the level in bits 2 to 5; and full where it is not charging,
    /// as a pad on a cable is once it stops, whatever bit 0, a cable's power in the notes,
    /// says.</summary>
    public static (long Level, BatteryStatus Status) ReadPower(byte value)
    {
        long level = Math.Min((value >> 2) & 0x0f, Levels);
        return (level, (value & 0x02) != 0 ? BatteryStatus.Charging : BatteryStatus.Full);
    }

    /// <summary>Report <paramref name="id"/>, its sticks declared with
    /// <paramref name="sticks"/>. The pad sends either only once it is set up, and over USB it goes
    /// with its plug, so neither is <see cref="ReportFormat.Continuous"/>: a pad gone silent is
    /// kept rather than taken as gone.</summary>
    private static ReportFormat FormatOf(byte id, IReadOnlyList<AxisRange> sticks)
    {
        bool plain = id == Plain;
        int[] buttons = [.. Buttons.Select(button => BitOf(plain ? button.Plain : button.Chosen))];
        int[] triggers = [.. Triggers.Select(trigger => BitOf(plain ? trigger.Plain : trigger.Chosen))];
        int sticksAt = plain ? 5 : 10;
        int[] stickBits = [.. Sticks.Select((_, i) => sticksAt * 8 + 12 * i)];
        int length = plain ? sticksAt + 6 : MotionEnd;
        return new ReportFormat(
            id,
            length,
            Bus.Usb,
            [.. Buttons.Select((button, i) => new ButtonInfo { Id = button.Id, Raw = FieldName(buttons[i], 1) })],
            [
                .. Sticks.Select((axis, i) => new AxisInfo
                {
                    Id = axis,
                    Raw = FieldName(stickBits[i], 12),
                    Min = sticks[i].Min,
                    Max = sticks[i].Max,
                    Center = sticks[i].Center,
                    Inverted = axis is "lefty" or "righty",
                    Assumed = sticks[i].Assumed ? true : null,
                    Calibrated = sticks[i].Assumed ? null : true,
                }),
                .. Triggers.Select((trigger, i) => new AxisInfo
                {
                    Id = trigger.Id,
                    Raw = FieldName(triggers[i], 1),
                    Min = 0,
                    Max = 1,
                    Center = 0,
                    Inverted = false,
                }),
            ],
            (data, held, axes) =>
            {
                for (int i = 0; i < buttons.Length; i++)
                {
                    held[i] = ReadBits(data, buttons[i], 1) == 1;
                }

                for (int i = 0; i < stickBits.Length; i++)
                {
                    axes[i] = ReadBits(data, stickBits[i], 12);
                }

                for (int i = 0; i < triggers.Length; i++)
                {
                    axes[stickBits.Length + i] = ReadBits(data, triggers[i], 1);
                }

                return true;
            })
        {
            Extras = plain ? new PlainExtras() : new ChosenExtras(),
        };
    }

    /// <summary>The first bit of a spot in a report.</summary>
    private static int BitOf((int Byte, int Bit) spot) => spot.Byte * 8 + spot.Bit;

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

    /// <summary>A field's raw name, as the raw report view numbers bytes: a bit as [byte].bit, and a
    /// longer field by its first and last bytes and, where it starts or ends inside one, its
    /// bits.</summary>
    private static string FieldName(int at, int size)
    {
        if (size == 1)
        {
            return $"[{at >> 3}].{at & 7}";
        }

        int last = at + size - 1;
        return (at & 7) == 0 && (last & 7) == 7
            ? $"[{at >> 3}]-[{last >> 3}]"
            : $"[{at >> 3}].{at & 7}-[{last >> 3}].{last & 7}";
    }

    /// <summary>Report 0x09's battery, from its power byte.</summary>
    private sealed class PlainExtras : IReportExtras
    {
        public TouchInfo? Touch => null;

        public MotionInfo? Motion => null;

        public BatteryInfo? Battery { get; } = new() { Raw = $"[{Power}]", Max = Levels };

        public void Read(ReadOnlySpan<byte> data, Span<long> touch, Span<long> motion, out long level, out BatteryStatus status) =>
            (level, status) = ReadPower(data[Power]);
    }

    /// <summary>Report 0x05's motion, in the DualSense's axes as SDL turns it: the gyroscope's x, z
    /// and −y, then the accelerometer's.</summary>
    private sealed class ChosenExtras : IReportExtras
    {
        public TouchInfo? Touch => null;

        public MotionInfo? Motion { get; } = new() { Raw = $"[{MotionAt}]-[{MotionEnd - 1}]", GyroRange = 2000, AccelRange = 8 };

        public BatteryInfo? Battery => null;

        public void Read(ReadOnlySpan<byte> data, Span<long> touch, Span<long> motion, out long level, out BatteryStatus status)
        {
            motion[0] = Word(data, 3);
            motion[1] = Word(data, 5);
            motion[2] = -Word(data, 4);
            motion[3] = Word(data, 0);
            motion[4] = Word(data, 2);
            motion[5] = -Word(data, 1);
            (level, status) = (0, BatteryStatus.Unknown);
        }

        /// <summary>The accelerometer's x, y and z, then the gyroscope's, by
        /// <paramref name="n"/>.</summary>
        private static long Word(ReadOnlySpan<byte> data, int n) => BinaryPrimitives.ReadInt16LittleEndian(data[(MotionAt + (2 * n))..]);
    }
}
