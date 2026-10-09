using System.Buffers.Binary;

namespace Engine.Core.Hid;

/// <summary>
/// The DualShock 4, from Linux's hid-playstation driver and SDL's PS4 driver, as
/// web/src/lib/input/hid/dualshock4.ts reads it through WebHID: Sony's first, 054c:05c4, and its
/// second, 054c:09cc, whose reports are the same. Pads presenting either's ids send them too,
/// since a PS4 reads them by those ids, as GameSir's Tarantula Pro does in its PS4 mode.
///
/// Over USB it sends input report 0x01, 63 bytes after the id. Over Bluetooth it starts in a
/// reduced mode, sending a nine-byte report 0x01 with the buttons, sticks and triggers only, until
/// something switches it to its full report, 0x11: two leading bytes, the first with its top bit
/// set when the report carries the pad's controls, then the 32-byte body USB's report starts with,
/// its touch reports, and a CRC-32 in bytes 73 to 76. Windows pads every report of a Bluetooth
/// DualShock 4 to the length of the longest input report its descriptor declares, so which 0x01 a
/// report is depends on the bus, which the descriptor gives, and 0x11's checksum is where its own
/// length puts it.
///
/// The body: sticks at 0 to 3; three button bytes, 4 holding the hat switch in its low four bits
/// and the face buttons above, 5 holding L1 R1, L2 R2 as buttons, Share, Options, L3 R3, and 6
/// holding PS and the touchpad's click under a counter; then the triggers at 7 and 8. The reduced
/// report is these nine bytes alone. L2 and R2's bits are left out: the triggers are axes, with
/// the UI's own pressed thresholds. After them come the motion sensors, the battery and the
/// touchpad's contacts (see <see cref="Extras"/>).
///
/// It is written to through its output report (see <see cref="WriteOutput"/>), which sets its
/// motors and light bar, and which over Bluetooth switches a pad in its reduced mode to its full
/// report until it is powered off.
/// </summary>
public static class DualShock4
{
    public const ushort Product = 0x05c4;
    public const ushort SecondProduct = 0x09cc;

    /// <summary>The body's controls, from its first byte: the whole of the reduced
    /// report.</summary>
    private static readonly Layout Body = new()
    {
        Bits =
        [
            ("west", 4, 4),
            ("south", 4, 5),
            ("east", 4, 6),
            ("north", 4, 7),
            ("left_shoulder", 5, 0),
            ("right_shoulder", 5, 1),
            ("back", 5, 4),
            ("start", 5, 5),
            ("left_stick", 5, 6),
            ("right_stick", 5, 7),
            ("guide", 6, 0),
            ("touchpad", 6, 1),
        ],
        Hat = 4,
        Bytes = [("leftx", 0), ("lefty", 1), ("rightx", 2), ("righty", 3), ("left_trigger", 7), ("right_trigger", 8)],
    };

    /// <summary>The output report's length over USB and over Bluetooth, its id included, and
    /// the report interval a Bluetooth report sets, kept at the 4 ms SDL and Linux set.</summary>
    private const int UsbOutput = 32;
    private const int BluetoothOutput = 78;
    private const int ReportIntervalMs = 4;

    public static ReportFormat Usb { get; } = new(0x01, 63, Bus.Usb, Body, 0) { Extras = new Extras(0) };

    public static ReportFormat BluetoothReduced { get; } = new(0x01, 9, Bus.Bluetooth, Body, 0) { Reduced = true };

    /// <summary>The full Bluetooth report, which Sony's own sends all the time, as SDL's PS4
    /// driver and DS4Windows count on to notice one turned off; pads presenting its ids may send
    /// their reduced report only on a change, as SDL says 8BitDo's Zero 2 does, so only this one is
    /// <see cref="ReportFormat.Continuous"/>. Over USB, a pad unplugged fails its read.</summary>
    public static ReportFormat Bluetooth { get; } = new(0x11, 77, Bus.Bluetooth, Body, 2, sonyChecksum: true)
    {
        AfterSwitch = true,
        Continuous = true,
        Flag = (0, 0x80),
        Extras = new Extras(2),
    };

