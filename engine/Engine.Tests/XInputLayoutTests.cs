using System.Runtime.Versioning;
using System.Text.Json.Nodes;
using Engine.Core;
using Engine.Windows;

namespace Engine.Tests;

/// <summary>
/// The XInput table against the XInput device the samples declare. Only the table is checked:
/// the tests never need a controller, or XInput itself.
/// </summary>
[TestClass]
[SupportedOSPlatform("windows")]
[OSCondition(OperatingSystems.Windows)]
public sealed class XInputLayoutTests
{
    /// <summary>The sample's pad is read through XInputGetStateEx, so it has the guide
    /// button.</summary>
    [TestMethod]
    public void DeclaresAPadAsTheSamplesDo()
    {
        (string sample, DeviceMessage expected) = Sample();
        AssertDeclares(JsonNode.Parse(sample)!, XInputLayout.Describe(expected.Vendor, expected.Product, guide: true), expected);
    }

    /// <summary>Read through XInputGetState, a pad is the sample's without its last button,
    /// guide.</summary>
    [TestMethod]
    public void DeclaresAPadWithoutGuideAsTheSamplesDoLessGuide()
    {
        (string sample, DeviceMessage expected) = Sample();
        JsonNode withoutGuide = JsonNode.Parse(sample)!;
        JsonArray buttons = withoutGuide["buttons"]!.AsArray();
        Assert.AreEqual("guide", buttons[^1]!["id"]!.GetValue<string>(), "guide is declared last");
        buttons.RemoveAt(buttons.Count - 1);

        AssertDeclares(withoutGuide, XInputLayout.Describe(expected.Vendor, expected.Product, guide: false), expected);
    }

    [TestMethod]
    [DataRow(true)]
    [DataRow(false)]
    public void MapsEveryButtonToItsOwnBit(bool guide)
    {
        DeviceDescription pad = XInputLayout.Describe(null, null, guide);
        ushort[] bits = XInputLayout.Bits(guide).ToArray();
        Assert.HasCount(pad.Buttons.Length, bits);
        Assert.HasCount(guide ? 15 : 14, bits.Distinct());
        Assert.IsLessThanOrEqualTo(XInputLayout.MaxButtons, bits.Length);
        for (int index = 0; index < bits.Length; index++)
        {
            Assert.AreEqual($"0x{bits[index]:x4}", pad.Buttons[index].Raw);
        }

        Assert.AreEqual(
            guide ? 0x0800 : 0x0400 | 0x0800,
            bits.Aggregate(0xFFFF, (rest, bit) => rest & ~bit),
            guide ? "all but the unused bit" : "all but guide and the unused bit");
        Assert.IsNull(pad.Name, "XInput knows no name, and none is made up");
        Assert.IsNull(pad.Vendor);
        Assert.IsNull(pad.Product);
    }

    private static (string Sample, DeviceMessage Expected) Sample()
    {
        string sample = Samples.TextLines(Samples.PathOf("messages/session.jsonl"))[1];
        return (sample, Json.As<DeviceMessage>(Json.Deserialize(sample)));
    }

    private static void AssertDeclares(JsonNode sample, DeviceDescription pad, DeviceMessage expected)
    {
        var declared = new DeviceMessage
        {
            Seq = expected.Seq,
            Id = expected.Id,
            T = expected.T,
            Name = pad.Name,
            Vendor = pad.Vendor,
            Product = pad.Product,
            Bus = pad.Bus,
            Buttons = pad.Buttons,
            Axes = pad.Axes,
            Caps = pad.Caps,
            State = expected.State,
            N = expected.N,
            Stream = expected.Stream,
        };

        Assert.IsTrue(JsonNode.DeepEquals(sample, JsonNode.Parse(Json.Serialize(declared))), Json.Serialize(declared));
    }
}
