using System.Buffers.Binary;
using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Engine.Core;
using Engine.Core.Hid;

namespace Engine.Tests;

/// <summary>
/// The Switch Pro Controller's link against the pads shared/fixtures/hid/switch-pro-handshake.json
/// plays, and the writes switch-pro-output.json gives, read in place, as
/// web/src/lib/input/hid/switchpro-link.test.ts plays them for WebHID: each case's pad answers what
/// it is written as the case says, and the link must write it the case's reports, in order, and
/// read what it answered.
/// </summary>
[TestClass]
public sealed class SwitchProLinkTests
{
    private static readonly byte[] Zeros = new byte[12];

    public static IEnumerable<object[]> Cases =>
        OutputFixtures.Read("switch-pro-handshake.json")["cases"]!.AsArray().Select(c => new object[] { c!["about"]!.GetValue<string>() });

    public static IEnumerable<object[]> Plays =>
        OutputFixtures.Read("switch-pro-output.json")["plays"]!.AsArray().Select(p => new object[] { p!["about"]!.GetValue<string>() });

    [TestMethod]
    [DynamicData(nameof(Cases))]
    public void EachPlayedPadIsWrittenWhatItsCaseSaysAndReadAsItAnswered(string about)
    {
        JsonNode entry = OutputFixtures.Read("switch-pro-handshake.json")["cases"]!.AsArray().Single(c => c!["about"]!.GetValue<string>() == about)!;
        Played played = Played.Shake(entry["pad"]!);
        IPadLink link = played.Link;
        Assert.IsTrue(link.Done);
        Assert.AreEqual(entry["firstWriteUs"]!.GetValue<long>(), played.First);
        CollectionAssert.AreEqual(entry["writes"]!.AsArray().Select(w => w!.GetValue<string>()).ToList(), played.Writes.Select(w => w.Report).ToList());
        Assert.AreEqual(
            string.Join("|", entry["sticks"]!.AsArray().Select(s => string.Join(" ", s!.AsArray().Select(v => v!.GetValue<long>())))),
            string.Join("|", link.Sticks!.Select(s => $"{s.Min} {s.Center} {s.Max}")));
        if (entry["motion"] is JsonArray motion)
        {
            Assert.IsNotNull(link.Motion);
            for (int i = 0; i < 6; i++)
            {
                Assert.AreEqual(motion[i]!.GetValue<double>(), link.Motion.Scale[i], 1e-12);
            }
        }
        else
        {
            Assert.IsNull(link.Motion);
        }

        AssertJson(entry["colours"], link.Colours is null ? null : JsonSerializer.SerializeToNode(link.Colours, ProtocolJson.Default.PadColours));
        AssertJson(entry["playerLights"], link.PlayerLights is null ? null : JsonSerializer.SerializeToNode(link.PlayerLights, ProtocolJson.Default.PlayerLightsState));
    }

    [TestMethod]
    public void ItTakesAReplyToAReadOnlyForTheAddressItAskedWhateverLengthItSays()
    {
        var link = new SwitchProLink(Bus.Bluetooth, new Dictionary<byte, int> { [0x01] = 48 });
        Assert.AreEqual(new LinkStep(null, 100_000), link.Advance(0));
        Assert.AreEqual("01000001404000014040103d60000012", Played.Written(link.Advance(100_000).Write!));

        // Chrome's own read, at another address, which is not its answer.
        link.Take(104_000, 0x21, ReadReply([0x80, 0x60, 0, 0], 0x06));
        Assert.AreEqual(new LinkStep(null, 200_000), link.Advance(104_000));
        link.Take(108_000, 0x21, ReadReply([0x3d, 0x60, 0, 0], 0x19));
        Assert.AreEqual("01010001404000014040101080000016", Played.Written(link.Advance(108_000).Write!));
    }

