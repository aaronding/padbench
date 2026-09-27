namespace Engine.Core;

/// <summary>
/// Axis values as the contract reads them: <c>normalizeAxis</c> and the triggers' pressed and
/// released points, from web/src/lib/input/contract.ts, so the engine and the page agree on where
/// a stick is and when a trigger is pressed.
/// </summary>
public static class AxisMath
{
    /// <summary>A trigger counts as pressed from this fraction of its travel.</summary>
    public const double TriggerPress = 0.18;

    /// <summary>A pressed trigger counts as released again below this fraction.</summary>
    public const double TriggerRelease = 0.08;

    /// <summary>A raw value as SDL would give it: -1 to 1, or 0 to 1 for an axis that rests at its
    /// minimum, such as a trigger.</summary>
    public static double Normalize(AxisInfo axis, long raw)
    {
        ArgumentNullException.ThrowIfNull(axis);
        double v = axis.Inverted ? axis.Min + axis.Max - raw : raw;
        double c = axis.Inverted ? axis.Min + axis.Max - axis.Center : axis.Center;
        if (c == axis.Min)
        {
            return (v - axis.Min) / (axis.Max - axis.Min);
        }

        return v >= c ? (v - c) / (axis.Max - c) : (v - c) / (c - axis.Min);
    }

    /// <summary>Whether a trigger is pressed at <paramref name="travel"/>, given whether it was
    /// pressed before.</summary>
    public static bool TriggerPressed(bool was, double travel) =>
        travel >= (was ? TriggerRelease : TriggerPress);

    /// <summary>Whether an axis is a trigger.</summary>
    public static bool IsTrigger(AxisInfo axis)
    {
        ArgumentNullException.ThrowIfNull(axis);
        return axis.Id is "left_trigger" or "right_trigger";
    }
}

/// <summary>
/// Thins a device's axis rows on their way out, so a pad reporting at up to 8 kHz crosses the pipe
/// within its budget (docs/plan.md, Engine messages). Time is cut into windows of
/// <see cref="WindowUs"/>, and each window keeps, from its rows: for each stick, the row where it is
/// furthest from centre and the one where it is closest; for each trigger, and each other axis, its
/// highest and lowest; its last row; and every row where a trigger crosses its pressed or released
/// point, so no trigger press is thinned away. They go out as whole rows, in time order, each once.
/// Where rows tie, the later is kept, so a pad that does not move sends one row a window.
///
/// A stick is an x and a y axis with the same prefix, such as <c>leftx</c> and <c>lefty</c>, and
/// is measured by its distance from centre; an axis alone is measured by its own value. Whether
/// each trigger is pressed carries from one call to the next, since a crossing depends on every
/// value before it.
/// </summary>
public sealed class Thinning
{
    /// <summary>The width of a window, in microseconds.</summary>
    public const long WindowUs = 4000;

    private readonly AxisInfo[] _axes;

    /// <summary>The stick and single-axis groups, by index into the device's axes and its
    /// rows' values.</summary>
    private readonly int[][] _groups;

    private readonly int[] _triggers;
    private readonly bool[] _pressed;

    public Thinning(AxisInfo[] axes, ReadOnlySpan<long> values)
    {
        ArgumentNullException.ThrowIfNull(axes);
        _axes = axes;
        var groups = new List<int[]>();
        var paired = new HashSet<int>();
        for (int x = 0; x < axes.Length; x++)
        {
            if (!axes[x].Id.EndsWith('x'))
            {
                continue;
            }

            string y = axes[x].Id[..^1] + "y";
            int yIndex = Array.FindIndex(axes, axis => axis.Id == y);
            if (yIndex >= 0)
            {
                groups.Add([x, yIndex]);
                paired.Add(x);
                paired.Add(yIndex);
            }
        }

        for (int i = 0; i < axes.Length; i++)
        {
            if (!paired.Contains(i))
            {
                groups.Add([i]);
            }
        }

        _groups = [.. groups];
        _triggers = [.. Enumerable.Range(0, axes.Length).Where(i => AxisMath.IsTrigger(axes[i]))];
        _pressed = new bool[_triggers.Length];
        Reset(values);
    }

    /// <summary>Takes the triggers' pressed state from an authoritative state, such as an attach's
    /// snapshot, after which only later rows are thinned.</summary>
    public void Reset(ReadOnlySpan<long> values)
    {
        for (int i = 0; i < _triggers.Length; i++)
        {
            int axis = _triggers[i];
            _pressed[i] = values.Length > axis
                && AxisMath.TriggerPressed(false, AxisMath.Normalize(_axes[axis], values[axis]));
        }
    }

    /// <summary>
    /// The rows to send from <paramref name="rows"/>, which are in time order, each
    /// <c>[t, ...values]</c>. Every row goes through the triggers' pressed state, which the next
    /// call carries on from, whether or not the rows are thinned.
    /// </summary>
    public List<long[]> Thin(IReadOnlyList<long[]> rows)
    {
        ArgumentNullException.ThrowIfNull(rows);
        var keep = new bool[rows.Count];
        for (int i = 0; i < rows.Count; i++)
        {
            if (Crosses(rows[i]))
            {
                keep[i] = true;
            }
        }

        int start = 0;
        while (start < rows.Count)
        {
            long window = Window(rows[start][0]);
            int end = start;
            while (end < rows.Count && Window(rows[end][0]) == window)
            {
                end++;
            }

            KeepExtremes(rows, start, end, keep);
            keep[end - 1] = true;
            start = end;
        }

        var kept = new List<long[]>();
        for (int i = 0; i < rows.Count; i++)
        {
            if (keep[i])
            {
                kept.Add(rows[i]);
            }
        }

        return kept;
    }

