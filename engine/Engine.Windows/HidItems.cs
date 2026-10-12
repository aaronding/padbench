using System.Buffers.Binary;
using Engine.Core;

namespace Engine.Windows;

/// <summary>
/// A top-level collection's input items, rebuilt from what Windows gives of its report descriptor,
/// in the form WebHID gives them (see <see cref="HidItem"/>): each report's items in order, padding
/// included, as Chromium rebuilds them on Windows, so a pad's items read alike from the engine and
/// from Chrome there, for the generic decoder, the raw report view and the guided capture
/// (docs/plan.md, Engine messages).
///
/// Windows' documented calls, HidP_GetButtonCaps and HidP_GetValueCaps, give each item's usages,
/// sizes, logical range and flags, a cap for each usage a list declares, but not where it sits, and
/// in no order of the descriptor's: they give a usage list's values last first. So each is found by
/// setting it in a blank report, with HidP_SetUsages or HidP_SetUsageValue in its own link
/// collection, and seeing which bits change; the gaps between items, and after the last up to the
/// report's length, are padding. Chromium reads the same from Windows' private copy of the
/// descriptor instead, whose layout Windows may change.
///
/// Windows gives no logical range for a button, which is given 0 to 0, as Chromium gives a variable
/// one; nor how many fields an array has, which is how many usages it takes at once, nor how wide
/// each is, so an array runs to the item after it, its fields sharing that evenly where they can.
/// </summary>
public static class HidItems
{
    /// <summary>The most usages tried at once on an array, to count its fields.</summary>
    private const int MaxArrayFields = 64;

    /// <summary>
    /// An input item found in its report: where it starts, in bits after the report id, and the
    /// item; <paramref name="Open"/> for an array, whose fields' width Windows does not give, so
    /// that it runs to the next item found, or the report's end.
    /// </summary>
    public readonly record struct Found(int Bit, HidItem Item, bool Open = false);

    /// <summary>
    /// The items found, report by report, in the order they sit, as Chromium orders them: one
    /// found where another starts adds its usage to the other's, as the aliases a usage list makes
    /// do, where both have single usages; every gap before an item, and after the last up to
    /// <paramref name="reportBytes"/>, is a constant item of its width; and an item found inside
    /// the one before is left out, its bits read as that one's.
    /// </summary>
    public static HidItem[] Rebuild(IEnumerable<Found> found, int reportBytes)
    {
        ArgumentNullException.ThrowIfNull(found);
        var items = new List<HidItem>();
        IEnumerable<IGrouping<byte, Found>> reports = found
            .OrderBy(item => item.Item.ReportId)
            .ThenBy(item => item.Bit)
            .GroupBy(item => item.Item.ReportId);
        foreach (IGrouping<byte, Found> report in reports)
        {
            Found[] placed = [.. report];
            int next = 0;
            int? at = null;
            for (int i = 0; i < placed.Length; i++)
            {
                (int bit, HidItem item, bool open) = placed[i];
                if (bit == at)
                {
                    if (items[^1].Usages is { } usages && item.Usages is [uint usage])
                    {
                        items[^1] = items[^1] with { Usages = [.. usages, usage] };
                    }

                    continue;
                }

                if (bit < next)
                {
                    continue;
                }

                if (open)
                {
                    int end = placed.Skip(i + 1).Select(other => other.Bit).FirstOrDefault(other => other > bit, reportBytes * 8);
                    int span = end - bit;
                    item = span % item.ReportCount == 0
                        ? item with { ReportSize = span / item.ReportCount }
                        : item with { ReportSize = span, ReportCount = 1 };
                }

                if (bit > next)
                {
                    items.Add(Padding(report.Key, bit - next));
                }

                items.Add(item);
                at = bit;
                next = bit + (item.ReportSize * item.ReportCount);
            }

            if (next < reportBytes * 8)
            {
                items.Add(Padding(report.Key, (reportBytes * 8) - next));
            }
        }

        return [.. items];
    }

    /// <summary>The input items of a top-level collection, from its preparsed descriptor: every
    /// cap Windows gives, found in its report (see above).</summary>
    internal static HidItem[] Read(nint preparsed, HidNative.Caps caps)
    {
        int length = caps.InputReportByteLength;
        if (length < 2)
        {
            return [];
        }

        var found = new List<Found>();
        foreach (bool value in (bool[])[false, true])
        {
            ushort count = value ? caps.NumberInputValueCaps : caps.NumberInputButtonCaps;
            byte[] entries = HidNative.CapsEntries(HidNative.HidpInput, count, preparsed, buttons: !value);
            for (int offset = 0; offset < entries.Length; offset += HidNative.CapsEntrySize)
            {
                Cap cap = Cap.Read(entries.AsSpan(offset, HidNative.CapsEntrySize), value);
                if (Find(preparsed, length, cap) is { } item)
                {
                    found.Add(item);
                }
            }
        }

        return Rebuild(found, length - 1);
    }

