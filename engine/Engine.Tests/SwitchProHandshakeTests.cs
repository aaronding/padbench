using System.Buffers.Binary;
using System.Globalization;
using System.Text.Json.Nodes;
using Engine.Core;
using Engine.Core.Hid;

namespace Engine.Tests;

/// <summary>
/// The Switch Pro Controller's handshake against the pads shared/fixtures/hid/switch-pro-handshake.json
/// plays, read in place, as web/src/lib/input/hid/switchpro-handshake.test.ts plays them for WebHID:
/// each case's pad answers what it is written as the case says, and the handshake must write it the
/// case's reports, in order, and read its calibration from the answers.
/// </summary>
[TestClass]
public sealed class SwitchProHandshakeTests
{
    /// <summary>How long the played pad takes to answer, and how often it sends its full
    /// report.</summary>
    private const long ReplyUs = 8000;
    private const long FullEveryUs = 8000;

    /// <summary>The controls every reply starts with: the timer, the battery, nothing held, both
    /// sticks at 2048, and the rumble's byte.</summary>
    private static readonly byte[] Head = [0x00, 0x91, 0, 0, 0, 0x00, 0x08, 0x80, 0x00, 0x08, 0x80, 0x0c];

    /// <summary>A full report's motion sample, the pad lying still.</summary>
    private static readonly byte[] Still = [0xec, 0xff, 0x23, 0x00, 0xfa, 0x0f, 0x05, 0x00, 0xf4, 0xff, 0x03, 0x00];

    public static IEnumerable<object[]> Cases =>
        OutputFixtures.Read("switch-pro-handshake.json")["cases"]!.AsArray().Select(c => new object[] { c!["about"]!.GetValue<string>() });

    private static JsonNode Case(string about) =>
        OutputFixtures.Read("switch-pro-handshake.json")["cases"]!.AsArray().Single(c => c!["about"]!.GetValue<string>() == about)!;

    [TestMethod]
    [DynamicData(nameof(Cases))]
    public void EachPlayedPadIsWrittenWhatItsCaseSaysAndItsCalibrationRead(string about)
    {
        JsonNode entry = Case(about);
        (List<string> writes, long? first, SwitchProHandshake handshake) = Play(entry["pad"]!);
        Assert.IsTrue(handshake.Done);
        Assert.AreEqual(entry["firstWriteUs"]!.GetValue<long>(), first);
        CollectionAssert.AreEqual(entry["writes"]!.AsArray().Select(w => w!.GetValue<string>()).ToList(), writes);
        Assert.AreEqual(
            string.Join("|", entry["sticks"]!.AsArray().Select(s => string.Join(" ", s!.AsArray().Select(v => v!.GetValue<long>())))),
            string.Join("|", handshake.Sticks!.Select(s => $"{s.Min} {s.Center} {s.Max}")));
        if (entry["motion"] is JsonArray motion)
        {
            Assert.IsNotNull(handshake.Motion);
            for (int i = 0; i < 6; i++)
            {
                Assert.AreEqual(motion[i]!.GetValue<double>(), handshake.Motion.Scale[i], 1e-12);
            }
        }
        else
        {
            Assert.IsNull(handshake.Motion);
        }
    }

    [TestMethod]
    public void ItTurnsMotionOnAgainOnceAPadThatRanItTurnsItOffAtMostEveryThreeSeconds()
    {
        SwitchProHandshake handshake = Shaken();
        byte[] zeros = new byte[12];
        Assert.IsNull(handshake.Watch(1_000_000, 0x30, FullReport(Still)));

        // The six subcommands of its handshake came first, so this is the seventh.
        Assert.AreEqual("010600014040000140404001", Written(handshake.Watch(1_008_000, 0x30, FullReport(zeros))!));
        Assert.IsNull(handshake.Watch(1_016_000, 0x30, FullReport(zeros)));
        Assert.IsNull(handshake.Watch(4_000_000, 0x30, FullReport(zeros)));
        Assert.AreEqual("010700014040000140404001", Written(handshake.Watch(4_008_000, 0x30, FullReport(zeros))!));
    }

    [TestMethod]
    public void ItLeavesAlonePadWhoseMotionNeverRanAsGp2040CeFillsItWithZeros()
    {
        SwitchProHandshake handshake = Shaken();
        for (long t = 1_000_000; t < 10_000_000; t += 1_000_000)
        {
            Assert.IsNull(handshake.Watch(t, 0x30, FullReport(new byte[12])));
        }
    }

