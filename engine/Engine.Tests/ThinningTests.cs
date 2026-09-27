using System.Text.Json;
using System.Text.Json.Nodes;
using Engine.Core;

namespace Engine.Tests;

/// <summary>The engine's thinning, against the cases in shared/protocol/thinning/, and within a
/// session.</summary>
[TestClass]
public sealed class ThinningTests
{
    private static (AxisInfo[] Axes, long[][] Rows, long[][] Thinned) Case(string file)
    {
        JsonObject json = JsonNode.Parse(File.ReadAllText(file))!.AsObject();
        AxisInfo[] axes = JsonSerializer.Deserialize(json["axes"]!.ToJsonString(), ProtocolJson.Default.AxisInfoArray)!;
        return (axes, Rows(json, "rows"), Rows(json, "thinned"));
    }

    private static long[][] Rows(JsonObject json, string name) =>
        [.. json[name]!.AsArray().Select(row => row!.AsArray().Select(v => v!.GetValue<long>()).ToArray())];

    private static long[] Rest(AxisInfo[] axes) => [.. axes.Select(axis => axis.Center)];

    private static string Show(IEnumerable<long[]> rows) => string.Join(" ", rows.Select(row => $"[{string.Join(",", row)}]"));

    [TestMethod]
    public void KeepsExactlyTheRowsEveryFixtureKeeps()
    {
        string[] files = [.. Directory.EnumerateFiles(Samples.PathOf("thinning"), "*.json").Order(StringComparer.Ordinal)];
        Assert.IsNotEmpty(files);
        foreach (string file in files)
        {
            JsonObject json = JsonNode.Parse(File.ReadAllText(file))!.AsObject();
            List<long[]> kept;
            if (json["touch"] is not null)
            {
                // Touch rows, from the contacts the case starts with.
                long[] state = [.. json["state"]!.AsArray().Select(v => v!.GetValue<long>())];
                kept = new TouchThinning(state).Thin(Rows(json, "rows"));
            }
            else if (json["motion"] is not null)
            {
                kept = MotionThinning.Thin(Rows(json, "rows"));
            }
            else
            {
                (AxisInfo[] axes, long[][] rows, _) = Case(file);
                kept = new Thinning(axes, Rest(axes)).Thin(rows);
            }

            Assert.AreEqual(Show(Rows(json, "thinned")), Show(kept), Path.GetFileName(file));
        }
    }

    [TestMethod]
    public void AnEightKilohertzPadKeepsAtMostNineRowsAWindowBesideItsCrossings()
    {
        (AxisInfo[] axes, _, _) = Case(Samples.PathOf("thinning/still-8khz.json"));
        var random = new Random(8000);

        // Sticks anywhere, and triggers moving below their pressed point, so no row is kept for a
        // crossing and every group has extremes to keep: two for each stick and each trigger, and
        // the last.
        long[][] rows =
        [
            .. Enumerable.Range(0, 8000).Select(i => new long[]
            {
                i * 125L, random.Next(256), random.Next(256), random.Next(256), random.Next(256), random.Next(40), random.Next(40),
            }),
        ];
        List<long[]> kept = new Thinning(axes, Rest(axes)).Thin(rows);
        int most = kept.GroupBy(row => row[0] / Thinning.WindowUs).Max(window => window.Count());
        Assert.IsLessThanOrEqualTo(9, most);
        Assert.IsLessThanOrEqualTo(9 * 8000 / 32, kept.Count, "at most 2,250 rows a second");
        CollectionAssert.AreEqual(rows[^1], kept[^1], "the last row is always kept");
    }

    [TestMethod]
    public void ATriggerHeldAcrossCallsStaysPressedUntilItFallsBelowTheReleasePoint()
    {
        (AxisInfo[] axes, _, _) = Case(Samples.PathOf("thinning/trigger-pull.json"));
        var thinning = new Thinning(axes, Rest(axes));
        long[] Row(long t, long trigger) => [t, 128, 128, 128, 128, trigger, 0];

        // Pressed in one call; a value between the two points in the next is no crossing.
        Assert.AreEqual(Show([Row(0, 0), Row(125, 100), Row(250, 100)]), Show(thinning.Thin([Row(0, 0), Row(125, 100), Row(250, 100)])));
        Assert.AreEqual(Show([Row(10_000, 30)]), Show(thinning.Thin([Row(10_000, 30)])));

        // Below the release point is: its row is kept beside the highest and the last. Had the
        // pressed state not carried over, 30 would read as released and 20_125 as no crossing.
        List<long[]> kept = thinning.Thin([Row(20_000, 30), Row(20_125, 10), Row(20_250, 10), Row(20_375, 10)]);
        Assert.AreEqual(Show([Row(20_000, 30), Row(20_125, 10), Row(20_375, 10)]), Show(kept));
    }

