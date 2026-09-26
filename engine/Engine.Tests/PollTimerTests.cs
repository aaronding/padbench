using System.Diagnostics;
using System.Runtime.Versioning;
using Engine.Core;
using Engine.Windows;

namespace Engine.Tests;

/// <summary>
/// The XInput poll's pacing, which the caps' 1000 µs interval promises. It needs Windows but no
/// controller. The bounds are loose, so a busy machine does not fail it, yet tight enough to catch
/// a wait of a millisecond after each poll, which lasts about 1.5 ms.
/// </summary>
[TestClass]
[SupportedOSPlatform("windows")]
[OSCondition(OperatingSystems.Windows)]
public sealed class PollTimerTests
{
    [TestMethod]
    public void KeepsAboutOnePollAMillisecond()
    {
        var clock = new StopwatchClock();
        using var timer = new PollTimer(clock);
        using var wake = new AutoResetEvent(false);
        Assert.AreEqual(PollTimer.TimerIntervalUs, timer.IntervalUs, "every supported Windows has the high-resolution timer");

        const int Waits = 500;
        timer.Wait(wake);
        long start = clock.Now;
        for (int i = 0; i < Waits; i++)
        {
            timer.Wait(wake);
        }

        double meanUs = (clock.Now - start) / (double)Waits;
        Assert.IsGreaterThanOrEqualTo(950, meanUs, "never faster than the interval");
        Assert.IsLessThanOrEqualTo(1250, meanUs, "about one poll a millisecond");
    }

    [TestMethod]
    public void ReturnsAtOnceWhenWoken()
    {
        var clock = new StopwatchClock();
        using var timer = new PollTimer(clock);
        using var wake = new AutoResetEvent(false);
        timer.Wait(wake);

        wake.Set();
        var elapsed = Stopwatch.StartNew();
        timer.Wait(wake);
        Assert.IsLessThan(TimeSpan.FromMicroseconds(500), elapsed.Elapsed, "a command is not kept waiting");
    }
}
