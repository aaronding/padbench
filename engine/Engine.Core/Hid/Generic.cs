namespace Engine.Core.Hid;

/// <summary>
/// Generic HID pads: a decoder made from a controller's own report descriptor, for any controller
/// the engine has no model decoder for, as web/src/lib/input/hid/generic.ts makes it for WebHID
/// (docs/plan.md, WebHID: opt-in, pad by pad). It reads the items of the device's controller
/// collections, its gamepad, joystick or multi-axis controller, as the HID reader rebuilds them from
/// Windows (see <see cref="HidItem"/>):
/// <list type="bullet">
/// <item>buttons: the Button page's, and the few pads put elsewhere, Generic Desktop's System Main
/// Menu and the Consumer page's Power, Search, Home and Back;</item>
/// <item>axes: Generic Desktop's X, Y, Z, Rx, Ry, Rz, slider, dial and wheel, and the values of the
/// other pages pads use, the Simulation page's accelerator and brake among them;</item>
/// <item>a hat switch, read as the d-pad's four directions;</item>
/// </list>
/// in every report the device numbers, each field wherever it starts, on a byte's boundary or not.
/// Constants and padding, vendor-defined items, arrays and relative values are left out, and so is
/// a usage a report gives twice, after its first.
///
/// Controls are numbered as WebHID's generic decoder numbers them, which is how Chrome numbers the
/// same pad's for its Gamepad API on Windows and macOS: Button N is <c>button{N-1}</c>; X to Wheel
/// are <c>axis0</c> to <c>axis8</c> by usage, with 9 the hat's, which here is the d-pad; any other
/// axis takes the lowest number left, in descriptor order; and the buttons off the Button page the
/// lowest numbers left, in the order above. So a pad reads with the same numbers through the app as
/// through WebHID, and the map in its record names it in both (web/src/lib/input/control-map.ts).
/// Both decoders are held to the device line in shared/protocol/messages/generic.jsonl.
/// </summary>
public static class Generic
{
    private const uint GenericDesktop = 0x01;
    private const uint ButtonPage = 0x09;

    /// <summary>The pages whose values are axes, as Chrome takes them: Generic Desktop, Simulation,
    /// VR, Sport and Game Controls.</summary>
    private const uint LastAxisPage = 0x05;

    /// <summary>Generic Desktop's X, the first of the usages numbered by their place, up to
    /// 0x3f.</summary>
    private const int X = 0x30;
    private const int Hat = 0x39;

    /// <summary>As many buttons and axes as Chrome numbers.</summary>
    private const int MaxButtons = 128;
    private const int MaxAxes = 16;

    /// <summary>A hat switch with more positions than this is no d-pad.</summary>
    private const int MaxHatPositions = 64;

    /// <summary>Joystick, gamepad and multi-axis controller.</summary>
    private static readonly ushort[] ControllerUsages = [0x04, 0x05, 0x08];

    /// <summary>Buttons off the Button page that pads use, in the order Chrome numbers them.</summary>
    private static readonly uint[] SpecialButtons =
    [
        0x0001_0085, // Generic Desktop's System Main Menu, an Xbox One S's Xbox button over Bluetooth
        0x000c_0030, // Consumer Power, the Guide button of NVIDIA's 2015 Shield controller
        0x000c_0221, // Consumer Search, that of its 2017 one
        0x000c_0223, // Consumer Home
        0x000c_0224, // Consumer Back
    ];

    private static readonly string[] Dpad = ["dpad_up", "dpad_right", "dpad_down", "dpad_left"];

    private enum Kind
    {
        None,
        Button,
        Axis,
        Hat,
    }

    /// <summary>A field's place in its report, counted from the first bit after the report id, and
    /// its usage; for one that reads a value, an axis's or a hat's position, its logical
    /// range.</summary>
    private sealed record Field(byte Report, int Bit, int Size, uint Usage, bool Signed = false, long Min = 0, long Max = 0);

    /// <summary>What <see cref="LayoutOf"/> finds: the controls declared, whether a hat gives the
    /// d-pad, and where each control's fields are, each with the index of the control it
    /// reads.</summary>
    private sealed record Found(
        ButtonInfo[] Buttons,
        AxisInfo[] Axes,
        bool Hat,
        (Field Field, int Index)[] ButtonFields,
        (Field Field, int Index)[] AxisFields,
        Field[] HatFields);

