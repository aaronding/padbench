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

    /// <summary>Sets the backend up, logging what it found, such as which DLL it reads
    /// through.</summary>
    void Start(IBackendSink sink);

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

    public required Capabilities Caps { get; init; }
}

/// <summary>Where a backend reports devices and input: the session. Every time is engine time,
/// read as the backend read the device.</summary>
public interface IBackendSink
{
    /// <summary>A device appeared, holding the buttons at <paramref name="held"/> (indices) with
    /// these raw axis values. Returns its id, new for every connection.</summary>
    long AddDevice(DeviceDescription description, long t, ReadOnlySpan<int> held, ReadOnlySpan<long> axes);

    /// <summary>
    /// A device's input at <paramref name="t"/>: its button changes, and every axis's raw value,
    /// which makes one axis row (empty for no row). <paramref name="reports"/> is how many reports
    /// this stands for, which the report rate counts.
    /// </summary>
    void Input(long id, long t, ReadOnlySpan<ButtonChange> changes, ReadOnlySpan<long> axes, int reports);

    /// <summary>The device is gone. Its id is never used again.</summary>
    void RemoveDevice(long id, long t);

    /// <summary>
    /// Something for the log. A <paramref name="standing"/> line describes a condition that
    /// lasts, such as XInput being unavailable, so each new page is told it again after its
    /// attach.
    /// </summary>
    void Log(LogLevel level, string message, ReasonCode? code = null, bool standing = false);
}
