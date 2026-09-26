using System.Diagnostics;

namespace Engine.Core;

/// <summary>Engine time: whole microseconds on the engine's own clock. Tests use a clock they
/// move by hand.</summary>
public interface IEngineClock
{
    long Now { get; }
}

/// <summary>
/// Engine time from the OS's high-precision timer (QueryPerformanceCounter on Windows), counted
/// from when the clock was made, so times start near 0 and stay far from overflowing a long.
/// </summary>
public sealed class StopwatchClock : IEngineClock
{
    private readonly long _start = Stopwatch.GetTimestamp();

    public long Now
    {
        get
        {
            // Split into whole seconds and the rest, so multiplying by a million cannot overflow
            // however long the engine runs.
            long ticks = Stopwatch.GetTimestamp() - _start;
            long frequency = Stopwatch.Frequency;
            return ticks / frequency * 1_000_000 + ticks % frequency * 1_000_000 / frequency;
        }
    }
}
