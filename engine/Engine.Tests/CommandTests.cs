using System.Globalization;
using System.Text;
using System.Text.Json.Nodes;
using Engine.Core;

namespace Engine.Tests;

/// <summary>The stdin parser against shared/protocol/commands/ and invalid/commands/, and the
/// contract's rules for answers.</summary>
[TestClass]
public sealed class CommandTests
{
    [TestMethod]
    public void EveryCommandSampleIsAccepted()
    {
        int count = 0;
        foreach (string file in Samples.Files("commands"))
        {
            List<CommandLine> lines = Read(File.ReadAllBytes(file));
            Assert.HasCount(Samples.Lines(file).Count, lines, Path.GetFileName(file));
            foreach (CommandLine line in lines)
            {
                CommandParseResult result = CommandParser.Parse(line);
                Assert.IsInstanceOfType<AcceptedCommand>(
                    result,
                    $"{Path.GetFileName(file)}: {Encoding.UTF8.GetString(line.Bytes)} gave {result}");
                count++;
            }
        }

        Assert.IsTrue(count > 0, "the samples have lines");
    }

    /// <summary>Each invalid command, through the reader and the session as the engine reads it,
    /// gets exactly the one answer answers.json gives.</summary>
    [TestMethod]
    public void EveryInvalidCommandGetsItsAnswer()
    {
        JsonObject answers = JsonNode.Parse(File.ReadAllText(Samples.PathOf("invalid/commands/answers.json")))!.AsObject();
        List<string> files = [.. Samples.Files("invalid/commands").Select(file => Path.GetFileName(file))];
        CollectionAssert.AreEquivalent(files, answers.Select(answer => answer.Key).ToList(), "answers.json covers every file");

        foreach (string file in files)
        {
            JsonNode answer = answers[file]!;
            string code = answer["code"]!.GetValue<string>();
            var output = new RecordingOutput();
            var session = new EngineSession(output, new ManualClock(), "session", "1.2.3");
            List<CommandLine> lines = Read(File.ReadAllBytes(Samples.PathOf($"invalid/commands/{file}")));
            Assert.IsNotEmpty(lines, file);
            foreach (CommandLine line in lines)
            {
                session.Handle(line);
                List<EngineMessage> answered = output.Take();
                Assert.HasCount(1, answered, $"{file} gets one answer");
                if (answer["answer"]!.GetValue<string>() == "ack")
                {
                    Json.AssertLine(
                        $$"""{"type":"ack","req":{{answer["req"]!.GetValue<uint>()}},"ok":false,"code":"{{code}}"}""",
                        answered[0]);
                }
                else
                {
                    LogMessage log = Json.As<LogMessage>(answered[0]);
                    Assert.AreEqual(code, JsonNode.Parse(Json.Serialize(log))!["code"]?.GetValue<string>(), file);
                    Assert.AreEqual(LogLevel.Warn, log.Level, file);
                }
            }
        }
    }

    [TestMethod]
    [DataRow("""{"type":"attach","req":0}""", "attach", 0L)]
    [DataRow("""{"type":"clock","req":4294967295}""", "clock", 4294967295L)]
    [DataRow("""{"req":4,"type":"clock"}""", "clock", 4L)]
    [DataRow("""{"type":"detach"}""", "detach", -1L)]
    [DataRow("""{"type":"detach","req":5}""", "detach", 5L)]
    [DataRow(" {\"type\":\"clock\",\"req\":6}\r", "clock", 6L)]
    public void ReadsCommands(string text, string type, long req)
    {
        EngineCommand command = Json.As<AcceptedCommand>(Parse(text)).Command;
        switch (type)
        {
            case "attach":
                Assert.AreEqual((uint)req, Json.As<AttachCommand>(command).Req);
                break;
            case "clock":
                Assert.AreEqual((uint)req, Json.As<ClockCommand>(command).Req);
                break;
            default:
                Assert.AreEqual(req < 0 ? null : (uint?)req, Json.As<DetachCommand>(command).Req);
                break;
        }
    }

