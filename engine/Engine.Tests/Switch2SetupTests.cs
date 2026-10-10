using System.Buffers.Binary;
using System.Globalization;
using System.Text.Json.Nodes;
using Engine.Core;
using Engine.Core.Hid;

namespace Engine.Tests;

/// <summary>
/// The Switch 2 Pro Controller's setup against the pads shared/fixtures/hid/switch2-setup.json
/// plays, read in place, as web/src/lib/input/hid/switch2-setup.test.ts plays them for WebHID: each
/// case's pad answers what it is written as the case says, and the setup must write the fixture's
/// requests, in order, or their reads alone to a pad reporting already, say how it went as the case
/// gives, and find the sticks' calibration the case's memory holds.
/// </summary>
[TestClass]
public sealed class Switch2SetupTests
{
    /// <summary>The first request alone, not answered; and the command that sets the player
    /// lights.</summary>
    private static readonly string[] FirstUnanswered = ["0x13000"];
    private static readonly string[] LightsUnanswered = ["0x09 0x07"];

    public static IEnumerable<object[]> Cases =>
        OutputFixtures.Read("switch2-setup.json")["cases"]!.AsArray().Select(c => new object[] { c!["about"]!.GetValue<string>() });

    private static List<string> Requests =>
        [.. OutputFixtures.Read("switch2-setup.json")["requests"]!.AsArray().Select(r => r!.GetValue<string>())];

    [TestMethod]
    [DynamicData(nameof(Cases))]
    public void EachPlayedPadIsWrittenSdlsRequestsAndSaysHowItWent(string about)
    {
        JsonNode entry = OutputFixtures.Read("switch2-setup.json")["cases"]!.AsArray().Single(c => c!["about"]!.GetValue<string>() == about)!;
        var played = new Played(entry["pad"]!);
        played.Play();
        Assert.IsTrue(played.Setup.Over);
        Assert.IsTrue(played.Setup.Written);

        // To a pad reporting already, the reads alone: the requests whose command is 0x02.
        List<string> written = played.Reporting ? [.. Requests.Where(r => r.StartsWith("02", StringComparison.Ordinal))] : Requests;
        CollectionAssert.AreEqual(written, played.Writes);

        JsonNode outcome = entry["outcome"]!;
        Switch2SetupOutcome got = played.Setup.Outcome;
        Assert.AreEqual(outcome["answered"]!.GetValue<int>(), got.Answered);
        Assert.AreEqual(outcome["requests"]!.GetValue<int>(), got.Requests);
        CollectionAssert.AreEqual(outcome["unanswered"]!.AsArray().Select(u => u!.GetValue<string>()).ToList(), got.Unanswered.ToList());
        Assert.AreEqual(outcome["reported"]!.GetValue<bool>(), got.Reported);
        Assert.AreEqual(outcome["after"]?.GetValue<string>(), got.After);

        IReadOnlyList<AxisRange>? sticks = Switch2Setup.SticksFrom(played.Setup.Memory);
        string expected = entry["sticks"] is JsonArray ranges
            ? string.Join("|", ranges.Select(s => string.Join(" ", s!.AsArray().Select(v => v!.GetValue<long>()))))
            : "none";
        Assert.AreEqual(expected, sticks is null ? "none" : string.Join("|", sticks.Select(s => $"{s.Min} {s.Center} {s.Max}")));
    }

    [TestMethod]
    public void WritesEachRequestOnceAndWaitsATenthOfASecondForItsReply()
    {
        var setup = new Switch2Setup();
        Assert.AreEqual(Requests[0], Convert.ToHexStringLower(setup.Advance(0).Write!));
        Assert.AreEqual((null, 100_000L), setup.Advance(0));
        Assert.AreEqual((null, 100_000L), setup.Advance(99_999));
        Assert.AreEqual(Requests[1], Convert.ToHexStringLower(setup.Advance(100_000).Write!));
        CollectionAssert.AreEqual(FirstUnanswered, setup.Outcome.Unanswered.ToList());
    }

    /// <summary>The player lights, their command written alone to a pad that reports already, as
    /// SDL writes it for each pattern the fixture gives: over once the pad answers, or once the
    /// tenth of a second its command waits passes with no answer.</summary>
    [TestMethod]
    public void WritesThePlayerLightsAsSdlDoesAndIsOverOnceThePadAnswers()
    {
        foreach (JsonNode? entry in OutputFixtures.Read("switch2-setup.json")["lights"]!.AsArray())
        {
            var setup = new Switch2Setup([Switch2Setup.Lights(entry!["lit"]!.GetValue<byte>())]);
            setup.Heard(0);
            string about = entry["about"]!.GetValue<string>();
            Assert.AreEqual(entry["request"]!.GetValue<string>(), Convert.ToHexStringLower(setup.Advance(0).Write!), about);
            setup.Take([0x09, 0x01, 0x00, 0x07, 0x00, 0xf8, 0x00, 0x00, 0, 0, 0, 0]);
            Assert.AreEqual((null, null), setup.Advance(2000), about);
            Assert.IsTrue(setup.Over, about);
            Assert.AreEqual(1, setup.Outcome.Answered, about);
        }

        var silent = new Switch2Setup([Switch2Setup.Lights(0b0001)]);
        silent.Heard(0);
        silent.Advance(0);
        Assert.AreEqual((null, 100_000L), silent.Advance(50_000));
        Assert.AreEqual((null, null), silent.Advance(100_000));
        Assert.IsTrue(silent.Over);
        CollectionAssert.AreEqual(LightsUnanswered, silent.Outcome.Unanswered.ToList());
    }

