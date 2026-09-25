using System.Text.Json.Serialization;

namespace Engine.Core;

/// <summary>
/// The line the engine writes first, saying who it is. A placeholder: the thin slice replaces it
/// with the contract's real <c>hello</c>.
/// </summary>
public sealed record HelloMessage(string Type, string Engine)
{
    public static HelloMessage For(string engineVersion) => new("hello", engineVersion);
}

/// <summary>
/// JSON for every engine message, generated at compile time. NativeAOT cannot use reflection-based
/// serialization, so every message type is listed here.
/// </summary>
[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
[JsonSerializable(typeof(HelloMessage))]
public sealed partial class MessageJson : JsonSerializerContext;
