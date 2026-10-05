using System.Diagnostics.CodeAnalysis;
using System.Text;
using System.Text.Json.Nodes;
using Engine.Core;

namespace Engine.Tests;

/// <summary>The rumble command and the stops the session keeps, against pads the test rumbles,
/// on a clock it moves by hand.</summary>
[TestClass]
public sealed class RumbleTests
{
    private readonly ManualClock _clock = new() { Now = 1_000 };
    private readonly RecordingOutput _output = new();
    private readonly FakeRumble _rumble = new();
    private readonly EngineSession _session;

    public RumbleTests() => _session = new EngineSession(_output, _clock, "5e55", "1.2.3", outputs: _rumble);

    private static DeviceDescription Pad(WriteSupport? rumble) => new()
    {
        Bus = Bus.Usb,
        Buttons = [new ButtonInfo { Id = "south" }],
        Axes = [],
        Caps = new Capabilities
        {
            ButtonChanges = new CompleteButtonChanges(),
            ReportRate = ReportRate.Reports,
            Rumble = rumble,
        },
    };

    /// <summary>The answers after the snapshot in shared/protocol/messages/rumble.jsonl are the
    /// session's own, for a pad that can rumble and one that cannot.</summary>
    [TestMethod]
    public void AnswersAsTheSampleDoes()
    {
        long pad = Add(WriteSupport.Write);
        long generic = Add(WriteSupport.None);
        Command("""{"type":"attach","req":1}""");
        _ = _output.Take();
        Command($$"""{"type":"rumble","req":2,"id":{{pad}},"strong":52428,"weak":52428,"durationUs":500000}""");
        Command($$"""{"type":"rumble","req":3,"id":{{pad}},"strong":0,"weak":0,"durationUs":1}""");
        Command($$"""{"type":"rumble","req":4,"id":{{generic}},"strong":52428,"weak":52428,"durationUs":500000}""");
        Command("""{"type":"rumble","req":5,"id":9,"strong":52428,"weak":52428,"durationUs":500000}""");

        List<string> sample = Samples.TextLines(Samples.PathOf("messages/rumble.jsonl"));
        List<EngineMessage> sent = _output.Take();
        Assert.HasCount(sample.Count - 4, sent);
        for (int index = 0; index < sent.Count; index++)
        {
            var expected = JsonNode.Parse(sample[index + 4])!.AsObject();
            expected.Remove("seq");
            Json.AssertLine(expected.ToJsonString(), sent[index]);
        }
    }

    /// <summary>The answers after the snapshot in shared/protocol/messages/trigger-rumble.jsonl are
    /// the session's own: an Xbox Wireless Controller refused its trigger motors until the engine
    /// finds its interface, when its caps change under the same id, then its trigger motors set
    /// and stopped; and an Xbox One pad over Bluetooth, whose trigger motors the engine cannot
    /// reach, refused them, even with its grips', and rumbled by its grips alone.</summary>
    [TestMethod]
    public void AnswersTriggerRumblesAsTheSampleDoes()
    {
        List<string> sample = Samples.TextLines(Samples.PathOf("messages/trigger-rumble.jsonl"));
        long series = AddDeclared(sample[1]);
        long bluetooth = AddDeclared(sample[2]);
        Command("""{"type":"attach","req":1}""");
        _ = _output.Take();
        Command($$"""{"type":"rumble","req":2,"id":{{series}},"strong":0,"weak":0,"leftTrigger":32768,"durationUs":1000000}""");
        Capabilities found = Json.As<DeviceMessage>(Json.Deserialize(sample[6])).Caps;
        _session.ChangeCaps(series, 1500, found);
        Command($$"""{"type":"rumble","req":3,"id":{{series}},"strong":0,"weak":0,"leftTrigger":32768,"durationUs":1000000}""");
        Command($$"""{"type":"rumble","req":4,"id":{{series}},"strong":0,"weak":0,"leftTrigger":0,"rightTrigger":0,"durationUs":1}""");
        Command($$"""{"type":"rumble","req":5,"id":{{bluetooth}},"strong":13107,"weak":0,"rightTrigger":65535,"durationUs":500000}""");
        Command($$"""{"type":"rumble","req":6,"id":{{bluetooth}},"strong":13107,"weak":0,"durationUs":500000}""");

        List<EngineMessage> sent = _output.Take();
        Assert.HasCount(sample.Count - 4, sent);
        for (int index = 0; index < sent.Count; index++)
        {
            var expected = JsonNode.Parse(sample[index + 4])!.AsObject();
            expected.Remove("seq");
            Json.AssertLine(expected.ToJsonString(), sent[index]);
        }

        Expect.Strings(_rumble.Pad(series).Rumbles, "0 0 32768 0", "0 0 0 0");
        Expect.Strings(_rumble.Pad(bluetooth).Rumbles);
        Expect.Strings(_rumble.Pad(bluetooth).Set.Select(Motors), "13107 0");
    }

