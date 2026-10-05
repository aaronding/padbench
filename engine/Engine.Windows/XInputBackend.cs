using System.Diagnostics.CodeAnalysis;
using Engine.Core;

namespace Engine.Windows;

/// <summary>
/// Reads XInput pads: the poll loop ported from sf6-input-check's agent/PadSampler.cs, which the
/// session loop now drives once a millisecond, paced by <see cref="PollTimer"/> rather than the
/// original's Sleep(1). Each of XInput's four slots is read on every poll while it has a pad; an
/// empty slot only every two seconds, since Microsoft warns that polling an empty slot is
/// expensive.
///
/// A pad's input is whatever changed its packet number: one axis row with every raw value, and a
/// change for each button whose bit flipped. The packet number only moves when the state does,
/// so a still pad sends nothing. Each connection gets a new id, so a pad unplugged and plugged in
/// again is a new device.
///
/// A pad is rumbled through its slot, with XInputSetState from the same DLL it is read through,
/// on the session's thread: XInput's left motor is the strong, low-frequency one, and its right
/// the weak, high-frequency one.
///
/// An Xbox One or Series pad on a cable or the adapter has its four motors, the triggers' among
/// them, set through the HID interface Windows gives it instead (see <see cref="TriggerInterface"/>),
/// once the backend knows which slot's that is. Every such interface has the same ids, so the
/// backend pairs them (see <see cref="PressPairing{TSlot, TInterface}"/>): with no press where one
/// slot and one interface are left unpaired, and by a press seen through both where there are more.
/// Until then, and over Bluetooth, the pad's device line says its trigger motors cannot rumble, and
/// its grips go through XInputSetState; once paired, its caps change under the same id. The
/// interfaces are looked for as such a pad connects, and every two seconds while one is unpaired.
/// Should Windows refuse the report, the pad's grips go back to XInputSetState, and its trigger
/// motors to none. See docs/plan.md, The trigger motors.
/// </summary>
public sealed class XInputBackend : IInputBackend, IPadOutputs
{
    private const int SlotCount = 4;
    private const long EmptySlotRecheckUs = 2_000_000;

    /// <summary>How often the HID interfaces are looked for while an Xbox pad waits for its
    /// own, and how often what its presses pair is settled.</summary>
    private const long ScanIntervalUs = 2_000_000;
    private const long SettleIntervalUs = 16_000;

    /// <summary>The buttons the HID interface reports as buttons too, which a press pairs by: A,
    /// B, X and Y, the bumpers, View and Menu, and the sticks' clicks, but not the d-pad, a hat
    /// there, nor the guide button.</summary>
    private const ushort PairingBits = 0xF3F0;

    /// <summary>
    /// A packet number that jumps further than this is a reconnect, where the counter restarts
    /// somewhere unrelated, not reports. It sits well above anything real: a badly starved thread
    /// with an 8 kHz pad can legitimately fall several thousand behind.
    /// </summary>
    private const uint MaxPacketJump = 16384;

    /// <summary>While no pad is connected there is nothing to poll every millisecond: only the
    /// slow recheck of empty slots.</summary>
    private const int IdleIntervalMs = 16;

    private readonly IEngineClock _clock;
    private readonly Slot[] _slots;

    // The interfaces Xbox pads' motors are written through, found and open, which slot's each is,
    // and the interfaces looked at and passed over, so each scan does not open them again.
    private readonly Dictionary<string, TriggerInterface> _interfaces = new(StringComparer.OrdinalIgnoreCase);
    private readonly PressPairing<Slot, TriggerInterface> _pairing = new();
    private readonly HashSet<string> _passed = new(StringComparer.OrdinalIgnoreCase);
    private long _scanAt;
    private long _settleAt;

    // Reused on every poll, so reading a pad allocates nothing; the session copies what it keeps.
    private readonly ButtonChange[] _changes = new ButtonChange[XInputLayout.MaxButtons];
    private readonly int[] _held = new int[XInputLayout.MaxButtons];
    private readonly long[] _axes = new long[6];

