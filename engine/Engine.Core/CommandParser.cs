using System.Buffers;
using System.Buffers.Text;
using System.Collections.Frozen;
using System.Text;
using System.Text.Json;

namespace Engine.Core;

/// <summary>What a command line turned out to be.</summary>
public abstract record CommandParseResult;

/// <summary>A command the engine carries out.</summary>
public sealed record AcceptedCommand(EngineCommand Command) : CommandParseResult;

/// <summary>
/// A rejected command. With a readable <paramref name="Req"/> it is answered with an ack carrying
/// <paramref name="Code"/>; without one, with a log line carrying <paramref name="Code"/> and
/// <paramref name="Message"/>.
/// </summary>
public sealed record RejectedCommand(uint? Req, ReasonCode Code, string Message) : CommandParseResult;

/// <summary>
/// Decides what each command line is, following the contract's rules for answers.
///
/// A command's <c>req</c> is readable when the line is within the limit, is exactly one JSON
/// object with no member named twice, and its top-level <c>req</c> is an integer from 0 to
/// 4294967295, written as plain digits. Only then can a rejection be acked, since the ack must
/// carry the page's own req; otherwise the rejection goes to the log.
///
/// The codes: <c>unknown_command</c> when <c>type</c> is a string that names no command,
/// <c>line_too_long</c> over the limit, and <c>invalid_command</c> for everything else, among it a
/// keyboard command whose keys are not a map, a rumble command whose duration is out of range, a
/// light command that sets nothing, sets a value out of range, or flashes lights without its
/// players or among them, a trigger command whose effect is not eleven bytes in lowercase
/// hexadecimal, and a tone command whose frequency, amplitude or duration is out of range. No
/// message ever quotes the line.
///
/// Member names are compared by the parser's own reading, not System.Text.Json's. JSON allows an
/// escaped lone surrogate, such as <c>"\ud800"</c>, anywhere a string goes, and .NET refuses to
/// decode one: its duplicate check and its property lookups throw on such a name instead of
/// answering. Read here as the UTF-16 code units it spells, the name is just a name, and two
/// names are the same exactly when a browser's JSON.parse would say so.
/// </summary>
public static class CommandParser
{
    /// <summary>
    /// Deep enough that nesting alone never fails a line within the limit, since each level takes
    /// at least two bytes. The default of 64 would fail a deeply nested unknown member before the
    /// line's readable req was seen, and send its answer to the log instead of an ack.
    /// </summary>
    private const int MaxDepth = EngineProtocol.MaxCommandBytes / 2;

    private static readonly JsonReaderOptions ReaderOptions = new() { MaxDepth = MaxDepth };

    /// <summary>The digits of lowercase hexadecimal, which a trigger effect is written in.</summary>
    private static readonly SearchValues<char> LowerHex = SearchValues.Create("0123456789abcdef");

    /// <summary>The commands' <c>type</c> names, from the records' own declarations.</summary>
    private static readonly FrozenSet<string> Types = ProtocolJson.Default.EngineCommand
        .PolymorphismOptions!.DerivedTypes
        .Select(derived => (string)derived.TypeDiscriminator!)
        .ToFrozenSet(StringComparer.Ordinal);

