namespace Engine.Core.Hid;

// What the engine writes to a pad through its output report, as web/src/lib/input/hid/formats.ts
// has it for WebHID: the report that sets a model's motors and, where the model has them, its
// lights and adaptive triggers, from what the engine has set on the pad. Each write flags only the
// parts it is for, so the pad keeps the rest. Both are checked against
// shared/fixtures/hid/dualsense-output.json and dualshock4-output.json, byte for byte.

/// <summary>The parts of a pad's output report one write sets: those of
/// <see cref="OutputState"/>; <c>Setup</c>, which hands a DualSense's light bar from its own
/// startup show to the computer; and <c>Audio</c>, the report that sets nothing, which hands a
/// DualSense's actuators back from the rumble to its audio.</summary>
[Flags]
public enum OutputParts
{
    None = 0,
    Motors = 1,
    Light = 2,
    Players = 4,
    Left = 8,
    Right = 16,
    Setup = 32,
    Audio = 64,
}

/// <summary>What the engine has set on a pad through its output report, as it now stands: each
/// part once it has set it, and null until then, while the pad keeps its own.</summary>
public sealed record OutputState
{
    /// <summary>The low-frequency motor and the high-frequency one, from 0 to 255.</summary>
    public (byte Strong, byte Weak)? Motors { get; set; }

    /// <summary>The light bar's red, green and blue.</summary>
    public (byte Red, byte Green, byte Blue)? Light { get; set; }

    /// <summary>The player lights lit, a bit each from the left: a DualSense's five.</summary>
    public byte? Players { get; set; }

    /// <summary>Each adaptive trigger's effect, its eleven bytes, as the UI builds them.</summary>
    public byte[]? Left { get; set; }

    public byte[]? Right { get; set; }
}

/// <summary>What a model's output report sets beyond the motors; <c>Setup</c> where its light bar
/// must be handed over, in a report of its own, before the first colour is written.</summary>
public sealed record OutputSets(bool Light, bool Players, bool Triggers, bool Setup);

/// <summary>
/// How the engine writes to a model: the output report that sets its motors and, as
/// <see cref="Sets"/> says, its lights and adaptive triggers, on each bus it can, and the feature
/// report a pad is asked for once, before the first, which may decide how the report is written.
/// </summary>
public interface IOutputReport
{
    /// <summary>The feature report to read once, before a pad's first output report, or null for
    /// none.</summary>
    byte? Feature { get; }

    OutputSets Sets { get; }

    /// <summary>The report's length in bytes on <paramref name="bus"/>, its id included, or null
    /// when the engine cannot write to the model there.</summary>
    int? Length(Bus bus);

    /// <summary>
    /// Writes the report that sets <paramref name="parts"/> from <paramref name="state"/>, and any
    /// other part the model wants set beside them, into <paramref name="report"/>, which is zeroed
    /// and at least <see cref="Length"/> bytes long, leaving any bytes past that length zero.
    /// <paramref name="feature"/> is the feature report as the pad gave it, its id first, or empty
    /// when it gave none; <paramref name="sequence"/> counts the reports written to the pad before
    /// this one.
    /// </summary>
    void Write(Span<byte> report, Bus bus, OutputState state, OutputParts parts, ReadOnlySpan<byte> feature, int sequence);
}

/// <summary>An adaptive trigger's effect: its length, and Off's bytes, which hand a trigger back
/// as the pad starts. The UI builds every other effect (web/src/lib/model/trigger-effects.ts).</summary>
public static class TriggerEffect
{
    public const int Length = 11;

    public static ReadOnlySpan<byte> Off => [0x05, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
}