    [TestMethod]
    public void ItTakesAReplyToAReadOnlyForTheAddressItAskedWhateverLengthItSays()
    {
        var handshake = new SwitchProHandshake(Bus.Bluetooth, 48);
        Assert.AreEqual(new HandshakeStep(null, 100_000), handshake.Advance(0));
        Assert.AreEqual("01000001404000014040103d60000012", Written(handshake.Advance(100_000).Write!));

        // Chrome's own read, at another address, which is not its answer.
        handshake.Take(104_000, 0x21, ReadReply([0x80, 0x60, 0, 0], 0x06));
        Assert.AreEqual(new HandshakeStep(null, 200_000), handshake.Advance(104_000));
        handshake.Take(108_000, 0x21, ReadReply([0x3d, 0x60, 0, 0], 0x19));
        Assert.AreEqual("01010001404000014040101080000016", Written(handshake.Advance(108_000).Write!));
    }

    [TestMethod]
    public void ItReadsEachStickAsLinuxDoesAndTakesNoneFromBlankMemory()
    {
        byte[] left = Nine((1560, 1490), (1980, 2105), (1470, 1530));
        Assert.AreEqual((new AxisRange(510, 1980, 3540), new AxisRange(575, 2105, 3595)), SwitchProHandshake.ReadStick(left, 0, left: true));
        byte[] right = Nine((2010, 1950), (1500, 1480), (1520, 1560));
        Assert.AreEqual((new AxisRange(510, 2010, 3530), new AxisRange(470, 1950, 3510)), SwitchProHandshake.ReadStick(right, 0, left: false));
        Assert.IsNull(SwitchProHandshake.ReadStick(Enumerable.Repeat((byte)0xff, 9).ToArray(), 0, left: true));
        Assert.IsNull(SwitchProHandshake.ReadStick(Nine((3000, 1500), (2048, 2048), (1500, 1500)), 0, left: true));

        byte[] user = Enumerable.Repeat((byte)0xff, 22).ToArray();
        byte[] own = [0xb2, 0xa1, .. Nine((1500, 1500), (2040, 2060), (1500, 1500))];
        own.CopyTo(user, 0);
        AxisRange none = SwitchProHandshake.DefaultRange;
        CollectionAssert.AreEqual(
            new[] { new AxisRange(540, 2040, 3540), new AxisRange(560, 2060, 3560), none, none },
            SwitchProHandshake.ReadSticks([.. left, .. Enumerable.Repeat((byte)0xff, 9)], user).ToArray());
        CollectionAssert.AreEqual(new[] { none, none, none, none }, SwitchProHandshake.ReadSticks(null, null).ToArray());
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

        MotionCalibration? nominal = SwitchProHandshake.ReadMotion(Words(0, 0, 0, 16384, 16384, 16384, 0, 0, 0, 13371, 13371, 13371), 0);
        Assert.IsNotNull(nominal);
        foreach (double scale in nominal.Scale)
        {
            Assert.AreEqual(1, scale, 1e-3);
        }

        Assert.IsNull(SwitchProHandshake.ReadMotion(Enumerable.Repeat((byte)0xff, 24).ToArray(), 0));
        Assert.IsNull(SwitchProHandshake.ReadMotion(Words(0, 0, 0, 16384, 16384, 16384, 2000, 0, 0, 13371, 13371, 13371), 0));
        Assert.IsNull(SwitchProHandshake.ReadMotion(Words(0, 0, 0, 4000, 16384, 16384, 0, 0, 0, 13371, 13371, 13371), 0));
    }

    /// <summary>A stick's nine calibration bytes from its three pairs.</summary>
    private static byte[] Nine(params (int X, int Y)[] pairs) =>
        [.. pairs.SelectMany(p => new[] { (byte)p.X, (byte)(((p.X >> 8) & 0x0f) | ((p.Y & 0x0f) << 4)), (byte)(p.Y >> 4) })];

    /// <summary>A reply to a read at <paramref name="address"/> saying <paramref name="says"/> for
    /// its length, its 18 bytes 0x22.</summary>
    private static byte[] ReadReply(byte[] address, byte says)
    {
        byte[] data = new byte[48];
        byte[] reply = [.. Head, 0x90, 0x10, .. address, says, .. Enumerable.Repeat((byte)0x22, 18)];
        reply.CopyTo(data, 0);
        return data;
    }

    /// <summary>A full report whose three motion samples are <paramref name="sample"/>.</summary>
    private static byte[] FullReport(byte[] sample)
    {
        byte[] data = new byte[63];
        byte[] report = [.. Head, .. sample, .. sample, .. sample];
        report.CopyTo(data, 0);
        return data;
    }

    /// <summary>A handshake played to its end with the first case's pad, a genuine one over
    /// USB.</summary>
    private static SwitchProHandshake Shaken() =>
        Play(OutputFixtures.Read("switch-pro-handshake.json")["cases"]!.AsArray()[0]!["pad"]!).Handshake;

    /// <summary>A written report as a case gives it: its id and bytes in hexadecimal, the zeros
    /// after its last byte left out.</summary>
    private static string Written(HandshakeWrite write)
    {
        string hex = Convert.ToHexStringLower([write.Id, .. write.Data]);
        while (hex.EndsWith("00", StringComparison.Ordinal))
        {
            hex = hex[..^2];
        }

        return hex;
    }

