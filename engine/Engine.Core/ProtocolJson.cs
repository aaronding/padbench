using System.Text.Json.Serialization;

namespace Engine.Core;

/// <summary>
/// JSON for every message and command, generated at compile time: NativeAOT cannot use
/// reflection-based serialization.
///
/// The options are strict, because reading a line back must fail wherever the contract says it
/// is wrong: an unknown member, a missing required one, a null where the type allows none, or a
/// member named twice. Optional members are left out when absent, never written as null.
/// Out-of-order metadata lets <c>type</c> come anywhere in a command, as <c>{"req":4,"type":"clock"}</c>
/// may.
/// </summary>
[JsonSourceGenerationOptions(
    PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase,
    DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow,
    RespectNullableAnnotations = true,
    AllowDuplicateProperties = false,
    AllowOutOfOrderMetadataProperties = true)]
[JsonSerializable(typeof(EngineMessage))]
[JsonSerializable(typeof(EngineCommand))]
public sealed partial class ProtocolJson : JsonSerializerContext;
