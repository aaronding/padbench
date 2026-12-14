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

/// <summary>
/// Whether the engine reads a pad's touch surface, motion sensors or battery: <c>read</c>, and the
/// device declares it; <c>after_switch</c>, the pad has it but its current report does not carry
/// it until the pad is switched to its full report, as a Bluetooth Sony pad in its reduced mode;
/// <c>none</c>, it cannot read it for this pad.
/// </summary>
[JsonConverter(typeof(WireEnumConverter<ExtraSupport>))]
public enum ExtraSupport
{
    [JsonStringEnumMemberName("read")]
    Read,

    [JsonStringEnumMemberName("after_switch")]
    AfterSwitch,

    [JsonStringEnumMemberName("none")]
    None,
}

/// <summary>
/// Whether the engine can write to a pad, to rumble it or set its lights or triggers:
/// <c>write</c>, it can; <c>after_switch</c>, it can, but the write switches the pad to its full
/// report until it is powered off, as a Bluetooth Sony pad in its reduced mode, so the page warns
/// before it asks; <c>none</c>, it cannot.
/// </summary>
[JsonConverter(typeof(WireEnumConverter<WriteSupport>))]
public enum WriteSupport
{
    [JsonStringEnumMemberName("write")]
    Write,

    [JsonStringEnumMemberName("after_switch")]
    AfterSwitch,

    [JsonStringEnumMemberName("none")]
    None,
}

/// <summary>Whether a battery is charging, as the pad says; <c>error</c> covers every fault it
/// reports, and <c>unknown</c> a status the engine cannot read.</summary>
[JsonConverter(typeof(WireEnumConverter<BatteryStatus>))]
public enum BatteryStatus
{
    [JsonStringEnumMemberName("discharging")]
    Discharging,

    [JsonStringEnumMemberName("charging")]
    Charging,

    [JsonStringEnumMemberName("full")]
    Full,

    [JsonStringEnumMemberName("error")]
    Error,

    [JsonStringEnumMemberName("unknown")]
    Unknown,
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

    /// <summary>True where the range is the decoder's default, taken where the pad keeps a
    /// calibration of its own that was not read (see <see cref="AxisRange.Assumed"/>); absent
    /// otherwise, never false.</summary>
    public bool? Assumed { get; init; }

    /// <summary>True where the range is the pad's own calibration, read from it, as a Switch Pro
    /// Controller's handshake reads it; absent otherwise, as beside <see cref="Assumed"/>, never
    /// false.</summary>
    public bool? Calibrated { get; init; }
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

    /// <summary>Whether the engine reads the pad's touch surface, motion sensors and battery.
    /// The engine says all three for every device; absent reads as <c>none</c>.</summary>
    public ExtraSupport? Touch { get; init; }

    public ExtraSupport? Motion { get; init; }

    public ExtraSupport? Battery { get; init; }

    /// <summary>Whether the engine can rumble the pad. The engine says it for every device;
    /// absent reads as <c>none</c>, as from an engine older than protocol 0.6.</summary>
    public WriteSupport? Rumble { get; init; }

    /// <summary>Whether the engine can set the pad's light bar, its player lights and its
    /// adaptive triggers' effects. The engine says them for every device; absent reads as
    /// <c>none</c>, as from an engine older than protocol 0.8.</summary>
    public WriteSupport? Light { get; init; }

    public WriteSupport? Players { get; init; }

    public WriteSupport? Triggers { get; init; }

    /// <summary>Whether the engine can set a Switch Pro Controller's Home ring, and play tones on
    /// its actuators for the motor test. The engine says them for every device; absent reads as
    /// <c>none</c>, as from an engine older than protocol 0.9.</summary>
    public WriteSupport? Home { get; init; }

    public WriteSupport? Tones { get; init; }

    /// <summary>Whether the engine reads what the pad's player lights show, as a Switch Pro
    /// Controller says when asked. The engine says it for every device; absent reads as
    /// <c>none</c>, as from an engine older than protocol 0.9.</summary>
    public ExtraSupport? PlayerLights { get; init; }

    /// <summary>Whether the engine can rumble the pad's trigger motors, as an Xbox One or Series
    /// pad has, beside its grips'. The engine says it for every pad XInput reads; absent reads as
    /// <c>none</c>, as from an engine older than protocol 0.10, and from every other pad, which has
    /// none.</summary>
    public WriteSupport? TriggerRumble { get; init; }

    /// <summary>Whether the engine reads the pad's touch sensors, as the Steam Controller's in its
    /// sticks and grips. The engine says it only for a pad that has them; absent reads as
    /// <c>none</c>, as from an engine older than protocol 0.13.</summary>
    [JsonPropertyName("capsense")]
    public ExtraSupport? CapSense { get; init; }
}

