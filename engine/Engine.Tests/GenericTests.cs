using System.Text.Json;
using Engine.Core;
using Engine.Core.Hid;

namespace Engine.Tests;

/// <summary>
/// The engine's generic decoder, against descriptors as WebHID gives them, in the cases
/// web/src/lib/input/hid/generic.test.ts tests WebHID's with, so both number and read a pad alike;
/// and both held to the device lines in shared/protocol/messages/generic.jsonl.
/// </summary>
[TestClass]
public sealed class GenericTests
{
    private const uint X = 0x1_0030;
    private const uint Y = 0x1_0031;
    private const uint Z = 0x1_0032;
    private const uint Rx = 0x1_0033;
    private const uint Ry = 0x1_0034;
    private const uint Rz = 0x1_0035;
    private const uint Accelerator = 0x2_00c4;
    private const uint Brake = 0x2_00c5;

    /// <summary>GP2040-CE's Generic HID descriptor, at its release v0.7.12 (HIDDescriptors.h): 32
    /// buttons, a hat and four bits of padding, then X, Y, Z and Rz, one byte each, with no report
    /// id.</summary>
    private static readonly HidTopLevel[] Gp2040 = Gamepad(
        Buttons(0, 1, 32),
        Hat(0, 4, 0, 7),
        Padding(0, 4),
        Values(0, 8, [X, Y, Z, Rz], 0, 255));

    // Descriptors as WebHID gives them: every item of a top-level collection's input reports, its
    // children's included, in order, with extended usages.
    private static HidItem Item(byte report, int size, int count) => new()
    {
        ReportId = report,
        ReportSize = size,
        ReportCount = count,
        LogicalMinimum = 0,
        LogicalMaximum = 1,
        IsConstant = false,
        IsArray = false,
        IsAbsolute = true,
        HasNull = false,
    };

    private static HidItem Buttons(byte report, uint from, uint to) =>
        Item(report, 1, (int)(to - from + 1)) with { UsageMinimum = 0x9_0000 | from, UsageMaximum = 0x9_0000 | to };

    private static HidItem Values(byte report, int size, uint[] usages, int min, int max) =>
        Item(report, size, usages.Length) with { Usages = usages, LogicalMinimum = min, LogicalMaximum = max };

    private static HidItem Hat(byte report, int size, int min, int max) =>
        Item(report, size, 1) with { Usages = [0x1_0039], LogicalMinimum = min, LogicalMaximum = max, HasNull = true };

    private static HidItem Padding(byte report, int bits) => Item(report, bits, 1) with { IsConstant = true, IsArray = true };

    private static HidTopLevel[] Gamepad(params HidItem[] items) =>
        [new HidTopLevel { UsagePage = 1, Usage = 5, InputReports = [], Items = items }];

    /// <summary>Reads one report with a model's format for it, into fresh state: the buttons held,
    /// by id, and each axis's raw value, by id.</summary>
    private static (string[] Held, string Axes) Read(HidTopLevel[] collections, byte id, params byte[] bytes)
    {
        PadModel model = Generic.ModelOf(0x1234, 0x5678, collections)!;
        ReportFormat format = model.FormatOf(id, bytes.Length, Bus.Unknown)!;
        var held = new bool[format.Buttons.Count];
        long[] axes = [.. format.Axes.Select(axis => axis.Center)];
        Assert.IsTrue(format.Read(bytes, held, axes));
        return (
            [.. format.Buttons.Where((_, i) => held[i]).Select(button => button.Id)],
            string.Join(" ", format.Axes.Select((axis, i) => $"{axis.Id} {axes[i]}")));
    }

    private static string Declared(ReportFormat format, int from = 0) =>
        string.Join(", ", format.Buttons.Skip(from).Select(button => $"{button.Id} {button.Raw}"));

    [TestMethod]
    public void NumbersGp2040CesControlsAsChromeDoesItsHatTheDpad()
    {
        PadModel model = Generic.ModelOf(0x10c4, 0x82c0, Gp2040)!;
        ReportFormat format = model.Formats.Single();
        Assert.AreEqual(0, format.Id);
        Assert.AreEqual(9, format.Length);
        Assert.AreEqual(Bus.Unknown, format.Bus);
        Assert.IsFalse(format.Reduced);
        Assert.IsFalse(format.Continuous);
        Assert.AreEqual(Bus.Unknown, model.BusOf(new Dictionary<byte, int> { [0] = 9 }));
        Assert.IsNull(model.Output);
        Expect.Strings(
            format.Buttons.Select(button => button.Id),
            [.. Enumerable.Range(0, 32).Select(i => $"button{i}"), "dpad_up", "dpad_right", "dpad_down", "dpad_left"]);
        Assert.AreEqual(new ButtonInfo { Id = "button9", Raw = "[1].1" }, format.Buttons[9]);
        Assert.AreEqual(new ButtonInfo { Id = "dpad_left", Raw = "[4].0-3" }, format.Buttons[^1]);

        // Rz keeps its own number, 5, as in Chrome, though Rx and Ry are missing.
        Expect.Strings(
            format.Axes.Select(axis => $"{axis.Id} {axis.Raw} {axis.Min}..{axis.Max} {axis.Center} {axis.Inverted}"),
            "axis0 [5] 0..255 128 False",
            "axis1 [6] 0..255 128 False",
            "axis2 [7] 0..255 128 False",
            "axis5 [8] 0..255 128 False");
    }