    [TestMethod]
    public void TakesAReplyOnlyByItsCommandAndSubcommandAndAReadsByItsAddress()
    {
        var setup = new Switch2Setup();
        setup.Advance(0);
        byte[] header = [0x02, 0x01, 0x00, 0x01, 0x00, 0xf8, 0x00, 0x00];

        // The request itself, echoed, and a reply to another read: neither answers it.
        setup.Take([0x02, 0x91, 0x00, 0x01, 0x00, 0x08, 0x00, 0x00, .. new byte[56]]);
        setup.Take([.. header, 0x40, 0, 0, 0, 0x40, 0x30, 0x01, 0x00, .. new byte[48]]);
        Assert.AreEqual((null, 100_000L), setup.Advance(10));

        // Its own, in one transfer of all 80 bytes, as a reader taking more at a time gets it.
        setup.Take([.. header, 0x40, 0, 0, 0, 0x00, 0x30, 0x01, 0x00, .. Enumerable.Repeat((byte)0xff, 64)]);
        Assert.AreEqual(Requests[1], Convert.ToHexStringLower(setup.Advance(20).Write!));
        Assert.AreEqual(1, setup.Outcome.Answered);
        Assert.IsEmpty(setup.Outcome.Unanswered);
    }

    [TestMethod]
    public void TakesNoReadWhoseReplyEndsShortOfItsBytes()
    {
        var setup = new Switch2Setup();
        setup.Advance(0);
        setup.Take([0x02, 0x01, 0x00, 0x01, 0x00, 0xf8, 0x00, 0x00, 0x40, 0, 0, 0, 0, 0x30, 1, 0]);
        Assert.AreEqual((null, 100_000L), setup.Advance(10));
        setup.Advance(100_000);
        CollectionAssert.AreEqual(FirstUnanswered, setup.Outcome.Unanswered.ToList());
    }

    [TestMethod]
    public void SaysReportsThatCameBeforeAnyRequestCameAfterNone()
    {
        var setup = new Switch2Setup();
        setup.Heard(0);
        setup.Advance(0);
        Assert.IsTrue(setup.Outcome.Reported);
        Assert.IsNull(setup.Outcome.After);
        Assert.AreEqual("reports came before its first request; 0 of 17 requests answered", setup.Outcome.ToString());
    }

    [TestMethod]
    public void SaysHowItWentAsCopyDetailsSaysItInTheBrowser()
    {
        var setup = new Switch2Setup();
        setup.Advance(0);
        setup.Heard(1);
        Assert.AreEqual("reports came after 0x13000; 0 of 17 requests answered", setup.Outcome.ToString());
        var silent = new Switch2Setup();
        for (long t = 0; !silent.Over; t += 100_000)
        {
            while (silent.Advance(t).Write is not null)
            {
            }
        }

        StringAssert.StartsWith(silent.Outcome.ToString(), "no report came; 0 of 17 requests answered, not 0x13000, 0x13040");
    }

    [TestMethod]
    public void ReadsAStickCentreAndItsReachEitherWayYGrowingUpward()
    {
        Assert.AreEqual(
            (new AxisRange(310, 2000, 3700), new AxisRange(544, 2194, 3794)),
            Switch2Setup.StickRanges(Stick((2000, 2194), (1700, 1600), (1690, 1650)), 0));
    }

    [TestMethod]
    public void TakesNoCalibrationFromBlankMemoryOrOneWhoseEndFallsPast12Bits()
    {
        Assert.IsNull(Switch2Setup.StickRanges(Enumerable.Repeat((byte)0xff, 9).ToArray(), 0));
        Assert.IsNull(Switch2Setup.StickRanges(Stick((2000, 2194), (2100, 1600), (1690, 1650)), 0));
        Assert.IsNull(Switch2Setup.StickRanges(Stick((2000, 2194), (1700, 1600), (2001, 1650)), 0));
        Assert.IsNull(Switch2Setup.SticksFrom(new Dictionary<uint, byte[]>()));
        Assert.IsNull(Switch2Setup.SticksFrom(new Dictionary<uint, byte[]> { [0x13080] = Enumerable.Repeat((byte)0xff, 64).ToArray() }));
    }