    /// <summary>A pad that declares no trigger motors, or says nothing of them, is refused a rumble
    /// that names them, even at 0, and its pad is not asked. One whose trigger motors take it plays
    /// all four, and stops all four at its end.</summary>
    [TestMethod]
    public void TriggerMotorsAreRefusedWhereTheCapsDoNotSayWriteAndStopWithTheRest()
    {
        foreach (WriteSupport? triggers in new WriteSupport?[] { WriteSupport.None, null })
        {
            long id = Add(WriteSupport.Write, triggers: triggers);
            Command($$"""{"type":"rumble","req":2,"id":{{id}},"strong":0,"weak":0,"leftTrigger":0,"durationUs":1}""");
            List<EngineMessage> sent = _output.Take();
            Json.AssertLine(
                """{"type":"log","level":"warn","message":"Rumble could not start: the engine cannot rumble this device's trigger motors."}""",
                sent[0]);
            Json.AssertLine("""{"type":"ack","req":2,"ok":false,"code":"invalid_command"}""", sent[1]);
            Assert.IsEmpty(_rumble.Pad(id).Rumbles);
        }

        long xbox = Add(WriteSupport.Write, triggers: WriteSupport.Write);
        Command($$"""{"type":"rumble","req":3,"id":{{xbox}},"strong":100,"weak":200,"leftTrigger":300,"rightTrigger":400,"durationUs":250000}""");
        Json.AssertLine("""{"type":"ack","req":3,"ok":true,"code":"ok"}""", _output.Take().Single());
        _clock.Now += 250_000;
        _session.Tick();
        Expect.Strings(_rumble.Pad(xbox).Rumbles, "100 200 300 400");
        Expect.Strings(_rumble.Pad(xbox).Set.Select(Motors), "0 0");
    }

    [TestMethod]
    public void ADeviceTheEngineDoesNotHaveIsAckedAsInvalidWithNoLog()
    {
        Command("""{"type":"rumble","req":2,"id":9,"strong":100,"weak":100,"durationUs":1000}""");
        Json.AssertLine("""{"type":"ack","req":2,"ok":false,"code":"invalid_command"}""", _output.Take().Single());
    }

    /// <summary>A device whose caps say it cannot be rumbled, or say nothing, is refused after a
    /// log line, even when a pad is there to rumble; and so is every device when the engine has no
    /// way to rumble at all.</summary>
    [TestMethod]
    public void ADeviceThatCannotRumbleIsRefusedAfterALogLine()
    {
        foreach (WriteSupport? support in new WriteSupport?[] { WriteSupport.None, null })
        {
            long id = Add(support);
            FakeTarget target = _rumble.Pad(id);
            Command($$"""{"type":"rumble","req":2,"id":{{id}},"strong":100,"weak":100,"durationUs":1000}""");
            List<EngineMessage> sent = _output.Take();
            Assert.HasCount(2, sent);
            Json.AssertLine(
                """{"type":"log","level":"warn","message":"Rumble could not start: the engine cannot rumble this device."}""",
                sent[0]);
            Json.AssertLine("""{"type":"ack","req":2,"ok":false,"code":"invalid_command"}""", sent[1]);
            Assert.IsEmpty(target.Set);
        }

        var session = new EngineSession(_output, _clock, "5e55", "1.2.3");
        long pad = session.AddDevice(Pad(WriteSupport.Write), _clock.Now, [], []);
        session.Handle(Line($$"""{"type":"rumble","req":3,"id":{{pad}},"strong":100,"weak":100,"durationUs":1000}"""));
        List<EngineMessage> refused = _output.Take();
        Assert.AreEqual(LogLevel.Warn, Json.As<LogMessage>(refused[0]).Level);
        Json.AssertLine("""{"type":"ack","req":3,"ok":false,"code":"invalid_command"}""", refused[1]);
    }