    /// <summary>The window a time falls in.</summary>
    internal static long Window(long t) => t >= 0 ? t / WindowUs : ((t + 1) / WindowUs) - 1;

    /// <summary>Marks, for each group, its furthest and closest rows between
    /// <paramref name="start"/> and <paramref name="end"/>, the later of any tie.</summary>
    private void KeepExtremes(IReadOnlyList<long[]> rows, int start, int end, bool[] keep)
    {
        foreach (int[] group in _groups)
        {
            int furthest = start;
            int closest = start;
            double most = double.NegativeInfinity;
            double least = double.PositiveInfinity;
            for (int i = start; i < end; i++)
            {
                double measure = Measure(group, rows[i]);
                if (measure >= most)
                {
                    most = measure;
                    furthest = i;
                }

                if (measure <= least)
                {
                    least = measure;
                    closest = i;
                }
            }

            keep[furthest] = true;
            keep[closest] = true;
        }
    }

    /// <summary>A group's measure in a row: a stick's squared distance from centre; one axis's own
    /// value, signed, so its highest and lowest are its extremes, as a trigger's are.</summary>
    private double Measure(int[] group, long[] row)
    {
        if (group.Length == 1)
        {
            return AxisMath.Normalize(_axes[group[0]], row[group[0] + 1]);
        }

        double x = AxisMath.Normalize(_axes[group[0]], row[group[0] + 1]);
        double y = AxisMath.Normalize(_axes[group[1]], row[group[1] + 1]);
        return (x * x) + (y * y);
    }

    /// <summary>Moves the triggers' pressed state on by one row, and says whether any
    /// flipped.</summary>
    private bool Crosses(long[] row)
    {
        bool crossed = false;
        for (int i = 0; i < _triggers.Length; i++)
        {
            int axis = _triggers[i];
            bool pressed = AxisMath.TriggerPressed(_pressed[i], AxisMath.Normalize(_axes[axis], row[axis + 1]));
            if (pressed != _pressed[i])
            {
                _pressed[i] = pressed;
                crossed = true;
            }
        }

        return crossed;
    }
}

/// <summary>
/// Thins a device's motion rows on their way out: each window of <see cref="Thinning.WindowUs"/>
/// keeps its last row. A DualSense reports every 4 ms over USB, so none of its rows go; a pad
/// whose motion runs at 1 kHz sends one in four (docs/plan.md, Engine messages).
/// </summary>
public static class MotionThinning
{
    /// <summary>The rows to send from <paramref name="rows"/>, which are in time order.</summary>
    public static List<long[]> Thin(IReadOnlyList<long[]> rows)
    {
        ArgumentNullException.ThrowIfNull(rows);
        var kept = new List<long[]>();
        for (int i = 0; i < rows.Count; i++)
        {
            if (i == rows.Count - 1 || Thinning.Window(rows[i + 1][0]) != Thinning.Window(rows[i][0]))
            {
                kept.Add(rows[i]);
            }
        }

        return kept;
    }
}

/// <summary>
/// Thins a device's touch rows on their way out: each window of <see cref="Thinning.WindowUs"/>
/// keeps its last row, and every row where a contact's id changes, as a finger lands, lifts or
/// is replaced by another, so no tap is thinned away. Which finger is on each contact carries
/// from one call to the next, since a change depends on the row before.
/// </summary>
public sealed class TouchThinning
{
    private long[] _ids = [];

    public TouchThinning(ReadOnlySpan<long> values) => Reset(values);

    /// <summary>Takes the contacts from an authoritative state, a touch row's values without
    /// its time, such as an attach's snapshot.</summary>
    public void Reset(ReadOnlySpan<long> values)
    {
        _ids = new long[values.Length / 3];
        for (int i = 0; i < _ids.Length; i++)
        {
            _ids[i] = values[3 * i];
        }
    }

    /// <summary>The rows to send from <paramref name="rows"/>, which are in time order, each
    /// <c>[t, id, x, y, ...]</c>. Every row moves the contacts on, whether or not the rows are
    /// thinned.</summary>
    public List<long[]> Thin(IReadOnlyList<long[]> rows)
    {
        ArgumentNullException.ThrowIfNull(rows);
        var kept = new List<long[]>();
        for (int i = 0; i < rows.Count; i++)
        {
            bool changed = false;
            for (int contact = 0; contact < _ids.Length; contact++)
            {
                long id = rows[i][1 + (3 * contact)];
                if (id != _ids[contact])
                {
                    _ids[contact] = id;
                    changed = true;
                }
            }

            if (changed || i == rows.Count - 1 || Thinning.Window(rows[i + 1][0]) != Thinning.Window(rows[i][0]))
            {
                kept.Add(rows[i]);
            }
        }

        return kept;
    }
}