    /// <summary>A stick's nine calibration bytes: its centre, its reach above and its reach below,
    /// each x then y, packed in 12 bits each.</summary>
    private static byte[] Stick(params (int X, int Y)[] pairs) =>
        [.. pairs.SelectMany(pair => new[] { (byte)(pair.X & 0xff), (byte)((pair.X >> 8) | ((pair.Y & 0x0f) << 4)), (byte)(pair.Y >> 4) })];

    /// <summary>
    /// A pad played to the setup, as switch2-setup.test.ts plays it: it answers what the setup
    /// writes as the case says, its header with 0x01 in place of 0x91, then for a read 0x40, three
    /// 0s, the address and 64 bytes of its memory from there, in a transfer of 64 bytes and one of
    /// 16, the second at once unless the case says when, and for a command four 0s; and reports
    /// once its reports start, each at its time, while the setup is driven at every one. A pad
    /// reporting already, set up before, is written the reads alone, the setup told of its report
    /// at 0.
    /// </summary>
    private sealed class Played
    {
        /// <summary>How long it takes to answer a request, and to send its first report once its
        /// reports start, in microseconds.</summary>
        private const long ReplyUs = 2000;
        private const long ReportUs = 1000;

        private readonly JsonNode _pad;
        private readonly Dictionary<long, byte> _memory = [];
        private readonly List<(long T, int N, Action Run)> _events = [];
        private int _n;

        public Played(JsonNode pad)
        {
            _pad = pad;
            Reporting = pad["reporting"]?.GetValue<bool>() == true;
            Setup = new Switch2Setup(Reporting ? Switch2Setup.Reads : null);
            if (Reporting)
            {
                Setup.Heard(0);
            }

            if (pad["memory"] is JsonObject memory)
            {
                foreach ((string address, JsonNode? hex) in memory)
                {
                    byte[] bytes = Convert.FromHexString(hex!.GetValue<string>());
                    long start = long.Parse(address, NumberStyles.HexNumber, CultureInfo.InvariantCulture);
                    for (int i = 0; i < bytes.Length; i++)
                    {
                        _memory[start + i] = bytes[i];
                    }
                }
            }

            At(0, () => { });
        }

        public Switch2Setup Setup { get; }

        /// <summary>Whether it reports already, set up before.</summary>
        public bool Reporting { get; }

        public List<string> Writes { get; } = [];

        /// <summary>Plays events in time order until the setup is over.</summary>
        public void Play()
        {
            while (_events.Count > 0 && !Setup.Over)
            {
                (long T, int N, Action Run) next = _events.OrderBy(e => e.T).ThenBy(e => e.N).First();
                _events.Remove(next);
                if (next.T > 10_000_000)
                {
                    return;
                }

                next.Run();
            }
        }

        /// <summary>Has <paramref name="run"/> happen at <paramref name="t"/>, after which the setup
        /// is driven.</summary>
        private void At(long t, Action run)
        {
            void Then()
            {
                run();
                Drive(t);
            }

            _events.Add((t, _n++, Then));
        }

        private void Drive(long t)
        {
            while (true)
            {
                (byte[]? write, long? wake) = Setup.Advance(t);
                if (write is null)
                {
                    if (wake is long due)
                    {
                        At(due, () => { });
                    }

                    return;
                }

                Writes.Add(Convert.ToHexStringLower(write));
                Answer(t, write);
            }
        }

        /// <summary>A written request's name, from its bytes alone, as the fixture names
        /// it.</summary>
        private static string NameOf(byte[] bytes) => bytes[0] != 0x02
            ? string.Create(CultureInfo.InvariantCulture, $"0x{bytes[0]:X2} 0x{bytes[3]:X2}")
            : string.Create(CultureInfo.InvariantCulture, $"0x{BinaryPrimitives.ReadUInt32LittleEndian(bytes.AsSpan(12)):X5}");

        private void Answer(long t, byte[] write)
        {
            if (NameOf(write) == _pad["reportsAfter"]?.GetValue<string>())
            {
                At(t + ReportUs, () => Setup.Heard(t + ReportUs));
            }

            if (_pad["answers"]?.GetValue<bool>() == false)
            {
                return;
            }

            byte[] header = [write[0], 0x01, write[2], write[3], 0x00, 0xf8, 0x00, 0x00];
            if (write[0] != 0x02)
            {
                At(t + ReplyUs, () => Setup.Take([.. header, 0, 0, 0, 0]));
                return;
            }

            uint address = BinaryPrimitives.ReadUInt32LittleEndian(write.AsSpan(12));
            byte[] bytes = [.. Enumerable.Range(0, 64).Select(i => _memory.TryGetValue(address + i, out byte b) ? b : (byte)0xff)];
            byte[] reply = [.. header, 0x40, 0, 0, 0, .. write.AsSpan(12, 4), .. bytes];
            long at = t + (_pad["readReplyUs"]?.GetValue<long>() ?? ReplyUs);
            At(at, () => Setup.Take(reply.AsSpan(0, 64)));
            At(at + (_pad["secondTransferUs"]?.GetValue<long>() ?? 0), () => Setup.Take(reply.AsSpan(64)));
        }
    }
}
