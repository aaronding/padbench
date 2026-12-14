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
/// The touch surface, motion sensors, battery and touch sensors a format's reports carry, and how to
/// read them, as a format's <c>readExtras</c> and <c>readCapSense</c> do in
/// web/src/lib/input/hid/formats.ts.
/// </summary>
public interface IReportExtras
{
    TouchInfo? Touch { get; }

    MotionInfo? Motion { get; }

    BatteryInfo? Battery { get; }

    /// <summary>
    /// Reads them from a report its format's <see cref="ReportFormat.Read"/> accepted: a touch
    /// row's values into <paramref name="touch"/>, a motion row's into <paramref name="motion"/>,
    /// each sized for what is declared, and the battery's level and status. What the report does
    /// not carry is left as it was, as the Steam Controller's state reports leave its battery to
    /// its report 0x43 (see <see cref="Steam"/>).
    /// </summary>
    void Read(ReadOnlySpan<byte> data, Span<long> touch, Span<long> motion, ref long level, ref BatteryStatus status);

    /// <summary>The touch sensors the format declares, as the Steam Controller's every format
    /// does; none for any other pad's.</summary>
    CapSenseInfo? CapSense => null;

    /// <summary>Reads the touch sensors touched, a bit each in their declared order, into
    /// <paramref name="touched"/>, from a report that carries them. A report that does not, as the
    /// Steam Controller's battery report, leaves it as it was, as this does by default.</summary>
    void ReadCapSense(ReadOnlySpan<byte> data, ref int touched)
    {
    }
}

