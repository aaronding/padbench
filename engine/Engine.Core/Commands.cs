using System.Text.Json.Serialization;

namespace Engine.Core;

// What the engine reads on stdin: one record per EngineCommand in web/src/lib/input/contract.ts.
// CommandParser decides whether a line is one of these, and how to answer it when it is not.

[JsonPolymorphic(TypeDiscriminatorPropertyName = "type")]
[JsonDerivedType(typeof(AttachCommand), "attach")]
[JsonDerivedType(typeof(DetachCommand), "detach")]
[JsonDerivedType(typeof(ClockCommand), "clock")]
[JsonDerivedType(typeof(StreamCommand), "stream")]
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
