using Engine.Core;

namespace Engine.Tests;

/// <summary>
/// Splitting stdin into lines. The inputs are built as bytes here rather than kept as files,
/// because git keeps every file LF and UTF-8, and these need CRs and bytes that are not UTF-8.
/// </summary>
[TestClass]
public sealed class CommandLineReaderTests
{
    [TestMethod]
    public void TakesALineOfExactlyTheLimit()
    {
        List<CommandLine> lines = Read(Detach(EngineProtocol.MaxCommandBytes), Lf);
        Assert.HasCount(1, lines);
        Assert.AreEqual(LineStatus.Complete, lines[0].Status);
        Assert.HasCount(EngineProtocol.MaxCommandBytes, lines[0].Bytes);
        Assert.IsInstanceOfType<AcceptedCommand>(CommandParser.Parse(lines[0]));
    }

    [TestMethod]
    public void SkipsALineOverTheLimitAndRecoversAtItsLf()
    {
        List<CommandLine> lines = Read(
            Detach(EngineProtocol.MaxCommandBytes + 1), Lf,
            Clock, Lf,
            new byte[20_000].Select(_ => (byte)'x').ToArray(), Lf,
            Clock, Lf);
        CollectionAssert.AreEqual(
            new[] { LineStatus.TooLong, LineStatus.Complete, LineStatus.TooLong, LineStatus.Complete },
            lines.Select(line => line.Status).ToArray());
        Assert.IsEmpty(lines[0].Bytes);
        CollectionAssert.AreEqual(Clock, lines[1].Bytes);
        CollectionAssert.AreEqual(Clock, lines[3].Bytes);
    }

    /// <summary>A CR before the LF is part of the line: it counts toward the limit, and JSON reads
    /// it as whitespace.</summary>
    [TestMethod]
    public void CountsACrTowardTheLimit()
    {
        byte[] cr = [(byte)'\r'];
        List<CommandLine> lines = Read(
            Detach(EngineProtocol.MaxCommandBytes - 1), cr, Lf,
            Detach(EngineProtocol.MaxCommandBytes), cr, Lf,
            Clock, cr, Lf);
        CollectionAssert.AreEqual(
            new[] { LineStatus.Complete, LineStatus.TooLong, LineStatus.Complete },
            lines.Select(line => line.Status).ToArray());
        Assert.IsInstanceOfType<AcceptedCommand>(CommandParser.Parse(lines[0]));
        Assert.IsInstanceOfType<AcceptedCommand>(CommandParser.Parse(lines[2]));
    }

    [TestMethod]
    [DataRow(new byte[] { 0xFF })]
    [DataRow(new byte[] { 0xC0, 0xAF })]
    [DataRow(new byte[] { 0xED, 0xA0, 0x80 })]
    [DataRow(new byte[] { 0xE2, 0x82 })]
    public void ReportsInvalidUtf8(byte[] bad)
    {
        byte[] line = [.. "{\"type\":\"clock\",\"req\":1,\"x\":\""u8, .. bad, .. "\"}"u8];
        List<CommandLine> lines = Read(line, Lf, Clock, Lf);
        Assert.AreEqual(LineStatus.InvalidUtf8, lines[0].Status);
        Assert.AreEqual(LineStatus.Complete, lines[1].Status);

        RejectedCommand rejected = Json.As<RejectedCommand>(CommandParser.Parse(lines[0]));
        Assert.IsNull(rejected.Req);
        Assert.AreEqual(ReasonCode.InvalidCommand, rejected.Code);
    }

    [TestMethod]
    public void TakesALastLineWithoutAnLf()
    {
        List<CommandLine> lines = Read(Clock, Lf, Clock);
        Assert.HasCount(2, lines);
        CollectionAssert.AreEqual(Clock, lines[1].Bytes);

        Assert.IsEmpty(Read([]));
        Assert.HasCount(1, Read(Clock, Lf));
        Assert.AreEqual(LineStatus.TooLong, Read(Detach(EngineProtocol.MaxCommandBytes + 1)).Single().Status);
    }