    /// <summary>
    /// The decoder a generic pad's descriptor makes, or null where it gives the pad no control the
    /// engine reads. Each report id that carries a control is a format of its own, and every format
    /// declares the same controls, the pad's whole set, reading only those its report carries: a pad
    /// is declared once, whichever of its reports comes first (see <see cref="HidPad"/>). A format
    /// needs only the bytes up to its last control, so a report Windows pads to its longest is read.
    /// The bus is not one a descriptor tells, and such a pad is not taken for gone when it goes
    /// quiet: many send only on a change.
    /// </summary>
    public static PadModel? ModelOf(ushort vendor, ushort product, IReadOnlyList<HidTopLevel> collections)
    {
        ArgumentNullException.ThrowIfNull(collections);
        if (LayoutOf(collections) is not { } found)
        {
            return null;
        }

        int hatAt = found.Buttons.Length - (found.Hat ? Dpad.Length : 0);
        IEnumerable<byte> reports = found.ButtonFields.Select(field => field.Field.Report)
            .Concat(found.AxisFields.Select(field => field.Field.Report))
            .Concat(found.HatFields.Select(field => field.Report))
            .Distinct();
        return new PadModel
        {
            Vendor = vendor,
            Product = product,
            Formats = [.. reports.Select(report => FormatOf(report, found, hatAt))],
            BusOf = _ => Bus.Unknown,
        };
    }

    /// <summary>
    /// A field's logical range in its own width, as Chrome reads it: both ends taken as unsigned in
    /// the field's bits, unsigned when that leaves the minimum below the maximum, and otherwise both
    /// signed. So a maximum the descriptor wrote as the one byte 0xff, which reads −1, reads 255 in an
    /// eight-bit field. Null for a range that is no range, or is wider than 32 signed bits hold.
    /// </summary>
    public static (long Min, long Max, bool Signed)? LogicalRange(int logicalMinimum, int logicalMaximum, int size)
    {
        long modulus = 1L << size;
        long low = ((logicalMinimum % modulus) + modulus) % modulus;
        long high = ((logicalMaximum % modulus) + modulus) % modulus;
        (long Min, long Max, bool Signed) range = (low, high, false);
        if (low >= high)
        {
            long half = modulus / 2;
            range = (low >= half ? low - modulus : low, high >= half ? high - modulus : high, true);
        }

        return range.Min >= range.Max || range.Min < int.MinValue || range.Max > int.MaxValue ? null : range;
    }

    /// <summary>
    /// Reads a field of <paramref name="size"/> bits, up to 32, starting at bit
    /// <paramref name="at"/> of a report, as HID packs them: from the least significant bit of each
    /// byte, and from the least significant byte. In <paramref name="twosComplement"/>, the top bit
    /// is the sign.
    /// </summary>
    public static long ReadBits(ReadOnlySpan<byte> data, int at, int size, bool twosComplement = false)
    {
        long value = 0;
        for (int i = 0; i < size;)
        {
            int bit = at + i;
            int shift = bit & 7;
            int take = Math.Min(8 - shift, size - i);
            value |= (long)((data[bit >> 3] >> shift) & ((1 << take) - 1)) << i;
            i += take;
        }

        return twosComplement && value >= 1L << (size - 1) ? value - (1L << size) : value;
    }

    /// <summary>A field's raw name: where it sits, as the raw report view numbers bytes after the
    /// report id: <c>[4]</c> a byte, <c>[3]-[4]</c> whole bytes, <c>[7].5</c> one bit,
    /// <c>[7].0-3</c> bits of one byte, and <c>[1].4-[2].7</c> a field that starts inside a byte
    /// and ends in another.</summary>
    public static string FieldName(int at, int size)
    {
        int first = at >> 3;
        int last = (at + size - 1) >> 3;
        int low = at & 7;
        int high = (at + size - 1) & 7;
        if (low == 0 && high == 7)
        {
            return first == last ? $"[{first}]" : $"[{first}]-[{last}]";
        }

        if (first == last)
        {
            return size == 1 ? $"[{first}].{low}" : $"[{first}].{low}-{high}";
        }

        return $"[{first}].{low}-[{last}].{high}";
    }

    /// <summary>The usage of an item's <paramref name="i"/>th field: its own, the last listed for
    /// any after them, or the next of its range, up to the range's last.</summary>
    private static uint? UsageOf(HidItem item, int i)
    {
        if (item.Usages is { Length: > 0 } usages)
        {
            return usages[Math.Min(i, usages.Length - 1)];
        }

        if (item.UsageMinimum is not uint minimum || item.UsageMaximum is not uint maximum)
        {
            return null;
        }

        return (uint)Math.Min((long)minimum + i, maximum);
    }

    /// <summary>An axis's raw value at rest: the middle of its range, as a stick rests; a map that
    /// names it a trigger rests it at its end instead (see web/src/lib/input/control-map.ts).</summary>
    private static long Middle(long min, long max) => Math.Min((long)Math.Floor((min + max + 1) / 2.0), max - 1);

    /// <summary>The usage's own axis number, from X's, for the usages up to 0x3f of any page, or
    /// null.</summary>
    private static int? OwnSlot(uint usage)
    {
        int slot = (int)(usage & 0xffff) - X;
        return slot is >= 0 and < MaxAxes ? slot : null;
    }

