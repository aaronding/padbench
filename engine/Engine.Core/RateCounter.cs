namespace Engine.Core;

/// <summary>
/// How often a device actually reports, in hertz: reports counted over a window, which the
/// session closes once a second. Adapted from sf6-input-check's agent/ReportRate.cs, which also
/// explains why the number matters: it depends on the pad and the connection in no fixed way, so
/// the only way to know it is to measure it.
///
/// What a report is depends on the backend, and the device's <c>caps.reportRate</c> says which.
/// A HID read is one report. XInput's packet number only moves when the state changes, so its
/// count is state changes, and a still pad has none. The XInput backend counts how far the packet
/// number jumped rather than how many polls saw it move: a pad reporting faster than the 1 kHz
/// poll lands several packets between two polls, and counting polls would cap every reading at
/// the poll's own speed.
///
/// Unlike the original, it needs no lock, since only the session thread touches it, and an idle
/// window reads as 0 Hz rather than being forgotten, because every rate line says which window it
/// covers.
/// </summary>
public sealed class RateCounter(long start)
{
    private long _windowStart = start;
    private long _count;

    /// <summary>Reports arrived.</summary>
    public void Tick(int count) => _count += count;

    /// <summary>Closes the window at <paramref name="now"/> and starts the next one.</summary>
    public (long Hz, long WindowUs) Take(long now)
    {
        long window = Math.Max(1, now - _windowStart);
        long hz = (long)Math.Round(_count * 1_000_000.0 / window);
        _windowStart = now;
        _count = 0;
        return (hz, window);
    }
}
