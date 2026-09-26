using System.Text.Json.Serialization;

namespace Engine.Core;

/// <summary>
/// Why a command was rejected, or something failed; <c>ok</c> when nothing did. Exactly the
/// contract's <c>REASON_CODES</c>, in its order, and exactly the codes used across
/// shared/protocol/messages/, which a test checks.
/// </summary>
[JsonConverter(typeof(WireEnumConverter<ReasonCode>))]
public enum ReasonCode
{
    [JsonStringEnumMemberName("ok")]
    Ok,

    /// <summary><c>type</c> is a string that names no command.</summary>
    [JsonStringEnumMemberName("unknown_command")]
    UnknownCommand,

    /// <summary>Any other rejected command.</summary>
    [JsonStringEnumMemberName("invalid_command")]
    InvalidCommand,

    /// <summary>A command line over <see cref="EngineProtocol.MaxCommandBytes"/>.</summary>
    [JsonStringEnumMemberName("line_too_long")]
    LineTooLong,

    /// <summary>Neither XInput DLL could be loaded, so the engine reads no XInput pads.</summary>
    [JsonStringEnumMemberName("xinput_unavailable")]
    XinputUnavailable,
}
