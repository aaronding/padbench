using System.Diagnostics.CodeAnalysis;
using System.Text;
using System.Text.Json.Nodes;
using Engine.Core;

namespace Engine.Tests;

/// <summary>The light and trigger commands, and putting back what they set as the engine stops,
/// against pads the test writes to.</summary>
[TestClass]
public sealed class LightsTests
{
    private const string Feedback = "21f8030048922400000000";

    private readonly ManualClock _clock = new() { Now = 1_000 };
    private readonly RecordingOutput _output = new();
    private readonly FakeOutputs _outputs = new();
    private readonly EngineSession _session;

    public LightsTests() => _session = new EngineSession(_output, _clock, "1d6e", "1.2.3", outputs: _outputs);

    private static DeviceDescription Pad(WriteSupport light, WriteSupport players, WriteSupport triggers) => new()
    {
        Bus = Bus.Usb,
        Buttons = [new ButtonInfo { Id = "south" }],
        Axes = [],
        Caps = new Capabilities
        {
            ButtonChanges = new CompleteButtonChanges(),
            ReportRate = ReportRate.Reports,
            Rumble = WriteSupport.Write,
            Light = light,
            Players = players,
            Triggers = triggers,
        },
    };

    /// <summary>The answers after the snapshot in shared/protocol/messages/lights.jsonl are the
    /// session's own: for a DualSense, which takes every part; a Bluetooth DualShock 4, whose
    /// light bar its write switches, and which has no player lights or trigger motors; and a
    /// device the engine does not have. The snapshot's other two pads, a Bluetooth DualSense and
    /// an XInput pad, are not written to.</summary>
    [TestMethod]
    public void AnswersAsTheSampleDoes()
    {
        long dualSense = Add(WriteSupport.Write, WriteSupport.Write, WriteSupport.Write);
        long dualShock4 = Add(WriteSupport.AfterSwitch, WriteSupport.None, WriteSupport.None);
        _ = Add(WriteSupport.AfterSwitch, WriteSupport.AfterSwitch, WriteSupport.AfterSwitch);
        _ = Add(WriteSupport.None, WriteSupport.None, WriteSupport.None);
        Command("""{"type":"attach","req":1}""");
        _ = _output.Take();
        Command($$"""{"type":"light","req":2,"id":{{dualSense}},"light":[255,0,64],"players":4}""");
        Command($$"""{"type":"trigger","req":3,"id":{{dualSense}},"side":"both","effect":"{{Feedback}}"}""");
        Command($$"""{"type":"light","req":4,"id":{{dualShock4}},"light":[0,255,0]}""");
        Command($$"""{"type":"light","req":5,"id":{{dualShock4}},"players":1}""");
        Command($$"""{"type":"trigger","req":6,"id":{{dualShock4}},"side":"left","effect":"{{Feedback}}"}""");
        Command("""{"type":"light","req":7,"id":9,"light":[1,2,3]}""");

        // The hello, the four device lines and the attach's ack come first.
        const int Snapshot = 6;
        List<string> sample = Samples.TextLines(Samples.PathOf("messages/lights.jsonl"));
        List<EngineMessage> sent = _output.Take();
        Assert.HasCount(sample.Count - Snapshot, sent);
        for (int index = 0; index < sent.Count; index++)
        {
            var expected = JsonNode.Parse(sample[index + Snapshot])!.AsObject();
            expected.Remove("seq");
            Json.AssertLine(expected.ToJsonString(), sent[index]);
        }

        // What the pads were given: a trigger on both sides is one effect on each.
        Expect.Strings(_outputs.Pad(dualSense).Writes, "light 255,0,64 players 4", $"left {Feedback} right {Feedback}");
        Expect.Strings(_outputs.Pad(dualShock4).Writes, "light 0,255,0");
    }