    /// <summary>Finds a pad's controls in its controller collections' items, or null where it has
    /// none.</summary>
    private static Found? LayoutOf(IReadOnlyList<HidTopLevel> collections)
    {
        // Every item, by report, in each report's order. A top-level collection's items include its
        // child collections', in descriptor order, so the top level alone is complete.
        var reports = new SortedDictionary<byte, List<HidItem>>();
        foreach (HidTopLevel collection in collections)
        {
            if (collection.UsagePage != GenericDesktop || !ControllerUsages.Contains(collection.Usage))
            {
                continue;
            }

            foreach (HidItem item in collection.Items ?? [])
            {
                if (!reports.TryGetValue(item.ReportId, out List<HidItem>? items))
                {
                    reports[item.ReportId] = items = [];
                }

                items.Add(item);
            }
        }

        var buttonFields = new List<Field>();
        var axisFields = new List<Field>();
        var hats = new List<Field>();
        foreach ((byte report, List<HidItem> items) in reports)
        {
            var seen = new HashSet<(Kind, uint)>();
            int bit = 0;
            foreach (HidItem item in items)
            {
                int size = item.ReportSize;
                int start = bit;
                bit += size * item.ReportCount;
                if (item.IsConstant || item.IsArray || !item.IsAbsolute || size > 32)
                {
                    continue;
                }

                var range = size > 1 ? LogicalRange(item.LogicalMinimum, item.LogicalMaximum, size) : null;
                for (int i = 0; i < item.ReportCount; i++)
                {
                    if (UsageOf(item, i) is not uint usage)
                    {
                        continue;
                    }

                    uint page = usage >> 16;
                    uint id = usage & 0xffff;
                    Kind kind = size == 1
                        ? (page == ButtonPage || SpecialButtons.Contains(usage) ? Kind.Button : Kind.None)
                        : page == GenericDesktop && id == Hat ? Kind.Hat
                        : page is >= GenericDesktop and <= LastAxisPage ? Kind.Axis
                        : Kind.None;

                    // A usage a report gives twice is read from its first field, as Windows reads it.
                    if (kind == Kind.None || (page == ButtonPage && id == 0) || !seen.Add((kind, kind == Kind.Hat ? 0 : usage)))
                    {
                        continue;
                    }

                    var field = new Field(report, start + (i * size), size, usage);
                    if (kind == Kind.Button)
                    {
                        buttonFields.Add(field);
                    }
                    else if (range is { } valid)
                    {
                        (kind == Kind.Hat ? hats : axisFields).Add(field with { Signed = valid.Signed, Min = valid.Min, Max = valid.Max });
                    }
                }
            }
        }

        // Numbers, as Chrome gives them. The same usage in several reports is one control.
        var buttonNumbers = new Dictionary<uint, int>();
        foreach (Field field in buttonFields)
        {
            if (field.Usage >> 16 == ButtonPage && (field.Usage & 0xffff) <= MaxButtons)
            {
                buttonNumbers[field.Usage] = (int)(field.Usage & 0xffff) - 1;
            }
        }

        var takenButtons = new HashSet<int>(buttonNumbers.Values);
        foreach (uint usage in SpecialButtons)
        {
            if (!buttonFields.Exists(field => field.Usage == usage))
            {
                continue;
            }

            int number = 0;
            while (takenButtons.Contains(number))
            {
                number++;
            }

            if (number >= MaxButtons)
            {
                break;
            }

            buttonNumbers[usage] = number;
            takenButtons.Add(number);
        }

        // Usages 0x30 to 0x3f of these pages have their own numbers, the hat's 9 among them; the rest
        // take what is left. One with its own number that another usage took first is left out, as
        // Chrome leaves it.
        var axisNumbers = new Dictionary<uint, (int Number, bool Free)>();
        var takenAxes = new HashSet<int>();
        if (hats.Count > 0)
        {
            takenAxes.Add(Hat - X);
        }

        foreach (Field field in axisFields)
        {
            if (OwnSlot(field.Usage) is not int slot || axisNumbers.ContainsKey(field.Usage) || takenAxes.Contains(slot))
            {
                continue;
            }

            axisNumbers[field.Usage] = (slot, false);
            takenAxes.Add(slot);
        }

        foreach (Field field in axisFields)
        {
            if (axisNumbers.ContainsKey(field.Usage) || OwnSlot(field.Usage) is not null)
            {
                continue;
            }

            int number = 0;
            while (takenAxes.Contains(number))
            {
                number++;
            }

            if (number >= MaxAxes)
            {
                break;
            }

            axisNumbers[field.Usage] = (number, true);
            takenAxes.Add(number);
        }

        List<KeyValuePair<uint, int>> buttons = [.. buttonNumbers.OrderBy(pair => pair.Value)];
        List<KeyValuePair<uint, (int Number, bool Free)>> axes = [.. axisNumbers.OrderBy(pair => pair.Value.Number)];
        Field? hat = hats.Count > 0 ? hats[0] : null;
        if (buttons.Count == 0 && axes.Count == 0 && hat is null)
        {
            return null;
        }

        ButtonInfo[] declaredButtons =
        [
            .. buttons.Select(pair =>
            {
                Field field = buttonFields.First(field => field.Usage == pair.Key);
                return new ButtonInfo { Id = $"button{pair.Value}", Raw = FieldName(field.Bit, field.Size) };
            }),
            .. hat is null ? [] : Dpad.Select(id => new ButtonInfo { Id = id, Raw = FieldName(hat.Bit, hat.Size) }),
        ];
        AxisInfo[] declaredAxes =
        [
            .. axes.Select(pair =>
            {
                Field field = axisFields.First(field => field.Usage == pair.Key);
                return new AxisInfo
                {
                    Id = $"axis{pair.Value.Number}",
                    Raw = FieldName(field.Bit, field.Size),
                    Min = field.Min,
                    Max = field.Max,
                    Center = Middle(field.Min, field.Max),
                    Inverted = false,
                };
            }),
        ];
        Dictionary<uint, int> buttonIndex = buttons.Select((pair, i) => (pair.Key, i)).ToDictionary(entry => entry.Key, entry => entry.i);
        Dictionary<uint, int> axisIndex = axes.Select((pair, i) => (pair.Key, i)).ToDictionary(entry => entry.Key, entry => entry.i);
        return new Found(
            declaredButtons,
            declaredAxes,
            hat is not null,
            [.. buttonFields.Where(field => buttonIndex.ContainsKey(field.Usage)).Select(field => (field, buttonIndex[field.Usage]))],
            [.. axisFields.Where(field => axisIndex.ContainsKey(field.Usage)).Select(field => (field, axisIndex[field.Usage]))],
            hat is null ? [] : [.. hats.Where(field => field.Usage == hat.Usage)]);
    }

