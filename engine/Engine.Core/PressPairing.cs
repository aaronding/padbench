namespace Engine.Core;

/// <summary>
/// Pairs pads seen two ways at once by a press seen through both, as the page links a pad's two
/// readings (see docs/plan.md, WebHID: opt-in, pad by pad): the engine reads an Xbox One or Series
/// pad through XInput, and writes its trigger motors through the HID interface Windows gives it,
/// whose ids are the same for every such pad, so beside another, which interface is which slot's
/// is known only once a button goes down on one of each within <see cref="WindowUs"/> of each
/// other, and on no other slot or interface within it. Where one slot and one interface are left
/// unpaired, they are each other's. Platform-free, so its rules are tested; the backend tells it
/// what it sees, on the session's thread.
/// </summary>
public sealed class PressPairing<TSlot, TInterface>
    where TSlot : notnull
    where TInterface : notnull
{
    /// <summary>How far apart a press may be seen the two ways, in microseconds.</summary>
    public const long WindowUs = 30_000;

    private readonly HashSet<TSlot> _slots = [];
    private readonly HashSet<TInterface> _interfaces = [];
    private readonly Dictionary<TSlot, TInterface> _pairs = [];
    private readonly List<(TSlot Slot, long T)> _slotPresses = [];
    private readonly List<(TInterface Interface, long T)> _interfacePresses = [];

    /// <summary>The interface paired with a slot, where it has one.</summary>
    public bool TryGet(TSlot slot, out TInterface paired) => _pairs.TryGetValue(slot, out paired!);

    /// <summary>Whether a slot is unpaired, so there is something to settle: every pairing's slot
    /// is one of the slots.</summary>
    public bool Waiting => _slots.Count > _pairs.Count;

    /// <summary>A slot with a pad that has trigger motors, unpaired until a pairing finds its
    /// interface.</summary>
    public void AddSlot(TSlot slot) => _slots.Add(slot);

    /// <summary>A slot's pad is gone, and so is its pairing, its interface left to pair again.</summary>
    public void RemoveSlot(TSlot slot)
    {
        _slots.Remove(slot);
        _pairs.Remove(slot);
        _slotPresses.RemoveAll(press => EqualityComparer<TSlot>.Default.Equals(press.Slot, slot));
    }

    public void AddInterface(TInterface found) => _interfaces.Add(found);

    /// <summary>An interface is gone, and so is its pairing.</summary>
    public void RemoveInterface(TInterface gone)
    {
        _interfaces.Remove(gone);
        foreach ((TSlot slot, TInterface paired) in _pairs.ToArray())
        {
            if (EqualityComparer<TInterface>.Default.Equals(paired, gone))
            {
                _pairs.Remove(slot);
            }
        }

        _interfacePresses.RemoveAll(press => EqualityComparer<TInterface>.Default.Equals(press.Interface, gone));
    }

    /// <summary>A button went down on a slot's pad at <paramref name="t"/>.</summary>
    public void SlotPressed(TSlot slot, long t)
    {
        if (_slots.Contains(slot) && !_pairs.ContainsKey(slot))
        {
            _slotPresses.Add((slot, t));
        }
    }

    /// <summary>A button went down on an interface's pad at <paramref name="t"/>.</summary>
    public void InterfacePressed(TInterface found, long t)
    {
        if (_interfaces.Contains(found) && !_pairs.ContainsValue(found))
        {
            _interfacePresses.Add((found, t));
        }
    }

    /// <summary>
    /// Settles what can be settled by <paramref name="now"/>: a press seen on one slot and one
    /// interface within the window pairs them, where no other unpaired slot was pressed near
    /// either press, once nothing more can come near them; and a slot and an interface left alone
    /// unpaired are each other's, with no press needed. Returns the slots paired just now.
    /// </summary>
    public IReadOnlyList<TSlot> Settle(long now)
    {
        if (!Waiting)
        {
            return [];
        }

        var paired = new List<TSlot>();
        _slotPresses.RemoveAll(press => now - press.T > 8 * WindowUs);
        _interfacePresses.RemoveAll(press => now - press.T > 8 * WindowUs);
        foreach ((TSlot slot, long t) in _slotPresses.ToArray())
        {
            // Settled once no press can still come within the window of one near it.
            if (now - t < 2 * WindowUs || _pairs.ContainsKey(slot))
            {
                continue;
            }

            List<(TInterface Interface, long T)> near = [.. _interfacePresses.Where(press => Near(press.T, t))];
            TInterface[] found = [.. near.Select(press => press.Interface).Distinct()];
            bool alone = !_slotPresses.Any(other =>
                !EqualityComparer<TSlot>.Default.Equals(other.Slot, slot)
                && (Near(other.T, t) || near.Any(press => Near(press.T, other.T))));
            if (found.Length == 1 && alone)
            {
                Pair(slot, found[0], paired);
            }
        }

        TSlot[] slots = [.. _slots.Where(slot => !_pairs.ContainsKey(slot))];
        TInterface[] interfaces = [.. _interfaces.Where(found => !_pairs.ContainsValue(found))];
        if (slots.Length == 1 && interfaces.Length == 1)
        {
            Pair(slots[0], interfaces[0], paired);
        }

        return paired;
    }

    private static bool Near(long a, long b) => Math.Abs(a - b) <= WindowUs;

    private void Pair(TSlot slot, TInterface found, List<TSlot> paired)
    {
        _pairs[slot] = found;
        _slotPresses.RemoveAll(press => EqualityComparer<TSlot>.Default.Equals(press.Slot, slot));
        _interfacePresses.RemoveAll(press => EqualityComparer<TInterface>.Default.Equals(press.Interface, found));
        paired.Add(slot);
    }
}
