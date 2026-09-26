using Engine.Core;
using Microsoft.Win32.SafeHandles;

namespace Engine.Windows;

/// <summary>
/// Paces a poll loop on a fixed schedule, one poll every <see cref="IntervalUs"/>, however long
/// each poll takes.
///
/// The original slept a millisecond after each poll, which with timeBeginPeriod(1) lasts about
/// 1.5 to 1.9 ms, so pads were read at 500 to 650 Hz while the caps promised 1 kHz. A
/// high-resolution waitable timer (Windows 10 1803 and later, so every supported Windows) fires
/// within a fraction of a millisecond of its due time, and arming it for the next slot of a fixed
/// schedule, not a millisecond after the last wait, keeps the poll close to 1 kHz. If it cannot
/// be made, the loop falls back to the old wait and declares the longer interval it really gets.
/// </summary>
public sealed class PollTimer : IDisposable
{
    /// <summary>The interval the high-resolution timer keeps.</summary>
    public const long TimerIntervalUs = 1000;

    /// <summary>What a 1 ms wait lasts at a 1 ms timer resolution, rounded up.</summary>
    public const long FallbackIntervalUs = 2000;

    private readonly IEngineClock _clock;
    private readonly TimerHandle? _timer;
    private readonly WaitHandle[] _handles = new WaitHandle[2];
    private readonly bool _resolutionRaised;
    private long _due;

    public PollTimer(IEngineClock clock)
    {
        ArgumentNullException.ThrowIfNull(clock);
        _clock = clock;

        SafeWaitHandle handle = XInputNative.CreateWaitableTimerEx(
            0,
            0,
            XInputNative.CreateWaitableTimerHighResolution,
            XInputNative.TimerAllAccess);
        if (handle.IsInvalid)
        {
            handle.Dispose();
            _resolutionRaised = XInputNative.TimeBeginPeriod(1) == 0;
            IntervalUs = FallbackIntervalUs;
        }
        else
        {
            _timer = new TimerHandle(handle);
            _handles[1] = _timer;
            IntervalUs = TimerIntervalUs;
        }
    }

    /// <summary>How often the loop polls, which the devices' caps declare.</summary>
    public long IntervalUs { get; }

    /// <summary>Starts the schedule afresh, after the loop has been polling slowly.</summary>
    public void Restart() => _due = 0;

    /// <summary>Waits for the next slot, or until <paramref name="wake"/> is set.</summary>
    public void Wait(WaitHandle wake)
    {
        ArgumentNullException.ThrowIfNull(wake);
        if (_timer is null)
        {
            wake.WaitOne(1);
            return;
        }

        long now = _clock.Now;
        if (_due == 0)
        {
            _due = now + IntervalUs;
        }
        else if (_due <= now)
        {
            // The slot just polled has passed, so aim for the next. A loop that fell a whole slot
            // behind, say while the thread was starved, polls again at once and restarts the
            // schedule from there, rather than racing through the slots it missed.
            _due += IntervalUs;
            if (_due <= now)
            {
                _due = now + IntervalUs;
                return;
            }
        }

        // Otherwise a command woke the loop before its slot, which is still ahead.
        long relative = -(_due - now) * 10;
        if (!XInputNative.SetWaitableTimerEx(_timer.SafeWaitHandle, relative, 0, 0, 0, 0, 0))
        {
            wake.WaitOne(1);
            return;
        }

        _handles[0] = wake;
        WaitHandle.WaitAny(_handles);
    }

    public void Dispose()
    {
        _timer?.Dispose();
        if (_resolutionRaised)
        {
            _ = XInputNative.TimeEndPeriod(1);
        }
    }

    private sealed class TimerHandle : WaitHandle
    {
        public TimerHandle(SafeWaitHandle handle) => SafeWaitHandle = handle;
    }
}
