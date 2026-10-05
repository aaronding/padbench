using System.Text.Json.Nodes;
using Engine.Core;

namespace Engine.Tests;

/// <summary>The Xbox pads' trigger motors: which pads have them, the report that sets them against
/// shared/fixtures/hid/xbox-output.json, and the press that pairs a pad's XInput slot with its HID
/// interface.</summary>
[TestClass]
public sealed class XboxTriggersTests
{
    private const long W = PressPairing<string, string>.WindowUs;

    [TestMethod]
    public void WritesTheReportsTheFixtureGives()
    {
        JsonArray reports = OutputFixtures.Read("xbox-output.json")["reports"]!.AsArray();
        Assert.HasCount(5, reports);
        foreach (JsonNode? entry in reports)
        {
            var report = new byte[XboxTriggers.ReportLength];
            XboxTriggers.Write(
                report,
                entry!["strong"]!.GetValue<ushort>(),
                entry["weak"]!.GetValue<ushort>(),
                entry["leftTrigger"]!.GetValue<ushort>(),
                entry["rightTrigger"]!.GetValue<ushort>());
            Assert.AreEqual(entry["report"]!.GetValue<string>(), Convert.ToHexStringLower(report), entry["about"]!.GetValue<string>());
        }
    }

    /// <summary>Windows gives every output report the length the descriptor declares, so a longer
    /// buffer keeps zeros after the report, and a shorter one cannot take it.</summary>
    [TestMethod]
    public void WritesIntoALongerBufferAndRefusesAShorterOne()
    {
        var report = new byte[12];
        XboxTriggers.Write(report, 65535, 0, 0, 0);
        Assert.AreEqual("000f00006400ff00eb000000", Convert.ToHexStringLower(report));
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(() => XboxTriggers.Write(new byte[8], 0, 0, 0, 0));
    }

    /// <summary>The interface takes the report where its descriptor declares it alone, with no id,
    /// at its length; one with other output reports, or numbered, or longer, is not
    /// written.</summary>
    [TestMethod]
    public void TakesTheReportOnlyWhereTheDescriptorDeclaresItAlone()
    {
        Assert.IsTrue(XboxTriggers.Takes(9, [0]));
        Assert.IsFalse(XboxTriggers.Takes(9, [3]), "the pad's own Bluetooth descriptor numbers it");
        Assert.IsFalse(XboxTriggers.Takes(9, [0, 1]));
        Assert.IsFalse(XboxTriggers.Takes(10, [0]));
        Assert.IsFalse(XboxTriggers.Takes(0, []), "an interface with no output report");
    }

    /// <summary>Microsoft's pads with trigger motors, by every id Chrome offers trigger-rumble to,
    /// and which of them are over Bluetooth; an Xbox 360 pad, a pad of another maker and a pad
    /// XInput gives no ids for have none.</summary>
    [TestMethod]
    public void KnowsThePadsWithTriggerMotorsAndWhichAreOverBluetooth()
    {
        foreach (ushort product in new ushort[] { 0x02d1, 0x02dd, 0x02e3, 0x02ea, 0x0b00, 0x0b06, 0x0b12 })
        {
            Assert.IsTrue(XboxTriggers.HasTriggerMotors(0x045e, product), $"{product:x4}");
            Assert.IsFalse(XboxTriggers.OverBluetooth(0x045e, product), $"{product:x4}");
        }

        foreach (ushort product in new ushort[] { 0x02e0, 0x02fd, 0x0b20, 0x0b05, 0x0b22, 0x0b13 })
        {
            Assert.IsTrue(XboxTriggers.HasTriggerMotors(0x045e, product), $"{product:x4}");
            Assert.IsTrue(XboxTriggers.OverBluetooth(0x045e, product), $"{product:x4}");
        }

        Assert.IsFalse(XboxTriggers.HasTriggerMotors(0x045e, 0x028e));
        Assert.IsFalse(XboxTriggers.HasTriggerMotors(0x0e6f, 0x0b12));
        Assert.IsFalse(XboxTriggers.HasTriggerMotors(null, null));
    }