    /// <summary>The rumble samples read as the commands they are, each field's extremes among
    /// them, the trigger motors' each absent where a line leaves them out.</summary>
    [TestMethod]
    public void ReadsRumbles()
    {
        IEnumerable<RumbleCommand> rumbles = Read(File.ReadAllBytes(Samples.PathOf("commands/rumble.jsonl")))
            .Select(line => Json.As<RumbleCommand>(Json.As<AcceptedCommand>(CommandParser.Parse(line)).Command));
        Expect.Strings(
            rumbles.Select(rumble => $"{rumble.Req} {rumble.Id} {rumble.Strong} {rumble.Weak} {rumble.LeftTrigger?.ToString(CultureInfo.InvariantCulture) ?? "-"} {rumble.RightTrigger?.ToString(CultureInfo.InvariantCulture) ?? "-"} {rumble.DurationUs}"),
            "20 3 52428 52428 - - 500000",
            "21 3 0 0 - - 1",
            "22 3 65535 0 - - 5000000",
            "23 3 0 65535 - - 1",
            "24 3 26214 13107 - - 250000",
            "25 3 0 0 32768 - 1000000",
            "26 3 13107 0 0 65535 500000",
            "27 3 0 0 0 0 1");
    }

    /// <summary>The light and trigger samples read as the commands they are, each light's
    /// extremes, the flashing player lights and the Home ring, and each trigger's side among
    /// them.</summary>
    [TestMethod]
    public void ReadsLightsAndTriggers()
    {
        IEnumerable<EngineCommand> commands = Read(File.ReadAllBytes(Samples.PathOf("commands/lights.jsonl")))
            .Select(line => Json.As<AcceptedCommand>(CommandParser.Parse(line)).Command);
        Expect.Strings(
            commands.Select(command => command switch
            {
                LightCommand light => $"light {light.Req} {light.Id} {(light.Light is null ? "-" : string.Join(',', light.Light))} {Shown(light.Players)} {Shown(light.Flashing)} {Shown(light.Home)}",
                TriggerCommand trigger => $"trigger {trigger.Req} {trigger.Id} {trigger.Side} {trigger.Effect}",
                _ => $"{command}",
            }),
            "light 30 1 255,0,64 - - -",
            "light 31 1 - 4 - -",
            "light 32 1 0,0,0 0 - -",
            "light 33 1 255,255,255 31 - -",
            "trigger 34 1 Right 21f8030048922400000000",
            "trigger 35 1 Left 2504010700000000000000",
            "trigger 36 1 Both 0500000000000000000000",
            "trigger 37 1 Right 26ff03ffffff3f0000ff00",
            "light 38 2 - - - 15",
            "light 39 2 - 3 4 -",
            "light 40 2 - 1 14 0");

        static string Shown(int? value) => value is null ? "-" : $"{value}";
    }

    /// <summary>The tone samples read as the commands they are: each side, the frequencies'
    /// and the amplitudes' extremes, the shortest and longest durations, and a stop.</summary>
    [TestMethod]
    public void ReadsTones()
    {
        IEnumerable<ToneCommand> tones = Read(File.ReadAllBytes(Samples.PathOf("commands/tones.jsonl")))
            .Select(line => Json.As<ToneCommand>(Json.As<AcceptedCommand>(CommandParser.Parse(line)).Command));
        Expect.Strings(
            tones.Select(tone => $"{tone.Req} {tone.Id} {tone.Side} {tone.Hz} {tone.Amplitude} {tone.DurationUs}"),
            "50 2 Left 160 800 500000",
            "51 2 Right 1253 1000 5000000",
            "52 2 Both 41 1000 1",
            "53 2 Both 41 0 1",
            "54 2 Left 320 500 250000");
    }

