using System.Text.Json.Nodes;
using Engine.Core;
using Engine.Core.Hid;

namespace Engine.Tests;

/// <summary>
/// The Steam Controller's link against shared/fixtures/hid/steam-output.json, from SDL's
/// SDL_hidapi_steam_triton.c, read in place, as web/src/lib/input/hid/steam-link.test.ts checks
/// WebHID's: the settings that turn the pad's mouse and keyboard off and its motion on, Vibrate's
/// motors, and every report each play must write, each a feature report or an output report.
/// </summary>
[TestClass]
public sealed class SteamLinkTests
{
    /// <summary>A pad whose descriptor declares output report 0x80 at 9 bytes after its id, as SDL
    /// writes it.</summary>
    private static readonly Dictionary<byte, int> Declared = new() { [0x80] = 9 };

    public static IEnumerable<object[]> Plays =>
        OutputFixtures.Read("steam-output.json")["plays"]!.AsArray().Select(p => new object[] { p!["about"]!.GetValue<string>() });

    [TestMethod]
    public void TurnsTheMouseAndKeyboardOffAndTheMotionOnByTheSettingsSdlWritesIn63BytesAfterItsId()
    {
        byte[] data = SteamLink.PadSettings();
        Assert.HasCount(63, data);
        Assert.AreEqual(OutputFixtures.Read("steam-output.json")["settings"]!.GetValue<string>(), Hex([0x01, .. data]));
    }

    [TestMethod]
    public void TakesEachOfVibratesMotorsAsSdlTakesAMotorsSpeed()
    {
        foreach (JsonNode? motor in OutputFixtures.Read("steam-output.json")["motors"]!.AsArray())
        {
            int level = motor!["level"]!.GetValue<int>();
            string bytes = motor["bytes"]!.GetValue<string>();
            byte[] report = SteamLink.RumbleBytes(level, level, 9);
            Assert.AreEqual(bytes, Convert.ToHexStringLower(report, 3, 2));
            Assert.AreEqual(bytes, Convert.ToHexStringLower(report, 6, 2));
        }
    }

    [TestMethod]
    [DynamicData(nameof(Plays))]
    public void WritesEachPlaysReports(string about)
    {
        JsonNode play = OutputFixtures.Read("steam-output.json")["plays"]!.AsArray().Single(p => p!["about"]!.GetValue<string>() == about)!;
        List<string> expected = [.. play["writes"]!.AsArray().Select(w => $"{w![0]!.GetValue<long>()} {w[1]!.GetValue<string>()} {w[2]!.GetValue<string>()}")];
        CollectionAssert.AreEqual(expected, Played(play));
    }

    [TestMethod]
    public void SaysTheWriteThatCarriesWhatWasAskedAndNoRefreshAfterIt()
    {
        var link = new SteamLink(Declared);
        Assert.IsTrue(link.Advance(0).Write!.Feature);
        link.Rumble(204, 0);
        Assert.AreEqual(LinkPart.Actuators, link.Advance(0).Write!.Carries);
        Assert.AreEqual(new LinkStep(null, 40_000), link.Advance(0));
        Assert.IsNull(link.Advance(40_000).Write!.Carries);
    }

    [TestMethod]
    public void RumblesOnlyAPadWhoseDescriptorDeclaresReport0x80LongEnoughForBothMotors()
    {
        Assert.IsTrue(new SteamLink(Declared).Can(LinkWrites.Motors));
        Assert.IsFalse(new SteamLink(new Dictionary<byte, int> { [0x80] = 8 }).Can(LinkWrites.Motors));
        Assert.IsFalse(new SteamLink(new Dictionary<byte, int>()).Can(LinkWrites.Motors));
        foreach (LinkWrites part in new[] { LinkWrites.Tones, LinkWrites.Players, LinkWrites.Home })
        {
            Assert.IsFalse(new SteamLink(Declared).Can(part));
        }
    }

    [TestMethod]
    public void KeepsTheMouseAndKeyboardOffOnAPadItCannotRumbleAndAsksForNothingElse()
    {
        var silent = new SteamLink(new Dictionary<byte, int>());
        silent.Rumble(255, 255);
        Assert.IsTrue(silent.Advance(0).Write!.Feature);
        Assert.AreEqual(new LinkStep(null, 3_000_000), silent.Advance(0));
    }

    [TestMethod]
    public void IsDoneFromTheStartWithNoHandshakeToWaitFor()
    {
        var link = new SteamLink(Declared);
        Assert.IsTrue(link.Done);
        Assert.AreSame(Steam.Models[0].Link!(Bus.Usb, Declared).GetType(), link.GetType());
    }

    /// <summary>Every report the link writes for a play's asks until its end, driven at each ask
    /// and each time it asks to be woken, as the reader drives it: each its time, whether it is a
    /// feature report or an output report, then its id and bytes in hexadecimal, the zeros after
    /// its last byte left out.</summary>
    private static List<string> Played(JsonNode play)
    {
        var link = new SteamLink(Declared);
        var writes = new List<string>();
        var pending = new Queue<JsonNode>(play["asks"]!.AsArray().Select(a => a!));
        long until = play["until"]!.GetValue<long>();
        long? wake = null;
        while (true)
        {
            long t = Math.Min(pending.TryPeek(out JsonNode? next) ? next["t"]!.GetValue<long>() : long.MaxValue, wake ?? long.MaxValue);
            if (t > until)
            {
                return writes;
            }

            while (pending.TryPeek(out JsonNode? ask) && ask["t"]!.GetValue<long>() <= t)
            {
                pending.Dequeue();
                if (ask["putBack"]?.GetValue<bool>() == true)
                {
                    link.PutBack();
                }

                if (ask["rumble"] is JsonArray rumble)
                {
                    link.Rumble(rumble[0]!.GetValue<int>(), rumble[1]!.GetValue<int>());
                }
            }

            LinkStep step = link.Advance(t);
            while (step.Write is { } write)
            {
                writes.Add($"{t} {(write.Feature ? "feature" : "output")} {Hex([write.Id, .. write.Data])}");
                step = link.Advance(t);
            }

            wake = step.Wake;
        }
    }

    /// <summary>A report's id and bytes in hexadecimal, the zero bytes after its last left
    /// out.</summary>
    private static string Hex(byte[] bytes)
    {
        int length = bytes.Length;
        while (length > 0 && bytes[length - 1] == 0)
        {
            length--;
        }

        return Convert.ToHexStringLower(bytes, 0, length);
    }
}
