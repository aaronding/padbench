using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Engine.Core;
using Engine.Core.Hid;

namespace Engine.Tests;

/// <summary>
/// The engine's decoders against the guided captures in shared/fixtures/hid/, read in place, by
/// the rules in that folder's README.md, which web/src/lib/input/hid/fixtures.ts applies to
/// WebHID's decoders: every report must decode to what the person holding the pad was asked to
/// hold. A generic pad's controls are only numbered, and the maps that name them are the page's,
/// so its captures are checked here by the rules that need none: every report reads, and the d-pad
/// its hat gives is held exactly in its own steps. The checker is tested too, against captures made
/// up from the DualSense's layout.
/// </summary>
[TestClass]
public sealed partial class CaptureTests
{
    private const double End = 0.8;
    private const double RestStick = 0.25;
    private const double RestTrigger = 0.1;
    private const double StillGLow = 0.7;
    private const double StillGHigh = 1.3;
    private const double StillDps = 60;

    /// <summary>A raw 16-bit motion value's share of the sensor's full scale.</summary>
    private const double FullScale = 32768;

    private static readonly string Fixtures = Path.GetFullPath(Path.Combine(Samples.Root, "..", "fixtures", "hid"));

    /// <summary>A control a source could only number, as contract.ts's <c>NUMBERED_BUTTON</c> and
    /// <c>NUMBERED_AXIS</c> match it.</summary>
    [GeneratedRegex("^button(0|[1-9][0-9]*)$")]
    private static partial Regex NumberedButton();

    [GeneratedRegex("^axis(0|[1-9][0-9]*)$")]
    private static partial Regex NumberedAxis();

    [TestMethod]
    public void EveryCaptureDecodesAsItWasHeldInTheFolderForItsPad()
    {
        Assert.IsTrue(Directory.Exists(Fixtures), $"{Fixtures} exists");
        var problems = new List<string>();

        // Captures are in the pads' folders, as fixtures.test.ts reads them; beside the folders
        // are other files, such as the DualSense's output reports.
        IEnumerable<string> captures = Directory.EnumerateDirectories(Fixtures)
            .SelectMany(folder => Directory.EnumerateFiles(folder, "*.json"));
        foreach (string file in captures.Order(StringComparer.Ordinal))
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

    /// <summary>The decoder a capture is for: its model's, or the one the descriptor's items it
    /// keeps make; null where the engine has neither for its pad yet.</summary>
    private static PadModel? ModelOf(JsonObject capture)
    {
        JsonObject device = capture["device"]!.AsObject();
        return Decoders.Of(
            ushort.Parse(device["vendor"]!.GetValue<string>(), NumberStyles.HexNumber, CultureInfo.InvariantCulture),
            ushort.Parse(device["product"]!.GetValue<string>(), NumberStyles.HexNumber, CultureInfo.InvariantCulture),
            JsonSerializer.Deserialize(device["collections"], ProtocolJson.Default.HidTopLevelArray)!);
    }

    /// <summary>Everything the decoder gets wrong in a capture, in words, as fixtures.ts words
    /// it.</summary>
    private static List<string> Check(JsonObject capture)
    {
        var problems = new List<string>();
        // Version 2 adds the descriptor's items to its collections, which a generic pad is read
        // by.
        if (capture["padbench_capture"]!.GetValue<int>() is not (1 or 2))
        {
            problems.Add($"A capture of version {capture["padbench_capture"]}, which this checker does not know.");
            return problems;
        }

        PadModel model = ModelOf(capture)!;
        bool generic = Decoders.For(model.Vendor, model.Product) is null;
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

        // A generic pad's descriptor gives no bus, so its formats are read with none.
        Bus? busOf = model.BusOf(declared);
        if (collections.Count > 0 && busOf != Bus.Unknown && busOf != bus)
        {
            problems.Add($"The descriptor gives the bus as {busOf}, but it was captured over {bus}.");
        }

        Bus readAs = busOf == Bus.Unknown ? Bus.Unknown : bus;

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
                ReportFormat? format = model.FormatOf(id, data.Length, readAs);
                if (format is null)
                {
                    problems.Add($"{at}: no format for {data.Length} bytes over {readAs}.");
                    continue;
                }

                var buttons = new bool[format.Buttons.Count];
                long[] axes = [.. format.Axes.Select(axis => axis.Center)];
                if (!format.Read(data, buttons, axes))
                {
                    problems.Add($"{at}: read as damaged.");
                    continue;
                }

                // Of a generic pad, only what it names itself, the d-pad its hat gives: no step
                // says which numbered control it holds.
                for (int i = 0; i < buttons.Length; i++)
                {
                    if (!NumberedButton().IsMatch(format.Buttons[i].Id) && buttons[i] != held.Contains(format.Buttons[i].Id))
                    {
                        problems.Add($"{at}: {format.Buttons[i].Id} {(buttons[i] ? "held" : "not held")}.");
                    }
                }

                foreach (string axisId in ends.Keys.Where(axisId => !generic && format.Axes.All(axis => axis.Id != axisId)))
                {
                    problems.Add($"{at}: {axisId} was held, but this format has no such axis.");
                }

                for (int i = 0; i < axes.Length; i++)
                {
                    AxisInfo axis = format.Axes[i];
                    if (NumberedAxis().IsMatch(axis.Id))
                    {
                        continue;
                    }

                    double value = AxisMath.Normalize(axis, axes[i]);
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

                if (format.Extras is { } extras)
                {
                    problems.AddRange(CheckExtras(extras, key, data).Select(problem => $"{at}: {problem}"));
                }
            }
        }

        return problems;
    }