    public static CommandParseResult Parse(in CommandLine line)
    {
        switch (line.Status)
        {
            case LineStatus.TooLong:
                return new RejectedCommand(
                    null,
                    ReasonCode.LineTooLong,
                    $"Skipped a command line longer than {EngineProtocol.MaxCommandBytes} bytes.");
            case LineStatus.InvalidUtf8:
                return new RejectedCommand(
                    null,
                    ReasonCode.InvalidCommand,
                    "Skipped a command line that was not valid UTF-8.");
        }

        Outline outline;
        try
        {
            outline = Outline.Read(line.Bytes);
        }
        catch (JsonException)
        {
            return new RejectedCommand(
                null,
                ReasonCode.InvalidCommand,
                "Skipped a command that was not valid JSON.");
        }

        if (!outline.IsObject)
        {
            return new RejectedCommand(
                null,
                ReasonCode.InvalidCommand,
                "Skipped a command that was not a JSON object.");
        }

        if (outline.NamesAMemberTwice)
        {
            return new RejectedCommand(
                null,
                ReasonCode.InvalidCommand,
                "Skipped a command that named a member twice.");
        }

        uint? req = outline.Req;
        if (outline.Type is not { } type)
        {
            return new RejectedCommand(
                req,
                ReasonCode.InvalidCommand,
                "Skipped a command without a type.");
        }

        if (!Types.Contains(type))
        {
            return new RejectedCommand(req, ReasonCode.UnknownCommand, "Skipped an unknown command.");
        }

        // Checked before the serializer sees it, because a req that is there but unreadable is
        // answered in the log, not with an ack the page could not match.
        if (outline.HasReq && req is null)
        {
            return new RejectedCommand(
                null,
                ReasonCode.InvalidCommand,
                "Skipped a command whose req was not an integer from 0 to 4294967295.");
        }

        EngineCommand command;
        try
        {
            command = JsonSerializer.Deserialize(line.Bytes, ProtocolJson.Default.EngineCommand)!;
        }
        catch (Exception)
        {
            // Mostly a JsonException, but the serializer also decodes every name it meets, and
            // throws InvalidOperationException for an unknown member named with a lone surrogate.
            // Whatever it throws, the req is readable by now, so the page gets its ack.
            return new RejectedCommand(
                req,
                ReasonCode.InvalidCommand,
                "Skipped a command with a missing, unknown or mistyped field.");
        }

        // Never quoting the keys: key codes must not reach a log.
        if (command is KeyboardCommand keyboard && !Keyboard.IsMap(keyboard.Keys))
        {
            return new RejectedCommand(
                req,
                ReasonCode.InvalidCommand,
                "Skipped a keyboard command whose keys were not a map of known controls and keys.");
        }

        if (command is RumbleCommand rumble && rumble.DurationUs is < 1 or > Rumble.MaxDurationUs)
        {
            return new RejectedCommand(
                req,
                ReasonCode.InvalidCommand,
                $"Skipped a rumble command whose durationUs was not from 1 to {Rumble.MaxDurationUs}.");
        }

        if (command is LightCommand light && LightProblem(light) is { } problem)
        {
            return new RejectedCommand(req, ReasonCode.InvalidCommand, $"Skipped a light command {problem}.");
        }

        if (command is TriggerCommand trigger && !IsEffect(trigger.Effect))
        {
            return new RejectedCommand(
                req,
                ReasonCode.InvalidCommand,
                "Skipped a trigger command whose effect was not eleven bytes in lowercase hexadecimal.");
        }

        if (command is ToneCommand tone && ToneProblem(tone) is { } wrong)
        {
            return new RejectedCommand(req, ReasonCode.InvalidCommand, $"Skipped a tone command {wrong}.");
        }

        return new AcceptedCommand(command);
    }

    /// <summary>What is wrong with a light command, as the end of a sentence, or null.</summary>
    private static string? LightProblem(LightCommand command)
    {
        if (command.Flashing is not null && command.Players is null)
        {
            return "whose flashing came without its players";
        }

        if (command.Light is null && command.Players is null && command.Home is null)
        {
            return "that set neither the light bar, the player lights nor the Home ring";
        }

        if (command.Light is { } light && (light.Length != 3 || light.Any(value => value is < 0 or > 255)))
        {
            return "whose light was not a red, a green and a blue from 0 to 255";
        }

        if (command.Players is < 0 or > 31 || command.Flashing is < 0 or > 31)
        {
            return "whose players or flashing were not from 0 to 31";
        }

        if ((command.Players & command.Flashing) is not (null or 0))
        {
            return "whose flashing named a light its players lit";
        }

        return command.Home is < 0 or > 15 ? "whose home was not from 0 to 15" : null;
    }

    /// <summary>What is wrong with a tone command, as the end of a sentence, or null.</summary>
    private static string? ToneProblem(ToneCommand command)
    {
        if (command.Hz is < Tone.LowestHz or > Tone.HighestHz)
        {
            return $"whose hz was not from {Tone.LowestHz} to {Tone.HighestHz}";
        }

        if (command.Amplitude is < 0 or > Tone.MostAmplitude)
        {
            return $"whose amplitude was not from 0 to {Tone.MostAmplitude}";
        }

        return command.DurationUs is < 1 or > Rumble.MaxDurationUs
            ? $"whose durationUs was not from 1 to {Rumble.MaxDurationUs}"
            : null;
    }