/// <summary>A touch surface: up to <c>contacts</c> fingers at once, each at a raw x from 0 to
/// <c>width</c> - 1 and y from 0 to <c>height</c> - 1, from the top left. <c>surfaces</c>, where
/// there are several of that size, as the Steam Controller's two trackpads, says how many: the
/// contacts are shared between them in order, the same number on each. Absent means one, as from
/// an engine older than protocol 0.12.</summary>
public sealed record TouchInfo
{
    public required string Raw { get; init; }

    public required int Contacts { get; init; }

    public required long Width { get; init; }

    public required long Height { get; init; }

    public int? Surfaces { get; init; }
}

/// <summary>A pad's gyroscope and accelerometer, sent raw and uncalibrated as signed 16-bit
/// values, with their nominal full scale (a raw 32768 is <c>gyroRange</c> degrees a second, or
/// <c>accelRange</c> g), and the sensors' own clock when the pad reports one.</summary>
public sealed record MotionInfo
{
    public required string Raw { get; init; }

    public required long GyroRange { get; init; }

    public required long AccelRange { get; init; }

    public MotionClock? Clock { get; init; }
}

/// <summary>The motion sensors' clock: its ticks a second, and the bits it counts in before it
/// wraps to 0.</summary>
public sealed record MotionClock
{
    public required long Hz { get; init; }

    public required int Bits { get; init; }
}

/// <summary>A battery, whose level reads from 0 to <c>max</c>.</summary>
public sealed record BatteryInfo
{
    public required string Raw { get; init; }

    public required long Max { get; init; }
}

/// <summary>A battery's level, from 0 to its declared maximum, and its status.</summary>
public sealed record BatteryState
{
    public required long Level { get; init; }

    public required BatteryStatus Status { get; init; }
}

/// <summary>A battery's reading at <c>t</c>, in a batch when it changed.</summary>
public sealed record BatteryReading
{
    public required long T { get; init; }

    public required long Level { get; init; }

    public required BatteryStatus Status { get; init; }
}

/// <summary>The colours a pad stores of itself, as a Switch Pro Controller does: its body's and
/// its buttons', and its grips', the left's then the right's, where it stores those too, each as
/// red, green and blue from 0 to 255.</summary>
public sealed record PadColours
{
    public required int[] Body { get; init; }

    public required int[] Buttons { get; init; }

    public int[][]? Grips { get; init; }
}

/// <summary>SDL3's capsense: a touch sensor a pad may have, in SDL's order: the top of the left
/// stick and of the right, and the left grip and the right.</summary>
[JsonConverter(typeof(WireEnumConverter<CapSense>))]
public enum CapSense
{
    [JsonStringEnumMemberName("left_stick")]
    LeftStick,

    [JsonStringEnumMemberName("right_stick")]
    RightStick,

    [JsonStringEnumMemberName("left_grip")]
    LeftGrip,

    [JsonStringEnumMemberName("right_grip")]
    RightGrip,
}

/// <summary>A pad's touch sensors, as the Steam Controller's: which it has, each once, in the
/// order their bits run in its state and rows. <c>raw</c> says where they sit in the
/// report.</summary>
public sealed record CapSenseInfo
{
    public required string Raw { get; init; }

    public required CapSense[] Sensors { get; init; }
}

/// <summary>Player lights the engine reads, as a Switch Pro Controller's: how many the pad
/// has.</summary>
public sealed record PlayerLightsInfo
{
    public required int Count { get; init; }
}

/// <summary>What a pad's player lights show: those lit and those flashing, a bit each from player
/// 1's, each below 2 to the power of the declared count, and never both for one, since a light
/// both lit and flashing shows lit.</summary>
public sealed record PlayerLightsState
{
    public required int Lit { get; init; }

    public required int Flashing { get; init; }
}

/// <summary>What a pad's player lights show from <c>t</c>, in a batch when it changed.</summary>
public sealed record PlayerLightsReading
{
    public required long T { get; init; }

    public required int Lit { get; init; }

    public required int Flashing { get; init; }
}

/// <summary>
/// What a HID device reports of its report descriptor: its product name, and each top-level
/// collection's usage page and usage with the input reports it declares, each as
/// <c>[id, bytes after the id]</c>, and the items those reports are made of.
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

    /// <summary>Every item of its input reports, in the order the descriptor declares them within
    /// each report, padding included: what a generic pad is read by. Absent from an engine older
    /// than protocol 0.7.</summary>
    public HidItem[]? Items { get; init; }
}