    [TestMethod]
    public void ItCanRumbleAndPlayTonesOnlyWhereTheDescriptorDeclaresReport0x10()
    {
        var both = new SwitchProLink(Bus.Usb, new Dictionary<byte, int> { [0x01] = 63, [0x10] = 63 });
        Assert.IsTrue(new[] { LinkWrites.Motors, LinkWrites.Tones, LinkWrites.Players, LinkWrites.Home }.All(both.Can));
        var lights = new SwitchProLink(Bus.Usb, new Dictionary<byte, int> { [0x01] = 63 });
        Assert.IsFalse(lights.Can(LinkWrites.Motors));
        Assert.IsFalse(lights.Can(LinkWrites.Tones));
        Assert.IsTrue(lights.Can(LinkWrites.Players));
        Assert.IsTrue(lights.Can(LinkWrites.Home));
    }

    [TestMethod]
    [DynamicData(nameof(Plays))]
    public void EachPlayIsWrittenAsItsFixtureSays(string about)
    {
        JsonNode play = OutputFixtures.Read("switch-pro-output.json")["plays"]!.AsArray().Single(p => p!["about"]!.GetValue<string>() == about)!;
        Played played = Played.Shake(FirstPad());
        int before = played.Writes.Count;
        IPadLink link = played.Link;
        foreach (JsonNode? ask in play["asks"]!.AsArray())
        {
            played.At(ask!["t"]!.GetValue<long>(), () =>
            {
                if (ask["rumble"] is JsonArray rumble)
                {
                    link.Rumble(rumble[0]!.GetValue<int>(), rumble[1]!.GetValue<int>());
                }

                if (ask["tone"] is { } tone)
                {
                    link.Tone(Enum.Parse<ToneSide>(tone["side"]!.GetValue<string>(), ignoreCase: true), tone["hz"]!.GetValue<int>(), tone["amplitude"]!.GetValue<int>());
                }

                if (ask["players"] is { } players)
                {
                    link.SetPlayerLights(players["lit"]!.GetValue<int>(), players["flashing"]!.GetValue<int>());
                }

                if (ask["home"] is { } home)
                {
                    link.SetHome(home.GetValue<int>());
                }

                if (ask["putBack"] is not null)
                {
                    link.PutBack();
                }
            });
        }

        foreach (JsonNode? other in play["others"]?.AsArray() ?? [])
        {
            long t = other!["t"]!.GetValue<long>();
            played.At(t, () => played.SetByOther(t, (byte)other["lights"]!.GetValue<int>()));
        }

        played.Play(play["until"]!.GetValue<long>());
        CollectionAssert.AreEqual(
            play["writes"]!.AsArray().Select(w => $"{w![0]!.GetValue<long>()} {w[1]!.GetValue<string>()}").ToList(),
            played.Writes.Skip(before).Select(w => $"{w.T} {w.Report}").ToList());
        AssertJson(play["playerLights"], JsonSerializer.SerializeToNode(link.PlayerLights, ProtocolJson.Default.PlayerLightsState));
    }

    [TestMethod]
    public void ItTurnsMotionOnAgainOnceAPadThatRanItTurnsItOffAtMostEveryThreeSeconds()
    {
        IPadLink link = Played.Shake(FirstPad()).Link;
        link.Take(1_000_000, 0x30, FullReport(Played.Still));
        Expect.Strings(WritesAt(link, 1_000_000));

        // The ten subcommands of its handshake came first, so this is the eleventh.
        link.Take(1_008_000, 0x30, FullReport(Zeros));
        Expect.Strings(WritesAt(link, 1_008_000), "010a00014040000140404001");
        link.Take(1_016_000, 0x30, FullReport(Zeros));
        link.Take(4_000_000, 0x30, FullReport(Zeros));
        Expect.Strings(WritesAt(link, 4_000_000));
        link.Take(4_008_000, 0x30, FullReport(Zeros));
        Expect.Strings(WritesAt(link, 4_008_000), "010b00014040000140404001");
    }

    [TestMethod]
    public void ItLeavesAlonePadWhoseMotionNeverRanAsGp2040CeFillsItWithZeros()
    {
        IPadLink link = Played.Shake(FirstPad()).Link;
        for (long t = 1_000_000; t < 10_000_000; t += 1_000_000)
        {
            link.Take(t, 0x30, FullReport(Zeros));
            Expect.Strings(WritesAt(link, t));
        }
    }