    [TestMethod]
    public void ReadsItsReportTheButtonsTheHatAndTheSticks()
    {
        // Button 2, GP2040-CE's B1; the hat at 4, down, and Button 18, which repeats it; and the
        // sticks.
        (string[] held, string axes) = Read(Gp2040, 0, 0x02, 0x00, 0x02, 0x00, 0x04, 0, 128, 255, 64);
        Expect.Strings(held, "button1", "button17", "dpad_down");
        Assert.AreEqual("axis0 0 axis1 128 axis2 255 axis5 64", axes);

        // At rest the hat is 8, outside its range: nothing held.
        Assert.IsEmpty(Read(Gp2040, 0, 0, 0, 0, 0, 0x08, 128, 128, 128, 128).Held);
    }

    [TestMethod]
    public void ReadsAHatOfEightPositionsOrFourFromWhereverItsRangeStarts()
    {
        Expect.Strings(
            Enumerable.Range(0, 8).Select(p => string.Join("+", Read(Gp2040, 0, 0, 0, 0, 0, (byte)p, 0, 0, 0, 0).Held)),
            "dpad_up",
            "dpad_up+dpad_right",
            "dpad_right",
            "dpad_right+dpad_down",
            "dpad_down",
            "dpad_down+dpad_left",
            "dpad_left",
            "dpad_up+dpad_left");
        HidTopLevel[] four = Gamepad(Hat(0, 2, 0, 3), Padding(0, 6));
        Expect.Strings(
            Enumerable.Range(0, 4).Select(p => string.Join("+", Read(four, 0, (byte)p).Held)),
            "dpad_up",
            "dpad_right",
            "dpad_down",
            "dpad_left");

        // From 1 to 8, with 0 its null state.
        HidTopLevel[] fromOne = Gamepad(Hat(0, 4, 1, 8), Padding(0, 4));
        Assert.IsEmpty(Read(fromOne, 0, 0).Held);
        Expect.Strings(Read(fromOne, 0, 1).Held, "dpad_up");
        Expect.Strings(Read(fromOne, 0, 8).Held, "dpad_up", "dpad_left");
    }

    [TestMethod]
    public void ReadsFieldsThatStartInsideAByteAndSignedOnes()
    {
        // Ten buttons, then X and Y in twelve signed bits each, then two bits of padding.
        HidTopLevel[] packed = Gamepad(Buttons(0, 1, 10), Values(0, 12, [X, Y], -2048, 2047), Padding(0, 2));
        ReportFormat format = Generic.ModelOf(1, 2, packed)!.Formats[0];
        Assert.AreEqual(5, format.Length);
        Expect.Strings(
            format.Axes.Select(axis => $"{axis.Raw} {axis.Min}..{axis.Max} {axis.Center}"),
            "[1].2-[2].5 -2048..2047 0",
            "[2].6-[4].1 -2048..2047 0");

        // Button 10 held; X at −2048, 0x800; Y at 1000, 0x3e8.
        uint bits = 0x200u | (0x800u << 10) | (0x3e8u << 22);
        (string[] held, string axes) = Read(packed, 0, (byte)bits, (byte)(bits >> 8), (byte)(bits >> 16), (byte)(bits >> 24), 0);
        Expect.Strings(held, "button9");
        Assert.AreEqual("axis0 -2048 axis1 1000", axes);
    }

    [TestMethod]
    public void ReadsEachReportIdIntoOneSetOfControlsWhichAUsageInBothShares()
    {
        HidTopLevel[] collections = Gamepad(
            Buttons(1, 1, 8),
            Values(1, 8, [X, Y], 0, 255),
            Buttons(2, 9, 12),
            Padding(2, 4),
            Values(2, 8, [Rz, X], 0, 255));
        PadModel model = Generic.ModelOf(1, 2, collections)!;
        ReportFormat one = model.Formats.Single(format => format.Id == 1);
        ReportFormat two = model.Formats.Single(format => format.Id == 2);
        Assert.AreSame(one.Buttons, two.Buttons);
        Assert.AreSame(one.Axes, two.Axes);
        Expect.Strings(one.Buttons.Select(button => button.Id), [.. Enumerable.Range(0, 12).Select(i => $"button{i}")]);
        Expect.Strings(one.Axes.Select(axis => axis.Id), "axis0", "axis1", "axis5");
        Assert.AreEqual(3, one.Length);
        Assert.AreEqual(3, two.Length);

        // Each reads its own controls and leaves the rest as they were.
        bool[] held = [.. Enumerable.Repeat(true, 12)];
        long[] axes = [7, 7, 7];
        Assert.IsTrue(two.Read([0x05, 200, 10], held, axes));
        Assert.AreEqual("1 1 1 1 1 1 1 1 1 0 1 0", string.Join(" ", held.Select(h => h ? 1 : 0)));
        Assert.AreEqual("10 7 200", string.Join(" ", axes));
    }

