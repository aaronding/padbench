using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Engine.Core;

namespace Engine.Tests;

/// <summary>
/// The protocol samples in shared/protocol/, read in place so the C# and TypeScript tests check
/// the same bytes. The folder is found by walking up from the test binary to the repository.
/// </summary>
internal static class Samples
{
    public static string Root { get; } = Find();

    public static string PathOf(string relative) => Path.Combine(Root, relative);

    /// <summary>Every .jsonl file in a folder of the samples, by name.</summary>
    public static IEnumerable<string> Files(string folder) =>
        Directory.EnumerateFiles(PathOf(folder), "*.jsonl").Order(StringComparer.Ordinal);

    /// <summary>
    /// A file's lines, as bytes: every file ends with an LF, and every line before it is one line
    /// of the protocol, an empty one included.
    /// </summary>
    public static List<byte[]> Lines(string file)
    {
        byte[] bytes = File.ReadAllBytes(file);
        Assert.IsTrue(bytes.Length > 0 && bytes[^1] == (byte)'\n', $"{file} ends with an LF");
        var lines = new List<byte[]>();
        int start = 0;
        for (int index = 0; index < bytes.Length; index++)
        {
            if (bytes[index] == (byte)'\n')
            {
                lines.Add(bytes[start..index]);
                start = index + 1;
            }
        }

        return lines;
    }

    public static List<string> TextLines(string file) =>
        [.. Lines(file).Select(line => Encoding.UTF8.GetString(line))];

    private static string Find()
    {
        for (string? folder = AppContext.BaseDirectory; folder is not null; folder = Path.GetDirectoryName(folder))
        {
            string candidate = Path.Combine(folder, "shared", "protocol");
            if (Directory.Exists(candidate))
            {
                return candidate;
            }
        }

        throw new InvalidOperationException("shared/protocol/ is not above " + AppContext.BaseDirectory);
    }
}

/// <summary>A clock the test moves by hand.</summary>
internal sealed class ManualClock : IEngineClock
{
    public long Now { get; set; }
}

/// <summary>
/// Collects what the session sends, numbering it as the writer would. The messages are kept
/// rather than serialized as they arrive, so a session that changed an array after sending it
/// would show in the assertions.
/// </summary>
internal sealed class RecordingOutput : IMessageOutput
{
    private long _seq;

    public List<EngineMessage> Messages { get; } = [];

    public void Send(EngineMessage message)
    {
        message.Seq = ++_seq;
        Messages.Add(message);
    }

    /// <summary>Takes what has been sent so far, so a test can look at one step at a time.</summary>
    public List<EngineMessage> Take()
    {
        List<EngineMessage> taken = [.. Messages];
        Messages.Clear();
        return taken;
    }
}

internal static class Json
{
    /// <summary>A message as it goes on the wire.</summary>
    public static string Serialize(EngineMessage message) =>
        JsonSerializer.Serialize(message, ProtocolJson.Default.EngineMessage);

    /// <summary>Reads a line strictly: unknown and missing members fail.</summary>
    public static EngineMessage Deserialize(string line) =>
        JsonSerializer.Deserialize(line, ProtocolJson.Default.EngineMessage)
        ?? throw new JsonException("A message line was null.");

    /// <summary>
    /// Checks a message against the JSON it should be, ignoring seq, which the writer sets. The
    /// message is also read back strictly, so everything the session makes is a valid line.
    /// </summary>
    public static void AssertLine(string expected, EngineMessage message)
    {
        string wire = Serialize(message);
        _ = Deserialize(wire);
        var actual = JsonNode.Parse(wire)!.AsObject();
        actual.Remove("seq");
        Assert.IsTrue(
            JsonNode.DeepEquals(JsonNode.Parse(expected), actual),
            $"Expected {expected}{Environment.NewLine}but got {actual.ToJsonString()}");
    }

    public static T As<T>(object? value)
        where T : class
    {
        Assert.IsInstanceOfType<T>(value);
        return (T)value!;
    }
}

/// <summary>Assertions the tests share.</summary>
internal static class Expect
{
    /// <summary>That <paramref name="actual"/> is exactly <paramref name="expected"/>, in
    /// order.</summary>
    public static void Strings(IEnumerable<string> actual, params string[] expected) =>
        CollectionAssert.AreEqual(expected, actual.ToArray());
}