    public static PadModel Model { get; } = ModelOf(Product);

    public static PadModel SecondModel { get; } = ModelOf(SecondProduct);

    /// <summary>The output report's length, its id included: 32 bytes over USB and 78 over
    /// Bluetooth.</summary>
    public static int? OutputLength(Bus bus) => bus switch
    {
        Bus.Usb => UsbOutput,
        Bus.Bluetooth => BluetoothOutput,
        _ => null,
    };

    /// <summary>
    /// Writes the output report that sets <paramref name="parts"/> from <paramref name="state"/>,
    /// as Linux's hid-playstation and SDL's PS4 driver write it, and
    /// web/src/lib/input/hid/dualshock4.ts for WebHID, into <paramref name="report"/>, which is
    /// zeroed and at least <see cref="OutputLength"/> bytes long. Over USB it is report 0x05, the
    /// id then the body. Over Bluetooth it is report 0x11: the id, 0xC0 with the report interval
    /// in its low six bits, saying the report carries controls and a checksum, a zero, then the
    /// body from byte 3, and a CRC-32 over bytes 0 to 73, stored in bytes 74 to 77. In the body,
    /// byte 0 flags what it sets, 0x01 the motors and 0x02 the light bar; byte 3 is the right
    /// motor, the high-frequency one, byte 4 the left, the low-frequency one, and 5 to 7 the light
    /// bar's red, green and blue. Some pads presenting a DualShock 4's ids cancel one of the two
    /// when the other is set alone, Linux says, so a report that sets either sets both, where the
    /// engine has set both.
    /// </summary>
    public static void WriteOutput(Span<byte> report, Bus bus, OutputState state, OutputParts parts)
    {
        ArgumentNullException.ThrowIfNull(state);
        int start;
        if (bus == Bus.Bluetooth)
        {
            report[0] = 0x11;
            report[1] = 0xc0 | ReportIntervalMs;
            start = 3;
        }
        else if (bus == Bus.Usb)
        {
            report[0] = 0x05;
            start = 1;
        }
        else
        {
            throw new ArgumentOutOfRangeException(nameof(bus), bus, "The DualShock 4 is written to over USB or Bluetooth.");
        }

        Span<byte> body = report[start..];
        bool either = parts.HasFlag(OutputParts.Motors) || parts.HasFlag(OutputParts.Light);
        if (either && state.Motors is { } motors)
        {
            body[0] |= 0x01;
            body[3] = motors.Weak;
            body[4] = motors.Strong;
        }

        if (either && state.Light is { } light)
        {
            body[0] |= 0x02;
            body[5] = light.Red;
            body[6] = light.Green;
            body[7] = light.Blue;
        }

        if (bus == Bus.Bluetooth)
        {
            BinaryPrimitives.WriteUInt32LittleEndian(report[74..], SonyCrc.Compute(SonyCrc.OutputSeed, report[0], report[1..74]));
        }
    }

    /// <summary>Both of Sony's models, which differ only in their product id.</summary>
    private static PadModel ModelOf(ushort product) => new()
    {
        Vendor = DualSense.Vendor,
        Product = product,
        Formats = [Usb, BluetoothReduced, Bluetooth],

        // Only the Bluetooth descriptor declares the full report 0x11; over USB, 0x01 is the full
        // one.
        BusOf = declared => declared.ContainsKey(0x11) ? Bus.Bluetooth : declared.Count > 0 ? Bus.Usb : null,

        Output = new OutputReport(),
    };

    /// <summary>How the HID reader writes to a DualShock 4: see <see cref="WriteOutput"/>.</summary>
    private sealed class OutputReport : IOutputReport
    {
        public byte? Feature => null;