    private Library _library;
    private unsafe delegate* unmanaged<uint, uint, uint, XInputNative.CapabilitiesEx*, uint> _capabilitiesEx;

    /// <summary>XInputGetStateEx, when xinput1_4.dll has it: then every pad is read through it, and
    /// declared with the guide button.</summary>
    private unsafe delegate* unmanaged<uint, XInputNative.State*, uint> _getStateEx;
    private PollTimer? _timer;

    public XInputBackend(IEngineClock clock)
    {
        _clock = clock;
        _slots = [.. Enumerable.Range(0, SlotCount).Select(index => new Slot(this, (uint)index))];
    }

    private enum Library
    {
        None,
        XInput14,
        XInput910,
    }

    public void WaitForPoll(WaitHandle wake)
    {
        ArgumentNullException.ThrowIfNull(wake);
        if (_timer is null || !AnyConnected())
        {
            _timer?.Restart();
            wake.WaitOne(IdleIntervalMs);
            return;
        }

        _timer.Wait(wake);
    }

    public void Start(IBackendSink sink, EventWaitHandle wake)
    {
        ArgumentNullException.ThrowIfNull(sink);
        _library = Probe();
        if (_library == Library.None)
        {
            sink.Log(
                LogLevel.Error,
                $"Neither {XInputNative.X14.Dll} nor {XInputNative.X910.Dll} could be loaded.",
                ReasonCode.XinputUnavailable,
                standing: true);
            return;
        }

        string dll = _library == Library.XInput14 ? XInputNative.X14.Dll : XInputNative.X910.Dll;
        sink.Log(LogLevel.Info, $"Reading XInput through {dll}.", standing: true);

        unsafe
        {
            _capabilitiesEx = _library == Library.XInput14 ? XInputNative.FindCapabilitiesEx() : null;
            _getStateEx = _library == Library.XInput14 ? XInputNative.FindGetStateEx() : null;
        }

        _timer = new PollTimer(_clock);
        if (_timer.IntervalUs != PollTimer.TimerIntervalUs)
        {
            sink.Log(
                LogLevel.Warn,
                $"No high-resolution timer, so pads are read every {_timer.IntervalUs / 1000} ms.",
                standing: true);
        }
    }

    public void Poll(IBackendSink sink)
    {
        ArgumentNullException.ThrowIfNull(sink);
        if (_library == Library.None)
        {
            return;
        }

        XInputNative.State state = default;
        for (uint index = 0; index < SlotCount; index++)
        {
            Slot slot = _slots[index];
            if (slot.Id == 0 && _clock.Now < slot.RecheckAt)
            {
                continue;
            }

            uint result = GetState(index, ref state);
            long t = _clock.Now;
            if (result != XInputNative.ErrorSuccess)
            {
                slot.RecheckAt = t + EmptySlotRecheckUs;
                if (slot.Id != 0)
                {
                    sink.RemoveDevice(slot.Id, t);
                    slot.Id = 0;
                    Disconnect(slot);
                }

                continue;
            }

            if (slot.Id == 0)
            {
                Connect(sink, index, slot, state, t);
            }
            else if (state.PacketNumber != slot.Packet)
            {
                Read(sink, slot, state, t);
            }
        }

        if (_interfaces.Count > 0 || _pairing.Waiting)
        {
            KeepInterfaces(sink);
        }
    }

    /// <summary>The slot the pad with this id is in.</summary>
    public IPadOutput? Find(long id) => Array.Find(_slots, slot => slot.Id == id);

    public void Dispose()
    {
        // The interfaces' writers first write the last report each was handed, such as the
        // motors' stop as the engine exits.
        foreach (TriggerInterface found in _interfaces.Values)
        {
            found.Dispose();
        }

        _interfaces.Clear();
        _timer?.Dispose();
        _timer = null;
    }

    private bool AnyConnected()
    {
        foreach (Slot slot in _slots)
        {
            if (slot.Id != 0)
            {
                return true;
            }
        }

        return false;
    }