    /// <summary>Plays a case's pad to a handshake until it is done: what it wrote, when it first
    /// wrote, and the handshake, to read what it found.</summary>
    private static (List<string> Writes, long? First, SwitchProHandshake Handshake) Play(JsonNode pad)
    {
        Bus bus = Enum.Parse<Bus>(pad["bus"]!.GetValue<string>(), ignoreCase: true);
        int length = pad["length"]!.GetValue<int>();
        var handshake = new SwitchProHandshake(bus, length);
        var memory = new Dictionary<long, byte>();
        foreach ((string address, JsonNode? hex) in pad["memory"]!.AsObject())
        {
            byte[] bytes = Convert.FromHexString(hex!.GetValue<string>());
            for (int i = 0; i < bytes.Length; i++)
            {
                memory[long.Parse(address, NumberStyles.HexNumber, CultureInfo.InvariantCulture) + i] = bytes[i];
            }
        }

        int[] usb = [.. pad["usb"]!.AsArray().Select(c => c!.GetValue<int>())];
        int[] subcommands = [.. pad["subcommands"]!.AsArray().Select(c => c!.GetValue<int>())];
        int[] refuses = pad["refuses"] is JsonArray refused ? [.. refused.Select(c => c!.GetValue<int>())] : [];
        int? readLength = pad["readLength"]?.GetValue<int>();
        JsonNode full = pad["full"]!;
        bool sending = full.GetValueKind() == System.Text.Json.JsonValueKind.Number;
        bool mode = !sending && full.GetValue<string>() == "mode";

        var events = new List<(long T, int N, byte Id, byte[]? Data)>();
        int n = 0;
        void At(long t, byte id = 0, byte[]? data = null) => events.Add((t, n++, id, data));
        byte[] Report(params byte[][] parts)
        {
            byte[] data = new byte[length];
            byte[] bytes = [.. parts.SelectMany(part => part)];
            bytes.CopyTo(data, 0);
            return data;
        }

        byte[] Full() => Report(Head, Still, Still, Still);
        if (sending)
        {
            At(full.GetValue<long>(), 0x30, Full());
        }

        foreach (JsonNode? other in pad["others"]?.AsArray() ?? [])
        {
            At(other!["t"]!.GetValue<long>(), (byte)other["id"]!.GetValue<int>(), Convert.FromHexString(other["data"]!.GetValue<string>()));
        }

        void Answer(long t, HandshakeWrite write)
        {
            byte[] data = write.Data;
            if (write.Id == 0x80)
            {
                if (usb.Contains(data[0]))
                {
                    At(t + ReplyUs, 0x81, Report([data[0]]));
                }

                return;
            }

            byte subcommand = data[9];
            bool refused = refuses.Contains(subcommand);
            if (write.Id != 0x01 || (!subcommands.Contains(subcommand) && !refused))
            {
                return;
            }

            byte[] reply = [refused ? (byte)0x00 : (byte)0x80, subcommand];
            if (subcommand == 0x10 && !refused)
            {
                long address = BinaryPrimitives.ReadUInt32LittleEndian(data.AsSpan(10));
                int asked = data[14];
                byte[] bytes = [.. Enumerable.Range(0, asked).Select(i => memory.GetValueOrDefault(address + i, (byte)0xff))];
                reply = [0x90, subcommand, .. data.AsSpan(10, 4), (byte)(readLength ?? asked), .. bytes];
            }

            At(t + ReplyUs, 0x21, Report(Head, reply));
            if (subcommand == 0x03 && data[10] == 0x30 && mode && !sending)
            {
                sending = true;
                At(t + ReplyUs + FullEveryUs, 0x30, Full());
            }
        }

        var writes = new List<string>();
        long? first = null;
        void Drive(long t)
        {
            while (true)
            {
                HandshakeStep step = handshake.Advance(t);
                if (step.Write is { } write)
                {
                    first ??= t;
                    writes.Add(Written(write));
                    Answer(t, write);
                    continue;
                }

                if (step.Wake is long wake)
                {
                    At(wake);
                }

                return;
            }
        }

        Drive(0);
        while (!handshake.Done && events.Count > 0)
        {
            (long T, int N, byte Id, byte[]? Data) next = events.OrderBy(e => e.T).ThenBy(e => e.N).First();
            events.Remove(next);
            (long t, _, byte id, byte[]? data) = next;
            if (t > 10_000_000)
            {
                break;
            }

            if (data is not null)
            {
                handshake.Take(t, id, data);
                if (id == 0x30)
                {
                    At(t + FullEveryUs, 0x30, Full());
                }
            }

            Drive(t);
        }

        return (writes, first, handshake);
    }
}
