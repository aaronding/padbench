using System.Diagnostics.CodeAnalysis;
using System.IO.Pipes;
using System.Text;
using Engine.Core;

namespace Engine.Tests;

/// <summary>A whole engine over pipes, with a backend that presses and moves on every poll, so
/// input is flowing while the page attaches.</summary>
[TestClass]
public sealed class EngineRunnerTests
{
    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(20);

    [TestMethod]
    public void AnswersCommandsAndStopsWhenStdinCloses()
    {
        var clock = new StopwatchClock();
        using var backend = new BusyBackend(clock);
        using var stdin = new AnonymousPipeServerStream(PipeDirection.Out);
        using var stdout = new AnonymousPipeServerStream(PipeDirection.In);
        using var engineIn = new AnonymousPipeClientStream(PipeDirection.In, stdin.ClientSafePipeHandle);
        using var engineOut = new AnonymousPipeClientStream(PipeDirection.Out, stdout.ClientSafePipeHandle);
        var engine = Task.Run(() => EngineRunner.Run(engineIn, engineOut, backend, clock));

        using var lines = new StreamReader(stdout, Encoding.UTF8);
        var seen = new List<EngineMessage>();
        EngineMessage Next()
        {
            Task<string?> line = lines.ReadLineAsync();
            Assert.IsTrue(line.Wait(Patience), "the engine answers");
            EngineMessage message = Json.Deserialize(line.Result ?? throw new EndOfStreamException());
            seen.Add(message);
            return message;
        }

        // Before an attach, only logs: the backend's, which says who it is.
        Assert.IsInstanceOfType<LogMessage>(Next());
        Assert.IsTrue(backend.Polled.Wait(Patience), "the backend is polled");

        Write(stdin, """{"type":"attach","req":7}""");
        HelloMessage hello = Json.As<HelloMessage>(Next());
        Assert.AreEqual(7u, hello.Req);
        Assert.AreEqual(EngineProtocol.Version, hello.Protocol);

        // The snapshot is contiguous: device lines, then the ack, with no batch between.
        DeviceMessage device = Json.As<DeviceMessage>(Next());
        Json.AssertLine("""{"type":"ack","req":7,"ok":true,"code":"ok"}""", Next());
        Assert.IsInstanceOfType<LogMessage>(Next(), "the standing log follows the ack");

        // Input keeps flowing after the snapshot, and carries on exactly from its state.
        bool held = device.State.Held.Contains(0);
        long n = device.N;
        long t = device.T;
        for (int batches = 0; batches < 20;)
        {
            if (Next() is not BatchMessage batch)
            {
                continue;
            }

            batches++;
            Assert.AreEqual(n, batch.N, "n carries on from the snapshot");
            foreach (long[] change in batch.B)
            {
                Assert.IsGreaterThan(device.T, change[0], "later than the device line");
                Assert.IsGreaterThanOrEqualTo(t, change[0], "times never go back");
                Assert.AreEqual(held ? 0 : 1, change[2], "each change flips the button");
                held = change[2] == 1;
                t = change[0];
                n++;
            }
        }

        Write(stdin, """{"type":"clock","req":8}""");
        while (Next() is not ClockMessage)
        {
        }

        stdin.Close();
        Assert.IsTrue(engine.Wait(Patience), "the engine stops when stdin closes");
        Assert.IsTrue(backend.Disposed, "and lets its backend go");

        // The engine leaves its streams to their owner, as the program leaves stdout to the OS.
        engineOut.Dispose();

        while (lines.ReadLine() is string rest)
        {
            seen.Add(Json.Deserialize(rest));
        }

        for (int index = 0; index < seen.Count; index++)
        {
            Assert.AreEqual(index + 1, seen[index].Seq, "seq counts every line from 1");
        }
    }