    [TestMethod]
    public void KeepsBlankLines()
    {
        List<CommandLine> lines = Read(Lf, Lf, Clock, Lf);
        Assert.HasCount(3, lines);
        Assert.IsEmpty(lines[0].Bytes);
        Assert.AreEqual(LineStatus.Complete, lines[0].Status);
    }

    /// <summary>However the pipe splits the bytes, the lines are the same.</summary>
    [TestMethod]
    public void ReadsLinesSplitAcrossReads()
    {
        byte[] bytes = Join(Clock, Lf, Detach(EngineProtocol.MaxCommandBytes), Lf, Detach(5000), Lf, Clock, Lf);
        List<CommandLine> whole = CommandTests.Read(bytes);
        var reader = new CommandLineReader(new TrickleStream(bytes), new ManualClock());
        var trickled = new List<CommandLine>();
        while (reader.TryRead(out CommandLine line))
        {
            trickled.Add(line);
        }

        Assert.HasCount(4, whole);
        Assert.HasCount(whole.Count, trickled);
        for (int index = 0; index < whole.Count; index++)
        {
            Assert.AreEqual(whole[index].Status, trickled[index].Status);
            CollectionAssert.AreEqual(whole[index].Bytes, trickled[index].Bytes);
        }
    }

    [TestMethod]
    public void StampsEachLineWithTheTimeItsLfArrived()
    {
        var clock = new ManualClock();
        var stream = new TrickleStream(Join(Clock, Lf, Clock, Lf), onRead: () => clock.Now += 10);
        var reader = new CommandLineReader(stream, clock);

        Assert.IsTrue(reader.TryRead(out CommandLine first));
        Assert.IsTrue(reader.TryRead(out CommandLine second));

        // One byte per read: the first LF is byte 25, the second byte 50.
        Assert.AreEqual(Clock.Length * 10 + 10, first.ReadAt);
        Assert.AreEqual((Clock.Length + 1) * 20, second.ReadAt);
    }

    /// <summary>The sample the other tests lean on: its line is exactly the limit, before its LF.</summary>
    [TestMethod]
    public void AtLimitSampleIsExactlyTheLimit() =>
        Assert.HasCount(EngineProtocol.MaxCommandBytes + 1, File.ReadAllBytes(Samples.PathOf("commands/at-limit.jsonl")));

    private static readonly byte[] Lf = [(byte)'\n'];

    private static readonly byte[] Clock = """{"type":"clock","req":1}"""u8.ToArray();

    /// <summary>A valid detach padded with spaces to exactly <paramref name="length"/> bytes, as
    /// commands/at-limit.jsonl is.</summary>
    private static byte[] Detach(int length)
    {
        byte[] start = """{"type":"detach" """u8.ToArray();
        return [.. start, .. Enumerable.Repeat((byte)' ', length - start.Length - 1), (byte)'}'];
    }

    private static byte[] Join(params byte[][] parts) => [.. parts.SelectMany(part => part)];

    private static List<CommandLine> Read(params byte[][] parts) => CommandTests.Read(Join(parts));

    /// <summary>A stream that hands over one byte per read, like a slow pipe.</summary>
    private sealed class TrickleStream(byte[] bytes, Action? onRead = null) : Stream
    {
        private int _position;

        public override bool CanRead => true;

        public override bool CanSeek => false;

        public override bool CanWrite => false;

        public override long Length => bytes.Length;

        public override long Position
        {
            get => _position;
            set => throw new NotSupportedException();
        }

        public override int Read(byte[] buffer, int offset, int count) => Read(buffer.AsSpan(offset, count));

        public override int Read(Span<byte> buffer)
        {
            onRead?.Invoke();
            if (_position == bytes.Length || buffer.IsEmpty)
            {
                return 0;
            }

            buffer[0] = bytes[_position++];
            return 1;
        }

        public override void Flush()
        {
        }

        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();

        public override void SetLength(long value) => throw new NotSupportedException();

        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }
}
