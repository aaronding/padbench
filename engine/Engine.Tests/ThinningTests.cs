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
        long[][] Rows(string name) => [.. json[name]!.AsArray().Select(row => row!.AsArray().Select(v => v!.GetValue<long>()).ToArray())];
        return (axes, Rows("rows"), Rows("thinned"));
    }

    private static long[] Rest(AxisInfo[] axes) => [.. axes.Select(axis => axis.Center)];

    private static string Show(IEnumerable<long[]> rows) => string.Join(" ", rows.Select(row => $"[{string.Join(",", row)}]"));

    [TestMethod]
    public void KeepsExactlyTheRowsEveryFixtureKeeps()
    {
        string[] files = [.. Directory.EnumerateFiles(Samples.PathOf("thinning"), "*.json").Order(StringComparer.Ordinal)];
        Assert.IsNotEmpty(files);
        foreach (string file in files)
        {
            (AxisInfo[] axes, long[][] rows, long[][] thinned) = Case(file);
            var thinning = new Thinning(axes, Rest(axes));
            Assert.AreEqual(Show(thinned), Show(thinning.Thin(rows)), Path.GetFileName(file));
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
}