    /// <summary>What a step's touch, motion and battery get wrong: at rest no finger on the
    /// touchpad and in its step at least one, within the surface; an accelerometer near 1 g and
    /// a still gyroscope through every step; and a battery status that can be read.</summary>
    private static List<string> CheckExtras(IReportExtras extras, string key, byte[] data)
    {
        var problems = new List<string>();
        var touch = new long[(extras.Touch?.Contacts ?? 0) * 3];
        var motion = new long[extras.Motion is null ? 0 : extras.Motion.Clock is null ? 6 : 7];
        long level = 0;
        BatteryStatus status = BatteryStatus.Unknown;
        extras.Read(data, touch, motion, ref level, ref status);
        if (extras.Touch is { } surface)
        {
            var down = new List<int>();
            for (int i = 0; i < touch.Length; i += 3)
            {
                if (touch[i] < 0)
                {
                    continue;
                }

                down.Add(i / 3);
                if (touch[i + 1] >= surface.Width || touch[i + 2] >= surface.Height)
                {
                    problems.Add($"contact {i / 3} at {touch[i + 1]}, {touch[i + 2]}, off the surface.");
                }
            }

            if (key == "rest" && down.Count > 0)
            {
                problems.Add($"a finger on contact {down[0]} at rest.");
            }

            if (key == "touchpad" && down.Count == 0)
            {
                problems.Add("no finger on the touchpad.");
            }
        }

        if (extras.Motion is { } sensors)
        {
            double g = Math.Sqrt((motion[3] * motion[3]) + (motion[4] * motion[4]) + (motion[5] * motion[5])) * sensors.AccelRange / FullScale;
            if (g is < StillGLow or > StillGHigh)
            {
                problems.Add($"the accelerometer at {g.ToString("0.00", CultureInfo.InvariantCulture)} g.");
            }

            for (int i = 0; i < 3; i++)
            {
                double dps = Math.Abs(motion[i]) * sensors.GyroRange / FullScale;
                if (dps >= StillDps)
                {
                    problems.Add($"the gyroscope's axis {i} at {dps.ToString("0", CultureInfo.InvariantCulture)}°/s.");
                }
            }
        }

        if (extras.Battery is not null && status == BatteryStatus.Unknown)
        {
            problems.Add("a battery status it cannot read.");
        }

        return problems;
    }

    // The checker itself, against made-up captures.

    /// <summary>A DualSense's USB body, sticks and hat centred, lying flat (1 g on the
    /// accelerometer's y), no finger on the touchpad, the battery at 8 and discharging, with
    /// <paramref name="set"/> applied, in hexadecimal.</summary>
    private static string Usb(params (int At, byte Value)[] set)
    {
        var bytes = new byte[63];
        bytes[0] = bytes[1] = bytes[2] = bytes[3] = 128;
        bytes[7] = 0x08;
        bytes[24] = 0x20;
        bytes[32] = bytes[36] = 0x80;
        bytes[52] = 0x08;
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
    public void TheCheckerHoldsTouchMotionAndTheBatteryToHowThePadWasHeld()
    {
        // A finger lands as contact 0, number 5, at 960, 540: the middle of the surface.
        (int, byte)[] finger = [(32, 0x05), (33, 0xc0), (34, 0xc3), (35, 0x21)];
        Assert.IsEmpty(Check(Capture(Step("touchpad", ["touchpad"], [], Usb([(9, 0x02), .. finger])))));
        Expect.Strings(Check(Capture(Step("touchpad", ["touchpad"], [], Usb((9, 0x02))))), "touchpad, report 1 (0x01): no finger on the touchpad.");
        Expect.Strings(Check(Capture(Step("rest", [], [], Usb(finger)))), "rest, report 1 (0x01): a finger on contact 0 at rest.");

        // The accelerometer read from the wrong bytes, the gyroscope spinning, a status unknown.
        Expect.Strings(
            Check(Capture(Step("rest", [], [], Usb((24, 0), (16, 0x40), (52, 0x38))))),
            "rest, report 1 (0x01): the accelerometer at 0.00 g.",
            "rest, report 1 (0x01): the gyroscope's axis 0 at 1000°/s.",
            "rest, report 1 (0x01): a battery status it cannot read.");
    }

    [TestMethod]
    public void TheCheckerChecksTheBusAgainstTheDescriptor()
    {
        JsonObject capture = Capture(Step("rest", [], [], Usb()));
        capture["device"]!["bus"] = "bluetooth";
        CollectionAssert.Contains(Check(capture), "The descriptor gives the bus as Usb, but it was captured over Bluetooth.");
    }
}