    /// <summary>A pad that can rumble, including one whose write switches it, is set and acked,
    /// attached or not, with nothing else sent.</summary>
    [TestMethod]
    public void ARumbleSetsTheMotorsAndIsAcked()
    {
        long write = Add(WriteSupport.Write);
        long switched = Add(WriteSupport.AfterSwitch);
        Command($$"""{"type":"rumble","req":2,"id":{{write}},"strong":65535,"weak":13107,"durationUs":500000}""");
        Json.AssertLine("""{"type":"ack","req":2,"ok":true,"code":"ok"}""", _output.Take().Single());
        Command("""{"type":"attach","req":3}""");
        _ = _output.Take();
        Command($$"""{"type":"rumble","req":4,"id":{{switched}},"strong":1,"weak":0,"durationUs":500000}""");
        Json.AssertLine("""{"type":"ack","req":4,"ok":true,"code":"ok"}""", _output.Take().Single());

        Expect.Strings(_rumble.Pad(write).Set.Select(Motors), "65535 13107");
        Expect.Strings(_rumble.Pad(switched).Set.Select(Motors), "1 0");
    }

    /// <summary>Motors that could not be set are refused after a log line giving the pad's own
    /// reason, and leave no stop behind.</summary>
    [TestMethod]
    public void MotorsThatCouldNotBeSetAreRefusedAfterTheirReason()
    {
        long id = Add(WriteSupport.Write);
        FakeTarget target = _rumble.Pad(id);
        target.Failure = "the pad would not open for writing";
        Command($$"""{"type":"rumble","req":2,"id":{{id}},"strong":100,"weak":100,"durationUs":1000}""");
        List<EngineMessage> sent = _output.Take();
        Assert.HasCount(2, sent);
        Json.AssertLine(
            """{"type":"log","level":"warn","message":"Rumble could not start: the pad would not open for writing."}""",
            sent[0]);
        Json.AssertLine("""{"type":"ack","req":2,"ok":false,"code":"invalid_command"}""", sent[1]);

        target.Failure = null;
        _clock.Now += 10_000;
        _session.Tick();
        Assert.IsEmpty(target.Set);
    }

    /// <summary>The motors stop on the first tick at or after the duration has passed, with no
    /// line sent.</summary>
    [TestMethod]
    public void TheMotorsStopOnceTheDurationHasPassed()
    {
        long id = Add(WriteSupport.Write);
        Command($$"""{"type":"rumble","req":2,"id":{{id}},"strong":52428,"weak":52428,"durationUs":500000}""");
        _ = _output.Take();

        _clock.Now = 1_000 + 500_000 - 1;
        _session.Tick();
        Expect.Strings(_rumble.Pad(id).Set.Select(Motors), "52428 52428");

        _clock.Now = 1_000 + 500_000;
        _session.Tick();
        _clock.Now += 1_000_000;
        _session.Tick();
        Expect.Strings(_rumble.Pad(id).Set.Select(Motors), "52428 52428", "0 0");
        Assert.IsEmpty(_output.Take());
    }

