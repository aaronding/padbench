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
/// It is rumbled through its main output report (see <see cref="WriteRumble"/>), which over
/// Bluetooth switches a pad in its reduced mode to its full report until it is powered off.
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

    /// <summary>The main output report's common body: flags, the motors, audio, then the lights,
    /// with a third flag byte at 38.</summary>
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

    public static ReportFormat Usb { get; } = new(0x01, Body, Bus.Usb, Full, 0) { Extras = new Extras(0) };

    public static ReportFormat BluetoothReduced { get; } = new(0x01, 9, Bus.Bluetooth, ReducedLayout, 0) { Reduced = true };

    public static ReportFormat Bluetooth { get; } = new(0x31, 77, Bus.Bluetooth, Full, 1, sonyChecksum: true) { AfterSwitch = true, Extras = new Extras(1) };

    public static PadModel Model { get; } = new()
    {
        Vendor = Vendor,
        Product = Product,
        Formats = [Usb, BluetoothReduced, Bluetooth],

        // Only the Bluetooth descriptor declares the full report 0x31; over USB, 0x01 is the full
        // one.
        BusOf = declared => declared.ContainsKey(0x31) ? Bus.Bluetooth : declared.Count > 0 ? Bus.Usb : null,

        // It reports every 4 ms over USB and more often over Bluetooth, whether or not anything
        // moves.
        Continuous = true,

        Rumble = new RumbleReport(),
    };

    /// <summary>The main output report's length, its id included: 48 bytes over USB, as SDL
    /// writes it and the USB descriptor declares it, and 78 over Bluetooth.</summary>
    public static int? RumbleLength(Bus bus) => bus switch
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
    /// Writes the main output report that sets both motors, as Linux's hid-playstation writes it,
    /// into <paramref name="report"/>, which is zeroed and at least <see cref="RumbleLength"/>
    /// bytes long. Over USB it is report 0x02, the id then the common body. Over Bluetooth it is
    /// report 0x31: the id, the sequence number in the high four bits of byte 1, 0x10 in byte 2,
    /// the common body from byte 3, zeros, then a CRC-32 over bytes 0 to 73, stored in bytes 74
    /// to 77. In the common body, byte 2 is the right motor, the high-frequency one, and byte 3
    /// the left, the low-frequency one, each the high byte of its magnitude. The flags choose the
    /// rumble: for the second, 0x02 in byte 0, which gives the haptics to the rumble rather than
    /// to audio, and 0x04 in byte 38; for the first, 0x03 in byte 0. The flags stay set when both
    /// motors are 0, which is how a rumble stops.
    /// </summary>
    public static void WriteRumble(Span<byte> report, Bus bus, bool vibration2, int sequence, ushort strong, ushort weak)
    {
        int body;
        if (bus == Bus.Bluetooth)
        {
            report[0] = 0x31;
            report[1] = (byte)((sequence & 0x0f) << 4);
            report[2] = 0x10;
            body = 3;
        }
        else if (bus == Bus.Usb)
        {
            report[0] = 0x02;
            body = 1;
        }
        else
        {
            throw new ArgumentOutOfRangeException(nameof(bus), bus, "The DualSense is rumbled over USB or Bluetooth.");
        }

        report[body] = vibration2 ? (byte)0x02 : (byte)0x03;
        report[body + 2] = (byte)(weak >> 8);
        report[body + 3] = (byte)(strong >> 8);
        if (vibration2)
        {
            report[body + 38] = 0x04;
        }

        if (bus == Bus.Bluetooth)
        {
            BinaryPrimitives.WriteUInt32LittleEndian(report[74..], SonyCrc.Compute(SonyCrc.OutputSeed, report[0], report[1..74]));
        }
    }

    /// <summary>The DualSense's rumble, for the HID reader: see <see cref="WriteRumble"/>.</summary>
    private sealed class RumbleReport : IRumbleReport
    {
        public byte? Feature => FirmwareReport;

        public int? Length(Bus bus) => RumbleLength(bus);

        public void Write(Span<byte> report, Bus bus, ReadOnlySpan<byte> feature, int sequence, ushort strong, ushort weak) =>
            WriteRumble(report, bus, TakesVibration2(feature), sequence, strong, weak);
    }

    /// <summary>
    /// The full body's extras, whose first byte is at <paramref name="offset"/> in the report, as
    /// web/src/lib/input/hid/dualsense.ts reads them. The gyroscope's x, y and z are at 15, 17 and
    /// 19, and the accelerometer's at 21, 23 and 25, each a little-endian signed 16-bit value,
    /// uncalibrated; the sensors' clock at 27 is a little-endian unsigned 32-bit count of thirds of
    /// a microsecond. The touchpad's two contacts are four bytes each from 32: the first byte's top
    /// bit is set while no finger is on the contact, and its low seven bits number the finger; x is
    /// the next byte and the low four bits of the one after, y that byte's high four bits and the
    /// fourth byte. The battery is byte 52: its level from 0 to 10 in the low four bits, and in the
    /// high four whether it is charging, as Linux's hid-playstation reads it.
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
            level = Math.Min(battery & 0x0f, 10);
            status = (battery >> 4) switch
            {
                0x0 => BatteryStatus.Discharging,
                0x1 => BatteryStatus.Charging,
                0x2 => BatteryStatus.Full,
                0xa or 0xb or 0xf => BatteryStatus.Error,
                _ => BatteryStatus.Unknown,
            };
        }
    }
}