    /// <summary>A constant item of <paramref name="bits"/>, as Chromium gives padding.</summary>
    private static HidItem Padding(byte report, int bits) => new()
    {
        ReportId = report,
        ReportSize = bits,
        ReportCount = 1,
        LogicalMinimum = 0,
        LogicalMaximum = 0,
        IsConstant = true,
        IsArray = true,
        IsAbsolute = true,
        HasNull = false,
    };

    /// <summary>Where a cap's item sits, and the item, or null where setting it shows nothing that
    /// can be its fields, which then read as padding.</summary>
    private static Found? Find(nint preparsed, int length, Cap cap)
    {
        if (cap.UsageMax < cap.UsageMin)
        {
            return null;
        }

        bool array = (cap.BitField & 0x02) == 0;
        (int Bit, int Size, int Count)? place = cap.Value ? FindValues(preparsed, length, cap)
            : array ? FindArray(preparsed, length, cap)
            : FindButtons(preparsed, length, cap);
        if (place is not { } found)
        {
            return null;
        }

        uint Extended(ushort usage) => ((uint)cap.Page << 16) | usage;
        bool single = cap.UsageMin == cap.UsageMax;
        HidItem item = new()
        {
            ReportId = cap.ReportId,
            ReportSize = found.Size,
            ReportCount = found.Count,
            Usages = single ? [Extended(cap.UsageMin)] : null,
            UsageMinimum = single ? null : Extended(cap.UsageMin),
            UsageMaximum = single ? null : Extended(cap.UsageMax),
            LogicalMinimum = cap.LogicalMin,
            LogicalMaximum = cap.LogicalMax,
            IsConstant = (cap.BitField & 0x01) != 0,
            IsArray = array,
            IsAbsolute = (cap.BitField & 0x04) == 0,
            HasNull = (cap.BitField & 0x40) != 0,
        };
        return new Found(found.Bit, item, Open: array);
    }

    /// <summary>A value's fields, one for each usage of a range, or its report count of a single
    /// usage: each set to nothing and to every bit, the bits that differ being its fields, which
    /// must follow one another.</summary>
    private static (int, int, int)? FindValues(nint preparsed, int length, Cap cap)
    {
        if (cap.BitSize is < 1 or > 32 || cap.ReportCount < 1)
        {
            return null;
        }

        var bits = new SortedSet<int>();
        for (int usage = cap.UsageMin; usage <= cap.UsageMax; usage++)
        {
            byte[] low = Blank(length, cap.ReportId);
            byte[] high = Blank(length, cap.ReportId);
            if (!SetValue(preparsed, cap, (ushort)usage, every: false, low) || !SetValue(preparsed, cap, (ushort)usage, every: true, high))
            {
                return null;
            }

            bits.UnionWith(Changed(low, high));
        }

        int fields = Several(cap) ? cap.ReportCount : cap.UsageMax - cap.UsageMin + 1;
        return bits.Count == fields * cap.BitSize && bits.Max - bits.Min + 1 == bits.Count
            ? (bits.Min, cap.BitSize, fields)
            : null;
    }

    /// <summary>Buttons, a bit each: each usage of a range set alone, the bits it sets following
    /// one another; a single usage sets the first of its report count of fields.</summary>
    private static (int, int, int)? FindButtons(nint preparsed, int length, Cap cap)
    {
        byte[] blank = Blank(length, cap.ReportId);
        var bits = new SortedSet<int>();
        for (int usage = cap.UsageMin; usage <= cap.UsageMax; usage++)
        {
            byte[] report = Blank(length, cap.ReportId);
            if (!SetButtons(preparsed, cap, [(ushort)usage], report))
            {
                return null;
            }

            bits.UnionWith(Changed(blank, report));
        }

        int usages = cap.UsageMax - cap.UsageMin + 1;
        if (bits.Count != usages || bits.Max - bits.Min + 1 != usages)
        {
            return null;
        }

        return (bits.Min, 1, usages == 1 ? Math.Max(1, cap.ReportCount) : usages);
    }

    /// <summary>
    /// An array: where its first field starts, the lowest bit its two highest usages set, one of
    /// whose indices is odd; and how many fields it has, as many of its usages as it takes at once,
    /// from the highest down, each going into a field of its own. Its fields' width is left to
    /// <see cref="Rebuild"/>.
    /// </summary>
    private static (int, int, int)? FindArray(nint preparsed, int length, Cap cap)
    {
        ushort[] usages = [.. Enumerable.Range(0, Math.Min(cap.UsageMax - cap.UsageMin + 1, MaxArrayFields)).Select(i => (ushort)(cap.UsageMax - i))];
        byte[] blank = Blank(length, cap.ReportId);
        int start = int.MaxValue;
        foreach (ushort usage in usages.Take(2))
        {
            byte[] report = Blank(length, cap.ReportId);
            if (SetButtons(preparsed, cap, [usage], report) && Changed(blank, report) is { Count: > 0 } bits)
            {
                start = Math.Min(start, bits.Min);
            }
        }

        int fields = 0;
        byte[] before = blank;
        for (int k = 1; k <= usages.Length && start != int.MaxValue; k++)
        {
            byte[] report = Blank(length, cap.ReportId);
            if (!SetButtons(preparsed, cap, usages[..k], report) || report.AsSpan().SequenceEqual(before))
            {
                break;
            }

            fields = k;
            before = report;
        }

        return fields == 0 ? null : (start, 0, fields);
    }

