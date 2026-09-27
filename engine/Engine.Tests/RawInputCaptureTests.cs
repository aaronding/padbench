using System.Runtime.Versioning;
using Engine.Core;
using Engine.Windows;

namespace Engine.Tests;

/// <summary>Raw Input's registration, on Windows: capture starts, takes a new map in place, and
/// stops, as often as the page asks. No key is pressed here, since a test must not type on the
/// machine it runs on.</summary>
[TestClass]
[SupportedOSPlatform("windows")]
[OSCondition(OperatingSystems.Windows)]
public sealed class RawInputCaptureTests
{
    [TestMethod]
    public void CapturesAndReleasesAgainAndAgain()
    {
        using var wake = new AutoResetEvent(false);
        using var capture = new RawInputCapture(new ManualClock());
        capture.Start(wake);
        for (int round = 0; round < 3; round++)
        {
            Assert.IsTrue(capture.Capture(round * 2, [0, 1]), $"round {round}");
            Assert.IsTrue(capture.Capture((round * 2) + 1, [2]), $"round {round}, a new map");
            capture.Release();
            Assert.IsFalse(capture.TryTake(out _));
        }
    }
}