    /// <summary>Everything read before EOF is answered before the engine stops.</summary>
    [TestMethod]
    public void AnswersEverythingBeforeEof()
    {
        byte[] input = Encoding.UTF8.GetBytes(
            """
            {"type":"attach","req":1}
            {"type":"clock","req":2}
            {"type":"detach","req":3}
            {"type":"clock","req":4}
            """);
        var output = new MemoryStream();
        EngineRunner.Run(new MemoryStream(input), output, backend: null, new StopwatchClock());

        string[] lines = Encoding.UTF8.GetString(output.ToArray()).Split('\n')[..^1];
        string[] types = [.. lines.Select(line => Json.Deserialize(line).GetType().Name)];
        CollectionAssert.AreEqual(
            new[] { nameof(HelloMessage), nameof(AckMessage), nameof(ClockMessage), nameof(AckMessage), nameof(ClockMessage) },
            types);
    }

    /// <summary>A pad still rumbling when stdin closes is stopped before the backend that reaches
    /// it is disposed.</summary>
    [TestMethod]
    public void StopsEveryRumblingPadBeforeTheBackendGoes()
    {
        byte[] input = Encoding.UTF8.GetBytes(
            """
            {"type":"rumble","req":1,"id":1,"strong":100,"weak":200,"durationUs":5000000}

            """);
        var output = new MemoryStream();
        var events = new List<string>();
        using var backend = new RumblingBackend(events);
        EngineRunner.Run(new MemoryStream(input), output, backend, new StopwatchClock(), outputs: backend);

        Expect.Strings(events, "set 100 200", "set 0 0", "disposed");
        string[] lines = Encoding.UTF8.GetString(output.ToArray()).Split('\n')[..^1];
        Json.AssertLine("""{"type":"ack","req":1,"ok":true,"code":"ok"}""", Json.Deserialize(lines.Single()));
    }

    private static void Write(Stream stdin, string line)
    {
        byte[] bytes = Encoding.UTF8.GetBytes(line + "\n");
        stdin.Write(bytes);
        stdin.Flush();
    }

    /// <summary>One pad that flips its south button and moves its stick on every poll.</summary>
    private sealed class BusyBackend(IEngineClock clock) : IInputBackend
    {
        private static readonly DeviceDescription Pad = new()
        {
            Bus = Bus.Unknown,
            Buttons = [new ButtonInfo { Id = "south" }],
            Axes = [new AxisInfo { Id = "leftx", Raw = "X", Min = 0, Max = 255, Center = 128, Inverted = false }],
            Caps = new Capabilities
            {
                ButtonChanges = new CompleteButtonChanges(),
                ReportRate = ReportRate.Reports,
            },
        };

        private long _id;
        private bool _pressed;
        private long _polls;

        public ManualResetEventSlim Polled { get; } = new();

        public bool Disposed { get; private set; }

        public void WaitForPoll(WaitHandle wake) => wake.WaitOne(1);

        public void Start(IBackendSink sink, EventWaitHandle wake)
        {
            sink.Log(LogLevel.Info, "Reading a busy test pad.", standing: true);
            _id = sink.AddDevice(Pad, clock.Now, [], [128]);
        }

        public void Poll(IBackendSink sink)
        {
            _pressed = !_pressed;
            sink.Input(_id, clock.Now, [new ButtonChange(0, _pressed)], [++_polls % 256], 1);
            Polled.Set();
        }

        public void Dispose()
        {
            Disposed = true;
            Polled.Dispose();
        }
    }

    /// <summary>One pad that can rumble, and what happens to it and to the backend, in
    /// order.</summary>
    private sealed class RumblingBackend(List<string> events) : IInputBackend, IPadOutputs, IPadOutput
    {
        private long _id;

        public void WaitForPoll(WaitHandle wake) => wake.WaitOne(1);

        public void Start(IBackendSink sink, EventWaitHandle wake) =>
            _id = sink.AddDevice(
                new DeviceDescription
                {
                    Bus = Bus.Usb,
                    Buttons = [],
                    Axes = [],
                    Caps = new Capabilities
                    {
                        ButtonChanges = new CompleteButtonChanges(),
                        ReportRate = ReportRate.Reports,
                        Rumble = WriteSupport.Write,
                    },
                },
                0,
                [],
                []);

        public void Poll(IBackendSink sink)
        {
        }

        public IPadOutput? Find(long id) => id == _id ? this : null;

        public bool TrySetMotors(ushort strong, ushort weak, [NotNullWhen(false)] out string? failure)
        {
            events.Add($"set {strong} {weak}");
            failure = null;
            return true;
        }

        public void Dispose() => events.Add("disposed");
    }
}