    [TestMethod]
    public void ItWritesNothingOfItsOwnWhileItsHandshakeRunsButWhatItAsks()
    {
        var link = new SwitchProLink(Bus.Usb, new Dictionary<byte, int> { [0x01] = 63 });
        link.Take(0, 0x30, FullReport(Zeros));
        link.Rumble(204, 0);
        Assert.AreEqual(new LinkStep(null, 100_000), link.Advance(0));
    }

    [TestMethod]
    public void ItSpacesItsWrites30MsApartTheLatestAskedOfEachKindInPlaceOfTheOneBefore()
    {
        IPadLink link = Played.Shake(FirstPad()).Link;
        link.SetPlayerLights(1, 0);
        link.SetHome(15);
        Expect.Strings(WritesAt(link, 1_000_000), "010a00014040000140403001");
        Assert.AreEqual(new LinkStep(null, 1_030_000), link.Advance(1_010_000));
        link.SetHome(8);
        link.SetPlayerLights(3, 0);
        Expect.Strings(WritesAt(link, 1_030_000), "010b00014040000140403003");
        Expect.Strings(WritesAt(link, 1_060_000), "010c000140400001404038018080");
        // The read carries the lights just written, which a GP2040-CE board answers with.
        Expect.Strings(WritesAt(link, 1_090_000), "010d00014040000140403103");
        Assert.AreEqual(default(LinkStep), link.Advance(1_200_000));
    }

    /// <summary>What it writes for what was asked says so, for the reader to answer whatever
    /// waits for it.</summary>
    [TestMethod]
    public void EachWriteOfWhatWasAskedSaysWhatItCarries()
    {
        IPadLink link = Played.Shake(FirstPad()).Link;
        link.Rumble(255, 0);
        link.SetPlayerLights(1, 2);
        link.SetHome(8);
        var carried = new List<string>();
        for (long t = 1_000_000; t < 1_200_000; t += 30_000)
        {
            for (LinkStep step = link.Advance(t); step.Write is { } write; step = link.Advance(t))
            {
                carried.Add($"{write.Id:x2} {write.Carries?.ToString() ?? "-"}");
            }
        }

        // The rumble, the player lights, the Home ring, the read of the player lights, then the rumble
        // again, 50 ms after the report before it.
        Expect.Strings(carried, "10 Actuators", "01 Players", "01 Home", "01 -", "10 -");
    }

    [TestMethod]
    public void ItEncodesEachBandsFrequencyAndAmplitudeAsLinuxLooksThemUp()
    {
        foreach (JsonNode? entry in OutputFixtures.Read("switch-pro-output.json")["encodings"]!.AsArray())
        {
            JsonNode bands = entry!["bands"]!;
            var asked = new Bands(bands["low"]!.GetValue<int>(), bands["lowAmplitude"]!.GetValue<int>(), bands["high"]!.GetValue<int>(), bands["highAmplitude"]!.GetValue<int>());
            Assert.AreEqual(entry["bytes"]!.GetValue<string>(), Convert.ToHexStringLower(SwitchProRumble.Encode(asked)), entry["about"]!.GetValue<string>());
        }
    }

    [TestMethod]
    public void ItEncodesEachOfVibratesMotorsAsLinuxPlaysIt()
    {
        foreach (JsonNode? entry in OutputFixtures.Read("switch-pro-output.json")["motors"]!.AsArray())
        {
            int level = entry!["level"]!.GetValue<int>();
            Assert.AreEqual(entry["bytes"]!.GetValue<string>(), Convert.ToHexStringLower(SwitchProRumble.Encode(SwitchProRumble.MotorBands(level))), $"level {level}");
        }
    }

