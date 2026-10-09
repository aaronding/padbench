using System.Buffers.Binary;

namespace Engine.Core.Hid;

/// <summary>
/// The DualSense (054c:0ce6), from Linux's hid-playstation driver and SDL's PS5 driver, as
/// web/src/lib/input/hid/dualsense.ts reads it through WebHID.
///
/// Over USB it sends input report 0x01, 63 bytes after the id. Over Bluetooth it starts in a
/// reduced mode, sending a nine-byte report 0x01 with the buttons, sticks and triggers only, until
/// something switches it to its full report, 0x31: one leading byte, the same 63-byte body as
/// USB's, more bytes, and a CRC-32 in its last four. Windows may pad the reduced report to 0x31's
/// length, so which 0x01 a report is depends on the bus, which the descriptor gives.
///
/// The full body: sticks at 0 to 3, triggers at 4 and 5, a counter at 6, then three button
/// bytes: 7 holds the hat switch in its low four bits and the face buttons above; 8 holds L1 R1,
/// L2 R2 as buttons, Create, Options, L3 R3; 9 holds PS, the touchpad's click and Mute. L2 and
/// R2's bits are left out: the triggers are axes, with the UI's own pressed thresholds. After
/// them come the motion sensors, the touchpad's two contacts and the battery (see
/// <see cref="Extras"/>), which the reduced report does not carry.
///
/// It is written to through its main output report (see <see cref="WriteOutput"/>), which sets its
/// motors, lights and adaptive triggers, and which over Bluetooth switches a pad in its reduced
/// mode to its full report until it is powered off.
/// </summary>
public static class DualSense
{
    public const ushort Vendor = 0x054c;
    public const ushort Product = 0x0ce6;

    /// <summary>The feature report that describes the pad's firmware: its update version, at
    /// bytes 44 and 45 counting the id as byte 0, says which rumble it takes.</summary>
    public const byte FirmwareReport = 0x20;

    /// <summary>
    /// The update version from which a pad takes the second rumble, which firmware released in
    /// 2021 made the default because it feels closer to a classic pad's motors than the first.
    /// This is SDL's threshold; Linux's hid-playstation takes the second from 0x0215.
    /// </summary>
    public const ushort Vibration2From = 0x0224;

    /// <summary>The main output report's common body: flags, the motors, the triggers' effects,
    /// audio, then the lights, with a third flag byte at 38.</summary>
    private const int CommonBody = 47;

    /// <summary>The full body's controls, from its first byte.</summary>
    private static readonly Layout Full = new()
    {
        Bits =
        [
            ("west", 7, 4),
            ("south", 7, 5),
            ("east", 7, 6),
            ("north", 7, 7),
            ("left_shoulder", 8, 0),
            ("right_shoulder", 8, 1),
            ("back", 8, 4),
            ("start", 8, 5),
            ("left_stick", 8, 6),
            ("right_stick", 8, 7),
            ("guide", 9, 0),
            ("touchpad", 9, 1),
            ("misc1", 9, 2),
        ],
        Hat = 7,
        Bytes = [("leftx", 0), ("lefty", 1), ("rightx", 2), ("righty", 3), ("left_trigger", 4), ("right_trigger", 5)],
    };

    /// <summary>The reduced Bluetooth report's controls: the sticks, the same three button bytes,
    /// whose third also carries a counter above its low two bits, so it has no Mute; then the
    /// triggers.</summary>
    private static readonly Layout ReducedLayout = new()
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

    /// <summary>The length of the body USB and Bluetooth's full report share.</summary>
    private const int Body = 63;

    // Each report comes every 4 ms over USB and more often over Bluetooth, whether or not anything
    // moves.
    public static ReportFormat Usb { get; } = new(0x01, Body, Bus.Usb, Full, 0) { Continuous = true, Extras = new Extras(0) };

    public static ReportFormat BluetoothReduced { get; } = new(0x01, 9, Bus.Bluetooth, ReducedLayout, 0) { Reduced = true, Continuous = true };

    public static ReportFormat Bluetooth { get; } = new(0x31, 77, Bus.Bluetooth, Full, 1, sonyChecksum: true)
    {
        AfterSwitch = true,
        Continuous = true,
        Extras = new Extras(1),
    };

    public static PadModel Model { get; } = new()
    {
        Vendor = Vendor,
        Product = Product,
        Formats = [Usb, BluetoothReduced, Bluetooth],

        // Only the Bluetooth descriptor declares the full report 0x31; over USB, 0x01 is the full
        // one.
        BusOf = declared => declared.ContainsKey(0x31) ? Bus.Bluetooth : declared.Count > 0 ? Bus.Usb : null,

        Output = new OutputReport(),

        // Over USB its third and fourth audio channels drive its actuators.
        HapticAudio = true,
    };