/// <summary>
/// One main item of an input report, in the names of WebHID's <c>HIDReportItem</c>: its
/// <c>reportCount</c> fields of <c>reportSize</c> bits each follow the item before it in the same
/// report, the first from the first bit after the report id. Its usages are extended ones, the
/// usage page in the high 16 bits: one per field in <c>usages</c>, the last standing for any fields
/// after it, or a range; a constant item, padding, has none. Its logical range is signed.
/// </summary>
public sealed record HidItem
{
    public required byte ReportId { get; init; }

    public required int ReportSize { get; init; }

    public required int ReportCount { get; init; }

    public uint[]? Usages { get; init; }

    public uint? UsageMinimum { get; init; }

    public uint? UsageMaximum { get; init; }

    public required int LogicalMinimum { get; init; }

    public required int LogicalMaximum { get; init; }

    public required bool IsConstant { get; init; }

    /// <summary>An array's fields each hold the index of a usage in effect, rather than one
    /// usage's value.</summary>
    public required bool IsArray { get; init; }

    public required bool IsAbsolute { get; init; }

    public required bool HasNull { get; init; }
}

/// <summary>A raw input report: when it arrived, its report id, and the bytes after the id in
/// lowercase hexadecimal.</summary>
public sealed record WireReport
{
    public required long T { get; init; }

    public required byte Id { get; init; }

    public required string Data { get; init; }
}

/// <summary>A device's held buttons, by index, and every axis's raw value, in declared order;
/// and, from a device that declares them, its latest touch and motion values without their time,
/// its battery's reading, what its player lights show, once the pad has said, and its touch
/// sensors touched, a bit each in their declared order.</summary>
public sealed record DeviceState
{
    public required int[] Held { get; init; }

    public required long[] Axes { get; init; }

    public long[]? Touch { get; init; }

    public long[]? Motion { get; init; }

    public BatteryState? Battery { get; init; }

    public PlayerLightsState? PlayerLights { get; init; }

    [JsonPropertyName("capsense")]
    public int? CapSense { get; init; }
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
[JsonDerivedType(typeof(KeyboardMessage), "keyboard")]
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

    /// <summary>Its touch surface, motion sensors, battery, player lights and touch sensors, each
    /// declared exactly when <c>caps</c> says the engine reads it.</summary>
    public TouchInfo? Touch { get; init; }

    public MotionInfo? Motion { get; init; }

    public BatteryInfo? Battery { get; init; }

    public PlayerLightsInfo? PlayerLights { get; init; }

    [JsonPropertyName("capsense")]
    public CapSenseInfo? CapSense { get; init; }

    /// <summary>The colours it stores of itself, where it does and the engine read them.</summary>
    public PadColours? Colours { get; init; }

    public required Capabilities Caps { get; init; }

    public required DeviceState State { get; init; }

    public required long N { get; init; }

    public required StreamMode Stream { get; init; }

    /// <summary>A HID device's report descriptor, as the HID reader sees it.</summary>
    public HidDescription? Hid { get; init; }

    /// <summary>The keyboard, read as a controller: only ever true, and absent otherwise.</summary>
    public bool? Keyboard { get; init; }
}

/// <summary>One device's input since its last batch. <c>b</c> rows are <c>[t, index, value]</c>,
/// <c>a</c> rows are <c>[t, ...values]</c>, and <c>n</c> is the number of the first change in
/// <c>b</c>. <c>r</c>, from a HID device, holds the latest raw report of each report id since
/// the last batch. <c>c</c> and <c>m</c> hold touch and motion rows, <c>[t, ...values]</c>,
/// <c>p</c> the battery's reading when it changed, <c>l</c> what the player lights show when the
/// pad said something new, and <c>k</c> every change of the touch sensors touched,
/// <c>[t, touched]</c>, never thinned, each only when there is something to carry.</summary>
public sealed record BatchMessage : EngineMessage
{
    public required long Id { get; init; }

    public required long N { get; init; }

    public required long[][] B { get; init; }

    public required long[][] A { get; init; }

    public WireReport[]? R { get; init; }

    public long[][]? C { get; init; }

    public long[][]? M { get; init; }

    public BatteryReading? P { get; init; }

    public PlayerLightsReading? L { get; init; }

    public long[][]? K { get; init; }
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

/// <summary>Whether the engine is capturing keys, in answer to every keyboard command it carries
/// out, attached or not; the host follows it for the tray.</summary>
public sealed record KeyboardMessage : EngineMessage
{
    public required bool On { get; init; }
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