    [TestMethod]
    public void ItEncodesTheMotorTestsTonesOnTheLowBandBelow320HzAndTheHighFromIt()
    {
        foreach (JsonNode? entry in OutputFixtures.Read("switch-pro-output.json")["tones"]!.AsArray())
        {
            int hz = entry!["hz"]!.GetValue<int>();
            int amplitude = entry["amplitude"]!.GetValue<int>();
            Assert.AreEqual(entry["bytes"]!.GetValue<string>(), Convert.ToHexStringLower(SwitchProRumble.Encode(SwitchProRumble.ToneBands(hz, amplitude))), $"{hz} Hz at {amplitude}");
        }
    }

    [TestMethod]
    public void ItReadsTheLeftSticksReachAboveCentreAndReachBelowAndTheRightsInAnotherOrder()
    {
        byte[] left = Nine((1560, 1490), (1980, 2105), (1470, 1530));
        Assert.AreEqual((new AxisRange(510, 1980, 3540), new AxisRange(575, 2105, 3595)), SwitchProLink.ReadStick(left, 0, left: true));
        byte[] right = Nine((2010, 1950), (1500, 1480), (1520, 1560));
        Assert.AreEqual((new AxisRange(510, 2010, 3530), new AxisRange(470, 1950, 3510)), SwitchProLink.ReadStick(right, 0, left: false));
    }

    [TestMethod]
    public void ItTakesNoneFromBlankMemoryOrOneWhoseEndsDoNotFallEitherSideWithin12Bits()
    {
        Assert.IsNull(SwitchProLink.ReadStick(Enumerable.Repeat((byte)0xff, 9).ToArray(), 0, left: true));
        Assert.IsNull(SwitchProLink.ReadStick(Nine((3000, 1500), (2048, 2048), (1500, 1500)), 0, left: true));
        Assert.IsNull(SwitchProLink.ReadStick(Nine((0, 1500), (2048, 2048), (1500, 1500)), 0, left: true));
    }

    [TestMethod]
    public void ItUsesEachSticksOwnCalibrationWhereItsMagicSaysSoThenTheFactorysThenSdls()
    {
        byte[] factory = [.. Nine((1560, 1490), (1980, 2105), (1470, 1530)), .. Enumerable.Repeat((byte)0xff, 9)];
        byte[] user = Enumerable.Repeat((byte)0xff, 22).ToArray();
        byte[] own = [0xb2, 0xa1, .. Nine((1500, 1500), (2040, 2060), (1500, 1500))];
        own.CopyTo(user, 0);
        AxisRange none = SwitchProLink.DefaultRange;
        CollectionAssert.AreEqual(
            new[] { new AxisRange(540, 2040, 3540), new AxisRange(560, 2060, 3560), none, none },
            SwitchProLink.ReadSticks(factory, user).ToArray());
        CollectionAssert.AreEqual(
            new[] { new AxisRange(510, 1980, 3540), new AxisRange(575, 2105, 3595), none, none },
            SwitchProLink.ReadSticks(factory, null).ToArray());
        CollectionAssert.AreEqual(new[] { none, none, none, none }, SwitchProLink.ReadSticks(null, null).ToArray());
    }

    [TestMethod]
    public void ItTakesAMotionCalibrationAsSdlWouldAndNoneSdlWouldTakeAsWrong()
    {
        static byte[] Words(params short[] values)
        {
            byte[] bytes = new byte[24];
            for (int i = 0; i < values.Length; i++)
            {
                BinaryPrimitives.WriteInt16LittleEndian(bytes.AsSpan(2 * i), values[i]);
            }

            return bytes;
        }

        // Nominal: 1 g at 4096 and 70 millidegrees a second a unit read as the full scales say.
        MotionCalibration? nominal = SwitchProLink.ReadMotion(Words(0, 0, 0, 16384, 16384, 16384, 0, 0, 0, 13371, 13371, 13371), 0);
        Assert.IsNotNull(nominal);
        foreach (double scale in nominal.Scale)
        {
            Assert.AreEqual(1, scale, 1e-3);
        }

        Assert.IsNull(SwitchProLink.ReadMotion(Enumerable.Repeat((byte)0xff, 24).ToArray(), 0));
        Assert.IsNull(SwitchProLink.ReadMotion(Words(0, 0, 0, 16384, 16384, 16384, 2000, 0, 0, 13371, 13371, 13371), 0));
        Assert.IsNull(SwitchProLink.ReadMotion(Words(0, 0, 0, 4000, 16384, 16384, 0, 0, 0, 13371, 13371, 13371), 0));
    }