    /// <summary>Beyond the invalid samples: a tone's frequency, amplitude and duration are whole
    /// numbers written as plain digits, within their ranges, and never null.</summary>
    [TestMethod]
    [DataRow("""{"type":"tone","req":1,"id":2,"side":"left","hz":1.6e2,"amplitude":0,"durationUs":1}""", DisplayName = "hz with an exponent")]
    [DataRow("""{"type":"tone","req":1,"id":2,"side":"left","hz":null,"amplitude":0,"durationUs":1}""", DisplayName = "null hz")]
    [DataRow("""{"type":"tone","req":1,"id":2,"side":"left","hz":160,"amplitude":-1,"durationUs":1}""", DisplayName = "negative amplitude")]
    [DataRow("""{"type":"tone","req":1,"id":2,"side":"left","hz":160,"amplitude":0.5,"durationUs":1}""", DisplayName = "amplitude with a fraction")]
    [DataRow("""{"type":"tone","req":1,"id":2,"side":"left","hz":160,"amplitude":0,"durationUs":0}""", DisplayName = "duration zero")]
    [DataRow("""{"type":"tone","req":1,"id":2,"side":"LEFT","hz":160,"amplitude":0,"durationUs":1}""", DisplayName = "side in capitals")]
    [DataRow("""{"type":"tone","req":1,"id":2,"hz":160,"amplitude":0,"durationUs":1}""", DisplayName = "no side")]
    [DataRow("""{"type":"tone","req":1,"side":"left","hz":160,"amplitude":0,"durationUs":1}""", DisplayName = "no id")]
    [DataRow("""{"type":"tone","req":1,"id":2,"side":"left","hz":160,"amplitude":0,"durationUs":1,"strong":1}""", DisplayName = "unknown member")]
    public void RefusesAToneOutsideItsBounds(string text)
    {
        RejectedCommand rejected = Json.As<RejectedCommand>(Parse(text));
        Assert.AreEqual(1u, rejected.Req);
        Assert.AreEqual(ReasonCode.InvalidCommand, rejected.Code);
    }

    /// <summary>Beyond the invalid samples: the player lights that flash and the Home ring are
    /// whole numbers within their ranges, and flashing goes only beside players, sharing no light
    /// with them.</summary>
    [TestMethod]
    [DataRow("""{"type":"light","req":1,"id":2,"home":-1}""", DisplayName = "negative home")]
    [DataRow("""{"type":"light","req":1,"id":2,"home":7.5}""", DisplayName = "home with a fraction")]
    [DataRow("""{"type":"light","req":1,"id":2,"players":0,"flashing":32}""", DisplayName = "flashing too big")]
    [DataRow("""{"type":"light","req":1,"id":2,"players":0,"flashing":-1}""", DisplayName = "negative flashing")]
    [DataRow("""{"type":"light","req":1,"id":2,"light":[1,2,3],"flashing":1}""", DisplayName = "flashing beside the light bar alone")]
    [DataRow("""{"type":"light","req":1,"id":2,"players":15,"flashing":15}""", DisplayName = "every light lit and flashing")]
    public void RefusesALightOutsideItsBounds(string text)
    {
        RejectedCommand rejected = Json.As<RejectedCommand>(Parse(text));
        Assert.AreEqual(1u, rejected.Req);
        Assert.AreEqual(ReasonCode.InvalidCommand, rejected.Code);
    }

    /// <summary>Beyond the invalid samples: a magnitude or a duration is a whole number written as
    /// plain digits, within its range, and never null.</summary>
    [TestMethod]
    [DataRow("""{"type":"rumble","req":1,"id":3,"strong":1e0,"weak":0,"durationUs":1}""", DisplayName = "strong with an exponent")]
    [DataRow("""{"type":"rumble","req":1,"id":3,"strong":0,"weak":65535.0,"durationUs":1}""", DisplayName = "weak with a fraction")]
    [DataRow("""{"type":"rumble","req":1,"id":3,"strong":0,"weak":0,"durationUs":1e6}""", DisplayName = "duration with an exponent")]
    [DataRow("""{"type":"rumble","req":1,"id":3,"strong":0,"weak":0,"durationUs":500000.0}""", DisplayName = "duration with a fraction")]
    [DataRow("""{"type":"rumble","req":1,"id":3,"strong":0,"weak":0,"durationUs":-1}""", DisplayName = "negative duration")]
    [DataRow("""{"type":"rumble","req":1,"id":3,"strong":0,"weak":0,"durationUs":null}""", DisplayName = "null duration")]
    [DataRow("""{"type":"rumble","req":1,"id":3,"strong":0,"weak":0,"durationUs":1,"light":1}""", DisplayName = "unknown member")]
    public void RefusesARumbleOutsideItsBounds(string text)
    {
        RejectedCommand rejected = Json.As<RejectedCommand>(Parse(text));
        Assert.AreEqual(1u, rejected.Req);
        Assert.AreEqual(ReasonCode.InvalidCommand, rejected.Code);
    }