    /// <summary>Whether a trigger effect is eleven bytes in lowercase hexadecimal, as the pad
    /// takes them.</summary>
    private static bool IsEffect(string effect) =>
        effect.Length == 2 * Hid.TriggerEffect.Length && effect.AsSpan().IndexOfAnyExcept(LowerHex) < 0;

    /// <summary>
    /// What the answer turns on, from one pass over the line: whether it is one JSON value, and an
    /// object; whether any object in it names a member twice; and its top-level <c>type</c> and
    /// <c>req</c>. Reading it throws <see cref="JsonException"/> when the line is not JSON, and
    /// nothing else, since no name or string is ever decoded by System.Text.Json.
    /// </summary>
    private readonly record struct Outline(bool IsObject, bool NamesAMemberTwice, string? Type, bool HasReq, uint? Req)
    {
        public static Outline Read(byte[] bytes)
        {
            var reader = new Utf8JsonReader(bytes, ReaderOptions);

            // The names seen in each open object, innermost last; null for an array.
            var open = new Stack<HashSet<string>?>();
            bool isObject = false;
            bool twice = false;
            string? type = null;
            bool hasReq = false;
            uint? req = null;
            string? member = null;

            // The reader rejects an empty line, and anything after the first value, by itself.
            while (reader.Read())
            {
                if (member is not null)
                {
                    // The value of a top-level member.
                    if (member == "type" && reader.TokenType == JsonTokenType.String)
                    {
                        type = Text(ref reader);
                    }
                    else if (member == "req")
                    {
                        hasReq = true;
                        req = Readable(ref reader);
                    }

                    member = null;
                }

                switch (reader.TokenType)
                {
                    case JsonTokenType.StartObject:
                        isObject |= reader.CurrentDepth == 0;
                        open.Push(new HashSet<string>(StringComparer.Ordinal));
                        break;
                    case JsonTokenType.StartArray:
                        open.Push(null);
                        break;
                    case JsonTokenType.EndObject:
                    case JsonTokenType.EndArray:
                        open.Pop();
                        break;
                    case JsonTokenType.PropertyName:
                        string name = Text(ref reader);
                        twice |= !open.Peek()!.Add(name);
                        member = reader.CurrentDepth == 1 ? name : null;
                        break;
                }
            }

            return new Outline(isObject, twice, type, hasReq, req);
        }

        /// <summary>A string or name as the UTF-16 code units it spells, lone surrogates
        /// included. The reader has already checked every escape.</summary>
        private static string Text(ref Utf8JsonReader reader)
        {
            ReadOnlySpan<byte> raw = reader.ValueSpan;
            if (!reader.ValueIsEscaped)
            {
                return Encoding.UTF8.GetString(raw);
            }

            var text = new StringBuilder(raw.Length);
            while (true)
            {
                int slash = raw.IndexOf((byte)'\\');
                text.Append(Encoding.UTF8.GetString(slash < 0 ? raw : raw[..slash]));
                if (slash < 0)
                {
                    return text.ToString();
                }

                byte escape = raw[slash + 1];
                if (escape == (byte)'u')
                {
                    _ = Utf8Parser.TryParse(raw.Slice(slash + 2, 4), out ushort unit, out _, 'X');
                    text.Append((char)unit);
                    raw = raw[(slash + 6)..];
                }
                else
                {
                    text.Append(escape switch
                    {
                        (byte)'b' => '\b',
                        (byte)'f' => '\f',
                        (byte)'n' => '\n',
                        (byte)'r' => '\r',
                        (byte)'t' => '\t',
                        _ => (char)escape,
                    });
                    raw = raw[(slash + 2)..];
                }
            }
        }

        /// <summary>The req, when it is plain digits within a uint's range: no sign, fraction or
        /// exponent.</summary>
        private static uint? Readable(ref Utf8JsonReader reader) =>
            reader.TokenType == JsonTokenType.Number
            && !reader.ValueIsEscaped
            && reader.ValueSpan.IndexOfAnyExceptInRange((byte)'0', (byte)'9') < 0
            && reader.TryGetUInt32(out uint value)
                ? value
                : null;
    }
}
