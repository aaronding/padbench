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
/// </summary>
public sealed class XInputBackend : IInputBackend, IPadOutputs
{
    private const int SlotCount = 4;
    private const long EmptySlotRecheckUs = 2_000_000;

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
    }

    /// <summary>The slot the pad with this id is in.</summary>
    public IPadOutput? Find(long id) => Array.Find(_slots, slot => slot.Id == id);

    public void Dispose()
    {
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
        slot.Id = sink.AddDevice(
            XInputLayout.Describe(vendor, product, ReadsGuide, _timer!.IntervalUs),
            t,
            _held.AsSpan(0, held),
            _axes);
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

        public bool TrySetMotors(ushort strong, ushort weak, [NotNullWhen(false)] out string? failure)
        {
            var vibration = new XInputNative.Vibration { LeftMotorSpeed = strong, RightMotorSpeed = weak };
            uint result = backend._library == Library.XInput14
                ? XInputNative.X14.SetState(index, vibration)
                : XInputNative.X910.SetState(index, vibration);
            failure = result == XInputNative.ErrorSuccess ? null : $"XInputSetState failed with error {result}";
            return failure is null;
        }
    }
}
