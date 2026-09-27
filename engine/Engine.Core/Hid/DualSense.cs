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
/// R2's bits are left out: the triggers are axes, with the UI's own pressed thresholds.
/// </summary>
public static class DualSense
{
    public const ushort Vendor = 0x054c;
    public const ushort Product = 0x0ce6;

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

    public static ReportFormat Usb { get; } = new(0x01, Body, Bus.Usb, Full, 0);

    public static ReportFormat BluetoothReduced { get; } = new(0x01, 9, Bus.Bluetooth, ReducedLayout, 0) { Reduced = true };

    public static ReportFormat Bluetooth { get; } = new(0x31, 77, Bus.Bluetooth, Full, 1, sonyChecksum: true) { AfterSwitch = true };

    public static PadModel Model { get; } = new()
    {
        Vendor = Vendor,
        Product = Product,
        Formats = [Usb, BluetoothReduced, Bluetooth],

        // Only the Bluetooth descriptor declares the full report 0x31; over USB, 0x01 is the full
        // one.
        BusOf = declared => declared.ContainsKey(0x31) ? Bus.Bluetooth : declared.Count > 0 ? Bus.Usb : null,
    };
}
