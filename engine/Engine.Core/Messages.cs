using System.Text.Json.Serialization;

namespace Engine.Core;

// The engine's wire messages: one record per EngineMessage in web/src/lib/input/contract.ts, which
// is the source of truth for every name, optional field and closed list here. The engine only
// writes them, but the tests read shared/protocol/ back through the same records, so required
// members and ProtocolJson's strict options make a line with a missing or unknown field fail.
//
// Numbers follow the contract's rules: times, seq, ids, raw axis values and change counts are
// longs, req is a uint (0 to 4294967295), and vendor and product ids are ushorts, so a value out
// of range cannot be read or written.

/// <summary>How a device is connected, when the source knows.</summary>
[JsonConverter(typeof(WireEnumConverter<Bus>))]
public enum Bus
{
    [JsonStringEnumMemberName("usb")]
    Usb,

    [JsonStringEnumMemberName("bluetooth")]
    Bluetooth,

    [JsonStringEnumMemberName("dongle")]
    Dongle,

    [JsonStringEnumMemberName("unknown")]
    Unknown,
}

/// <summary>How a report rate was counted, which decides what it is worth.</summary>
[JsonConverter(typeof(WireEnumConverter<RateKind>))]
public enum RateKind
{
    [JsonStringEnumMemberName("reports")]
    Reports,

    [JsonStringEnumMemberName("state_changes")]
    StateChanges,

    [JsonStringEnumMemberName("capped")]
    Capped,
}

/// <summary>A device's <c>caps.reportRate</c>: a <see cref="RateKind"/>, or <c>none</c> when the
/// source cannot count it.</summary>
[JsonConverter(typeof(WireEnumConverter<ReportRate>))]
public enum ReportRate
{
    [JsonStringEnumMemberName("reports")]
    Reports,

    [JsonStringEnumMemberName("state_changes")]
    StateChanges,

    [JsonStringEnumMemberName("capped")]
    Capped,

    [JsonStringEnumMemberName("none")]
    None,
}

/// <summary>A device's stream: thinned, unless a panel asked for every sample (later).</summary>
[JsonConverter(typeof(WireEnumConverter<StreamMode>))]
public enum StreamMode
{
    [JsonStringEnumMemberName("thinned")]
    Thinned,

    [JsonStringEnumMemberName("full")]
    Full,
}

[JsonConverter(typeof(WireEnumConverter<LogLevel>))]
public enum LogLevel
{
    [JsonStringEnumMemberName("info")]
    Info,

    [JsonStringEnumMemberName("warn")]
    Warn,

    [JsonStringEnumMemberName("error")]
    Error,
}

/// <summary>
/// Reads and writes an enum by its wire names only. The default converter also takes numbers,
/// which the contract never sends, so a line carrying one would slip through the tests.
/// </summary>
public sealed class WireEnumConverter<TEnum>()
    : JsonStringEnumConverter<TEnum>(namingPolicy: null, allowIntegerValues: false)
    where TEnum : struct, Enum;

/// <summary>A button the device has. <c>raw</c> is what the device or API calls it, such as the
/// XInput bit.</summary>
public sealed record ButtonInfo
{
    public required string Id { get; init; }

    public string? Raw { get; init; }
}

/// <summary>An axis the device has, with its raw range and the raw value at rest.</summary>
public sealed record AxisInfo
{
    public required string Id { get; init; }

    public required string Raw { get; init; }

    public required long Min { get; init; }

    public required long Max { get; init; }

    public required long Center { get; init; }

    public required bool Inverted { get; init; }
}

/// <summary>
/// Whether every press and release arrives (<c>complete</c>), or the source polls and can miss a
/// press and release inside one interval (<c>sampled</c>).
/// </summary>
[JsonPolymorphic(TypeDiscriminatorPropertyName = "kind")]
[JsonDerivedType(typeof(CompleteButtonChanges), "complete")]
[JsonDerivedType(typeof(SampledButtonChanges), "sampled")]
public abstract record ButtonChanges;

public sealed record CompleteButtonChanges : ButtonChanges;

public sealed record SampledButtonChanges : ButtonChanges
{
    public required long IntervalUs { get; init; }
}

/// <summary>What the engine can measure for one device.</summary>
public sealed record Capabilities
{
    public required ButtonChanges ButtonChanges { get; init; }

    public required ReportRate ReportRate { get; init; }
}

/// <summary>
/// What a HID device reports of its report descriptor: its product name, and each top-level
/// collection's usage page and usage with the input reports it declares, each as
/// <c>[id, bytes after the id]</c>.
/// </summary>
public sealed record HidDescription
{
    public required string ProductName { get; init; }

    public required HidTopLevel[] Collections { get; init; }
}

/// <summary>One top-level collection of a HID report descriptor.</summary>
public sealed record HidTopLevel
{
    public required ushort UsagePage { get; init; }

    public required ushort Usage { get; init; }

    public required int[][] InputReports { get; init; }
}