/// <summary>
/// One input report format, and how to read the controls it carries: its layout's, from the byte
/// at <see cref="Offset"/>, after checking Sony's checksum where the format has one, at the
/// format's own length, since Windows pads a Bluetooth DualShock 4's every report to the length of
/// the longest its descriptor declares.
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

    private readonly Layout? layout;
    private readonly bool sonyChecksum;
    private readonly ReadControls? read;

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

    /// <summary>A format whose controls are not a layout's, as a Switch Pro Controller's 12-bit
    /// sticks are not: its declared buttons and axes, and how to read them from a report at least
    /// <paramref name="length"/> bytes long.</summary>
    public ReportFormat(byte id, int length, Bus bus, IReadOnlyList<ButtonInfo> buttons, IReadOnlyList<AxisInfo> axes, ReadControls read)
    {
        Id = id;
        Length = length;
        Bus = bus;
        Buttons = buttons;
        Axes = axes;
        this.read = read;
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

    /// <summary>
    /// Whether a pad sends this report all the time, even at rest, as a DualSense sends each of
    /// its reports. A pad in such a format that goes silent is taken as gone: turned off over
    /// Bluetooth, Windows may keep its device, whose reads then simply wait, never failing.
    /// </summary>
    public bool Continuous { get; init; }

    /// <summary>The touch surface, motion sensors and battery its reports carry, if
    /// any.</summary>
    public IReportExtras? Extras { get; init; }

    /// <summary>A byte, after the id, with bits that must be set for a report to carry the
    /// controls, as a Bluetooth DualShock 4's full report flags them; a report without them is
    /// read as damaged.</summary>
    public (int Byte, byte Mask)? Flag { get; init; }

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
        if (data.Length < Length || (sonyChecksum && !SonyCrc.Matches(Id, data[..Length])))
        {
            return false;
        }

        if (Flag is { } flag && (data[flag.Byte] & flag.Mask) != flag.Mask)
        {
            return false;
        }

        if (read is not null || layout is null)
        {
            return read?.Invoke(data, buttons, axes) ?? false;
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

/// <summary>Reads a format's declared buttons and axes from a report the format's length
/// allows, as <see cref="ReportFormat.Read"/> does; false for a damaged one.</summary>
public delegate bool ReadControls(ReadOnlySpan<byte> data, Span<bool> buttons, Span<long> axes);

/// <summary>A stick axis's calibration, read from the pad, which declares its axis calibrated: its
/// raw value at rest, and at its two ends; or, where <paramref name="Assumed"/>, a default taken in
/// the place of a calibration the pad keeps and nothing read, which declares its axis assumed, so
/// what the stick measures is an estimate.</summary>
public readonly record struct AxisRange(long Min, long Center, long Max, bool Assumed = false);

/// <summary>A motion calibration's scales, by which each of a motion row's six values is
/// multiplied, its biases left in.</summary>
public sealed record MotionCalibration(IReadOnlyList<double> Scale);

/// <summary>What a write of a link's carries out of what was asked of it, where it carries
/// anything: the actuators' rumble or tone, the player lights or the Home ring.</summary>
public enum LinkPart
{
    Actuators,
    Players,
    Home,
}

/// <summary>A report a link writes: its id, its bytes after the id, and what of what was asked of
/// the link it carries out, where it carries anything; an output report, or, with
/// <paramref name="Feature"/>, a feature report, as the Steam Controller takes its settings (see
/// <see cref="SteamLink"/>).</summary>
public sealed record LinkWrite(byte Id, byte[] Data, LinkPart? Carries = null, bool Feature = false);

/// <summary>What a link does at a time: write a report, after which it is asked again at once, or
/// wait until <see cref="Wake"/> and be asked again, unless a report comes first; neither while
/// nothing is owed.</summary>
public readonly record struct LinkStep(LinkWrite? Write, long? Wake);

/// <summary>What a pad's link can set, as the device's capabilities name it.</summary>
public enum LinkWrites
{
    Motors,
    Players,
    Home,
    Tones,
}

/// <summary>
/// A pad's link, as a step machine its reader drives, as web/src/lib/input/hid/formats.ts has it
/// for WebHID, so both take the same steps (see <see cref="SwitchProLink"/>): first the handshake,
/// then what is asked of it, paced. The reader gives it every input report, and asks it what to do:
/// write a report, then ask again, or wait until a time and ask again, unless a report comes first.
/// </summary>
public interface IPadLink
{
    /// <summary>Whether the handshake has ended.</summary>
    bool Done { get; }

    /// <summary>Once done: each stick axis's range, as the pad's own calibration gives it or
    /// failing that as a stick without one is taken.</summary>
    IReadOnlyList<AxisRange>? Sticks { get; }

    /// <summary>Once done: the motion sensors' calibration, where it is sound.</summary>
    MotionCalibration? Motion { get; }

    /// <summary>Once done: the colours the pad stores, where it stores them.</summary>
    PadColours? Colours { get; }

    /// <summary>What the pad's player lights show, as it last said, once it has: a new record each
    /// time they change.</summary>
    PlayerLightsState? PlayerLights { get; }

    /// <summary>Takes an input report the pad sent at <paramref name="t"/>, in
    /// microseconds.</summary>
    void Take(long t, byte id, ReadOnlySpan<byte> data);

    /// <summary>What to do at <paramref name="t"/>: the step it takes then.</summary>
    LinkStep Advance(long t);

    /// <summary>Whether it can set <paramref name="part"/> on this pad.</summary>
    bool Can(LinkWrites part);

    /// <summary>Asks for Vibrate's motors, each from 0 to 255; 0 and 0 stop them.</summary>
    void Rumble(int strong, int weak);

    /// <summary>Asks for a tone at <paramref name="hz"/> and <paramref name="amplitude"/>
    /// thousandths of the most on <paramref name="side"/>, the other at rest; an amplitude of 0
    /// stops it.</summary>
    void Tone(ToneSide side, int hz, int amplitude);

    /// <summary>Asks for the player lights lit and flashing, a bit each from player 1's.</summary>
    void SetPlayerLights(int lit, int flashing);

    /// <summary>Asks for the Home ring at a brightness from 0, out, to 15.</summary>
    void SetHome(int brightness);

    /// <summary>Asks to put back what was asked, where the pad said how it was: the actuators at
    /// rest, and the player lights as the pad said they were before they were first set. The Home
    /// ring, which no pad reports, stays as it was set, and so do player lights the pad never
    /// said.</summary>
    void PutBack();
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

    /// <summary>How the engine writes to its pads, to rumble them and set their lights and
    /// triggers, or null when it cannot.</summary>
    public IOutputReport? Output { get; init; }

    /// <summary>Whether its pads are also USB audio devices over USB whose third and fourth
    /// channels drive their actuators, as a DualSense is, so a reader may play tones on them as
    /// sound (see docs/plan.md, The DualSense's haptics).</summary>
    public bool HapticAudio { get; init; }

    /// <summary>Whether its controls are in a vendor-defined top-level collection, of usage page
    /// 0xff00 or above, as the Steam Controller's are beside the keyboard and mouse it acts as,
    /// rather than in a joystick's, gamepad's or multi-axis controller's: a reader opens such a
    /// collection by the model's ids, as SDL does.</summary>
    public bool VendorCollection { get; init; }

    /// <summary>For a model whose device carries pads through some of its USB interfaces alone, as
    /// the Steam Controller's Puck carries one through each of its interfaces 2 to 5, where SDL
    /// reads them: those interfaces' numbers. Null for a model read through any.</summary>
    public IReadOnlyList<int>? Interfaces { get; init; }

    /// <summary>For a model that sends its full report only once a host has shaken hands with it,
    /// as the Switch Pro Controller does: the link for a pad on a bus, whose descriptor declares
    /// the output reports given, each id to its length in bytes after the id, which shakes hands
    /// with it as the HID reader opens it and paces every write after.</summary>
    public Func<Bus, IReadOnlyDictionary<byte, int>, IPadLink>? Link { get; init; }

    /// <summary>The model with its sticks declared by a pad's own calibration, which its link
    /// read: each stick axis's range, in the order the model declares them.</summary>
    public Func<IReadOnlyList<AxisRange>, PadModel>? Calibrate { get; init; }

    /// <summary>For a model whose link reads what its player lights show: how many it
    /// has.</summary>
    public PlayerLightsInfo? PlayerLights { get; init; }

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
