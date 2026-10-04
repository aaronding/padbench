using System.Text;
using System.Text.Json.Nodes;
using Engine.Core;

namespace Engine.Tests;

/// <summary>The keyboard command and the keyboard as a device, against a capture the test
/// drives, and the lists of keys and controls against shared/protocol/commands/.</summary>
[TestClass]
public sealed class KeyboardTests : IDisposable
{
    private readonly ManualClock _clock = new() { Now = 1_000 };
    private readonly RecordingOutput _output = new();
    private readonly FakeCapture _capture = new();
    private readonly EngineSession _session;

    public KeyboardTests() => _session = new EngineSession(_output, _clock, "5e55", "1.2.3", _capture);

    private const string Keyboard =
        """
        "bus":"unknown","keyboard":true,"stream":"thinned",
        "caps":{"buttonChanges":{"kind":"complete"},"reportRate":"none","touch":"none","motion":"none","battery":"none","rumble":"none","light":"none","players":"none","triggers":"none","home":"none","tones":"none","playerLights":"none"}
        """;

    /// <summary>The keys and controls the commands use are exactly the engine's lists, so a key
    /// added on one side only fails.</summary>
    [TestMethod]
    public void TheCommandsMapExactlyTheKnownKeysAndControls()
    {
        var keys = new HashSet<string>();
        var controls = new HashSet<string>();
        foreach (string file in Samples.Files("commands"))
        {
            foreach (string line in Samples.TextLines(file))
            {
                JsonObject command = JsonNode.Parse(line)!.AsObject();
                if (command["type"]!.GetValue<string>() != "keyboard")
                {
                    continue;
                }

                foreach ((string control, JsonNode? key) in command["keys"]!.AsObject())
                {
                    controls.Add(control);
                    keys.Add(key!.GetValue<string>());
                }
            }
        }

        CollectionAssert.AreEquivalent(Core.Keyboard.KeyCodes, keys.ToList());
        CollectionAssert.AreEquivalent(Core.Keyboard.Controls, controls.ToList());
        Assert.HasCount(Core.Keyboard.KeyCodes.Length, Core.Keyboard.KeyCodes.Distinct());
    }

    [TestMethod]
    public void OnDeclaresTheMappedControlsAndReadsOnlyTheirKeys()
    {
        Attach();
        Command("""{"type":"keyboard","req":2,"keys":{"dpad_up":"ArrowUp","right_trigger":"KeyX","south":"ShiftLeft"}}""");
        List<EngineMessage> sent = _output.Take();
        Assert.HasCount(3, sent);
        Json.AssertLine("""{"type":"keyboard","on":true}""", sent[0]);
        Json.AssertLine(
            $$"""
            {"type":"device","id":1,"t":1000,{{Keyboard}},
             "buttons":[{"id":"south"},{"id":"dpad_up"}],
             "axes":[{"id":"right_trigger","raw":"","min":0,"max":1,"center":0,"inverted":false}],
             "state":{"held":[],"axes":[0]},"n":0}
            """,
            sent[1]);
        Json.AssertLine("""{"type":"ack","req":2,"ok":true,"code":"ok"}""", sent[2]);

        // The capture is given the keys in the device's order: south, up, then the trigger.
        CollectionAssert.AreEqual(
            new[] { Index("ShiftLeft"), Index("ArrowUp"), Index("KeyX") },
            _capture.Keys);

        _capture.Read(new KeyChange(1_100, 0, true, _capture.Generation));
        _capture.Read(new KeyChange(1_150, 0, true, _capture.Generation));
        _capture.Read(new KeyChange(1_200, 2, true, _capture.Generation));
        _capture.Read(new KeyChange(1_300, 0, false, _capture.Generation));
        _clock.Now = 20_000;
        _session.Tick();
        List<string> batches = [.. _output.Take().Select(Json.Serialize)];
        Assert.HasCount(2, batches);
        Json.AssertLine("""{"type":"batch","id":1,"n":0,"b":[[1100,0,1]],"a":[]}""", Json.Deserialize(batches[0]));
        Json.AssertLine("""{"type":"batch","id":1,"n":1,"b":[[1300,0,0]],"a":[[1200,1]]}""", Json.Deserialize(batches[1]));
    }

    [TestMethod]
    public void ANewMapDeclaresTheKeyboardAgainAndDropsWhatTheOldOneRead()
    {
        Attach();
        Command("""{"type":"keyboard","req":2,"keys":{"south":"KeyJ"}}""");
        int old = _capture.Generation;
        _capture.Read(new KeyChange(1_100, 0, true, old));
        _session.Tick();
        _ = _output.Take();

        _clock.Now = 2_000;
        Command("""{"type":"keyboard","req":3,"keys":{"north":"KeyK"}}""");
        List<EngineMessage> sent = _output.Take();
        Assert.HasCount(4, sent);
        Json.AssertLine("""{"type":"removed","id":1,"t":2000}""", sent[0]);
        Json.AssertLine("""{"type":"keyboard","on":true}""", sent[1]);
        Assert.AreEqual(2, Json.As<DeviceMessage>(sent[2]).Id);
        Json.AssertLine("""{"type":"ack","req":3,"ok":true,"code":"ok"}""", sent[3]);

        // A key the old capture read after the new map is not the new keyboard's.
        _capture.Read(new KeyChange(2_100, 0, false, old));
        _clock.Now = 40_000;
        _session.Tick();
        Assert.IsEmpty(_output.Take());
    }

