using System.Text.Json.Serialization;

namespace Engine.Core;

// What the engine reads on stdin: one record per EngineCommand in web/src/lib/input/contract.ts.
// CommandParser decides whether a line is one of these, and how to answer it when it is not.

[JsonPolymorphic(TypeDiscriminatorPropertyName = "type")]
[JsonDerivedType(typeof(AttachCommand), "attach")]
[JsonDerivedType(typeof(DetachCommand), "detach")]
[JsonDerivedType(typeof(ClockCommand), "clock")]
[JsonDerivedType(typeof(StreamCommand), "stream")]
[JsonDerivedType(typeof(KeyboardCommand), "keyboard")]
[JsonDerivedType(typeof(RumbleCommand), "rumble")]
[JsonDerivedType(typeof(LightCommand), "light")]
[JsonDerivedType(typeof(TriggerCommand), "trigger")]
[JsonDerivedType(typeof(ToneCommand), "tone")]
public abstract record EngineCommand;

/// <summary>Start sending to a new page: hello, a device line per device, then the ack.</summary>
public sealed record AttachCommand : EngineCommand
{
    public required uint Req { get; init; }
}

/// <summary>Stop sending device lines, batches, rates and removals until the next attach.</summary>
public sealed record DetachCommand : EngineCommand
{
    public uint? Req { get; init; }
}

/// <summary>Ask for the engine's time, for the clock offset.</summary>
public sealed record ClockCommand : EngineCommand
{
    public required uint Req { get; init; }
}

/// <summary>Ask for one device's full stream, or its thinned one again.</summary>
public sealed record StreamCommand : EngineCommand
{
    public required uint Req { get; init; }

    public required long Id { get; init; }

    public required StreamMode Stream { get; init; }
}

/// <summary>Keyboard capture on with a map from control to key, a new map, or off with no
/// keys. <see cref="CommandParser"/> accepts only a map of known controls and keys.</summary>
public sealed record KeyboardCommand : EngineCommand
{
    public required uint Req { get; init; }

    public required Dictionary<string, string> Keys { get; init; }
}

/// <summary>
/// Sets one device's two motors for <c>durationUs</c>, in place of any rumble it had: strong is
/// the low-frequency motor and weak the high-frequency one, as the Gamepad API names them, and
/// all at 0 stop it at once; and on a pad with trigger motors, an Xbox One or Series pad's, those
/// too, <c>leftTrigger</c> and <c>rightTrigger</c> each from 0 to 65535, absent as 0, which only a
/// pad whose <c>caps.triggerRumble</c> is <c>write</c> takes. <see cref="CommandParser"/> accepts
/// only a duration from 1 to <see cref="Rumble.MaxDurationUs"/>.
/// </summary>
public sealed record RumbleCommand : EngineCommand
{
    public required uint Req { get; init; }

    public required long Id { get; init; }

    public required ushort Strong { get; init; }

    public required ushort Weak { get; init; }

    public ushort? LeftTrigger { get; init; }

    public ushort? RightTrigger { get; init; }

    public required long DurationUs { get; init; }

    /// <summary>Whether it names the trigger motors at all, even to stop them.</summary>
    public bool NamesTriggers => LeftTrigger is not null || RightTrigger is not null;
}

/// <summary>
/// Sets one device's light bar, its player lights, its Home ring, or several, until set again:
/// <c>light</c> its red, green and blue, each from 0 to 255; <c>players</c> from 0 to 31, a bit for
/// each from the left, with <c>flashing</c> the same way for those that flash; and <c>home</c> a
/// brightness from 0 to 15. <see cref="CommandParser"/> accepts only a command that sets at least
/// one, each within its range, with <c>flashing</c> only beside <c>players</c> and sharing no light
/// with them.
/// </summary>
public sealed record LightCommand : EngineCommand
{
    public required uint Req { get; init; }

    public required long Id { get; init; }

    public int[]? Light { get; init; }

    public int? Players { get; init; }

    public int? Flashing { get; init; }

    public int? Home { get; init; }
}

/// <summary>
/// Sets the effect on one device's left trigger, its right, or both, until set again: the
/// eleven bytes the pad takes, which the UI builds, in lowercase hexadecimal.
/// <see cref="CommandParser"/> accepts only eleven bytes written so.
/// </summary>
public sealed record TriggerCommand : EngineCommand
{
    public required uint Req { get; init; }

    public required long Id { get; init; }

    public required TriggerSide Side { get; init; }

    public required string Effect { get; init; }
}

/// <summary>Which adaptive trigger a trigger command sets.</summary>
[JsonConverter(typeof(WireEnumConverter<TriggerSide>))]
public enum TriggerSide
{
    [JsonStringEnumMemberName("left")]
    Left,

    [JsonStringEnumMemberName("right")]
    Right,

    [JsonStringEnumMemberName("both")]
    Both,
}

/// <summary>
/// Plays one frequency on one device's actuators, for the motor test, in place of any rumble or
/// tone it had: on <c>side</c>, the other at rest, at <c>hz</c> and <c>amplitude</c>, thousandths
/// of the most the actuators play safely, for <c>durationUs</c>; an amplitude of 0 stops it at
/// once. <see cref="CommandParser"/> accepts only a frequency from <see cref="Tone.LowestHz"/> to
/// <see cref="Tone.HighestHz"/>, an amplitude up to <see cref="Tone.MostAmplitude"/>, and a
/// duration from 1 to <see cref="Rumble.MaxDurationUs"/>.
/// </summary>
public sealed record ToneCommand : EngineCommand
{
    public required uint Req { get; init; }

    public required long Id { get; init; }

    public required ToneSide Side { get; init; }

    public required int Hz { get; init; }

    public required int Amplitude { get; init; }

    public required long DurationUs { get; init; }
}

/// <summary>Which actuators a tone plays on: a Switch Pro Controller's left, its right, or
/// both.</summary>
[JsonConverter(typeof(WireEnumConverter<ToneSide>))]
public enum ToneSide
{
    [JsonStringEnumMemberName("left")]
    Left,

    [JsonStringEnumMemberName("right")]
    Right,

    [JsonStringEnumMemberName("both")]
    Both,
}
