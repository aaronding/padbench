using System.Text;
using Engine.Core;

namespace Engine.Tests;

[TestClass]
public sealed class LineWriterTests
{
    /// <summary>seq counts lines from 1 in the order they are written; each line is UTF-8
    /// without a byte-order mark, ends with a lone LF, and reads back strictly.</summary>
    [TestMethod]
    public void WritesNumberedLines()
    {
        var stream = new MemoryStream();
        using (var writer = new LineWriter(stream))
        {
            for (int index = 0; index < 1000; index++)
            {
                writer.Send(new ClockMessage { Req = (uint)index, T = index });
            }

            writer.Send(new LogMessage { Level = LogLevel.Info, Message = "Café, 東京." });
        }

        byte[] bytes = stream.ToArray();
        Assert.AreNotEqual(0xEF, bytes[0], "no byte-order mark");
        Assert.DoesNotContain((byte)'\r', bytes);
        Assert.AreEqual((byte)'\n', bytes[^1]);

        string[] lines = Encoding.UTF8.GetString(bytes).Split('\n')[..^1];
        Assert.HasCount(1001, lines);
        for (int index = 0; index < lines.Length; index++)
        {
            Assert.AreEqual(index + 1, Json.Deserialize(lines[index]).Seq);
        }

        Assert.AreEqual("Café, 東京.", Json.As<LogMessage>(Json.Deserialize(lines[^1])).Message);
    }

    /// <summary>A host that stops reading takes nothing else down: sending still returns at once,
    /// and the writer still stops.</summary>
    [TestMethod]
    public void OutlivesABrokenPipe()
    {
        using var writer = new LineWriter(new BrokenStream());
        writer.Send(new ClockMessage { Req = 1, T = 1 });
        writer.Send(new ClockMessage { Req = 2, T = 2 });
        writer.Complete();
    }

    private sealed class BrokenStream : MemoryStream
    {
        public override void Write(ReadOnlySpan<byte> buffer) => throw new IOException("The pipe has been ended.");
    }
}