    /// <summary>xinput1_4.dll ships with every supported Windows; xinput9_1_0.dll is the fallback
    /// the original kept for stripped-down installs.</summary>
    private static Library Probe()
    {
        XInputNative.State state = default;
        try
        {
            _ = XInputNative.X14.GetState(0, ref state);
            return Library.XInput14;
        }
        catch (DllNotFoundException)
        {
        }

        try
        {
            _ = XInputNative.X910.GetState(0, ref state);
            return Library.XInput910;
        }
        catch (DllNotFoundException)
        {
            return Library.None;
        }
    }

    /// <summary>Whether pads are read with the guide button, which decides how every one is
    /// declared.</summary>
    private unsafe bool ReadsGuide => _getStateEx != null;

    private unsafe uint GetState(uint index, ref XInputNative.State state)
    {
        if (_getStateEx != null)
        {
            fixed (XInputNative.State* pointer = &state)
            {
                return _getStateEx(index, pointer);
            }
        }

        return _library == Library.XInput14
            ? XInputNative.X14.GetState(index, ref state)
            : XInputNative.X910.GetState(index, ref state);
    }

    private void Connect(IBackendSink sink, uint index, Slot slot, XInputNative.State state, long t)
    {
        (ushort? vendor, ushort? product) = Identify(index);
        slot.Vendor = vendor;
        slot.Product = product;
        slot.Interface = null;
        slot.XInputRumbling = false;

        // A pad whose trigger motors the backend can reach is paired with its interface, at once
        // where it is the only one waiting.
        slot.Triggers = XboxTriggers.HasTriggerMotors(vendor, product) && !XboxTriggers.OverBluetooth(vendor, product);
        if (slot.Triggers)
        {
            _pairing.AddSlot(slot);
            Scan(sink);
            Pair(sink, t);
            if (slot.Interface is null)
            {
                sink.Log(
                    LogLevel.Info,
                    $"The Xbox pad in XInput slot {index + 1} has trigger motors, which rumble once the engine finds the HID interface Windows gives it: by itself where the pad is the only one waiting, or by a press of one of its buttons.");
            }
        }

        ReadOnlySpan<ushort> bits = XInputLayout.Bits(ReadsGuide);
        int held = 0;
        for (int button = 0; button < bits.Length; button++)
        {
            if ((state.Gamepad.Buttons & bits[button]) != 0)
            {
                _held[held++] = button;
            }
        }

        FillAxes(state.Gamepad);
        slot.Packet = state.PacketNumber;
        slot.Buttons = state.Gamepad.Buttons;
        slot.Id = sink.AddDevice(Describe(slot), t, _held.AsSpan(0, held), _axes);
    }

    /// <summary>A pad's slot is empty: its pairing goes, and its interface is left to pair
    /// again.</summary>
    private void Disconnect(Slot slot)
    {
        if (slot.Triggers)
        {
            _pairing.RemoveSlot(slot);
        }

        slot.Triggers = false;
        slot.Interface = null;
    }

    /// <summary>How the pad in <paramref name="slot"/> is declared, its trigger motors writable
    /// once its interface is found.</summary>
    private DeviceDescription Describe(Slot slot) => XInputLayout.Describe(
        slot.Vendor,
        slot.Product,
        ReadsGuide,
        _timer!.IntervalUs,
        slot.Interface is null ? WriteSupport.None : WriteSupport.Write);

    /// <summary>
    /// Keeps the interfaces up to date: hands the pairing the presses read through each, lets go
    /// of those gone or refused, looks for more every two seconds while a pad waits for its own,
    /// and settles what the presses pair.
    /// </summary>
    private void KeepInterfaces(IBackendSink sink)
    {
        long now = _clock.Now;
        List<TriggerInterface>? dropped = null;
        foreach (TriggerInterface found in _interfaces.Values)
        {
            while (found.Presses.TryDequeue(out long pressed))
            {
                _pairing.InterfacePressed(found, pressed);
            }

            if (found.Gone || found.Refused)
            {
                (dropped ??= []).Add(found);
            }
        }

        if (dropped is not null)
        {
            foreach (TriggerInterface found in dropped)
            {
                Drop(sink, found, now);
            }
        }

        if (_pairing.Waiting && now >= _scanAt)
        {
            Scan(sink);
        }

        if (_pairing.Waiting && now >= _settleAt)
        {
            _settleAt = now + SettleIntervalUs;
            Pair(sink, now);
        }
    }