    /// <summary>A later rumble on the same pad replaces the earlier one's magnitudes and its stop,
    /// sooner or later.</summary>
    [TestMethod]
    public void ALaterRumbleReplacesTheEarlierOnesStop()
    {
        long id = Add(WriteSupport.Write);
        Command($$"""{"type":"rumble","req":2,"id":{{id}},"strong":100,"weak":100,"durationUs":1000000}""");
        _clock.Now = 101_000;
        Command($$"""{"type":"rumble","req":3,"id":{{id}},"strong":200,"weak":0,"durationUs":200000}""");

        _clock.Now = 301_000;
        _session.Tick();
        Expect.Strings(_rumble.Pad(id).Set.Select(Motors), "100 100", "200 0", "0 0");

        Command($$"""{"type":"rumble","req":4,"id":{{id}},"strong":300,"weak":300,"durationUs":100000}""");
        _clock.Now = 351_000;
        Command($$"""{"type":"rumble","req":5,"id":{{id}},"strong":400,"weak":400,"durationUs":1000000}""");
        _clock.Now = 401_000;
        _session.Tick();
        Expect.Strings(_rumble.Pad(id).Set.Skip(3).Select(Motors), "300 300", "400 400");
        _clock.Now = 1_351_000;
        _session.Tick();
        Expect.Strings(_rumble.Pad(id).Set.Skip(5).Select(Motors), "0 0");
    }

    /// <summary>Both motors at 0 stop the pad at once, and leave no stop for later.</summary>
    [TestMethod]
    public void ZeroOnBothMotorsStopsAtOnce()
    {
        long id = Add(WriteSupport.Write);
        Command($$"""{"type":"rumble","req":2,"id":{{id}},"strong":100,"weak":100,"durationUs":1000000}""");
        _clock.Now = 2_000;
        Command($$"""{"type":"rumble","req":3,"id":{{id}},"strong":0,"weak":0,"durationUs":1000000}""");
        Json.AssertLine("""{"type":"ack","req":3,"ok":true,"code":"ok"}""", _output.Take().Last());

        _clock.Now = 5_000_000;
        _session.Tick();
        _session.PutBack();
        Expect.Strings(_rumble.Pad(id).Set.Select(Motors), "100 100", "0 0");
    }

    /// <summary>
    /// A pad removed and declared again under a new id while it rumbles, as a Bluetooth DualSense
    /// is when the rumble's write switches it to its full report, is still stopped at the
    /// rumble's end; and a rumble under its new id replaces the one under its old.
    /// </summary>
    [TestMethod]
    public void TheStopReachesAPadDeclaredAgainUnderANewId()
    {
        long reduced = Add(WriteSupport.AfterSwitch);
        FakeTarget pad = _rumble.Pad(reduced);
        Command($$"""{"type":"rumble","req":2,"id":{{reduced}},"strong":100,"weak":100,"durationUs":500000}""");
        _clock.Now = 2_000;
        _session.RemoveDevice(reduced, _clock.Now);
        _rumble.Found[Add(WriteSupport.Write)] = pad;
        _clock.Now = 501_000;
        _session.Tick();
        Expect.Strings(pad.Set.Select(Motors), "100 100", "0 0");

        long before = Add(WriteSupport.AfterSwitch);
        FakeTarget other = _rumble.Pad(before);
        Command($$"""{"type":"rumble","req":3,"id":{{before}},"strong":200,"weak":200,"durationUs":500000}""");
        _clock.Now = 502_000;
        _session.RemoveDevice(before, _clock.Now);
        long after = Add(WriteSupport.Write);
        _rumble.Found[after] = other;
        Command($$"""{"type":"rumble","req":4,"id":{{after}},"strong":300,"weak":300,"durationUs":100000}""");
        _clock.Now = 602_000;
        _session.Tick();
        _clock.Now = 1_001_000;
        _session.Tick();
        Expect.Strings(other.Set.Select(Motors), "200 200", "300 300", "0 0");
    }

