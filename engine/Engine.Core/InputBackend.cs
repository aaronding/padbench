namespace Engine.Core;

/// <summary>
/// A way of reading controllers, such as XInput. The session loop drives it from its own thread:
/// <see cref="Start"/> once, then <see cref="Poll"/> over and over, and the backend reports what
/// it read to the sink as it goes. So a backend never runs at the same time as the session, and
/// needs no locks. Tests use a fake one.
/// </summary>
public interface IInputBackend : IDisposable
{
    /// <summary>
    /// Waits until the next poll is due, returning at once when <paramref name="wake"/> is set, so
    /// a command is never kept waiting for a poll. The backend paces itself, because a steady
    /// poll interval takes platform timers, and it can slow down while it has nothing to read.
    /// </summary>
    void WaitForPoll(WaitHandle wake);

    /// <summary>
    /// Sets the backend up, logging what it found, such as which DLL it reads through. A backend
    /// that reads on threads of its own sets <paramref name="wake"/> when input arrives, so the
    /// loop polls it at once rather than at the next poll the first backend paces.
    /// </summary>
    void Start(IBackendSink sink, EventWaitHandle wake);

    /// <summary>Reads every device once.</summary>
    void Poll(IBackendSink sink);
}

/// <summary>A button's press or release, by its index in the device's declared buttons.</summary>
public readonly record struct ButtonChange(int Index, bool Pressed);

/// <summary>What a backend knows about a device: everything its <c>device</c> line declares
/// except the id, which the session gives it, and its state.</summary>
public sealed record DeviceDescription
{
    /// <summary>The product name the device reports; never made up, so absent when it gives
    /// none.</summary>
    public string? Name { get; init; }

    /// <summary>USB vendor and product ids: both, or neither.</summary>
    public ushort? Vendor { get; init; }

    public ushort? Product { get; init; }

    public required Bus Bus { get; init; }

    public required ButtonInfo[] Buttons { get; init; }

    public required AxisInfo[] Axes { get; init; }

    /// <summary>Its touch surface, motion sensors, battery, player lights and touch sensors, each
    /// only when the backend reads it, as <see cref="Caps"/> says.</summary>
    public TouchInfo? Touch { get; init; }

    public MotionInfo? Motion { get; init; }

    public BatteryInfo? Battery { get; init; }

    public PlayerLightsInfo? PlayerLights { get; init; }

    public CapSenseInfo? CapSense { get; init; }

    /// <summary>The colours it stores of itself, where it does and the backend read them.</summary>
    public PadColours? Colours { get; init; }

    public required Capabilities Caps { get; init; }

    /// <summary>A HID device's report descriptor, as the HID reader sees it.</summary>
    public HidDescription? Hid { get; init; }

    /// <summary>Whether this is the keyboard, read as a controller while capture is on.</summary>
    public bool Keyboard { get; init; }
}

/// <summary>What a device that declares touch, motion, a battery, player lights or touch sensors
/// holds of them when it appears: a touch row's and a motion row's values without their time, the
/// battery's reading and the touch sensors touched, each present exactly when declared; and what
/// its player lights show, only when declared, and only once the pad has said.</summary>
public sealed record ExtrasState
{
    public long[]? Touch { get; init; }

    public long[]? Motion { get; init; }

    public BatteryState? Battery { get; init; }

    public PlayerLightsState? PlayerLights { get; init; }

    public int? CapSense { get; init; }
}

/// <summary>Where a backend reports devices and input: the session. Every time is engine time,
/// read as the backend read the device.</summary>
public interface IBackendSink
{
    /// <summary>A device appeared, holding the buttons at <paramref name="held"/> (indices) with
    /// these raw axis values, and <paramref name="extras"/> for the touch, motion and battery it
    /// declares. Returns its id, new for every connection.</summary>
    long AddDevice(DeviceDescription description, long t, ReadOnlySpan<int> held, ReadOnlySpan<long> axes, ExtrasState? extras = null);

    /// <summary>
    /// A device's input at <paramref name="t"/>: its button changes, and every axis's raw value,
    /// which makes one axis row (empty for no row). <paramref name="reports"/> is how many reports
    /// this stands for, which the report rate counts.
    /// </summary>
    void Input(long id, long t, ReadOnlySpan<ButtonChange> changes, ReadOnlySpan<long> axes, int reports);

    /// <summary>
    /// A raw input report the device sent at <paramref name="t"/>: its report id, and the bytes
    /// after the id. Batches carry the latest of each report id; the report rate counts through
    /// <see cref="Input"/>, not here.
    /// </summary>
    void Report(long id, long t, byte reportId, ReadOnlySpan<byte> data);

    /// <summary>A device's touch surface changed at <paramref name="t"/>: a touch row's values,
    /// three for each contact.</summary>
    void Touch(long id, long t, ReadOnlySpan<long> values);

    /// <summary>A device's motion sensors read anew at <paramref name="t"/>: a motion row's
    /// values.</summary>
    void Motion(long id, long t, ReadOnlySpan<long> values);

    /// <summary>A device's battery changed at <paramref name="t"/>.</summary>
    void Battery(long id, long t, long level, BatteryStatus status);

    /// <summary>A device's player lights changed at <paramref name="t"/>, as the pad says: those
    /// lit and those flashing, a bit each from player 1's.</summary>
    void PlayerLights(long id, long t, int lit, int flashing);

    /// <summary>A device's touch sensors touched changed at <paramref name="t"/>: a bit each, in
    /// the order it declares them.</summary>
    void CapSense(long id, long t, int touched);

    /// <summary>
    /// What the engine can write to a device changed at <paramref name="t"/>, as a DualSense's
    /// tones do once its audio is found, and an Xbox pad's trigger motors once the interface they
    /// are written through is: its device line goes again under the same id, with these caps and
    /// everything else as declared. Only the write caps may change; a device whose other caps
    /// change is removed and added again.
    /// </summary>
    void ChangeCaps(long id, long t, Capabilities caps);

    /// <summary>The device is gone. Its id is never used again.</summary>
    void RemoveDevice(long id, long t);

    /// <summary>
    /// Something for the log. A <paramref name="standing"/> line describes a condition that
    /// lasts, such as XInput being unavailable, so each new page is told it again after its
    /// attach.
    /// </summary>
    void Log(LogLevel level, string message, ReasonCode? code = null, bool standing = false);
}

/// <summary>
/// Several backends read as one, such as XInput and HID on Windows: each is started, polled and
/// disposed in turn. The first paces the loop; the others read on threads of their own and wake it
/// when input arrives. A device is rumbled through the backend that reads it.
/// </summary>
public sealed class CompositeBackend(params IInputBackend[] backends) : IInputBackend, IPadOutputs
{
    public void WaitForPoll(WaitHandle wake) => backends[0].WaitForPoll(wake);

    public void Start(IBackendSink sink, EventWaitHandle wake)
    {
        foreach (IInputBackend backend in backends)
        {
            backend.Start(sink, wake);
        }
    }

    public void Poll(IBackendSink sink)
    {
        foreach (IInputBackend backend in backends)
        {
            backend.Poll(sink);
        }
    }

    public IPadOutput? Find(long id)
    {
        foreach (IInputBackend backend in backends)
        {
            if (backend is IPadOutputs rumble && rumble.Find(id) is { } target)
            {
                return target;
            }
        }

        return null;
    }

    public void Dispose()
    {
        foreach (IInputBackend backend in backends)
        {
            backend.Dispose();
        }
    }
}