    /// <summary>Looks among the HID interfaces of XInput's pads, which the HID reader passes over,
    /// for those Xbox pads' motors are written through, and lets go of those no longer
    /// listed.</summary>
    private void Scan(IBackendSink sink)
    {
        _scanAt = _clock.Now + ScanIntervalUs;
        var present = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach ((string path, _) in HidBackend.InterfacePaths())
        {
            if (!path.Contains("IG_", StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            present.Add(path);
            if (_interfaces.ContainsKey(path) || _passed.Contains(path))
            {
                continue;
            }

            TriggerInterface? found = TriggerInterface.Open(path, _clock, out bool declined);
            if (found is null)
            {
                _passed.Add(path);
                if (declined)
                {
                    sink.Log(LogLevel.Warn, "Windows gives an Xbox pad's HID interface no report the engine knows for its trigger motors, so they cannot rumble.");
                }

                continue;
            }

            _interfaces.Add(path, found);
            _pairing.AddInterface(found);
        }

        foreach (TriggerInterface found in _interfaces.Values.Where(found => !present.Contains(found.Path)).ToArray())
        {
            Drop(sink, found, _clock.Now);
        }

        // An interface that went away may come back under the same path, and is looked at afresh.
        _passed.IntersectWith(present);
    }

    /// <summary>Settles what can be settled, and declares the trigger motors of each pad paired
    /// now.</summary>
    private void Pair(IBackendSink sink, long t)
    {
        foreach (Slot slot in _pairing.Settle(t))
        {
            if (!_pairing.TryGet(slot, out TriggerInterface found))
            {
                continue;
            }

            slot.Interface = found;
            if (slot.Id != 0)
            {
                sink.ChangeCaps(slot.Id, t, Describe(slot).Caps);
            }

            sink.Log(LogLevel.Info, $"Rumbling the Xbox pad in XInput slot {slot.Index + 1} through its HID interface, its trigger motors with its grips.");
        }
    }

    /// <summary>Lets go of an interface gone, or refused, which is not opened again while it is
    /// there; the pad paired with it, while still in its slot, rumbles through XInput again, and
    /// its trigger motors no more.</summary>
    private void Drop(IBackendSink sink, TriggerInterface found, long t)
    {
        bool refused = !found.Gone && found.Refused;
        _interfaces.Remove(found.Path);
        _pairing.RemoveInterface(found);
        found.Dispose();
        foreach (Slot slot in _slots)
        {
            if (slot.Interface != found)
            {
                continue;
            }

            slot.Interface = null;
            if (slot.Id == 0)
            {
                continue;
            }

            if (refused)
            {
                _passed.Add(found.Path);
            }

            sink.ChangeCaps(slot.Id, t, Describe(slot).Caps);
            sink.Log(
                refused ? LogLevel.Warn : LogLevel.Info,
                refused
                    ? $"Windows refused the report that sets the motors of the Xbox pad in XInput slot {slot.Index + 1}, so its grips rumble through XInput, and its trigger motors not at all."
                    : $"The HID interface of the Xbox pad in XInput slot {slot.Index + 1} went, so its trigger motors cannot rumble until it is found again.");
        }
    }

    private void Read(IBackendSink sink, Slot slot, XInputNative.State state, long t)
    {
        // How many packets went by, not how many polls saw one: see RateCounter. Unsigned
        // subtraction wraps correctly.
        uint jumped = state.PacketNumber - slot.Packet;
        int reports = jumped is > 0 and < MaxPacketJump ? (int)jumped : 1;

        ushort flipped = (ushort)(state.Gamepad.Buttons ^ slot.Buttons);
        ReadOnlySpan<ushort> bits = XInputLayout.Bits(ReadsGuide);
        int changes = 0;
        for (int button = 0; button < bits.Length; button++)
        {
            ushort bit = bits[button];
            if ((flipped & bit) != 0)
            {
                _changes[changes++] = new ButtonChange(button, (state.Gamepad.Buttons & bit) != 0);
            }
        }

        // A press on a pad waiting for its interface may pair it.
        if (slot.Triggers && slot.Interface is null && (flipped & state.Gamepad.Buttons & PairingBits) != 0)
        {
            _pairing.SlotPressed(slot, t);
        }

        FillAxes(state.Gamepad);
        slot.Packet = state.PacketNumber;
        slot.Buttons = state.Gamepad.Buttons;
        sink.Input(slot.Id, t, _changes.AsSpan(0, changes), _axes, reports);
    }

    /// <summary>The raw values in XInputLayout's axis order.</summary>
    private void FillAxes(XInputNative.Gamepad gamepad)
    {
        _axes[0] = gamepad.ThumbLx;
        _axes[1] = gamepad.ThumbLy;
        _axes[2] = gamepad.ThumbRx;
        _axes[3] = gamepad.ThumbRy;
        _axes[4] = gamepad.LeftTrigger;
        _axes[5] = gamepad.RightTrigger;
    }

    /// <summary>The slot's USB ids through ordinal 108, when it is there and knows them: both, or
    /// neither.</summary>
    private unsafe (ushort? Vendor, ushort? Product) Identify(uint index)
    {
        if (_capabilitiesEx == null)
        {
            return (null, null);
        }

        XInputNative.CapabilitiesEx caps = default;
        return _capabilitiesEx(1, index, 0, &caps) == XInputNative.ErrorSuccess && caps.VendorId != 0
            ? (caps.VendorId, caps.ProductId)
            : (null, null);
    }

    private sealed class Slot(XInputBackend backend, uint index) : IPadOutput
    {
        /// <summary>The connected pad's id, or 0 when the slot is empty: ids start at 1.</summary>
        public long Id;
        public uint Packet;
        public ushort Buttons;
        public long RecheckAt;

        /// <summary>The pad's ids, as ordinal 108 gave them; whether it has trigger motors the
        /// backend can reach, an Xbox One or Series pad's not over Bluetooth; and the interface
        /// they are written through, once paired.</summary>
        public ushort? Vendor;
        public ushort? Product;
        public bool Triggers;
        public TriggerInterface? Interface;

        /// <summary>Whether XInputSetState last set the grips going, which the interface's report
        /// would fight, so it stops them before the first.</summary>
        public bool XInputRumbling;

        public uint Index => index;

        public bool TrySetMotors(ushort strong, ushort weak, [NotNullWhen(false)] out string? failure) =>
            TrySetRumble(strong, weak, 0, 0, out failure);

        /// <summary>Sets all four motors through the pad's interface, once paired; until then the
        /// grips alone, through XInputSetState.</summary>
        public bool TrySetRumble(ushort strong, ushort weak, ushort leftTrigger, ushort rightTrigger, [NotNullWhen(false)] out string? failure)
        {
            if (Interface is { } paired)
            {
                if (XInputRumbling && SetState(0, 0) == XInputNative.ErrorSuccess)
                {
                    XInputRumbling = false;
                }

                return paired.TrySend(strong, weak, leftTrigger, rightTrigger, out failure);
            }

            if (leftTrigger != 0 || rightTrigger != 0)
            {
                failure = "the engine has not found the HID interface this pad's trigger motors are written through";
                return false;
            }

            uint result = SetState(strong, weak);
            failure = result == XInputNative.ErrorSuccess ? null : $"XInputSetState failed with error {result}";
            if (failure is null)
            {
                XInputRumbling = strong != 0 || weak != 0;
            }

            return failure is null;
        }

        private uint SetState(ushort strong, ushort weak)
        {
            var vibration = new XInputNative.Vibration { LeftMotorSpeed = strong, RightMotorSpeed = weak };
            return backend._library == Library.XInput14
                ? XInputNative.X14.SetState(index, vibration)
                : XInputNative.X910.SetState(index, vibration);
        }
    }
}