    /// <summary>Every pad still rumbling is stopped as the engine stops, and only those.</summary>
    [TestMethod]
    public void StoppingRumblingStopsEveryPadStillRumbling()
    {
        long first = Add(WriteSupport.Write);
        long second = Add(WriteSupport.Write);
        long stopped = Add(WriteSupport.Write);
        foreach (long id in new[] { first, second, stopped })
        {
            Command($$"""{"type":"rumble","req":2,"id":{{id}},"strong":100,"weak":100,"durationUs":5000000}""");
        }

        Command($$"""{"type":"rumble","req":3,"id":{{stopped}},"strong":0,"weak":0,"durationUs":1}""");
        _session.PutBack();
        Expect.Strings(_rumble.Pad(first).Set.Select(Motors), "100 100", "0 0");
        Expect.Strings(_rumble.Pad(second).Set.Select(Motors), "100 100", "0 0");
        Expect.Strings(_rumble.Pad(stopped).Set.Select(Motors), "100 100", "0 0");

        _clock.Now = 10_000_000;
        _session.Tick();
        _session.PutBack();
        Assert.HasCount(2, _rumble.Pad(first).Set);
    }

    /// <summary>A stop that fails is not tried again: it fails only for a pad that is
    /// gone.</summary>
    [TestMethod]
    public void AStopThatFailsIsNotTriedAgain()
    {
        long id = Add(WriteSupport.Write);
        FakeTarget target = _rumble.Pad(id);
        Command($$"""{"type":"rumble","req":2,"id":{{id}},"strong":100,"weak":100,"durationUs":1000}""");
        _ = _output.Take();
        target.Failure = "the pad is gone";
        _clock.Now = 2_000;
        _session.Tick();
        target.Failure = null;
        _clock.Now = 3_000;
        _session.Tick();
        _session.PutBack();
        Expect.Strings(target.Set.Select(Motors), "100 100");
        Assert.IsEmpty(_output.Take());
    }

    /// <summary>A pad whose caps say it plays tones has the tone set and the command acked, with
    /// nothing else sent; one whose caps say none, or say nothing, is refused after a log
    /// line.</summary>
    [TestMethod]
    public void ATonePlaysWhereTheCapsSaySoAndIsRefusedElsewhere()
    {
        long id = Add(WriteSupport.Write, tones: WriteSupport.Write);
        Command($$"""{"type":"tone","req":2,"id":{{id}},"side":"right","hz":1253,"amplitude":500,"durationUs":1000000}""");
        Json.AssertLine("""{"type":"ack","req":2,"ok":true,"code":"ok"}""", _output.Take().Single());
        Expect.Strings(_rumble.Pad(id).Tones, "Right 1253 500");

        foreach (WriteSupport? support in new WriteSupport?[] { WriteSupport.None, null })
        {
            long refused = Add(WriteSupport.Write, tones: support);
            Command($$"""{"type":"tone","req":3,"id":{{refused}},"side":"left","hz":160,"amplitude":800,"durationUs":500000}""");
            List<EngineMessage> sent = _output.Take();
            Assert.HasCount(2, sent);
            Json.AssertLine(
                """{"type":"log","level":"warn","message":"The tone could not play: the engine cannot play tones on this device."}""",
                sent[0]);
            Json.AssertLine("""{"type":"ack","req":3,"ok":false,"code":"invalid_command"}""", sent[1]);
            Assert.IsEmpty(_rumble.Pad(refused).Tones);
        }

        Command("""{"type":"tone","req":4,"id":99,"side":"left","hz":160,"amplitude":800,"durationUs":500000}""");
        Json.AssertLine("""{"type":"ack","req":4,"ok":false,"code":"invalid_command"}""", _output.Take().Single());
    }

