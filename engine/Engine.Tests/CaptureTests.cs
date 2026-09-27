using System.Globalization;
using System.Text.Json.Nodes;
using Engine.Core;
using Engine.Core.Hid;

namespace Engine.Tests;

/// <summary>
/// The engine's decoders against the guided captures in shared/fixtures/hid/, read in place, by
/// the rules in that folder's README.md, which web/src/lib/input/hid/fixtures.ts applies to
/// WebHID's decoders: every report must decode to what the person holding the pad was asked to
/// hold. The checker is tested too, against captures made up from the DualSense's layout.
/// </summary>
[TestClass]
public sealed class CaptureTests
{
    private const double End = 0.8;
    private const double RestStick = 0.25;
    private const double RestTrigger = 0.1;

    private static readonly string Fixtures = Path.GetFullPath(Path.Combine(Samples.Root, "..", "fixtures", "hid"));

    [TestMethod]
    public void EveryCaptureDecodesAsItWasHeldInTheFolderForItsPad()
    {
        Assert.IsTrue(Directory.Exists(Fixtures), $"{Fixtures} exists");
        var problems = new List<string>();
        foreach (string file in Directory.EnumerateFiles(Fixtures, "*.json", SearchOption.AllDirectories).Order(StringComparer.Ordinal))
        {
            JsonObject capture = JsonNode.Parse(File.ReadAllText(file))!.AsObject();
            JsonObject device = capture["device"]!.AsObject();
            string folder = $"{device["vendor"]}-{device["product"]}-{device["bus"]}";
            string name = Path.GetRelativePath(Fixtures, file);
            if (Path.GetFileName(Path.GetDirectoryName(file)) != folder)
            {
                problems.Add($"{name}: it belongs in {folder}/.");
            }

            if (ModelOf(capture) is not null)
            {
                problems.AddRange(Check(capture).Select(problem => $"{name}: {problem}"));
            }
        }

        Assert.IsEmpty(problems, string.Join("\n", problems));
    }

    /// <summary>The decoder a capture is for, or null when the engine has none for its pad
    /// yet.</summary>
    private static PadModel? ModelOf(JsonObject capture)
    {
        JsonObject device = capture["device"]!.AsObject();
        return Decoders.For(
            ushort.Parse(device["vendor"]!.GetValue<string>(), NumberStyles.HexNumber, CultureInfo.InvariantCulture),
            ushort.Parse(device["product"]!.GetValue<string>(), NumberStyles.HexNumber, CultureInfo.InvariantCulture));
    }

    /// <summary>Everything the decoder gets wrong in a capture, in words, as fixtures.ts words
    /// it.</summary>
    private static List<string> Check(JsonObject capture)
    {
        var problems = new List<string>();
        if (capture["padbench_capture"]!.GetValue<int>() != 1)
        {
            problems.Add($"A capture of version {capture["padbench_capture"]}, which this checker does not know.");
            return problems;
        }

        PadModel model = ModelOf(capture)!;
        JsonObject device = capture["device"]!.AsObject();
        Bus bus = Enum.Parse<Bus>(device["bus"]!.GetValue<string>(), ignoreCase: true);
        JsonArray collections = device["collections"]!.AsArray();
        var declared = new Dictionary<byte, int>();
        foreach (JsonNode? collection in collections)
        {
            foreach (JsonNode? report in collection!["inputReports"]!.AsArray())
            {
                declared[checked((byte)report![0]!.GetValue<int>())] = report[1]!.GetValue<int>();
            }
        }

        Bus? busOf = model.BusOf(declared);
        if (collections.Count > 0 && busOf != bus)
        {
            problems.Add($"The descriptor gives the bus as {busOf}, but it was captured over {bus}.");
        }

        foreach (JsonNode? stepNode in capture["steps"]!.AsArray())
        {
            JsonObject step = stepNode!.AsObject();
            string key = step["key"]!.GetValue<string>();
            HashSet<string> held = [.. step["buttons"]!.AsArray().Select(b => b!.GetValue<string>())];
            Dictionary<string, string> ends = step["axes"]!.AsObject().ToDictionary(pair => pair.Key, pair => pair.Value!.GetValue<string>());
            JsonArray reports = step["reports"]!.AsArray();
            for (int n = 0; n < reports.Count; n++)
            {
                byte id = checked((byte)reports[n]!["id"]!.GetValue<int>());
                byte[] data = Convert.FromHexString(reports[n]!["data"]!.GetValue<string>());
                string at = $"{key}, report {n + 1} (0x{id:x2})";
                ReportFormat? format = model.FormatOf(id, data.Length, bus);
                if (format is null)
                {
                    problems.Add($"{at}: no format for {data.Length} bytes over {bus}.");
                    continue;
                }

                var buttons = new bool[format.Buttons.Count];
                var axes = new long[format.Axes.Count];
                if (!format.Read(data, buttons, axes))
                {
                    problems.Add($"{at}: read as damaged.");
                    continue;
                }

                for (int i = 0; i < buttons.Length; i++)
                {
                    if (buttons[i] != held.Contains(format.Buttons[i].Id))
                    {
                        problems.Add($"{at}: {format.Buttons[i].Id} {(buttons[i] ? "held" : "not held")}.");
                    }
                }

                foreach (string axisId in ends.Keys.Where(axisId => format.Axes.All(axis => axis.Id != axisId)))
                {
                    problems.Add($"{at}: {axisId} was held, but this format has no such axis.");
                }

                for (int i = 0; i < axes.Length; i++)
                {
                    AxisInfo axis = format.Axes[i];
                    double value = Normalize(axis, axes[i]);
                    string? end = ends.GetValueOrDefault(axis.Id);
                    bool trigger = axis.Id is "left_trigger" or "right_trigger";
                    string shown = $"{axis.Id} at {value.ToString("0.00", CultureInfo.InvariantCulture)}";
                    bool wrong = end switch
                    {
                        "max" => value < End,
                        "min" => value > -End,
                        _ => Math.Abs(value) >= End,
                    };
                    if (wrong)
                    {
                        problems.Add($"{at}: {shown}{(end is null ? string.Empty : $", not at its {end}")}.");
                    }
                    else if (key == "rest" && Math.Abs(value) > (trigger ? RestTrigger : RestStick))
                    {
                        problems.Add($"{at}: {shown}, not at rest.");
                    }
                }
            }
        }

        return problems;
    }

