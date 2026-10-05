namespace Engine.Core;

/// <summary>
/// The Xbox One and Series pads' trigger motors (see docs/plan.md, Engine messages, The trigger
/// motors). XInput sets only the grips' motors, and Windows.Gaming.Input and GameInput rumble a pad
/// only for the program whose window is in front, which the windowless engine never is, so the
/// engine sets all four through the output report of the HID interface Windows gives every such
/// pad on a cable or the adapter. Its descriptor declares the report the pad's own Bluetooth
/// descriptor declares as 0x03, which SDL writes, but numbers no reports, so Windows takes it with
/// 0 before it: an on bit for each motor, the left trigger's strength, the right's, the strong
/// grip's and the weak's, each from 0 to 100, then a duration, a delay and a count of repeats. The
/// grips go in the same report, since two ways of setting a pad's motors cancel each other's.
/// </summary>
public static class XboxTriggers
{
    public const ushort Vendor = 0x045e;

    /// <summary>The ids Windows gives the HID interface of every Xbox One or Series pad on a cable
    /// or the adapter, whichever pad it is.</summary>
    public const ushort InterfaceProduct = 0x02ff;

    /// <summary>The report's id, none, and its length with it.</summary>
    public const byte ReportId = 0x00;

    public const int ReportLength = 9;

    /// <summary>The pads with trigger motors, each connection's, as Chrome offers them
    /// <c>trigger-rumble</c>.</summary>
    private static readonly HashSet<ushort> Products =
    [
        0x02d1, 0x02dd, 0x02e3, 0x02ea, 0x02e0, 0x02fd, 0x0b06, 0x0b20, 0x0b00, 0x0b05, 0x0b22, 0x0b12, 0x0b13,
    ];

    /// <summary>Those ids a pad has over Bluetooth, where Windows leaves its trigger motors still,
    /// and the engine declares none until a check with a pad shows otherwise.</summary>
    private static readonly HashSet<ushort> Bluetooth = [0x02e0, 0x02fd, 0x0b20, 0x0b05, 0x0b22, 0x0b13];

    /// <summary>Whether a pad XInput reads has trigger motors, by the ids it gives.</summary>
    public static bool HasTriggerMotors(ushort? vendor, ushort? product) =>
        vendor == Vendor && product is ushort id && Products.Contains(id);

    /// <summary>Whether a pad with trigger motors is over Bluetooth, by its ids.</summary>
    public static bool OverBluetooth(ushort? vendor, ushort? product) =>
        vendor == Vendor && product is ushort id && Bluetooth.Contains(id);

    /// <summary>Whether a HID interface's descriptor declares the report as the interface Windows
    /// gives such a pad does: its only output report, with no id, at the report's length, which
    /// Windows gives with the id's byte.</summary>
    public static bool Takes(int outputReportByteLength, IReadOnlyCollection<byte> outputReportIds)
    {
        ArgumentNullException.ThrowIfNull(outputReportIds);
        return outputReportByteLength == ReportLength && outputReportIds.Count == 1 && outputReportIds.Contains(ReportId);
    }

    /// <summary>
    /// Writes the report that sets all four motors, each from 0 to 65535, into
    /// <paramref name="report"/>, at least <see cref="ReportLength"/> bytes, the rest left as they
    /// are: each strength in hundredths, as SDL divides it, and the longest duration with no delay
    /// and SDL's repeats, so the motors run until the engine sets them again.
    /// </summary>
    public static void Write(Span<byte> report, ushort strong, ushort weak, ushort leftTrigger, ushort rightTrigger)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(report.Length, ReportLength);
        report[0] = ReportId;
        report[1] = 0x0f;
        report[2] = Hundredths(leftTrigger);
        report[3] = Hundredths(rightTrigger);
        report[4] = Hundredths(strong);
        report[5] = Hundredths(weak);
        report[6] = 0xff;
        report[7] = 0x00;
        report[8] = 0xeb;
    }

    private static byte Hundredths(ushort strength) => (byte)Math.Min(100, strength / 655);
}