    /// <summary>A tone stops when its time is up, as a rumble does; a later rumble or tone replaces
    /// its stop, an amplitude of 0 stops it with none left for later, and one still playing stops
    /// as the engine stops.</summary>
    [TestMethod]
    public void AToneStopsAsARumbleDoes()
    {
        long id = Add(WriteSupport.Write, tones: WriteSupport.Write);
        FakeTarget pad = _rumble.Pad(id);
        Command($$"""{"type":"tone","req":2,"id":{{id}},"side":"left","hz":160,"amplitude":800,"durationUs":500000}""");
        _clock.Now = 1_000 + 500_000;
        _session.Tick();
        Expect.Strings(pad.Set.Select(Motors), "0 0");

        Command($$"""{"type":"tone","req":3,"id":{{id}},"side":"both","hz":41,"amplitude":1000,"durationUs":1000000}""");
        Command($$"""{"type":"rumble","req":4,"id":{{id}},"strong":100,"weak":100,"durationUs":100000}""");
        _clock.Now += 100_000;
        _session.Tick();
        Expect.Strings(pad.Set.Select(Motors), "0 0", "100 100", "0 0");

        Command($$"""{"type":"tone","req":5,"id":{{id}},"side":"right","hz":640,"amplitude":500,"durationUs":5000000}""");
        Command($$"""{"type":"tone","req":6,"id":{{id}},"side":"right","hz":640,"amplitude":0,"durationUs":1}""");
        _clock.Now += 5_000_000;
        _session.Tick();
        Expect.Strings(pad.Tones, "Left 160 800", "Both 41 1000", "Right 640 500", "Right 640 0");
        Assert.HasCount(3, pad.Set, "the stopped tone leaves no stop behind");

        Command($$"""{"type":"tone","req":7,"id":{{id}},"side":"left","hz":160,"amplitude":800,"durationUs":5000000}""");
        _session.PutBack();
        Expect.Strings(pad.Set.Skip(3).Select(Motors), "0 0");
    }

    private static string Motors((ushort Strong, ushort Weak) set) => $"{set.Strong} {set.Weak}";

    private long Add(WriteSupport? rumble, WriteSupport? tones = null, WriteSupport? triggers = null) =>
        _session.AddDevice(Pad(rumble) with { Caps = Pad(rumble).Caps with { Tones = tones, TriggerRumble = triggers } }, _clock.Now, [], []);

    /// <summary>Adds the device a sample's device line declares, at its t.</summary>
    private long AddDeclared(string line)
    {
        DeviceMessage declared = Json.As<DeviceMessage>(Json.Deserialize(line));
        var description = new DeviceDescription
        {
            Name = declared.Name,
            Vendor = declared.Vendor,
            Product = declared.Product,
            Bus = declared.Bus,
            Buttons = declared.Buttons,
            Axes = declared.Axes,
            Caps = declared.Caps,
        };
        return _session.AddDevice(description, declared.T, [], declared.State.Axes);
    }

    private void Command(string json) => _session.Handle(Line(json));

    private CommandLine Line(string json) => new(_clock.Now, LineStatus.Complete, Encoding.UTF8.GetBytes(json));

    /// <summary>Finds a pad behind every id: the one the test gave it, or a new one on first
    /// asking.</summary>
    private sealed class FakeRumble : IPadOutputs
    {
        public Dictionary<long, FakeTarget> Found { get; } = [];

        public FakeTarget Pad(long id)
        {
            if (!Found.TryGetValue(id, out FakeTarget? target))
            {
                target = new FakeTarget();
                Found[id] = target;
            }

            return target;
        }

        public IPadOutput? Find(long id) => Pad(id);
    }

    /// <summary>A pad's motors: every setting that took, in order, every rumble that named the
    /// trigger motors and every tone, in words, and a reason to refuse the next while
    /// <see cref="Failure"/> is set.</summary>
    private sealed class FakeTarget : IPadOutput
    {
        public string? Failure { get; set; }

        public List<(ushort Strong, ushort Weak)> Set { get; } = [];

        public List<string> Rumbles { get; } = [];

        public List<string> Tones { get; } = [];

        public bool TrySetRumble(ushort strong, ushort weak, ushort leftTrigger, ushort rightTrigger, [NotNullWhen(false)] out string? failure)
        {
            failure = Failure;
            if (failure is not null)
            {
                return false;
            }

            Rumbles.Add($"{strong} {weak} {leftTrigger} {rightTrigger}");
            return true;
        }

        public bool TrySetMotors(ushort strong, ushort weak, [NotNullWhen(false)] out string? failure)
        {
            failure = Failure;
            if (failure is not null)
            {
                return false;
            }

            Set.Add((strong, weak));
            return true;
        }

        public bool TrySetTone(ToneSide side, int hz, int amplitude, [NotNullWhen(false)] out string? failure)
        {
            failure = Failure;
            if (failure is not null)
            {
                return false;
            }

            Tones.Add($"{side} {hz} {amplitude}");
            return true;
        }
    }
}
