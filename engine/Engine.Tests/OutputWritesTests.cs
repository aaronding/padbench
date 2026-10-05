using Engine.Core;
using Engine.Core.Hid;

namespace Engine.Tests;

/// <summary>What the HID writer writes to a pad, and when, as web/src/lib/input/hid/reader.test.ts
/// tests WebHID's writes.</summary>
[TestClass]
public sealed class OutputWritesTests
{
    private static readonly byte[] Feedback = Convert.FromHexString("21f8030048922400000000");

    [TestMethod]
    public void TakesNothingUntilAWriteIsAsked()
    {
        var writes = new OutputWrites(DualSense.Model.Output!);
        Assert.IsEmpty(writes.Take(out _));
        writes.Want(OutputParts.Motors, state => state.Motors = (255, 51));
        CollectionAssert.AreEqual(new[] { OutputParts.Motors }, writes.Take(out OutputState state).ToArray());
        Assert.AreEqual(((byte)255, (byte)51), state.Motors);
        Assert.IsEmpty(writes.Take(out _));
    }

    /// <summary>Asked faster than the pad takes them, the parts are written together, from what
    /// was set last.</summary>
    [TestMethod]
    public void WritesWhatWasAskedForSinceTogetherFromWhatWasSetLast()
    {
        var writes = new OutputWrites(DualShock4.Model.Output!);
        writes.Want(OutputParts.Light, state => state.Light = (1, 0, 0));
        writes.Want(OutputParts.Motors, state => state.Motors = (100, 100));
        writes.Want(OutputParts.Light, state => state.Light = (3, 0, 0));
        CollectionAssert.AreEqual(new[] { OutputParts.Light | OutputParts.Motors }, writes.Take(out OutputState state).ToArray());
        Assert.AreEqual(((byte)3, (byte)0, (byte)0), state.Light);
        Assert.AreEqual(((byte)100, (byte)100), state.Motors);
    }

    /// <summary>A DualSense's actuators handed back to its audio and a rumble undo each other, so
    /// of the two asked for before the pad takes them, the later is written, beside the rest; the
    /// hand-back sets nothing of the state.</summary>
    [TestMethod]
    public void OfARumbleAndAHandBackToTheAudioTheLaterIsWritten()
    {
        var writes = new OutputWrites(DualSense.Model.Output!);
        writes.Want(OutputParts.Motors, state => state.Motors = (255, 255));
        writes.Want(OutputParts.Light, state => state.Light = (0, 0, 255));
        writes.Want(OutputParts.Audio, _ => { });
        CollectionAssert.AreEqual(new[] { OutputParts.Setup, OutputParts.Light | OutputParts.Audio }, writes.Take(out OutputState state).ToArray());
        Assert.AreEqual(((byte)255, (byte)255), state.Motors);

        writes.Want(OutputParts.Audio, _ => { });
        writes.Want(OutputParts.Motors, state => state.Motors = (0, 0));
        CollectionAssert.AreEqual(new[] { OutputParts.Motors }, writes.Take(out _).ToArray());

        // Written, a report with the hand-back and a light flags the light alone.
        var report = new byte[48];
        DualSense.WriteOutput(report, Bus.Usb, state, OutputParts.Light | OutputParts.Audio, true, 0);
        Assert.AreEqual(0, report[1]);
        Assert.AreEqual(0x04, report[2]);
        Assert.AreEqual(0, report[39]);
    }

    /// <summary>A DualSense's light bar is handed over, in a report of its own, before its first
    /// colour, and only then; player lights set alone get nothing before them, which leaves it as
    /// it is; a DualShock 4's needs none.</summary>
    [TestMethod]
    public void HandsADualSensesLightBarOverOnceBeforeItsFirstColour()
    {
        var dualSense = new OutputWrites(DualSense.Model.Output!);
        dualSense.Want(OutputParts.Right, state => state.Right = Feedback);
        CollectionAssert.AreEqual(new[] { OutputParts.Right }, dualSense.Take(out _).ToArray());
        dualSense.Want(OutputParts.Players, state => state.Players = 4);
        CollectionAssert.AreEqual(new[] { OutputParts.Players }, dualSense.Take(out _).ToArray());
        dualSense.Want(OutputParts.Light, state => state.Light = (0, 128, 255));
        CollectionAssert.AreEqual(new[] { OutputParts.Setup, OutputParts.Light }, dualSense.Take(out _).ToArray());
        dualSense.Want(OutputParts.Light, state => state.Light = (255, 0, 64));
        CollectionAssert.AreEqual(new[] { OutputParts.Light }, dualSense.Take(out _).ToArray());

        var dualShock4 = new OutputWrites(DualShock4.Model.Output!);
        dualShock4.Want(OutputParts.Light, state => state.Light = (255, 96, 0));
        CollectionAssert.AreEqual(new[] { OutputParts.Light }, dualShock4.Take(out _).ToArray());
    }

    /// <summary>Only what the engine set is put back, the triggers off; the lights stay as set,
    /// since no Sony pad says what they showed before.</summary>
    [TestMethod]
    public void PutsBackOnlyTheTriggersItSet()
    {
        var writes = new OutputWrites(DualSense.Model.Output!);
        writes.PutBack();
        Assert.IsEmpty(writes.Take(out _));

        writes.Want(OutputParts.Light | OutputParts.Players | OutputParts.Right, state =>
        {
            state.Light = (9, 9, 9);
            state.Players = 4;
            state.Right = Feedback;
        });
        _ = writes.Take(out _);
        writes.PutBack();
        CollectionAssert.AreEqual(new[] { OutputParts.Right }, writes.Take(out OutputState state).ToArray());
        Assert.AreEqual(((byte)9, (byte)9, (byte)9), state.Light);
        Assert.AreEqual((byte)4, state.Players);
        CollectionAssert.AreEqual(TriggerEffect.Off.ToArray(), state.Right);
        Assert.IsNull(state.Left);

        // Off already: nothing more to put back.
        writes.PutBack();
        Assert.IsEmpty(writes.Take(out _));
    }

    /// <summary>The reports a DualSense's writes give, written by its model, are the fixture's: the
    /// hand-over, then the light bar.</summary>
    [TestMethod]
    public void WritesTheHandOverAndTheLightAsTheFixtureGivesThem()
    {
        var writes = new OutputWrites(DualSense.Model.Output!);
        writes.Want(OutputParts.Light, state => state.Light = (255, 0, 64));
        IReadOnlyList<OutputParts> reports = writes.Take(out OutputState taken);
        string[] lights = [.. OutputFixtures.Read("dualsense-output.json")["lights"]!.AsArray().Take(2).Select(entry => entry!["report"]!.GetValue<string>())];
        for (int i = 0; i < reports.Count; i++)
        {
            var report = new byte[48];
            writes.Output.Write(report, Engine.Core.Bus.Usb, taken, reports[i], [], i);
            Assert.AreEqual(lights[i], Convert.ToHexStringLower(report));
        }
    }
}