    [TestMethod]
    public void TheSessionThinsRowsOnTheirWayOut()
    {
        var clock = new ManualClock();
        var output = new RecordingOutput();
        var session = new EngineSession(output, clock, "5e55", "1.2.3");
        (AxisInfo[] axes, long[][] rows, long[][] thinned) = Case(Samples.PathOf("thinning/trigger-pull.json"));
        long id = session.AddDevice(
            new DeviceDescription
            {
                Bus = Bus.Usb,
                Buttons = [],
                Axes = axes,
                Caps = new Capabilities { ButtonChanges = new CompleteButtonChanges(), ReportRate = ReportRate.Reports },
            },
            0,
            [],
            Rest(axes));
        session.Handle(new CommandLine(0, LineStatus.Complete, "{\"type\":\"attach\",\"req\":1}"u8.ToArray()));
        _ = output.Take();

        // Each row a microsecond later than the device's line, as the session would have them.
        foreach (long[] row in rows)
        {
            clock.Now = row[0] + 1;
            session.Input(id, row[0] + 1, [], row.AsSpan(1), 1);
        }

        clock.Now += EngineSession.BatchIntervalUs;
        session.Tick();
        BatchMessage batch = Json.As<BatchMessage>(output.Take().Single());
        Assert.AreEqual(Show(thinned.Select(row => (long[])[row[0] + 1, .. row[1..]])), Show(batch.A));
    }

    [TestMethod]
    public void TheSessionThinsTouchAndMotionAndSendsTheBatterysLatestReading()
    {
        var clock = new ManualClock();
        var output = new RecordingOutput();
        var session = new EngineSession(output, clock, "5e55", "1.2.3");
        JsonObject touch = JsonNode.Parse(File.ReadAllText(Samples.PathOf("thinning/touch-tap.json")))!.AsObject();
        JsonObject motion = JsonNode.Parse(File.ReadAllText(Samples.PathOf("thinning/motion-1khz.json")))!.AsObject();
        long[] state = [.. touch["state"]!.AsArray().Select(v => v!.GetValue<long>())];
        long id = session.AddDevice(
            new DeviceDescription
            {
                Bus = Bus.Usb,
                Buttons = [],
                Axes = [],
                Touch = JsonSerializer.Deserialize(touch["touch"]!.ToJsonString(), ProtocolJson.Default.TouchInfo),
                Motion = JsonSerializer.Deserialize(motion["motion"]!.ToJsonString(), ProtocolJson.Default.MotionInfo),
                Battery = new BatteryInfo { Raw = "[52]", Max = 10 },
                Caps = new Capabilities
                {
                    ButtonChanges = new CompleteButtonChanges(),
                    ReportRate = ReportRate.Reports,
                    Touch = ExtraSupport.Read,
                    Motion = ExtraSupport.Read,
                    Battery = ExtraSupport.Read,
                },
            },
            0,
            [],
            [],
            new ExtrasState { Touch = state, Motion = new long[7], Battery = new BatteryState { Level = 5, Status = BatteryStatus.Discharging } });
        Command(session, """{"type":"attach","req":1}""");
        DeviceMessage device = Json.As<DeviceMessage>(output.Take().OfType<DeviceMessage>().Single());
        Assert.AreEqual(string.Join(",", state), string.Join(",", device.State.Touch!));
        Assert.AreEqual(new BatteryState { Level = 5, Status = BatteryStatus.Discharging }, device.State.Battery);

        // Both cases' rows in time order, each a microsecond later than the device's line, and the
        // battery charging, then charged a little more, within the batch.
        void Play(long after)
        {
            var events = Rows(touch, "rows").Select(row => (T: row[0] + after, Touch: true, Row: row))
                .Concat(Rows(motion, "rows").Select(row => (T: row[0] + after, Touch: false, Row: row)))
                .OrderBy(e => e.T);
            foreach ((long t, bool isTouch, long[] row) in events)
            {
                clock.Now = t;
                if (isTouch)
                {
                    session.Touch(id, t, row.AsSpan(1));
                }
                else
                {
                    session.Motion(id, t, row.AsSpan(1));
                }
            }

            session.Battery(id, after + 100, 6, BatteryStatus.Charging);
            session.Battery(id, clock.Now, 7, BatteryStatus.Charging);
            clock.Now += EngineSession.BatchIntervalUs;
            session.Tick();
        }

        IEnumerable<long[]> Shifted(JsonObject json, string name, long after) => Rows(json, name).Select(row => (long[])[row[0] + after, .. row[1..]]);

        Play(1);
        BatchMessage batch = Json.As<BatchMessage>(output.Take().Single());
        Assert.AreEqual(Show(Shifted(touch, "thinned", 1)), Show(batch.C!));
        Assert.AreEqual(Show(Shifted(motion, "thinned", 1)), Show(batch.M!));
        Assert.AreEqual(new BatteryReading { T = 16_501, Level = 7, Status = BatteryStatus.Charging }, batch.P);

        // The full stream sends every row. The touch case starts from no finger down again, as
        // its last row leaves it.
        Command(session, $$"""{"type":"stream","req":2,"id":{{id}},"stream":"full"}""");
        _ = output.Take();
        Play(100_000);
        batch = Json.As<BatchMessage>(output.Take().Single());
        Assert.AreEqual(Show(Shifted(touch, "rows", 100_000)), Show(batch.C!));
        Assert.AreEqual(Show(Shifted(motion, "rows", 100_000)), Show(batch.M!));
    }