    [TestMethod]
    public void NoKeysTurnsCaptureOff()
    {
        Attach();
        Command("""{"type":"keyboard","req":2,"keys":{"south":"KeyJ"}}""");
        _ = _output.Take();
        _clock.Now = 3_000;
        Command("""{"type":"keyboard","req":3,"keys":{}}""");
        List<EngineMessage> sent = _output.Take();
        Assert.HasCount(3, sent);
        Json.AssertLine("""{"type":"removed","id":1,"t":3000}""", sent[0]);
        Json.AssertLine("""{"type":"keyboard","on":false}""", sent[1]);
        Json.AssertLine("""{"type":"ack","req":3,"ok":true,"code":"ok"}""", sent[2]);
        Assert.IsFalse(_capture.Capturing);
    }

    [TestMethod]
    public void WhileDetachedOnlyTheKeyboardLineAndTheAckGoAndTheNextHelloSaysSo()
    {
        Command("""{"type":"keyboard","req":2,"keys":{"south":"KeyJ"}}""");
        List<EngineMessage> sent = _output.Take();
        Assert.HasCount(2, sent);
        Json.AssertLine("""{"type":"keyboard","on":true}""", sent[0]);
        Json.AssertLine("""{"type":"ack","req":2,"ok":true,"code":"ok"}""", sent[1]);

        _capture.Read(new KeyChange(1_100, 0, true, _capture.Generation));
        _session.Tick();
        Assert.IsEmpty(_output.Take());

        _clock.Now = 5_000;
        Command("""{"type":"attach","req":3}""");
        sent = _output.Take();
        Assert.IsTrue(Json.As<HelloMessage>(sent[0]).Keyboard);
        DeviceMessage keyboard = Json.As<DeviceMessage>(sent[1]);
        Assert.IsTrue(keyboard.Keyboard);
        Assert.AreEqual("0", string.Join(',', keyboard.State.Held));
        Assert.AreEqual(1, keyboard.N);
    }

    [TestMethod]
    public void AnEngineThatCannotCaptureSaysWhyAndStaysOff()
    {
        foreach (EngineSession session in new[]
        {
            new EngineSession(_output, _clock, "5e55", "1.2.3"),
            new EngineSession(_output, _clock, "5e55", "1.2.3", new FakeCapture { Refuses = true }),
        })
        {
            session.Handle(Line("""{"type":"attach","req":1}"""));
            _ = _output.Take();
            session.Handle(Line("""{"type":"keyboard","req":2,"keys":{"south":"KeyJ"}}"""));
            List<EngineMessage> sent = _output.Take();
            Assert.HasCount(3, sent);
            Assert.AreEqual(LogLevel.Warn, Json.As<LogMessage>(sent[0]).Level);
            Json.AssertLine("""{"type":"keyboard","on":false}""", sent[1]);
            Json.AssertLine("""{"type":"ack","req":2,"ok":false,"code":"invalid_command"}""", sent[2]);
        }
    }

    /// <summary>Nothing the engine writes ever names a key: not for a map it takes, a map it
    /// refuses, or the keys it reads.</summary>
    [TestMethod]
    public void NoLineEverNamesAKey()
    {
        Attach();
        foreach (string file in Samples.Files("commands").Concat(Samples.Files("invalid/commands")))
        {
            foreach (CommandLine line in CommandTests.Read(File.ReadAllBytes(file)))
            {
                // Attached again each time, since the samples detach too.
                _session.Handle(line);
                Command("""{"type":"attach","req":1}""");
                if (_capture.Capturing)
                {
                    _capture.Read(new KeyChange(_clock.Now + 1, 0, true, _capture.Generation));
                }

                _clock.Now += 20_000;
                _session.Tick();
            }
        }

        string written = string.Join('\n', _output.Take().Select(Json.Serialize));
        Assert.Contains("\"keyboard\":true", written);
        foreach (string key in Core.Keyboard.KeyCodes.Append("Escape"))
        {
            Assert.DoesNotContain($"\"{key}\"", written, key);
        }
    }

    public void Dispose() => _capture.Dispose();

    private static int Index(string key) => Array.IndexOf(Core.Keyboard.KeyCodes, key);

    private void Attach()
    {
        Command("""{"type":"attach","req":1}""");
        _ = _output.Take();
    }

    private void Command(string json) => _session.Handle(Line(json));

    private CommandLine Line(string json) => new(_clock.Now, LineStatus.Complete, Encoding.UTF8.GetBytes(json));

    /// <summary>A capture the test reads keys into. It holds nothing to dispose.</summary>
    private sealed class FakeCapture : IKeyboardCapture
    {
        private readonly Queue<KeyChange> _read = new();

        public bool Refuses { get; init; }

        public bool Capturing { get; private set; }

        public int Generation { get; private set; }

        public int[] Keys { get; private set; } = [];

        public void Start(EventWaitHandle wake)
        {
        }

        public bool Capture(int generation, ReadOnlySpan<int> keys)
        {
            if (Refuses)
            {
                return false;
            }

            Capturing = true;
            Generation = generation;
            Keys = keys.ToArray();
            return true;
        }

        public void Release() => Capturing = false;

        public void Read(KeyChange change) => _read.Enqueue(change);

        public bool TryTake(out KeyChange change) => _read.TryDequeue(out change);

        public void Dispose()
        {
        }
    }
}