    /// <summary>Which answer a rejection gets turns on whether its req is readable, and its code on
    /// what is wrong.</summary>
    [TestMethod]
    [DataRow("""{"type":"reboot"}""", -1L, ReasonCode.UnknownCommand, DisplayName = "unknown, no req")]
    [DataRow("""{"type":"reboot","req":-1}""", -1L, ReasonCode.UnknownCommand, DisplayName = "unknown, bad req")]
    [DataRow("""{"type":"detach","req":-1}""", -1L, ReasonCode.InvalidCommand, DisplayName = "detach, bad req")]
    [DataRow("""{"type":"detach","req":"1"}""", -1L, ReasonCode.InvalidCommand, DisplayName = "detach, req as a string")]
    [DataRow("""{"type":"detach","req":-0}""", -1L, ReasonCode.InvalidCommand, DisplayName = "req minus zero")]
    [DataRow("""{"type":"clock","req":2,"extra":{"type":"x"}}""", 2L, ReasonCode.InvalidCommand, DisplayName = "unknown member")]
    [DataRow("""{"type":null,"req":3}""", 3L, ReasonCode.InvalidCommand, DisplayName = "null type")]
    [DataRow("""{"type":"\ud800","req":2}""", 2L, ReasonCode.UnknownCommand, DisplayName = "type with a lone surrogate")]
    [DataRow("""{"type":"\udc00x"}""", -1L, ReasonCode.UnknownCommand, DisplayName = "lone surrogate, no req")]
    [DataRow("""{"type":"clock","req":2,"\ud800":1}""", 2L, ReasonCode.InvalidCommand, DisplayName = "member named with a lone surrogate")]
    [DataRow("""{"type":"clock","\ud800":1,"req":2}""", 2L, ReasonCode.InvalidCommand, DisplayName = "lone surrogate before the req")]
    [DataRow("""{"type":"clock","req":1,"x":{"\udc00":0}}""", 1L, ReasonCode.InvalidCommand, DisplayName = "nested member named with a lone surrogate")]
    [DataRow("""{"type":"clock","req":1,"x":{"\ud800":0,"\udc00":1}}""", 1L, ReasonCode.InvalidCommand, DisplayName = "two different lone surrogates")]
    [DataRow("""{"type":"clock","req":1,"x":{"\ud800":0,"\uD800":1}}""", -1L, ReasonCode.InvalidCommand, DisplayName = "lone surrogate named twice")]
    [DataRow("""{"type":"clock","req":1,"x":{"\ud83d\ude00":0,"😀":1}}""", -1L, ReasonCode.InvalidCommand, DisplayName = "escaped and plain pair named twice")]
    [DataRow("""{"type":"clock","r\u0065q":3}""", 3L, ReasonCode.Ok, DisplayName = "escaped req")]
    [DataRow("""{"type":"clock","req":7,"req":7}""", -1L, ReasonCode.InvalidCommand, DisplayName = "req twice")]
    [DataRow("""{"type":"clock","req":7,"r\u0065q":7}""", -1L, ReasonCode.InvalidCommand, DisplayName = "req twice, once escaped")]
    [DataRow("""{"type":"clock","req":8} """, 8L, ReasonCode.Ok, DisplayName = "trailing space is fine")]
    [DataRow("﻿{\"type\":\"clock\",\"req\":9}", -1L, ReasonCode.InvalidCommand, DisplayName = "byte-order mark")]
    public void AnswersFollowTheReq(string text, long req, ReasonCode code)
    {
        CommandParseResult result = Parse(text);
        if (code == ReasonCode.Ok)
        {
            Assert.IsInstanceOfType<AcceptedCommand>(result);
            return;
        }

        RejectedCommand rejected = Json.As<RejectedCommand>(result);
        Assert.AreEqual(req < 0 ? null : (uint?)req, rejected.Req);
        Assert.AreEqual(code, rejected.Code);
    }

