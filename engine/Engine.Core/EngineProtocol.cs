using System.Reflection;
using System.Security.Cryptography;

namespace Engine.Core;

/// <summary>The protocol's constants, from web/src/lib/input/contract.ts, and who this engine
/// is.</summary>
public static class EngineProtocol
{
    /// <summary>The protocol this engine speaks, as <c>major.minor</c>: the contract's
    /// <c>PROTOCOL</c>.</summary>
    public const string Version = "0.11";

    /// <summary>The longest command line the engine reads, in bytes before its LF; a CR
    /// counts.</summary>
    public const int MaxCommandBytes = 4096;

    /// <summary>
    /// The engine's own version. build.cs passes the desktop app's version in, and the
    /// informational version carries it without a source revision (see Directory.Build.props).
    /// </summary>
    public static string EngineVersion { get; } =
        typeof(EngineProtocol).Assembly
            .GetCustomAttribute<AssemblyInformationalVersionAttribute>()
            ?.InformationalVersion
        ?? "0.0.0";

    /// <summary>
    /// A new engine session's id. Random rather than counted, so a restarted engine never repeats
    /// one, and a page tells the restart from a reattach to the same engine.
    /// </summary>
    public static string NewSessionId() => RandomNumberGenerator.GetHexString(16, lowercase: true);
}