    [TestMethod]
    public void ItReadsItsColoursAsTheByteAt0x601BSaysItStoresThem()
    {
        byte[] bytes = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
        AssertJson(
            JsonNode.Parse("""{"body":[1,2,3],"buttons":[4,5,6],"grips":[[7,8,9],[10,11,12]]}"""),
            JsonSerializer.SerializeToNode(SwitchProLink.ReadColours(bytes, 2)!, ProtocolJson.Default.PadColours));
        AssertJson(
            JsonNode.Parse("""{"body":[1,2,3],"buttons":[4,5,6]}"""),
            JsonSerializer.SerializeToNode(SwitchProLink.ReadColours(bytes, 1)!, ProtocolJson.Default.PadColours));
        Assert.IsNull(SwitchProLink.ReadColours(bytes, 0));
        Assert.IsNull(SwitchProLink.ReadColours(bytes, 0xff));
        Assert.IsNull(SwitchProLink.ReadColours(null, 1));
    }

    [TestMethod]
    public void ItReadsItsPlayerLightsALightBothLitAndFlashingShowingLit()
    {
        Assert.AreEqual(new PlayerLightsState { Lit = 1, Flashing = 0 }, SwitchProLink.ReadPlayers(0x01));
        Assert.AreEqual(new PlayerLightsState { Lit = 0, Flashing = 15 }, SwitchProLink.ReadPlayers(0xf0));
        Assert.AreEqual(new PlayerLightsState { Lit = 1, Flashing = 0 }, SwitchProLink.ReadPlayers(0x11));
        Assert.AreEqual(new PlayerLightsState { Lit = 1, Flashing = 10 }, SwitchProLink.ReadPlayers(0xb1));
    }

    /// <summary>The first case's pad, a genuine one over USB, which the writes after the handshake
    /// are played against.</summary>
    internal static JsonNode FirstPad() => OutputFixtures.Read("switch-pro-handshake.json")["cases"]!.AsArray()[0]!["pad"]!;

    /// <summary>A full report whose three motion samples are <paramref name="sample"/>.</summary>
    internal static byte[] FullReport(byte[] sample)
    {
        byte[] data = new byte[63];
        byte[] report = [.. Played.Head, .. sample, .. sample, .. sample];
        report.CopyTo(data, 0);
        return data;
    }

    private static void AssertJson(JsonNode? expected, JsonNode? actual) =>
        Assert.IsTrue(JsonNode.DeepEquals(expected, actual), $"Expected {expected?.ToJsonString() ?? "null"} but got {actual?.ToJsonString() ?? "null"}");

    /// <summary>What the link writes at <paramref name="t"/>, all of it.</summary>
    private static List<string> WritesAt(IPadLink link, long t)
    {
        var writes = new List<string>();
        for (LinkStep step = link.Advance(t); step.Write is { } write; step = link.Advance(t))
        {
            writes.Add(Played.Written(write));
        }

        return writes;
    }

    /// <summary>A stick's nine calibration bytes from its three pairs.</summary>
    private static byte[] Nine(params (int X, int Y)[] pairs) =>
        [.. pairs.SelectMany(p => new[] { (byte)p.X, (byte)(((p.X >> 8) & 0x0f) | ((p.Y & 0x0f) << 4)), (byte)(p.Y >> 4) })];

    /// <summary>A reply to a read at <paramref name="address"/> saying <paramref name="says"/> for
    /// its length, its 18 bytes 0x22.</summary>
    private static byte[] ReadReply(byte[] address, byte says)
    {
        byte[] data = new byte[48];
        byte[] reply = [.. Played.Head, 0x90, 0x10, .. address, says, .. Enumerable.Repeat((byte)0x22, 18)];
        reply.CopyTo(data, 0);
        return data;
    }
}