    [TestMethod]
    [DataRow("left", $"left {Feedback}")]
    [DataRow("right", $"right {Feedback}")]
    public void SetsTheTriggerItsSideNames(string side, string written)
    {
        long id = Add(WriteSupport.Write, WriteSupport.Write, WriteSupport.Write);
        Command($$"""{"type":"trigger","req":2,"id":{{id}},"side":"{{side}}","effect":"{{Feedback}}"}""");
        Json.AssertLine("""{"type":"ack","req":2,"ok":true,"code":"ok"}""", _output.Take().Single());
        Expect.Strings(_outputs.Pad(id).Writes, written);
    }

    /// <summary>A pad that will not take the write is refused after a log line saying why, and is
    /// not put back as the engine stops.</summary>
    [TestMethod]
    public void AWriteThePadRefusesIsAckedAsInvalidAfterSayingWhy()
    {
        long id = Add(WriteSupport.Write, WriteSupport.Write, WriteSupport.Write);
        _outputs.Pad(id).Failure = "the pad is gone";
        Command($$"""{"type":"light","req":2,"id":{{id}},"light":[1,2,3]}""");
        Command($$"""{"type":"trigger","req":3,"id":{{id}},"side":"left","effect":"{{Feedback}}"}""");
        Lines(
            """{"type":"log","level":"warn","message":"The lights could not be set: the pad is gone."}""",
            """{"type":"ack","req":2,"ok":false,"code":"invalid_command"}""",
            """{"type":"log","level":"warn","message":"The trigger effect could not be set: the pad is gone."}""",
            """{"type":"ack","req":3,"ok":false,"code":"invalid_command"}""");
        _session.PutBack();
        Assert.AreEqual(0, _outputs.Pad(id).PutBacks);
    }

    /// <summary>As the engine stops it puts back every pad whose lights or triggers it set, once,
    /// and none it only rumbled.</summary>
    [TestMethod]
    public void PutsBackEveryPadItSetOnceAsTheEngineStops()
    {
        long lit = Add(WriteSupport.Write, WriteSupport.Write, WriteSupport.Write);
        long triggered = Add(WriteSupport.Write, WriteSupport.Write, WriteSupport.Write);
        long rumbled = Add(WriteSupport.Write, WriteSupport.Write, WriteSupport.Write);
        Command($$"""{"type":"light","req":2,"id":{{lit}},"players":31}""");
        Command($$"""{"type":"light","req":3,"id":{{lit}},"light":[9,9,9]}""");
        Command($$"""{"type":"trigger","req":4,"id":{{triggered}},"side":"right","effect":"{{Feedback}}"}""");
        Command($$"""{"type":"rumble","req":5,"id":{{rumbled}},"strong":100,"weak":100,"durationUs":1000000}""");
        _session.PutBack();
        _session.PutBack();
        Assert.AreEqual(1, _outputs.Pad(lit).PutBacks);
        Assert.AreEqual(1, _outputs.Pad(triggered).PutBacks);
        Assert.AreEqual(0, _outputs.Pad(rumbled).PutBacks);
        Expect.Strings(_outputs.Pad(rumbled).Writes, "motors 100 100", "motors 0 0");
    }

    /// <summary>A device whose caps do not say the engine can set what the command sets is
    /// refused, even when a pad is there; and so is every device when the engine cannot write to
    /// pads at all.</summary>
    [TestMethod]
    public void ADeviceWhoseCapsSayNoIsRefusedAfterALogLine()
    {
        long id = Add(WriteSupport.Write, WriteSupport.None, WriteSupport.None);
        Command($$"""{"type":"light","req":2,"id":{{id}},"light":[1,2,3],"players":1}""");
        Lines(
            """{"type":"log","level":"warn","message":"The lights could not be set: the engine cannot set this device's lights."}""",
            """{"type":"ack","req":2,"ok":false,"code":"invalid_command"}""");
        Assert.IsEmpty(_outputs.Pad(id).Writes);

        var session = new EngineSession(_output, _clock, "1d6f", "1.2.3");
        long pad = session.AddDevice(Pad(WriteSupport.Write, WriteSupport.Write, WriteSupport.Write), _clock.Now, [], []);
        session.Handle(Line($$"""{"type":"trigger","req":3,"id":{{pad}},"side":"left","effect":"{{Feedback}}"}"""));
        Lines(
            """{"type":"log","level":"warn","message":"The trigger effect could not be set: the engine cannot set this device's triggers."}""",
            """{"type":"ack","req":3,"ok":false,"code":"invalid_command"}""");
    }