    /// <summary>Whether a value has a single usage given to several fields, which are set all at
    /// once.</summary>
    private static bool Several(Cap cap) => cap.UsageMin == cap.UsageMax && cap.ReportCount > 1;

    /// <summary>Sets a value's fields in a report, to nothing or to <paramref name="every"/> bit;
    /// false where Windows refuses.</summary>
    private static unsafe bool SetValue(nint preparsed, Cap cap, ushort usage, bool every, byte[] report)
    {
        fixed (byte* bytes = report)
        {
            if (Several(cap))
            {
                byte[] values = new byte[((cap.BitSize * cap.ReportCount) + 7) / 8];
                if (every)
                {
                    Array.Fill(values, (byte)0xff);
                }

                fixed (byte* packed = values)
                {
                    return HidNative.HidP_SetUsageValueArray(HidNative.HidpInput, cap.Page, cap.LinkCollection, usage, packed, (ushort)values.Length, preparsed, bytes, (uint)report.Length) == HidNative.HidpStatusSuccess;
                }
            }

            uint value = !every ? 0 : cap.BitSize == 32 ? uint.MaxValue : (1u << cap.BitSize) - 1;
            return HidNative.HidP_SetUsageValue(HidNative.HidpInput, cap.Page, cap.LinkCollection, usage, value, preparsed, bytes, (uint)report.Length) == HidNative.HidpStatusSuccess;
        }
    }

    /// <summary>Sets buttons in a report by their usages, or an array's fields to them; false
    /// where Windows refuses, as when an array has no field left.</summary>
    private static unsafe bool SetButtons(nint preparsed, Cap cap, ushort[] usages, byte[] report)
    {
        uint taken = (uint)usages.Length;
        fixed (ushort* list = usages)
        fixed (byte* bytes = report)
        {
            return HidNative.HidP_SetUsages(HidNative.HidpInput, cap.Page, cap.LinkCollection, list, ref taken, preparsed, bytes, (uint)report.Length) == HidNative.HidpStatusSuccess;
        }
    }

    /// <summary>A report of the device's longest length, its id first and nothing set.</summary>
    private static byte[] Blank(int length, byte report)
    {
        byte[] bytes = new byte[length];
        bytes[0] = report;
        return bytes;
    }

    /// <summary>The bits that differ between two reports, counted from the first bit after the
    /// report id.</summary>
    private static SortedSet<int> Changed(byte[] a, byte[] b)
    {
        var bits = new SortedSet<int>();
        for (int bit = 8; bit < a.Length * 8; bit++)
        {
            if ((((a[bit >> 3] ^ b[bit >> 3]) >> (bit & 7)) & 1) != 0)
            {
                bits.Add(bit - 8);
            }
        }

        return bits;
    }

    /// <summary>
    /// What a button cap or a value cap gives, from its bytes (HIDP_BUTTON_CAPS and HIDP_VALUE_CAPS
    /// in hidpi.h): its page, report and main item's flags, its link collection, its usages, a
    /// range's or one, which <paramref name="UsageMax"/> repeats; its report count, which a single
    /// usage given to several fields has, and which Windows gives a button range as 1; and a
    /// value's bits and logical range, which a button has none of.
    /// </summary>
    private readonly record struct Cap(
        bool Value,
        ushort Page,
        byte ReportId,
        ushort BitField,
        ushort LinkCollection,
        ushort UsageMin,
        ushort UsageMax,
        int ReportCount,
        int BitSize,
        int LogicalMin,
        int LogicalMax)
    {
        public static Cap Read(ReadOnlySpan<byte> entry, bool value)
        {
            ushort usage = BinaryPrimitives.ReadUInt16LittleEndian(entry[56..]);
            ushort last = entry[12] != 0 ? BinaryPrimitives.ReadUInt16LittleEndian(entry[58..]) : usage;
            return value
                ? new Cap(
                    true,
                    BinaryPrimitives.ReadUInt16LittleEndian(entry),
                    entry[HidNative.CapsReportIdOffset],
                    BinaryPrimitives.ReadUInt16LittleEndian(entry[4..]),
                    BinaryPrimitives.ReadUInt16LittleEndian(entry[6..]),
                    usage,
                    last,
                    BinaryPrimitives.ReadUInt16LittleEndian(entry[20..]),
                    BinaryPrimitives.ReadUInt16LittleEndian(entry[18..]),
                    BinaryPrimitives.ReadInt32LittleEndian(entry[40..]),
                    BinaryPrimitives.ReadInt32LittleEndian(entry[44..]))
                : new Cap(
                    false,
                    BinaryPrimitives.ReadUInt16LittleEndian(entry),
                    entry[HidNative.CapsReportIdOffset],
                    BinaryPrimitives.ReadUInt16LittleEndian(entry[4..]),
                    BinaryPrimitives.ReadUInt16LittleEndian(entry[6..]),
                    usage,
                    last,
                    BinaryPrimitives.ReadUInt16LittleEndian(entry[16..]),
                    1,
                    0,
                    0);
        }
    }
}
