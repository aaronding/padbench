namespace Engine.Core.Hid;

// Report formats: how a controller's input reports carry its controls, for the pads the engine
// decodes, as web/src/lib/input/hid/formats.ts has them for WebHID. Both are checked against the
// same captures in shared/fixtures/hid/, and declare the same controls, so a pad reads the same
// through either.
//
// Raw names point into the report after its id: [4] is byte 4, a one-byte axis; [7].5 is bit 5
// of byte 7; [7].0-3 is the low four bits of byte 7, a hat switch, which gives all four d-pad
// directions.

/// <summary>Where a format's controls sit in its reports.</summary>
public sealed record Layout
{
    /// <summary>Buttons that are one bit each: id, byte, bit.</summary>
    public required IReadOnlyList<(string Id, int Byte, int Bit)> Bits { get; init; }

    /// <summary>The byte whose low four bits are a hat switch, read as the four d-pad
    /// directions.</summary>
    public int? Hat { get; init; }

    /// <summary>Axes that are one unsigned byte each: sticks resting at 128, triggers at
    /// 0.</summary>
    public required IReadOnlyList<(string Id, int Byte)> Bytes { get; init; }
}

/// <summary>
/// The touch surface, motion sensors and battery a format's reports carry, and how to read them,
/// as a format's <c>readExtras</c> does in web/src/lib/input/hid/formats.ts.
/// </summary>
public interface IReportExtras
{
    TouchInfo? Touch { get; }

    MotionInfo? Motion { get; }

    BatteryInfo? Battery { get; }

    /// <summary>
    /// Reads them from a report its format's <see cref="ReportFormat.Read"/> accepted: a touch
    /// row's values into <paramref name="touch"/>, a motion row's into <paramref name="motion"/>,
    /// each sized for what is declared, and the battery's level and status.
    /// </summary>
    void Read(ReadOnlySpan<byte> data, Span<long> touch, Span<long> motion, out long level, out BatteryStatus status);
}

/// <summary>
/// The output report that sets a model's two motors, and the feature report a pad is asked for
/// once, before its first, which may decide how the report is written.
/// </summary>
public interface IRumbleReport
{
    /// <summary>The feature report to read once, before a pad's first rumble report, or null for
    /// none.</summary>
    byte? Feature { get; }

    /// <summary>The report's length in bytes on <paramref name="bus"/>, its id included, or null
    /// when the engine cannot rumble the model there.</summary>
    int? Length(Bus bus);

    /// <summary>
    /// Writes the report into <paramref name="report"/>, which is zeroed and at least
    /// <see cref="Length"/> bytes long, leaving any bytes past that length zero.
    /// <paramref name="feature"/> is the feature report as the pad gave it, its id first, or empty
    /// when it gave none; <paramref name="sequence"/> counts the reports written to the pad before
    /// this one; <paramref name="strong"/> and <paramref name="weak"/> are the low-frequency and
    /// high-frequency motors, from 0 to 65535.
    /// </summary>
    void Write(Span<byte> report, Bus bus, ReadOnlySpan<byte> feature, int sequence, ushort strong, ushort weak);
}

/// <summary>
/// One input report format, and how to read the controls it carries: its layout's, from the byte
/// at <see cref="Offset"/>, after checking Sony's checksum where the format has one.
/// </summary>
public sealed class ReportFormat
{
    private static readonly string[] Dpad = ["dpad_up", "dpad_right", "dpad_down", "dpad_left"];

    /// <summary>Hat switch values, 0 to 7 clockwise from up, as up, right, down, left; anything
    /// else, usually 8 or 15, is centred.</summary>
    private static readonly bool[][] HatDirections =
    [
        [true, false, false, false],
        [true, true, false, false],
        [false, true, false, false],
        [false, true, true, false],
        [false, false, true, false],
        [false, false, true, true],
        [false, false, false, true],
        [true, false, false, true],
    ];

    private readonly Layout layout;
    private readonly bool sonyChecksum;

    public ReportFormat(byte id, int length, Bus bus, Layout layout, int offset, bool sonyChecksum = false)
    {
        Id = id;
        Length = length;
        Bus = bus;
        Offset = offset;
        this.layout = layout;
        this.sonyChecksum = sonyChecksum;

        var buttons = layout.Bits.Select(bit => new ButtonInfo { Id = bit.Id, Raw = $"[{offset + bit.Byte}].{bit.Bit}" }).ToList();
        if (layout.Hat is int hat)
        {
            buttons.AddRange(Dpad.Select(id => new ButtonInfo { Id = id, Raw = $"[{offset + hat}].0-3" }));
        }

        Buttons = buttons;
        Axes =
        [
            .. layout.Bytes.Select(axis => new AxisInfo
            {
                Id = axis.Id,
                Raw = $"[{offset + axis.Byte}]",
                Min = 0,
                Max = 255,
                Center = axis.Id is "left_trigger" or "right_trigger" ? 0 : 128,
                Inverted = false,
            }),
        ];
    }