    [TestMethod]
    public void LeavesOutConstantsVendorDefinedItemsArraysRelativeValuesAndRepeats()
    {
        HidTopLevel[] collections = Gamepad(
            Buttons(0, 1, 4),
            Padding(0, 4),

            // A vendor-defined byte, a counter, as many pads have.
            Values(0, 8, [0xff00_0020], 0, 255),

            // The Consumer page as an array, as keyboards carry it.
            Item(0, 8, 1) with { UsageMinimum = 0xc_0000, UsageMaximum = 0xc_00ff, IsArray = true },

            // A relative X, as a mouse moves; then X and Y, and X again.
            Item(0, 8, 1) with { Usages = [X], LogicalMinimum = -127, LogicalMaximum = 127, IsAbsolute = false },
            Values(0, 8, [X, Y, X], 0, 255));
        ReportFormat format = Generic.ModelOf(1, 2, collections)!.Formats[0];
        Expect.Strings(format.Buttons.Select(button => button.Id), "button0", "button1", "button2", "button3");
        Expect.Strings(format.Axes.Select(axis => $"{axis.Id} {axis.Raw}"), "axis0 [4]", "axis1 [5]");
    }

    [TestMethod]
    public void ReadsOnlyTheControllerCollectionsNotAMouseBesideThem()
    {
        var mouse = new HidTopLevel { UsagePage = 1, Usage = 2, InputReports = [], Items = [Buttons(2, 1, 3)] };
        PadModel model = Generic.ModelOf(1, 2, [mouse, .. Gamepad(Buttons(1, 1, 2))])!;
        Expect.Strings(model.Formats.Select(format => $"{format.Id}"), "1");
        Assert.IsNull(Generic.ModelOf(1, 2, [mouse]));
    }

    [TestMethod]
    public void GivesAPadNothingWhereItsDescriptorHasNothingTheEngineReads()
    {
        Assert.IsNull(Generic.ModelOf(1, 2, Gamepad(Padding(0, 8), Values(0, 8, [0xff00_0001], 0, 255))));
        Assert.IsNull(Generic.ModelOf(1, 2, [new HidTopLevel { UsagePage = 1, Usage = 5, InputReports = [[0, 8]] }]));
        Assert.IsNull(Generic.ModelOf(1, 2, []));
    }

    [TestMethod]
    public void NumbersTheButtonsPadsPutOffTheButtonPageInTheNumbersLeftAsChromeDoes()
    {
        HidTopLevel[] collections = Gamepad(
            Buttons(0, 1, 12),
            Item(0, 1, 2) with { Usages = [0xc_0224, 0xc_0223] },
            Padding(0, 2));

        // Home comes before Back in Chrome's list, whatever the descriptor's order.
        Assert.AreEqual("button12 [1].5, button13 [1].4", Declared(Generic.ModelOf(1, 2, collections)!.Formats[0], from: 12));
        Expect.Strings(Read(collections, 0, 0, 0x10).Held, "button13");
    }

    [TestMethod]
    public void GivesAnAcceleratorAndABrakeTheNumbersLeftAfterTheHats()
    {
        // An Android pad's: the sticks on X, Y, Z and Rz, the triggers on brake and accelerator.
        HidTopLevel[] android = Gamepad(
            Values(0, 8, [X, Y, Z, Rz], 0, 255),
            Values(0, 8, [Brake, Accelerator], 0, 255),
            Hat(0, 4, 0, 7),
            Padding(0, 4));
        Expect.Strings(
            Generic.ModelOf(1, 2, android)!.Formats[0].Axes.Select(axis => $"{axis.Id} {axis.Raw}"),
            "axis0 [0]",
            "axis1 [1]",
            "axis2 [2]",
            "axis3 [4]",
            "axis4 [5]",
            "axis5 [3]");

        // With X to Wheel all taken, 9 is the hat's: the brake gets 10.
        HidTopLevel[] full = Gamepad(
            Values(0, 8, [X, Y, Z, Rx, Ry, Rz, 0x1_0036, 0x1_0037, 0x1_0038, Brake], 0, 255),
            Hat(0, 4, 0, 7),
            Padding(0, 4));
        Assert.AreEqual("axis10 [9]", Generic.ModelOf(1, 2, full)!.Formats[0].Axes.Select(axis => $"{axis.Id} {axis.Raw}").Last());
    }