    /// <summary>A session with one pad at rest from trigger-pull.json's axes, attached.</summary>
    private static (EngineSession Session, RecordingOutput Output, ManualClock Clock, long Id, AxisInfo[] Axes) Attached()
    {
        var clock = new ManualClock();
        var output = new RecordingOutput();
        var session = new EngineSession(output, clock, "5e55", "1.2.3");
        (AxisInfo[] axes, _, _) = Case(Samples.PathOf("thinning/trigger-pull.json"));
        long id = session.AddDevice(
            new DeviceDescription
            {
                Bus = Bus.Usb,
                Buttons = [],
                Axes = axes,
                Caps = new Capabilities { ButtonChanges = new CompleteButtonChanges(), ReportRate = ReportRate.Reports },
            },
            0,
            [],
            Rest(axes));
        Command(session, """{"type":"attach","req":1}""");
        _ = output.Take();
        return (session, output, clock, id, axes);
    }

    private static void Command(EngineSession session, string json) =>
        session.Handle(new CommandLine(0, LineStatus.Complete, System.Text.Encoding.UTF8.GetBytes(json)));

    /// <summary>A still stick, a row every <paramref name="stepUs"/> from <paramref name="from"/>.</summary>
    private static void Still(EngineSession session, ManualClock clock, long id, long from, int count, long stepUs = 125)
    {
        for (int i = 0; i < count; i++)
        {
            clock.Now = from + (i * stepUs);
            session.Input(id, clock.Now, [], [128, 128, 128, 128, 0, 0], 1);
        }
    }

    [TestMethod]
    public void AFullStreamSendsEveryRowAfterItsDeviceLineAndTheThinnedOneAgainAfterward()
    {
        (EngineSession session, RecordingOutput output, ManualClock clock, long id, _) = Attached();
        Still(session, clock, id, from: 1, count: 32);

        // The rows read so far go first, thinned as they were read; then the device line, then
        // the ack.
        Command(session, $$"""{"type":"stream","req":9,"id":{{id}},"stream":"full"}""");
        List<EngineMessage> sent = output.Take();
        Assert.HasCount(3, sent);
        Assert.HasCount(1, Json.As<BatchMessage>(sent[0]).A, "a still pad, thinned: one row");
        Assert.AreEqual(StreamMode.Full, Json.As<DeviceMessage>(sent[1]).Stream);
        Json.AssertLine("""{"type":"ack","req":9,"ok":true,"code":"ok"}""", sent[2]);

        Still(session, clock, id, from: 10_000, count: 32);
        clock.Now += EngineSession.BatchIntervalUs;
        session.Tick();
        Assert.HasCount(32, Json.As<BatchMessage>(output.Take().Single()).A, "every row");

        Command(session, $$"""{"type":"stream","req":10,"id":{{id}},"stream":"thinned"}""");
        Assert.AreEqual(StreamMode.Thinned, output.Take().OfType<DeviceMessage>().Single().Stream);
        Still(session, clock, id, from: 60_000, count: 32);
        clock.Now += EngineSession.BatchIntervalUs;
        session.Tick();
        Assert.HasCount(1, Json.As<BatchMessage>(output.Take().Single()).A);
    }

    [TestMethod]
    public void AStreamForADeviceTheEngineDoesNotHaveIsRejected()
    {
        (EngineSession session, RecordingOutput output, _, long id, _) = Attached();
        Command(session, $$"""{"type":"stream","req":3,"id":{{id + 1}},"stream":"full"}""");
        Json.AssertLine("""{"type":"ack","req":3,"ok":false,"code":"invalid_command"}""", output.Take().Single());
    }

    [TestMethod]
    public void WhileDetachedAStreamIsOnlyAckedAndTheNextAttachResetsIt()
    {
        (EngineSession session, RecordingOutput output, _, long id, _) = Attached();
        Command(session, """{"type":"detach"}""");
        Command(session, $$"""{"type":"stream","req":4,"id":{{id}},"stream":"full"}""");
        Json.AssertLine("""{"type":"ack","req":4,"ok":true,"code":"ok"}""", output.Take().Single());

        Command(session, """{"type":"attach","req":5}""");
        Assert.AreEqual(StreamMode.Thinned, output.Take().OfType<DeviceMessage>().Single().Stream);
    }
}