    /// <summary>A pad that declares its four player lights, as a Switch Pro Controller does, takes
    /// them with those that flash, and its Home ring, and is put back as the engine stops, a pad
    /// set only its Home ring among them.</summary>
    [TestMethod]
    public void APadThatDeclaresItsPlayerLightsTakesThemFlashingAndItsHomeRing()
    {
        long id = AddSwitch(WriteSupport.Write);
        long ring = AddSwitch(WriteSupport.Write);
        Command($$"""{"type":"light","req":2,"id":{{id}},"players":3,"flashing":4,"home":8}""");
        Command($$"""{"type":"light","req":3,"id":{{id}},"players":15,"flashing":0}""");
        Command($$"""{"type":"light","req":4,"id":{{ring}},"home":15}""");
        Lines(
            """{"type":"ack","req":2,"ok":true,"code":"ok"}""",
            """{"type":"ack","req":3,"ok":true,"code":"ok"}""",
            """{"type":"ack","req":4,"ok":true,"code":"ok"}""");
        Expect.Strings(_outputs.Pad(id).Writes, "players 3 flashing 4 home 8", "players 15 flashing 0");
        Expect.Strings(_outputs.Pad(ring).Writes, "home 15");
        _session.PutBack();
        Assert.AreEqual(1, _outputs.Pad(id).PutBacks);
        Assert.AreEqual(1, _outputs.Pad(ring).PutBacks);
    }

    /// <summary>Player lights beyond the four a pad declares, flashing ones on a pad that flashes
    /// none, and a Home ring on a pad whose caps say none, are each refused after a log line saying
    /// why.</summary>
    [TestMethod]
    public void LightsAPadCannotShowAreRefusedAfterALogLine()
    {
        long id = AddSwitch(WriteSupport.Write);
        long ringless = AddSwitch(WriteSupport.None);
        long dualSense = Add(WriteSupport.Write, WriteSupport.Write, WriteSupport.Write);
        Command($$"""{"type":"light","req":2,"id":{{id}},"players":16}""");
        Command($$"""{"type":"light","req":3,"id":{{id}},"players":1,"flashing":16}""");
        Command($$"""{"type":"light","req":4,"id":{{dualSense}},"players":4,"flashing":1}""");
        Command($$"""{"type":"light","req":5,"id":{{ringless}},"players":1,"home":8}""");
        Command($$"""{"type":"light","req":6,"id":{{dualSense}},"home":8}""");
        Lines(
            """{"type":"log","level":"warn","message":"The lights could not be set: this device has 4 player lights."}""",
            """{"type":"ack","req":2,"ok":false,"code":"invalid_command"}""",
            """{"type":"log","level":"warn","message":"The lights could not be set: this device has 4 player lights."}""",
            """{"type":"ack","req":3,"ok":false,"code":"invalid_command"}""",
            """{"type":"log","level":"warn","message":"The lights could not be set: the engine cannot flash this device's player lights."}""",
            """{"type":"ack","req":4,"ok":false,"code":"invalid_command"}""",
            """{"type":"log","level":"warn","message":"The lights could not be set: the engine cannot set this device's lights."}""",
            """{"type":"ack","req":5,"ok":false,"code":"invalid_command"}""",
            """{"type":"log","level":"warn","message":"The lights could not be set: the engine cannot set this device's lights."}""",
            """{"type":"ack","req":6,"ok":false,"code":"invalid_command"}""");
        Assert.IsEmpty(_outputs.Pad(id).Writes);
        Assert.IsEmpty(_outputs.Pad(ringless).Writes);
        Assert.IsEmpty(_outputs.Pad(dualSense).Writes);
    }