    /// <summary>The input report this format reads: its id, and its length in bytes after the
    /// id.</summary>
    public byte Id { get; }

    public int Length { get; }

    public Bus Bus { get; }

    /// <summary>Where the layout's first byte is in the report.</summary>
    public int Offset { get; }

    /// <summary>A reduced report, which a Bluetooth Sony pad sends until it is switched to its
    /// full one.</summary>
    public bool Reduced { get; init; }

    /// <summary>A report the pad sends only once it is switched to it, such as a Bluetooth Sony
    /// pad's full report.</summary>
    public bool AfterSwitch { get; init; }

    /// <summary>The touch surface, motion sensors and battery its reports carry, if
    /// any.</summary>
    public IReportExtras? Extras { get; init; }

    /// <summary>The buttons, in the layout's order: its bits, then the hat's four
    /// directions.</summary>
    public IReadOnlyList<ButtonInfo> Buttons { get; }

    public IReadOnlyList<AxisInfo> Axes { get; }

    /// <summary>
    /// Reads one report of this format, the bytes after its id: each declared button into
    /// <paramref name="buttons"/>, and each declared axis's raw value into
    /// <paramref name="axes"/>. Returns false for a report too short for the format, or damaged,
    /// such as a Bluetooth report whose checksum does not match, and reads nothing from it.
    /// </summary>
    public bool Read(ReadOnlySpan<byte> data, Span<bool> buttons, Span<long> axes)
    {
        if (data.Length < Length || (sonyChecksum && !SonyCrc.Matches(Id, data)))
        {
            return false;
        }

        IReadOnlyList<(string Id, int Byte, int Bit)> bits = layout.Bits;
        for (int i = 0; i < bits.Count; i++)
        {
            buttons[i] = ((data[Offset + bits[i].Byte] >> bits[i].Bit) & 1) == 1;
        }

        if (layout.Hat is int hat)
        {
            int value = data[Offset + hat] & 0x0f;
            for (int i = 0; i < 4; i++)
            {
                buttons[bits.Count + i] = value < HatDirections.Length && HatDirections[value][i];
            }
        }

        IReadOnlyList<(string Id, int Byte)> bytes = layout.Bytes;
        for (int i = 0; i < bytes.Count; i++)
        {
            axes[i] = data[Offset + bytes[i].Byte];
        }

        return true;
    }
}

/// <summary>A controller model the engine decodes, by its USB ids, with every format it
/// sends.</summary>
public sealed record PadModel
{
    public required ushort Vendor { get; init; }

    public required ushort Product { get; init; }

    public required IReadOnlyList<ReportFormat> Formats { get; init; }

    /// <summary>
    /// How the pad is connected, from the input reports its descriptor declares (id to length in
    /// bytes after the id), or null when they do not say. Never from a report's own length:
    /// Windows may pad a short report to the length of the device's longest.
    /// </summary>
    public required Func<IReadOnlyDictionary<byte, int>, Bus?> BusOf { get; init; }

    /// <summary>
    /// Whether it sends reports all the time, even at rest, as a DualSense does. Such a pad that
    /// goes silent is taken as gone: turned off over Bluetooth, Windows may keep its device, whose
    /// reads then simply wait, never failing.
    /// </summary>
    public bool Continuous { get; init; }

    /// <summary>How its pads are rumbled, or null when the engine cannot rumble them.</summary>
    public IRumbleReport? Rumble { get; init; }

    /// <summary>
    /// The format a report of <paramref name="id"/> and <paramref name="length"/> bytes is in. On
    /// a known bus, the longest of the model's formats on it with that id that fits, since a
    /// report may carry more than a format reads, padding included. With no bus, only a format
    /// of exactly that length.
    /// </summary>
    public ReportFormat? FormatOf(byte id, int length, Bus? bus)
    {
        ReportFormat? best = null;
        foreach (ReportFormat format in Formats)
        {
            if (format.Id != id)
            {
                continue;
            }

            if (bus is null ? format.Length != length : format.Length > length || format.Bus != bus)
            {
                continue;
            }

            if (best is null || format.Length > best.Length)
            {
                best = format;
            }
        }

        return best;
    }
}