/// <summary>
/// A pad a case plays to a link, as web/src/lib/input/hid/switchpro-link.test.ts plays it: its
/// bus and report length; the USB commands and subcommands it answers, and those it refuses; its
/// memory, by address; when it sends its full report, from a time, once the report mode is set, or
/// never; the length its replies to reads say, where it says another; the reports another
/// program's handshake has it send, at their times; and what its player lights show, as the byte
/// it answers their read with. It answers what the link writes as the case says, and sends its
/// full report as it would, each at its time, while the link is driven at every one.
/// </summary>
internal sealed class Played
{
    /// <summary>How long the played pad takes to answer, and how often it sends its full
    /// report.</summary>
    private const long ReplyUs = 8000;
    private const long FullEveryUs = 8000;

    private readonly int _length;
    private readonly int[] _usb;
    private readonly int[] _subcommands;
    private readonly int[] _refuses;
    private readonly int? _readLength;
    private readonly bool _mode;
    private readonly Dictionary<long, byte> _memory = [];
    private readonly List<(long T, int N, Action Run)> _events = [];
    private int _n;
    private bool _sending;
    private byte _lights;

    /// <summary>Plays <paramref name="pad"/> to <paramref name="link"/>, or to a link of its own
    /// whose descriptor declares reports 0x01 and 0x10 at the pad's length.</summary>
    public Played(JsonNode pad, IPadLink? link = null)
    {
        ArgumentNullException.ThrowIfNull(pad);
        Bus bus = Enum.Parse<Bus>(pad["bus"]!.GetValue<string>(), ignoreCase: true);
        _length = pad["length"]!.GetValue<int>();
        Link = link ?? new SwitchProLink(bus, new Dictionary<byte, int> { [0x01] = _length, [0x10] = _length });
        foreach ((string address, JsonNode? hex) in pad["memory"]!.AsObject())
        {
            byte[] bytes = Convert.FromHexString(hex!.GetValue<string>());
            for (int i = 0; i < bytes.Length; i++)
            {
                _memory[long.Parse(address, NumberStyles.HexNumber, CultureInfo.InvariantCulture) + i] = bytes[i];
            }
        }

        _usb = [.. pad["usb"]!.AsArray().Select(c => c!.GetValue<int>())];
        _subcommands = [.. pad["subcommands"]!.AsArray().Select(c => c!.GetValue<int>())];
        _refuses = pad["refuses"] is JsonArray refused ? [.. refused.Select(c => c!.GetValue<int>())] : [];
        _readLength = pad["readLength"]?.GetValue<int>();
        _lights = (byte)(pad["players"]?.GetValue<int>() ?? 0);
        JsonNode full = pad["full"]!;
        _sending = full.GetValueKind() == JsonValueKind.Number;
        _mode = !_sending && full.GetValue<string>() == "mode";
        if (_sending)
        {
            Full(full.GetValue<long>());
        }

        foreach (JsonNode? other in pad["others"]?.AsArray() ?? [])
        {
            long t = other!["t"]!.GetValue<long>();
            byte id = (byte)other["id"]!.GetValue<int>();
            byte[] data = Convert.FromHexString(other["data"]!.GetValue<string>());
            At(t, () => Link.Take(t, id, data));
        }

        At(0, () => { });
    }

    /// <summary>The controls every reply starts with: the timer, the battery, nothing held, both
    /// sticks at 2048, and the rumble's byte.</summary>
    public static byte[] Head { get; } = [0x00, 0x91, 0, 0, 0, 0x00, 0x08, 0x80, 0x00, 0x08, 0x80, 0x0c];

    /// <summary>A full report's motion sample, the pad lying still.</summary>
    public static byte[] Still { get; } = [0xec, 0xff, 0x23, 0x00, 0xfa, 0x0f, 0x05, 0x00, 0xf4, 0xff, 0x03, 0x00];

    public IPadLink Link { get; }

    /// <summary>Every report the link wrote, with its time, as <see cref="Written"/> gives
    /// it.</summary>
    public List<(long T, string Report)> Writes { get; } = [];

    /// <summary>When the link first wrote.</summary>
    public long? First { get; private set; }