    [TestMethod]
    public void OneSlotAndOneInterfaceAreEachOthersWithNoPress()
    {
        var pairing = new PressPairing<string, string>();
        Assert.IsFalse(pairing.Waiting);
        pairing.AddSlot("slot 0");
        Assert.IsTrue(pairing.Waiting);
        Assert.IsEmpty(pairing.Settle(0));
        pairing.AddInterface("interface a");
        Expect.Strings(pairing.Settle(0), "slot 0");
        Assert.IsTrue(pairing.TryGet("slot 0", out string? found));
        Assert.AreEqual("interface a", found);
        Assert.IsFalse(pairing.Waiting);
        Assert.IsEmpty(pairing.Settle(1), "paired once");
    }

    /// <summary>Two of each wait for a press seen both ways, settled once nothing more can come
    /// near it; then the one of each left are each other's.</summary>
    [TestMethod]
    public void APressSeenThroughBothPairsThemAndTheRestFollow()
    {
        PressPairing<string, string> pairing = TwoOfEach();
        Assert.IsEmpty(pairing.Settle(10 * W));

        long t = 20 * W;
        pairing.SlotPressed("slot 1", t);
        pairing.InterfacePressed("interface a", t + (W / 2));
        Assert.IsEmpty(pairing.Settle(t + W), "not settled while a press could still come near it");
        Expect.Strings(pairing.Settle(t + (2 * W)), "slot 1", "slot 0");
        Assert.IsTrue(pairing.TryGet("slot 1", out string? first));
        Assert.AreEqual("interface a", first);
        Assert.IsTrue(pairing.TryGet("slot 0", out string? second));
        Assert.AreEqual("interface b", second);
    }

    /// <summary>A press that could be either slot's, or either interface's, or that the other way
    /// saw too late, pairs nothing.</summary>
    [TestMethod]
    public void APressThatCouldBeAnotherPadsPairsNothing()
    {
        PressPairing<string, string> both = TwoOfEach();
        both.SlotPressed("slot 0", 1000);
        both.SlotPressed("slot 1", 1000 + (W / 3));
        both.InterfacePressed("interface a", 1000 + (W / 6));
        Assert.IsEmpty(both.Settle(1000 + (4 * W)));

        // The interface's press near two slots' presses farther apart than the window.
        PressPairing<string, string> between = TwoOfEach();
        between.SlotPressed("slot 0", 1000);
        between.InterfacePressed("interface a", 1000 + (5 * W / 6));
        between.SlotPressed("slot 1", 1000 + (5 * W / 3));
        Assert.IsEmpty(between.Settle(1000 + (6 * W)));

        PressPairing<string, string> twice = TwoOfEach();
        twice.SlotPressed("slot 0", 1000);
        twice.InterfacePressed("interface a", 1000);
        twice.InterfacePressed("interface b", 1000 + 10);
        Assert.IsEmpty(twice.Settle(1000 + (4 * W)));

        PressPairing<string, string> late = TwoOfEach();
        late.SlotPressed("slot 0", 1000);
        late.InterfacePressed("interface a", 1000 + W + 1);
        Assert.IsEmpty(late.Settle(1000 + (4 * W)));
    }

    /// <summary>A pad gone takes its pairing with it, and what is left pairs again.</summary>
    [TestMethod]
    public void APadGoneLetsItsPartnerPairAgain()
    {
        PressPairing<string, string> pairing = TwoOfEach();
        pairing.SlotPressed("slot 0", 0);
        pairing.InterfacePressed("interface b", 10);
        Assert.HasCount(2, pairing.Settle(2 * W));

        // Slot 0's pad and interface a's go: slot 1 and interface b are left, each other's.
        pairing.RemoveSlot("slot 0");
        Assert.IsFalse(pairing.TryGet("slot 0", out _));
        pairing.RemoveInterface("interface a");
        Assert.IsFalse(pairing.TryGet("slot 1", out _));
        Expect.Strings(pairing.Settle(3 * W), "slot 1");
        Assert.IsTrue(pairing.TryGet("slot 1", out string? found));
        Assert.AreEqual("interface b", found);

        // A third pad and interface beside them, one of each unpaired, are each other's too.
        pairing.AddSlot("slot 2");
        pairing.AddInterface("interface c");
        Expect.Strings(pairing.Settle(4 * W), "slot 2");
    }

    private static PressPairing<string, string> TwoOfEach()
    {
        var pairing = new PressPairing<string, string>();
        pairing.AddSlot("slot 0");
        pairing.AddSlot("slot 1");
        pairing.AddInterface("interface a");
        pairing.AddInterface("interface b");
        return pairing;
    }
}