    /// <summary>That the lines sent since the last are these, in order.</summary>
    private void Lines(params string[] expected)
    {
        List<EngineMessage> sent = _output.Take();
        Assert.HasCount(expected.Length, sent);
        for (int i = 0; i < expected.Length; i++)
        {
            Json.AssertLine(expected[i], sent[i]);
        }
    }

    private long Add(WriteSupport light, WriteSupport players, WriteSupport triggers) =>
        _session.AddDevice(Pad(light, players, triggers), _clock.Now, [], []);

    /// <summary>A pad that declares its four player lights, as a Switch Pro Controller does, with
    /// no light bar or triggers, and its Home ring as <paramref name="home"/> says.</summary>
    private long AddSwitch(WriteSupport home) =>
        _session.AddDevice(
            Pad(WriteSupport.None, WriteSupport.Write, WriteSupport.None) with
            {
                PlayerLights = new PlayerLightsInfo { Count = 4 },
                Caps = Pad(WriteSupport.None, WriteSupport.Write, WriteSupport.None).Caps with { Home = home, PlayerLights = ExtraSupport.Read },
            },
            _clock.Now,
            [],
            []);

    private void Command(string json) => _session.Handle(Line(json));

    private CommandLine Line(string json) => new(_clock.Now, LineStatus.Complete, Encoding.UTF8.GetBytes(json));

    /// <summary>Finds a pad behind every id, a new one on first asking.</summary>
    private sealed class FakeOutputs : IPadOutputs
    {
        private readonly Dictionary<long, FakePad> _pads = [];

        public FakePad Pad(long id)
        {
            if (!_pads.TryGetValue(id, out FakePad? pad))
            {
                pad = new FakePad();
                _pads[id] = pad;
            }

            return pad;
        }

        public IPadOutput? Find(long id) => Pad(id);
    }

    /// <summary>A pad that takes every write, in words, until <see cref="Failure"/> is set, and
    /// counts how often it was put back.</summary>
    private sealed class FakePad : IPadOutput
    {
        public string? Failure { get; set; }

        public List<string> Writes { get; } = [];

        public int PutBacks { get; private set; }

        public bool TrySetMotors(ushort strong, ushort weak, [NotNullWhen(false)] out string? failure) =>
            Take($"motors {strong} {weak}", out failure);

        public bool TrySetLights(
            (byte Red, byte Green, byte Blue)? light,
            byte? players,
            byte? flashing,
            byte? home,
            [NotNullWhen(false)] out string? failure) =>
            Take(
                string.Join(
                    ' ',
                    new[]
                    {
                        light is { } rgb ? $"light {rgb.Red},{rgb.Green},{rgb.Blue}" : null,
                        players is { } lit ? $"players {lit}" : null,
                        flashing is { } flashes ? $"flashing {flashes}" : null,
                        home is { } brightness ? $"home {brightness}" : null,
                    }.Where(part => part is not null)),
                out failure);

        public bool TrySetTriggers(byte[]? left, byte[]? right, [NotNullWhen(false)] out string? failure) =>
            Take(
                string.Join(
                    ' ',
                    left is null ? null : $"left {Convert.ToHexStringLower(left)}",
                    right is null ? null : $"right {Convert.ToHexStringLower(right)}").Trim(),
                out failure);

        public void PutBack() => PutBacks++;

        private bool Take(string write, [NotNullWhen(false)] out string? failure)
        {
            failure = Failure;
            if (failure is null)
            {
                Writes.Add(write);
            }

            return failure is null;
        }
    }
}