    /// <summary>The main output report's length, its id included: 48 bytes over USB, as SDL
    /// writes it and the USB descriptor declares it, and 78 over Bluetooth.</summary>
    public static int? OutputLength(Bus bus) => bus switch
    {
        Bus.Usb => 1 + CommonBody,
        Bus.Bluetooth => 78,
        _ => null,
    };

    /// <summary>Whether a pad takes the second rumble, from its firmware feature report, its id
    /// first. A report that could not be read, empty or too short, counts as the second's, which
    /// every pad updated since 2021 takes.</summary>
    public static bool TakesVibration2(ReadOnlySpan<byte> firmware) =>
        firmware.Length < 46 || BinaryPrimitives.ReadUInt16LittleEndian(firmware[44..]) >= Vibration2From;

    /// <summary>
    /// Writes the main output report that sets <paramref name="parts"/> from
    /// <paramref name="state"/>, as Linux's hid-playstation writes it and
    /// web/src/lib/input/hid/dualsense.ts writes it for WebHID, into <paramref name="report"/>,
    /// which is zeroed and at least <see cref="OutputLength"/> bytes long. Over USB it is report
    /// 0x02, the id then the common body. Over Bluetooth it is report 0x31: the id, the sequence
    /// number in the high four bits of byte 1, 0x10 in byte 2, the common body from byte 3, zeros,
    /// then a CRC-32 over bytes 0 to 73, stored in bytes 74 to 77. In the common body:
    /// <list type="bullet">
    /// <item>The motors: byte 2 the right one, the high-frequency one, and byte 3 the left, the
    /// low-frequency one. The flags choose the rumble: for the second, 0x02 in byte 0, which gives
    /// the haptics to the rumble rather than to audio, and 0x04 in byte 38; for the first, 0x03 in
    /// byte 0. The flags stay set when both motors are 0, which is how a rumble stops.</item>
    /// <item>The adaptive triggers' effects, eleven bytes each: the right trigger's at 10 (0x04 in
    /// byte 0) and the left's at 21 (0x08).</item>
    /// <item>The light bar's red, green and blue at 44 to 46 (0x04 in byte 1), and the five
    /// player lights at 43 (0x10 in byte 1), a bit each from the left, with 0x20 to light them at
    /// once rather than fade them in.</item>
    /// <item>The light bar's hand-over, before the first colour: 0x02 in byte 38 and in byte 41,
    /// which fades out the colour the pad keeps after connecting over Bluetooth, and which the
    /// colour lights again. Player lights set alone get nothing before them, over USB and
    /// Bluetooth alike, leaving the light bar as it is: the hand-over would leave it dark, and so
    /// would SDL's release of the lights, 0x08 in byte 1, which puts every light out.</item>
    /// <item>The actuators' hand-back to the pad's audio, <see cref="OutputParts.Audio"/>: the
    /// report with no flag set, which sets nothing. A rumble's flags give the actuators to the
    /// rumble, and the stop keeps them so, until a report without them comes, as SDL notes; only
    /// then do they play what the pad's audio sends them over USB.</item>
    /// </list>
    /// </summary>
    public static void WriteOutput(Span<byte> report, Bus bus, OutputState state, OutputParts parts, bool vibration2, int sequence)
    {
        ArgumentNullException.ThrowIfNull(state);
        int start;
        if (bus == Bus.Bluetooth)
        {
            report[0] = 0x31;
            report[1] = (byte)((sequence & 0x0f) << 4);
            report[2] = 0x10;
            start = 3;
        }
        else if (bus == Bus.Usb)
        {
            report[0] = 0x02;
            start = 1;
        }
        else
        {
            throw new ArgumentOutOfRangeException(nameof(bus), bus, "The DualSense is written to over USB or Bluetooth.");
        }

        Span<byte> body = report.Slice(start, CommonBody);
        if (parts.HasFlag(OutputParts.Motors) && state.Motors is { } motors)
        {
            body[0] |= vibration2 ? (byte)0x02 : (byte)0x03;
            body[2] = motors.Weak;
            body[3] = motors.Strong;
            if (vibration2)
            {
                body[38] |= 0x04;
            }
        }

        if (parts.HasFlag(OutputParts.Right) && state.Right is { } right)
        {
            body[0] |= 0x04;
            right.CopyTo(body[10..]);
        }

        if (parts.HasFlag(OutputParts.Left) && state.Left is { } left)
        {
            body[0] |= 0x08;
            left.CopyTo(body[21..]);
        }

        if (parts.HasFlag(OutputParts.Light) && state.Light is { } light)
        {
            body[1] |= 0x04;
            body[44] = light.Red;
            body[45] = light.Green;
            body[46] = light.Blue;
        }

        if (parts.HasFlag(OutputParts.Players) && state.Players is { } players)
        {
            body[1] |= 0x10;
            body[43] = players == 0 ? (byte)0 : (byte)((players & 0x1f) | 0x20);
        }

        if (parts.HasFlag(OutputParts.Setup))
        {
            body[38] |= 0x02;
            body[41] = 0x02;
        }

        if (bus == Bus.Bluetooth)
        {
            BinaryPrimitives.WriteUInt32LittleEndian(report[74..], SonyCrc.Compute(SonyCrc.OutputSeed, report[0], report[1..74]));
        }
    }