/// <summary>A raw input report: when it arrived, its report id, and the bytes after the id in
/// lowercase hexadecimal.</summary>
public sealed record WireReport
{
    public required long T { get; init; }

    public required byte Id { get; init; }

    public required string Data { get; init; }
}

/// <summary>A device's held buttons, by index, and every axis's raw value, in declared order.</summary>
public sealed record DeviceState
{
    public required int[] Held { get; init; }

    public required long[] Axes { get; init; }
}

/// <summary>Every line the engine writes. The <c>type</c> member names the record.</summary>
[JsonPolymorphic(TypeDiscriminatorPropertyName = "type")]
[JsonDerivedType(typeof(HelloMessage), "hello")]
[JsonDerivedType(typeof(DeviceMessage), "device")]
[JsonDerivedType(typeof(BatchMessage), "batch")]
[JsonDerivedType(typeof(RateMessage), "rate")]
[JsonDerivedType(typeof(RemovedMessage), "removed")]
[JsonDerivedType(typeof(GapMessage), "gap")]
[JsonDerivedType(typeof(LogMessage), "log")]
[JsonDerivedType(typeof(AckMessage), "ack")]
[JsonDerivedType(typeof(ClockMessage), "clock")]
public abstract record EngineMessage
{
    /// <summary>
    /// The line's number, one more than the line before. Only the writer thread sets it, as it
    /// writes the line, because seq counts lines in the order they reach stdout; whoever makes a
    /// message leaves it at 0.
    /// </summary>
    [JsonRequired]
    [JsonPropertyOrder(-1)]
    public long Seq { get; set; }
}

/// <summary>The first answer to <c>attach</c>: who the engine is, and its time as it read the
/// attach line.</summary>
public sealed record HelloMessage : EngineMessage
{
    public required uint Req { get; init; }

    public required string Session { get; init; }

    public required string Protocol { get; init; }

    public required string Engine { get; init; }

    public required long T { get; init; }

    public required bool Keyboard { get; init; }
}

/// <summary>A device, with its state at <c>t</c> and how many button changes it has made.</summary>
public sealed record DeviceMessage : EngineMessage
{
    public required long Id { get; init; }

    public required long T { get; init; }

    public string? Name { get; init; }

    public ushort? Vendor { get; init; }

    public ushort? Product { get; init; }

    public required Bus Bus { get; init; }

    public required ButtonInfo[] Buttons { get; init; }

    public required AxisInfo[] Axes { get; init; }

    public required Capabilities Caps { get; init; }

    public required DeviceState State { get; init; }

    public required long N { get; init; }

    public required StreamMode Stream { get; init; }

    /// <summary>A HID device's report descriptor, as the HID reader sees it.</summary>
    public HidDescription? Hid { get; init; }
}

/// <summary>One device's input since its last batch. <c>b</c> rows are <c>[t, index, value]</c>,
/// <c>a</c> rows are <c>[t, ...values]</c>, and <c>n</c> is the number of the first change in
/// <c>b</c>. <c>r</c>, from a HID device, holds the latest raw report of each report id since
/// the last batch.</summary>
public sealed record BatchMessage : EngineMessage
{
    public required long Id { get; init; }

    public required long N { get; init; }

    public required long[][] B { get; init; }

    public required long[][] A { get; init; }

    public WireReport[]? R { get; init; }
}

/// <summary>A device's report rate, counted over the <c>windowUs</c> ending at <c>t</c>.</summary>
public sealed record RateMessage : EngineMessage
{
    public required long Id { get; init; }

    public required long T { get; init; }

    public required long Hz { get; init; }

    public required RateKind Kind { get; init; }

    public required long WindowUs { get; init; }
}

/// <summary>The device is gone, after its last batch.</summary>
public sealed record RemovedMessage : EngineMessage
{
    public required long Id { get; init; }

    public required long T { get; init; }
}

/// <summary>Axis rows from <c>from</c> to <c>to</c> were dropped because a bounded queue was
/// full.</summary>
public sealed record GapMessage : EngineMessage
{
    public required long Id { get; init; }

    public required long From { get; init; }

    public required long To { get; init; }
}

/// <summary>
/// Something for the log. The message is an English diagnostic, never UI text, and never carries
/// what a command line held: later commands carry key sets, and key codes must never reach a log.
/// </summary>
public sealed record LogMessage : EngineMessage
{
    public required LogLevel Level { get; init; }

    public required string Message { get; init; }

    public ReasonCode? Code { get; init; }
}

/// <summary>The answer to a command that carried a readable <c>req</c>, except an accepted
/// <c>clock</c>.</summary>
public sealed record AckMessage : EngineMessage
{
    public required uint Req { get; init; }

    public required bool Ok { get; init; }

    public required ReasonCode Code { get; init; }
}

/// <summary>The answer to an accepted <c>clock</c>: the engine's time as it read the line.</summary>
public sealed record ClockMessage : EngineMessage
{
    public required uint Req { get; init; }

    public required long T { get; init; }
}