    [TestMethod]
    public void ReadsALogicalRangeInTheFieldsOwnWidthAsChromeDoes()
    {
        // 0 to the one byte 0xff, which reads −1: unsigned, 0 to 255.
        Assert.AreEqual((0L, 255L, false), Generic.LogicalRange(0, -1, 8)!.Value);
        Assert.AreEqual(65535L, Generic.LogicalRange(0, -1, 16)?.Max);
        Assert.AreEqual((-127L, 127L, true), Generic.LogicalRange(-127, 127, 8)!.Value);
        Assert.IsTrue(Generic.LogicalRange(-32768, 32767, 16)?.Signed);
        Assert.AreEqual(1023L, Generic.LogicalRange(0, 1023, 10)?.Max);

        // None for a range that is none, or wider than 32 signed bits hold.
        Assert.IsNull(Generic.LogicalRange(0, 0, 8));
        Assert.IsNull(Generic.LogicalRange(0, -1, 32));
    }

    [TestMethod]
    public void ReadsBitsFromTheLowBitOfEachByteAcrossBytesSignedOrNot()
    {
        byte[] data = [0b1011_0000, 0b0000_0110, 0xff, 0xff, 0xff, 0xff];
        Assert.AreEqual(0b1011, Generic.ReadBits(data, 4, 4));
        Assert.AreEqual(0b0110_1011, Generic.ReadBits(data, 4, 8));
        Assert.AreEqual(0, Generic.ReadBits(data, 12, 4, twosComplement: true));
        Assert.AreEqual(-1, Generic.ReadBits(data, 9, 2, twosComplement: true));
        Assert.AreEqual(0xffff_ffffL, Generic.ReadBits(data, 16, 32));
        Assert.AreEqual(-1, Generic.ReadBits(data, 16, 32, twosComplement: true));
    }

    /// <summary>The engine and WebHID declare and read a generic pad alike: both match the device
    /// lines in shared/protocol/messages/generic.jsonl, the HORI Fighting Stick α in its PS4 and PS5
    /// modes, declared from the items its captures keep, which the website's tests hold WebHID's
    /// decoder to; and every raw report there reads as the state the lines give the pad by
    /// then.</summary>
    [TestMethod]
    public void DeclaresAndReadsWhatTheSampleDeviceLinesDo()
    {
        List<EngineMessage> lines = [.. Samples.TextLines(Samples.PathOf("messages/generic.jsonl")).Select(Json.Deserialize)];
        DeviceMessage[] devices = [.. lines.OfType<DeviceMessage>()];
        Assert.HasCount(2, devices);
        foreach (DeviceMessage device in devices)
        {
            PadModel model = Generic.ModelOf(device.Vendor!.Value, device.Product!.Value, device.Hid!.Collections)!;
            ReportFormat format = model.Formats.Single();
            Assert.AreEqual(
                JsonSerializer.Serialize(device.Buttons, ProtocolJson.Default.ButtonInfoArray),
                JsonSerializer.Serialize(format.Buttons.ToArray(), ProtocolJson.Default.ButtonInfoArray));
            Assert.AreEqual(
                JsonSerializer.Serialize(device.Axes, ProtocolJson.Default.AxisInfoArray),
                JsonSerializer.Serialize(format.Axes.ToArray(), ProtocolJson.Default.AxisInfoArray));

            var held = new SortedSet<long>(device.State.Held.Select(i => (long)i));
            long[] axes = device.State.Axes;
            int reports = 0;
            foreach (BatchMessage batch in lines.OfType<BatchMessage>().Where(batch => batch.Id == device.Id))
            {
                foreach (long[] change in batch.B)
                {
                    _ = change[2] == 1 ? held.Add(change[1]) : held.Remove(change[1]);
                }

                axes = batch.A.Length > 0 ? batch.A[^1][1..] : axes;
                foreach (WireReport report in batch.R ?? [])
                {
                    byte[] data = Convert.FromHexString(report.Data);
                    var read = new bool[format.Buttons.Count];
                    long[] values = [.. format.Axes.Select(axis => axis.Center)];
                    Assert.IsTrue(model.FormatOf(report.Id, data.Length, Bus.Unknown)!.Read(data, read, values));
                    Assert.AreEqual(string.Join(",", held), string.Join(",", Enumerable.Range(0, read.Length).Where(i => read[i])), $"held at {report.T}");
                    Assert.AreEqual(string.Join(",", axes), string.Join(",", values), $"axes at {report.T}");
                    reports++;
                }
            }

            Assert.IsGreaterThan(0, reports);
        }
    }
}