    /// <summary>How the HID reader writes to a DualSense: see <see cref="WriteOutput"/>; the
    /// firmware report says which rumble it takes.</summary>
    private sealed class OutputReport : IOutputReport
    {
        public byte? Feature => FirmwareReport;

        public OutputSets Sets { get; } = new(Light: true, Players: true, Triggers: true, Setup: true);

        public int? Length(Bus bus) => OutputLength(bus);

        public void Write(Span<byte> report, Bus bus, OutputState state, OutputParts parts, ReadOnlySpan<byte> feature, int sequence) =>
            WriteOutput(report, bus, state, parts, TakesVibration2(feature), sequence);
    }

    /// <summary>
    /// The full body's extras, whose first byte is at <paramref name="offset"/> in the report, as
    /// web/src/lib/input/hid/dualsense.ts reads them. The gyroscope's x, y and z are at 15, 17 and
    /// 19, and the accelerometer's at 21, 23 and 25, each a little-endian signed 16-bit value,
    /// uncalibrated; the sensors' clock at 27 is a little-endian unsigned 32-bit count of thirds of
    /// a microsecond. The touchpad's two contacts are four bytes each from 32: the first byte's top
    /// bit is set while no finger is on the contact, and its low seven bits number the finger; x is
    /// the next byte and the low four bits of the one after, y that byte's high four bits and the
    /// fourth byte. The battery is byte 52, read as Linux's hid-playstation reads it: by its high
    /// four bits, discharging or charging at the level in its low four, from 0 to 10; full, at 10
    /// whatever the low bits say, as the USB capture's 0x29 shows they can; and a fault, or a status
    /// Linux does not know, at no level.
    /// </summary>
    private sealed class Extras(int offset) : IReportExtras
    {
        private const int MotionAt = 15;
        private const int TouchAt = 32;
        private const int BatteryAt = 52;

        public TouchInfo? Touch { get; } = new()
        {
            Raw = $"[{offset + TouchAt}]-[{offset + TouchAt + 7}]",
            Contacts = 2,
            Width = 1920,
            Height = 1080,
        };

        public MotionInfo? Motion { get; } = new()
        {
            Raw = $"[{offset + MotionAt}]-[{offset + MotionAt + 15}]",
            GyroRange = 2000,
            AccelRange = 4,
            Clock = new MotionClock { Hz = 3_000_000, Bits = 32 },
        };

        public BatteryInfo? Battery { get; } = new() { Raw = $"[{offset + BatteryAt}]", Max = 10 };

        public void Read(ReadOnlySpan<byte> data, Span<long> touch, Span<long> motion, out long level, out BatteryStatus status)
        {
            for (int i = 0; i < 6; i++)
            {
                motion[i] = BinaryPrimitives.ReadInt16LittleEndian(data[(offset + MotionAt + (2 * i))..]);
            }

            motion[6] = BinaryPrimitives.ReadUInt32LittleEndian(data[(offset + MotionAt + 12)..]);
            for (int contact = 0; contact < 2; contact++)
            {
                ReadOnlySpan<byte> bytes = data.Slice(offset + TouchAt + (4 * contact), 4);
                touch[3 * contact] = (bytes[0] & 0x80) != 0 ? -1 : bytes[0] & 0x7f;
                touch[(3 * contact) + 1] = bytes[1] | ((bytes[2] & 0x0f) << 8);
                touch[(3 * contact) + 2] = (bytes[2] >> 4) | (bytes[3] << 4);
            }

            byte battery = data[offset + BatteryAt];
            status = (battery >> 4) switch
            {
                0x0 => BatteryStatus.Discharging,
                0x1 => BatteryStatus.Charging,
                0x2 => BatteryStatus.Full,
                0xa or 0xb or 0xf => BatteryStatus.Error,
                _ => BatteryStatus.Unknown,
            };
            level = status switch
            {
                BatteryStatus.Discharging or BatteryStatus.Charging => Math.Min(battery & 0x0f, 10),
                BatteryStatus.Full => 10,
                _ => 0,
            };
        }
    }
}