    /// <summary>Depth is not among the rules for a readable req, so nesting as deep as the line
    /// limit allows is still acked.</summary>
    [TestMethod]
    public void DeepNestingIsAcked()
    {
        string prefix = """{"type":"clock","req":1,"x":""";
        int depth = (EngineProtocol.MaxCommandBytes - prefix.Length - 1) / 2;
        string text = prefix + new string('[', depth) + new string(']', depth) + "}";
        Assert.IsLessThanOrEqualTo(EngineProtocol.MaxCommandBytes, Encoding.UTF8.GetByteCount(text));

        RejectedCommand rejected = Json.As<RejectedCommand>(Parse(text));
        Assert.AreEqual(1u, rejected.Req);
        Assert.AreEqual(ReasonCode.InvalidCommand, rejected.Code);
    }

    /// <summary>A line that stops the parser must not stop the engine: the commands after it are
    /// still answered.</summary>
    [TestMethod]
    public void AnUnreadableTypeDoesNotStopTheSession()
    {
        var output = new RecordingOutput();
        var session = new EngineSession(output, new ManualClock(), "session", "1.2.3");
        foreach (CommandLine line in Read(Encoding.UTF8.GetBytes(
            """
            {"type":"\ud800","req":2}
            {"type":"clock","req":3}

            """)))
        {
            session.Handle(line);
        }

        List<EngineMessage> answered = output.Take();
        Json.AssertLine("""{"type":"ack","req":2,"ok":false,"code":"unknown_command"}""", answered[^2]);
        Assert.AreEqual(3u, Json.As<ClockMessage>(answered[^1]).Req);
    }

    /// <summary>
    /// A member named with an escaped lone surrogate, which .NET's own name decoding refuses,
    /// once stopped the session thread and with it the engine. The line is still answered, and so
    /// is the next.
    /// </summary>
    [TestMethod]
    public void AnUnreadableMemberNameDoesNotStopTheSession()
    {
        var output = new RecordingOutput();
        var session = new EngineSession(output, new ManualClock(), "session", "1.2.3");
        foreach (CommandLine line in Read(Encoding.UTF8.GetBytes(
            """
            {"type":"clock","req":2,"\ud800":1}
            {"type":"clock","req":3,"x":{"\udc00":0,"\udc00":1}}
            {"type":"clock","req":4}

            """)))
        {
            session.Handle(line);
        }

        List<EngineMessage> answered = output.Take();
        Assert.HasCount(3, answered);
        Json.AssertLine("""{"type":"ack","req":2,"ok":false,"code":"invalid_command"}""", answered[0]);
        Assert.AreEqual(ReasonCode.InvalidCommand, Json.As<LogMessage>(answered[1]).Code);
        Assert.AreEqual(4u, Json.As<ClockMessage>(answered[2]).Req);
    }

    private static CommandParseResult Parse(string text) =>
        CommandParser.Parse(new CommandLine(0, LineStatus.Complete, Encoding.UTF8.GetBytes(text)));

    internal static List<CommandLine> Read(byte[] bytes)
    {
        var reader = new CommandLineReader(new MemoryStream(bytes), new ManualClock());
        var lines = new List<CommandLine>();
        while (reader.TryRead(out CommandLine line))
        {
            lines.Add(line);
        }

        return lines;
    }
}
