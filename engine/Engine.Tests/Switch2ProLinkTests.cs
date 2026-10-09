using System.Text.Json.Nodes;
using Engine.Core;
using Engine.Core.Hid;

namespace Engine.Tests;

/// <summary>
/// The Switch 2 Pro Controller's link against the rumble shared/fixtures/hid/switch2-output.json
/// gives, from SDL's SDL_hidapi_switch2.c, read in place, as
/// web/src/lib/input/hid/switch2pro-link.test.ts checks WebHID's: SDL's encoding of an actuator's
/// bands, Vibrate's motors, and every report each play must write.
/// </summary>
[TestClass]
public sealed class Switch2ProLinkTests
{
    /// <summary>A pad whose descriptor declares output report 0x02 at 63 bytes after its
    /// id.</summary>
    private static readonly Dictionary<byte, int> Declared = new() { [0x02] = 63 };

    public static IEnumerable<object[]> Plays =>
        OutputFixtures.Read("switch2-output.json")["plays"]!.AsArray().Select(p => new object[] { p!["about"]!.GetValue<string>() });

    [TestMethod]
    public void EncodesEachBandAsSdlPacksIt()
    {
        foreach (JsonNode? encoding in OutputFixtures.Read("switch2-output.json")["encodings"]!.AsArray())
        {
            JsonNode bands = encoding!["bands"]!;
            byte[] bytes = Switch2ProLink.Encode(
                bands["high"]!.GetValue<int>(),
                bands["highAmplitude"]!.GetValue<int>(),
                bands["low"]!.GetValue<int>(),
                bands["lowAmplitude"]!.GetValue<int>());
            Assert.AreEqual(encoding["bytes"]!.GetValue<string>(), Convert.ToHexStringLower(bytes), encoding["about"]!.GetValue<string>());
        }
    }

    [TestMethod]
    public void EncodesEachOfVibratesMotorsAsSdlScalesIt()
    {
        foreach (JsonNode? motor in OutputFixtures.Read("switch2-output.json")["motors"]!.AsArray())
        {
            Assert.AreEqual(motor!["bytes"]!.GetValue<string>(), Convert.ToHexStringLower(Switch2ProLink.MotorBytes(motor["level"]!.GetValue<int>())));
        }
    }

    [TestMethod]
    [DynamicData(nameof(Plays))]
    public void WritesEachPlaysReports(string about)
    {
        JsonNode play = OutputFixtures.Read("switch2-output.json")["plays"]!.AsArray().Single(p => p!["about"]!.GetValue<string>() == about)!;
        List<string> expected = [.. play["writes"]!.AsArray().Select(w => $"{w![0]!.GetValue<long>()} {w[1]!.GetValue<string>()}")];
        CollectionAssert.AreEqual(expected, Played(play));
    }

    [TestMethod]
    public void SaysTheWriteThatCarriesWhatWasAskedAndNoRefreshAfterIt()
    {
        var link = new Switch2ProLink(Declared);
        link.Rumble(204, 0);
        Assert.AreEqual(LinkPart.Actuators, link.Advance(0).Write!.Carries);
        Assert.AreEqual(new LinkStep(null, 12_000), link.Advance(0));
        Assert.IsNull(link.Advance(12_000).Write!.Carries);
    }

    [TestMethod]
    public void RumblesOnlyAPadWhoseDescriptorDeclaresReport2LongEnoughForBothActuators()
    {
        Assert.IsTrue(new Switch2ProLink(Declared).Can(LinkWrites.Motors));
        Assert.IsFalse(new Switch2ProLink(new Dictionary<byte, int> { [0x02] = 21 }).Can(LinkWrites.Motors));
        Assert.IsFalse(new Switch2ProLink(new Dictionary<byte, int>()).Can(LinkWrites.Motors));
        foreach (LinkWrites part in new[] { LinkWrites.Tones, LinkWrites.Players, LinkWrites.Home })
        {
            Assert.IsFalse(new Switch2ProLink(Declared).Can(part));
        }

        var silent = new Switch2ProLink(new Dictionary<byte, int>());
        silent.Rumble(255, 255);
        Assert.AreEqual(default, silent.Advance(0));
    }

    [TestMethod]
    public void IsDoneFromTheStartItsSetupStandingInForAHandshakeAndWritesNothingUnasked()
    {
        var link = new Switch2ProLink(Declared);
        Assert.IsTrue(link.Done);
        Assert.AreEqual(default, link.Advance(0));
        Assert.AreSame(Switch2Pro.Model.Link!(Bus.Usb, Declared).GetType(), link.GetType());
    }

    /// <summary>Every report the link writes for a play's asks until its end, driven at each ask
    /// and each time it asks to be woken, as the reader drives it: each its time, then its id and
    /// bytes in hexadecimal, the zeros after its last byte left out.</summary>
    private static List<string> Played(JsonNode play)
    {
        var link = new Switch2ProLink(Declared);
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
                writes.Add($"{t} {Written(write)}");
                step = link.Advance(t);
            }

            wake = step.Wake;
        }
    }

    /// <summary>A written report as a play gives it: its id and bytes in hexadecimal, the zero
    /// bytes after its last left out.</summary>
    private static string Written(LinkWrite write)
    {
        byte[] bytes = [write.Id, .. write.Data];
        int length = bytes.Length;
        while (length > 0 && bytes[length - 1] == 0)
        {
            length--;
        }

        return Convert.ToHexStringLower(bytes, 0, length);
    }
}
