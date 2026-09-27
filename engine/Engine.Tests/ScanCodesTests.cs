using Engine.Core;

namespace Engine.Tests;

/// <summary>Raw Input's scan codes to the keys a map may use, and the table a capture drops every
/// other key by.</summary>
[TestClass]
public sealed class ScanCodesTests
{
    private static int[] AllKeys => [.. Enumerable.Range(0, Keyboard.KeyCodes.Length)];

    [TestMethod]
    public void EveryKeyHasItsOwnScanCode()
    {
        int[] slots = ScanCodes.Slots(AllKeys);
        int[] found = [.. slots.Where(slot => slot >= 0).Order()];
        CollectionAssert.AreEqual(AllKeys, found, "each key once, and no two on one scan code");
    }

    [TestMethod]
    [DataRow((ushort)0x1E, false, "KeyA")]
    [DataRow((ushort)0x2A, false, "ShiftLeft")]
    [DataRow((ushort)0x1D, true, "ControlRight")]
    [DataRow((ushort)0x48, true, "ArrowUp")]
    [DataRow((ushort)0x48, false, "Numpad8")]
    [DataRow((ushort)0x1C, true, "NumpadEnter")]
    [DataRow((ushort)0x39, false, "Space")]
    [DataRow((ushort)0x3C, false, "F2")]
    [DataRow((ushort)0x7D, false, "IntlYen")]
    public void ReadsAKeyAsABrowserNamesIt(ushort makeCode, bool e0, string key)
    {
        int[] slots = ScanCodes.Slots(AllKeys);
        int code = ScanCodes.Index(makeCode, e0, e1: false)!.Value;
        Assert.AreEqual(key, Keyboard.KeyCodes[slots[code]]);
    }

    /// <summary>Keys no map may use are never read, even with every key mapped: Escape, Caps Lock,
    /// Num Lock, Scroll Lock, the Windows keys, Print Screen, and the Shift Windows sends before
    /// the arrows while Num Lock is on.</summary>
    [TestMethod]
    [DataRow((ushort)0x01, false, DisplayName = "Escape")]
    [DataRow((ushort)0x3A, false, DisplayName = "Caps Lock")]
    [DataRow((ushort)0x45, false, DisplayName = "Num Lock")]
    [DataRow((ushort)0x46, false, DisplayName = "Scroll Lock")]
    [DataRow((ushort)0x5B, true, DisplayName = "left Windows key")]
    [DataRow((ushort)0x5C, true, DisplayName = "right Windows key")]
    [DataRow((ushort)0x37, true, DisplayName = "Print Screen")]
    [DataRow((ushort)0x2A, true, DisplayName = "the Shift before an arrow")]
    public void DropsKeysNoMapMayUse(ushort makeCode, bool e0)
    {
        int[] slots = ScanCodes.Slots(AllKeys);
        Assert.AreEqual(-1, slots[ScanCodes.Index(makeCode, e0, e1: false)!.Value]);
    }

    [TestMethod]
    public void ReadsNothingThatIsNotAKey()
    {
        Assert.IsNull(ScanCodes.Index(0x1D, e0: false, e1: true), "Pause's E1 sequence");
        Assert.IsNull(ScanCodes.Index(0, e0: false, e1: false));
        Assert.IsNull(ScanCodes.Index(0xFF, e0: false, e1: false), "a keyboard overrun");
    }

    [TestMethod]
    public void AMapReadsOnlyItsOwnKeys()
    {
        int shift = Array.IndexOf(Keyboard.KeyCodes, "ShiftLeft");
        int up = Array.IndexOf(Keyboard.KeyCodes, "ArrowUp");
        int[] slots = ScanCodes.Slots([up, shift]);
        Assert.AreEqual(0, slots[ScanCodes.Index(0x48, e0: true, e1: false)!.Value]);
        Assert.AreEqual(1, slots[ScanCodes.Index(0x2A, e0: false, e1: false)!.Value]);
        Assert.AreEqual(2, slots.Count(slot => slot >= 0));
    }
}