    /// <summary>The contract's <c>normalizeAxis</c>: -1 to 1, or 0 to 1 for an axis that rests at
    /// its minimum.</summary>
    private static double Normalize(AxisInfo axis, long raw)
    {
        double v = axis.Inverted ? axis.Min + axis.Max - raw : raw;
        double c = axis.Inverted ? axis.Min + axis.Max - axis.Center : axis.Center;
        if (c == axis.Min)
        {
            return (v - axis.Min) / (axis.Max - axis.Min);
        }

        return v >= c ? (v - c) / (axis.Max - c) : (v - c) / (c - axis.Min);
    }

    // The checker itself, against made-up captures.

    /// <summary>A DualSense's USB body, sticks and hat centred, with <paramref name="set"/>
    /// applied, in hexadecimal.</summary>
    private static string Usb(params (int At, byte Value)[] set)
    {
        var bytes = new byte[63];
        bytes[0] = bytes[1] = bytes[2] = bytes[3] = 128;
        bytes[7] = 0x08;
        foreach ((int at, byte value) in set)
        {
            bytes[at] = value;
        }

        return Convert.ToHexStringLower(bytes);
    }

    private static JsonObject Step(string key, string[] buttons, JsonObject axes, string data) =>
        new()
        {
            ["key"] = key,
            ["buttons"] = new JsonArray([.. buttons.Select(b => JsonValue.Create(b))]),
            ["axes"] = axes,
            ["reports"] = new JsonArray(new JsonObject { ["id"] = 1, ["data"] = data }),
        };

    private static JsonObject Capture(params JsonObject[] steps) =>
        new()
        {
            ["padbench_capture"] = 1,
            ["date"] = "2026-09-27",
            ["device"] = new JsonObject
            {
                ["vendor"] = "054c",
                ["product"] = "0ce6",
                ["bus"] = "usb",
                ["collections"] = JsonNode.Parse("""[{"usagePage":1,"usage":5,"inputReports":[[1,63]]}]"""),
            },
            ["steps"] = new JsonArray(steps),
        };

    [TestMethod]
    public void TheCheckerPassesACaptureTheDecoderReadsAsItWasHeld()
    {
        JsonObject capture = Capture(
            Step("rest", [], [], Usb((0, 131), (3, 124))),
            Step("south", ["south"], [], Usb((7, 0x28))),
            Step("left_trigger_max", [], new JsonObject { ["left_trigger"] = "max" }, Usb((4, 255))),
            Step("lefty_min", [], new JsonObject { ["lefty"] = "min" }, Usb((1, 0))),
            Step("misc1", ["misc1"], [], Usb((9, 0x04))));
        Assert.IsEmpty(Check(capture));
    }

    [TestMethod]
    public void TheCheckerNamesAButtonReadAsTheWrongOne() =>
        Expect.Strings(Check(Capture(Step("east", ["east"], [], Usb((7, 0x28))))), "east, report 1 (0x01): south held.", "east, report 1 (0x01): east not held.");

    [TestMethod]
    public void TheCheckerNamesAnAxisReadAsAnother() =>
        Expect.Strings(Check(Capture(Step("leftx_max", [], new JsonObject { ["leftx"] = "max" }, Usb((1, 255))))), "leftx_max, report 1 (0x01): leftx at 0.00, not at its max.", "leftx_max, report 1 (0x01): lefty at 1.00.");

    [TestMethod]
    public void TheCheckerHoldsRestToRestWithRoomForDrift()
    {
        Assert.IsEmpty(Check(Capture(Step("rest", [], [], Usb((0, 150))))));
        Expect.Strings(Check(Capture(Step("rest", [], [], Usb((0, 200), (5, 40))))), "rest, report 1 (0x01): leftx at 0.57, not at rest.", "rest, report 1 (0x01): right_trigger at 0.16, not at rest.");
    }

    [TestMethod]
    public void TheCheckerChecksTheBusAgainstTheDescriptor()
    {
        JsonObject capture = Capture(Step("rest", [], [], Usb()));
        capture["device"]!["bus"] = "bluetooth";
        CollectionAssert.Contains(Check(capture), "The descriptor gives the bus as Usb, but it was captured over Bluetooth.");
    }
}