    /// <summary>Plays a case's pad to a link until its handshake has ended.</summary>
    public static Played Shake(JsonNode pad, IPadLink? link = null)
    {
        var played = new Played(pad, link);
        played.Play();
        return played;
    }

    /// <summary>A written report as a case gives it: its id and bytes in hexadecimal, the zeros
    /// after its last byte left out.</summary>
    public static string Written(LinkWrite write)
    {
        ArgumentNullException.ThrowIfNull(write);
        string hex = Convert.ToHexStringLower([write.Id, .. write.Data]);
        while (hex.EndsWith("00", StringComparison.Ordinal))
        {
            hex = hex[..^2];
        }

        return hex;
    }

    /// <summary>Has <paramref name="run"/> happen at <paramref name="t"/>, after which the link is
    /// driven.</summary>
    public void At(long t, Action run) => _events.Add((t, _n++, () =>
    {
        run();
        Drive(t);
    }
    ));

    /// <summary>Plays events in time order until the handshake has ended, or until
    /// <paramref name="until"/>.</summary>
    public void Play(long? until = null)
    {
        while (_events.Count > 0)
        {
            (long T, int N, Action Run) next = _events.MinBy(e => (e.T, e.N));
            if (until is long last ? next.T > last : Link.Done || next.T > 10_000_000)
            {
                return;
            }

            _events.Remove(next);
            next.Run();
        }
    }

    /// <summary>Another program sets the pad's player lights: the pad answers it as it
    /// would.</summary>
    public void SetByOther(long t, byte lights)
    {
        _lights = lights;
        Reply(t, [0x80, 0x30]);
    }

    private byte[] Report(params byte[][] parts)
    {
        byte[] data = new byte[_length];
        byte[] bytes = [.. parts.SelectMany(part => part)];
        bytes.CopyTo(data, 0);
        return data;
    }

    private void Full(long t) => At(t, () =>
    {
        Link.Take(t, 0x30, Report(Head, Still, Still, Still));
        Full(t + FullEveryUs);
    });

    private void Reply(long t, byte[] bytes) => At(t, () => Link.Take(t, 0x21, Report(Head, bytes)));

    private void Drive(long t)
    {
        while (true)
        {
            LinkStep step = Link.Advance(t);
            if (step.Write is { } write)
            {
                First ??= t;
                Writes.Add((t, Written(write)));
                Answer(t, write);
                continue;
            }

            if (step.Wake is long wake)
            {
                At(wake, () => { });
            }

            return;
        }
    }

    private void Answer(long t, LinkWrite write)
    {
        byte[] data = write.Data;
        if (write.Id == 0x80)
        {
            if (_usb.Contains(data[0]))
            {
                byte command = data[0];
                At(t + ReplyUs, () => Link.Take(t + ReplyUs, 0x81, Report([command])));
            }

            return;
        }

        if (write.Id != 0x01)
        {
            return;
        }

        byte subcommand = data[9];
        bool refused = _refuses.Contains(subcommand);
        if (!_subcommands.Contains(subcommand) && !refused)
        {
            return;
        }

        byte[] reply = [refused ? (byte)0x00 : (byte)0x80, subcommand];
        if (subcommand == 0x10 && !refused)
        {
            long address = BinaryPrimitives.ReadUInt32LittleEndian(data.AsSpan(10));
            int asked = data[14];
            byte[] bytes = [.. Enumerable.Range(0, asked).Select(i => _memory.GetValueOrDefault(address + i, (byte)0xff))];
            reply = [0x90, subcommand, .. data.AsSpan(10, 4), (byte)(_readLength ?? asked), .. bytes];
        }

        if (subcommand == 0x30 && !refused)
        {
            _lights = data[10];
        }

        if (subcommand == 0x31 && !refused)
        {
            reply = [0xb0, subcommand, _lights];
        }

        Reply(t + ReplyUs, reply);
        if (subcommand == 0x03 && data[10] == 0x30 && _mode && !_sending)
        {
            _sending = true;
            Full(t + ReplyUs + FullEveryUs);
        }
    }
}