        public OutputSets Sets { get; } = new(Light: true, Players: false, Triggers: false, Setup: false);

        public int? Length(Bus bus) => OutputLength(bus);

        public void Write(Span<byte> report, Bus bus, OutputState state, OutputParts parts, ReadOnlySpan<byte> feature, int sequence) =>
            WriteOutput(report, bus, state, parts);
    }

    /// <summary>
    /// The full body's extras, whose first byte is at <paramref name="offset"/> in the report, as
    /// web/src/lib/input/hid/dualshock4.ts reads them. The sensors' clock at 9 is a little-endian
    /// unsigned 16-bit count of 16/3 µs; the gyroscope's x, y and z are at 12, 14 and 16, and the
    /// accelerometer's at 18, 20 and 22, each a little-endian signed 16-bit value, uncalibrated.
    /// The battery is byte 29: its level from 0 to 10 in the low four bits, and bit 4 set while a
    /// cable is in, when 11 says it is full and 14 and 15 are the faults it reports, as Linux's
    /// hid-playstation reads it. The touch reports follow the body: their count at 32, then nine
    /// bytes each, a counter and two contacts laid out as the DualSense's are. Only the first is
    /// read, as SDL reads it: GP2040-CE counts none while no finger is down, and keeps its
    /// contacts there, lifted.
    /// </summary>
    private sealed class Extras(int offset) : IReportExtras
    {
        private const int ClockAt = 9;
        private const int MotionAt = 12;
        private const int BatteryAt = 29;
        private const int TouchAt = 34;

        public TouchInfo? Touch { get; } = new()
        {
            Raw = $"[{offset + TouchAt}]-[{offset + TouchAt + 7}]",
            Contacts = 2,
            Width = 1920,
            Height = 942,
        };

        public MotionInfo? Motion { get; } = new()
        {
            Raw = $"[{offset + ClockAt}]-[{offset + MotionAt + 11}]",
            GyroRange = 2000,
            AccelRange = 4,
            Clock = new MotionClock { Hz = 187_500, Bits = 16 },
        };

        public BatteryInfo? Battery { get; } = new() { Raw = $"[{offset + BatteryAt}]", Max = 10 };

        public void Read(ReadOnlySpan<byte> data, Span<long> touch, Span<long> motion, out long level, out BatteryStatus status)
        {
            for (int i = 0; i < 6; i++)
            {
                motion[i] = BinaryPrimitives.ReadInt16LittleEndian(data[(offset + MotionAt + (2 * i))..]);
            }

            motion[6] = BinaryPrimitives.ReadUInt16LittleEndian(data[(offset + ClockAt)..]);
            for (int contact = 0; contact < 2; contact++)
            {
                ReadOnlySpan<byte> bytes = data.Slice(offset + TouchAt + (4 * contact), 4);
                touch[3 * contact] = (bytes[0] & 0x80) != 0 ? -1 : bytes[0] & 0x7f;
                touch[(3 * contact) + 1] = bytes[1] | ((bytes[2] & 0x0f) << 8);
                touch[(3 * contact) + 2] = (bytes[2] >> 4) | (bytes[3] << 4);
            }

            (level, status) = ReadBattery(data[offset + BatteryAt]);
        }

        /// <summary>Without a cable, the level from 0 to 10; with one, charging up to 10, full at
        /// 11, and 14 and 15 its faults, which give no level.</summary>
        private static (long Level, BatteryStatus Status) ReadBattery(byte value)
        {
            int level = value & 0x0f;
            if ((value & 0x10) == 0)
            {
                return (Math.Min(level, 10), BatteryStatus.Discharging);
            }

            return level switch
            {
                <= 10 => (level, BatteryStatus.Charging),
                11 => (10, BatteryStatus.Full),
                >= 14 => (0, BatteryStatus.Error),
                _ => (0, BatteryStatus.Unknown),
            };
        }
    }
}