    /// <summary>The format of one report id, which declares the pad's every control and reads only
    /// those its report carries, leaving the rest as they were; the hat's directions go into the
    /// buttons from <paramref name="hatAt"/>.</summary>
    private static ReportFormat FormatOf(byte report, Found found, int hatAt)
    {
        (Field Field, int Index)[] buttons = [.. found.ButtonFields.Where(field => field.Field.Report == report)];
        (Field Field, int Index)[] axes = [.. found.AxisFields.Where(field => field.Field.Report == report)];
        Field? hat = found.HatFields.FirstOrDefault(field => field.Report == report);
        long positions = hat is null ? 0 : hat.Max - hat.Min + 1;
        byte[] directions = HatDirections(positions <= MaxHatPositions ? (int)positions : 0);
        int bits = buttons.Select(field => field.Field)
            .Concat(axes.Select(field => field.Field))
            .Concat(hat is null ? [] : [hat])
            .Max(field => field.Bit + field.Size);
        return new ReportFormat(
            report,
            (bits + 7) / 8,
            Bus.Unknown,
            found.Buttons,
            found.Axes,
            (data, held, values) =>
            {
                foreach ((Field field, int index) in buttons)
                {
                    held[index] = ReadBits(data, field.Bit, 1) == 1;
                }

                foreach ((Field field, int index) in axes)
                {
                    values[index] = ReadBits(data, field.Bit, field.Size, field.Signed);
                }

                if (hat is not null)
                {
                    long position = ReadBits(data, hat.Bit, hat.Size, hat.Signed) - hat.Min;
                    int pressed = position >= 0 && position < directions.Length ? directions[(int)position] : 0;
                    for (int i = 0; i < Dpad.Length; i++)
                    {
                        held[hatAt + i] = ((pressed >> i) & 1) == 1;
                    }
                }

                return true;
            });
    }

    /// <summary>The four d-pad directions a hat's position gives, as bits up, right, down and
    /// left, by its place in the hat's range, clockwise from up: 8 positions take 45° each and 4
    /// take 90°, and a value outside the range, as a hat sends while nothing is held, gives
    /// none.</summary>
    private static byte[] HatDirections(int positions)
    {
        var directions = new byte[positions];
        for (int p = 0; p < positions; p++)
        {
            double angle = p * 360.0 / positions;
            if (angle is <= 67.5 or >= 292.5)
            {
                directions[p] |= 1;
            }

            if (angle is >= 22.5 and <= 157.5)
            {
                directions[p] |= 2;
            }

            if (angle is >= 112.5 and <= 247.5)
            {
                directions[p] |= 4;
            }

            if (angle is >= 202.5 and <= 337.5)
            {
                directions[p] |= 8;
            }
        }

        return directions;
    }
}
