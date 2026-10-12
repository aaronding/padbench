using System.Runtime.Versioning;
using System.Text.Json;
using System.Text.Json.Nodes;
using Engine.Core;
using Engine.Windows;

namespace Engine.Tests;

/// <summary>
/// The items the HID reader rebuilds from the caps Windows gives, once each is found in its report:
/// in the order and the form Chromium gives them on Windows, so the HORI Fighting Stick α's, from its
/// caps as Windows gave them, are the items WebHID gave in its captures in shared/fixtures/hid/.
/// </summary>
[TestClass]
[SupportedOSPlatform("windows")]
[OSCondition(OperatingSystems.Windows)]
public sealed class HidItemsTests
{
    private static HidItem Item(byte report, int size, int count) => new()
    {
        ReportId = report,
        ReportSize = size,
        ReportCount = count,
        LogicalMinimum = 0,
        LogicalMaximum = 0,
        IsConstant = false,
        IsArray = false,
        IsAbsolute = true,
        HasNull = false,
    };

    /// <summary>A value of one usage, as a cap of HidP_GetValueCaps gives it.</summary>
    private static HidItem Value(byte report, int size, int count, uint usage, int min, int max) =>
        Item(report, size, count) with { Usages = [usage], LogicalMinimum = min, LogicalMaximum = max };

    private static string Serialize(HidItem[] items) => JsonSerializer.Serialize(items, ProtocolJson.Default.HidItemArray);

    /// <summary>The items a capture's first collection keeps.</summary>
    private static string ItemsOf(string capture)
    {
        JsonNode file = JsonNode.Parse(File.ReadAllText(Path.Combine(Samples.Root, "..", "fixtures", "hid", capture)))!;
        return file["device"]!["collections"]![0]!["items"]!.ToJsonString();
    }

    [TestMethod]
    public void TheHoriSticksCapsInItsPs4ModeRebuildTheItemsWebHidGave()
    {
        // As Windows gave them, buttons first, then values, the four axes the descriptor lists
        // together last first, each found where setting it changed bits.
        HidItems.Found[] found =
        [
            new(36, Item(1, 1, 14) with { UsageMinimum = 0x9_0001, UsageMaximum = 0x9_000e }),
            new(24, Value(1, 8, 1, 0x1_0035, 0, 255)),
            new(16, Value(1, 8, 1, 0x1_0032, 0, 255)),
            new(8, Value(1, 8, 1, 0x1_0031, 0, 255)),
            new(0, Value(1, 8, 1, 0x1_0030, 0, 255)),
            new(32, Value(1, 4, 1, 0x1_0039, 0, 7) with { HasNull = true }),
            new(50, Value(1, 6, 1, 0xff00_0020, 0, 1)),
            new(64, Value(1, 8, 1, 0x1_0034, 0, 255)),
            new(56, Value(1, 8, 1, 0x1_0033, 0, 255)),
            new(72, Value(1, 8, 54, 0xff00_0021, 0, 255)),
        ];
        HidItem[] items = HidItems.Rebuild(found, reportBytes: 63);
        Assert.IsTrue(
            JsonNode.DeepEquals(JsonNode.Parse(ItemsOf("0f0d-01fa-usb/0f0d-01fa-usb-2026-10-11.json")), JsonNode.Parse(Serialize(items))),
            Serialize(items));
    }

    [TestMethod]
    public void TheHoriSticksCapsInItsPs5ModeRebuildTheItemsWebHidGave()
    {
        // Its vendor-defined bits after the buttons are fourteen fields of one usage, a single cap
        // with a report count of 14, found by its first.
        HidItems.Found[] found =
        [
            new(60, Item(1, 1, 14) with { UsageMinimum = 0x9_0001, UsageMaximum = 0x9_000e }),
            new(74, Item(1, 1, 14) with { Usages = [0xff00_0021] }),
            new(40, Value(1, 8, 1, 0x1_0034, 0, 255)),
            new(32, Value(1, 8, 1, 0x1_0033, 0, 255)),
            new(24, Value(1, 8, 1, 0x1_0035, 0, 255)),
            new(16, Value(1, 8, 1, 0x1_0032, 0, 255)),
            new(8, Value(1, 8, 1, 0x1_0031, 0, 255)),
            new(0, Value(1, 8, 1, 0x1_0030, 0, 255)),
            new(48, Value(1, 8, 1, 0xff00_0020, 0, 255)),
            new(56, Value(1, 4, 1, 0x1_0039, 0, 7) with { HasNull = true }),
            new(88, Value(1, 8, 52, 0xff00_0022, 0, 255)),
        ];
        HidItem[] items = HidItems.Rebuild(found, reportBytes: 63);
        Assert.IsTrue(
            JsonNode.DeepEquals(JsonNode.Parse(ItemsOf("0f0d-01f9-usb/0f0d-01f9-usb-2026-10-11.json")), JsonNode.Parse(Serialize(items))),
            Serialize(items));
    }

    [TestMethod]
    public void GapsAreFilledWithConstantsAndAnArrayRunsToTheReportsEnd()
    {
        // A keyboard's: eight modifier keys, a reserved byte Windows gives no cap for, and an array
        // of six keys, which took six usages at once.
        HidItems.Found[] found =
        [
            new(0, Item(1, 1, 8) with { UsageMinimum = 0x7_00e0, UsageMaximum = 0x7_00e7 }),
            new(16, Item(1, 0, 6) with { UsageMinimum = 0x7_0000, UsageMaximum = 0x7_00ff, IsArray = true }, Open: true),
        ];
        Expect.Strings(
            HidItems.Rebuild(found, reportBytes: 8).Select(item => $"{item.ReportSize}x{item.ReportCount}{(item.IsConstant ? " constant" : string.Empty)}{(item.IsArray ? " array" : string.Empty)}"),
            "1x8",
            "8x1 constant array",
            "8x6 array");

        // One whose fields cannot share its room evenly is one field, the room's width.
        HidItems.Found[] uneven = [new(0, Item(2, 0, 3) with { Usages = [0xc_0223], IsArray = true }, Open: true)];
        Assert.AreEqual("16x1", HidItems.Rebuild(uneven, reportBytes: 2).Select(item => $"{item.ReportSize}x{item.ReportCount}").Single());
    }

    [TestMethod]
    public void ItemsAreOrderedByReportThenPlaceWithAliasesMergedAndOverlapsLeftOut()
    {
        HidItems.Found[] found =
        [
            new(8, Value(2, 8, 1, 0x1_0031, 0, 255)),
            new(0, Value(2, 8, 1, 0x1_0030, 0, 255)),

            // Another usage of the same field, as a usage list's aliases are.
            new(0, Value(2, 8, 1, 0x1_0032, 0, 255)),

            // One found inside the item before it, which only a cap found wrongly could be.
            new(12, Value(2, 4, 1, 0x1_0033, 0, 15)),
            new(0, Item(1, 1, 1) with { Usages = [0x9_0001] }),
        ];
        Expect.Strings(
            HidItems.Rebuild(found, reportBytes: 3).Select(item => $"{item.ReportId} {item.ReportSize}x{item.ReportCount} {string.Join("+", item.Usages?.Select(usage => $"{usage:x}") ?? [])}"),
            "1 1x1 90001",
            "1 23x1 ",
            "2 8x1 10030+10032",
            "2 8x1 10031",
            "2 8x1 ");
    }
}
