using System.Text;
using System.Text.Json.Nodes;
using Engine.Core;
using Engine.Core.Hid;

namespace Engine.Tests;

/// <summary>
/// A HID pad, from raw reports to the lines a page reads: the real DualSense captures in
/// shared/fixtures/hid/ played through <see cref="HidPad"/> into a session, as the Windows reader
/// plays what <c>ReadFile</c> returns.
/// </summary>
[TestClass]
public sealed class HidPadTests
{
    private readonly ManualClock _clock = new();
    private readonly RecordingOutput _output = new();
    private readonly EngineSession _session;

    public HidPadTests()
    {
        _session = new EngineSession(_output, _clock, "5e55", "1.2.3");
        _session.Handle(new CommandLine(0, LineStatus.Complete, Encoding.UTF8.GetBytes("""{"type":"attach","req":1}""")));
        _ = _output.Take();
    }

    private static JsonObject Capture(string name) =>
        JsonNode.Parse(File.ReadAllText(Path.Combine(Samples.Root, "..", "fixtures", "hid", name)))!.AsObject();

    /// <summary>A pad as the reader would open it, from a capture's device.</summary>
    private static HidPad Open(JsonObject capture)
    {
        JsonObject device = capture["device"]!.AsObject();
        HidTopLevel[] collections =
        [
            .. device["collections"]!.AsArray().Select(c => new HidTopLevel
            {
                UsagePage = c!["usagePage"]!.GetValue<ushort>(),
                Usage = c["usage"]!.GetValue<ushort>(),
                InputReports = [.. c["inputReports"]!.AsArray().Select(r => new[] { r![0]!.GetValue<int>(), r[1]!.GetValue<int>() })],
            }),
        ];
        return new HidPad(
            DualSense.Model,
            device["name"]!.GetValue<string>(),
            new HidDescription { ProductName = device["name"]!.GetValue<string>(), Collections = collections });
    }

    /// <summary>Plays every report of a capture, a millisecond apart, and returns, for each step,
    /// the buttons held at its end, as the session's lines tell them.</summary>
    private List<(string Key, string[] Held)> Play(HidPad pad, JsonObject capture)
    {
        var held = new SortedSet<string>(StringComparer.Ordinal);
        DeviceMessage? declared = null;
        var steps = new List<(string, string[])>();
        foreach (JsonNode? step in capture["steps"]!.AsArray())
        {
            foreach (JsonNode? report in step!["reports"]!.AsArray())
            {
                _clock.Now += 1000;
                pad.Take(_session, _clock.Now, (byte)report!["id"]!.GetValue<int>(), Convert.FromHexString(report["data"]!.GetValue<string>()));
                _session.Tick();
            }

            _clock.Now += EngineSession.BatchIntervalUs;
            _session.Tick();
            foreach (EngineMessage message in _output.Take())
            {
                if (message is DeviceMessage device)
                {
                    declared = device;
                    held = new SortedSet<string>(device.State.Held.Select(i => device.Buttons[i].Id), StringComparer.Ordinal);
                }
                else if (message is BatchMessage batch)
                {
                    foreach (long[] change in batch.B)
                    {
                        string id = declared!.Buttons[change[1]].Id;
                        if (change[2] == 1)
                        {
                            held.Add(id);
                        }
                        else
                        {
                            held.Remove(id);
                        }
                    }
                }
            }

            steps.Add((step["key"]!.GetValue<string>(), [.. held]));
        }

        return steps;
    }

    [TestMethod]
    public void TheUsbCaptureDeclaresTheDualSenseOnceAndHoldsWhatEachStepHeld()
    {
        JsonObject capture = Capture("054c-0ce6-usb/054c-0ce6-usb-2026-09-27.json");
        HidPad pad = Open(capture);
        Assert.AreEqual(Bus.Usb, pad.Bus);
        List<(string Key, string[] Held)> steps = Play(pad, capture);

        foreach ((string key, string[] held) in steps)
        {
            string[] expected = key switch
            {
                "rest" or "left_trigger_max" or "right_trigger_max" => [],
                _ when key.EndsWith("_min", StringComparison.Ordinal) || key.EndsWith("_max", StringComparison.Ordinal) => [],
                _ => [key],
            };
            CollectionAssert.AreEqual(expected, held, key);
        }
    }

    [TestMethod]
    public void TheBluetoothCaptureIsReadAsTheReducedReportThoughWindowsPaddedIt()
    {
        JsonObject capture = Capture("054c-0ce6-bluetooth/054c-0ce6-bluetooth-2026-09-27.json");
        HidPad pad = Open(capture);
        Assert.AreEqual(Bus.Bluetooth, pad.Bus);
        List<(string Key, string[] Held)> steps = Play(pad, capture);
        Assert.IsEmpty(steps.Single(step => step.Key == "rest").Held);
        Expect.Strings(steps.Single(step => step.Key == "south").Held, "south");
        Expect.Strings(steps.Single(step => step.Key == "guide").Held, "guide");
        // The reduced report has no Mute, so its step holds nothing.
        Assert.IsEmpty(steps.Single(step => step.Key == "misc1").Held);
    }

    [TestMethod]
    public void TheDeviceLineCarriesTheDescriptorAndTheBatchesTheLatestRawReport()
    {
        JsonObject capture = Capture("054c-0ce6-usb/054c-0ce6-usb-2026-09-27.json");
        HidPad pad = Open(capture);
        JsonArray reports = capture["steps"]![0]!["reports"]!.AsArray();
        for (int i = 0; i < 3; i++)
        {
            _clock.Now += 1000;
            pad.Take(_session, _clock.Now, 1, Convert.FromHexString(reports[i]!["data"]!.GetValue<string>()));
        }

        _clock.Now += EngineSession.BatchIntervalUs;
        _session.Tick();
        List<EngineMessage> sent = _output.Take();
        DeviceMessage device = Json.As<DeviceMessage>(sent[0]);
        Assert.AreEqual("DualSense Wireless Controller", device.Hid!.ProductName);
        Assert.AreEqual("1,63", string.Join(",", device.Hid.Collections[0].InputReports[0]));
        Assert.AreEqual(Bus.Usb, device.Bus);

        // Three reports went by, and only the latest of report 1 is in the batch, as sent.
        BatchMessage batch = Json.As<BatchMessage>(sent.Single(message => message is BatchMessage));
        Assert.HasCount(1, batch.R!);
        Assert.AreEqual(reports[2]!["data"]!.GetValue<string>(), batch.R![0].Data);
        Assert.AreEqual(3000, batch.R[0].T);
        _ = Json.Deserialize(Json.Serialize(batch));
    }

    [TestMethod]
    public void AReportInAnotherFormatDeclaresThePadAgainUnderANewId()
    {
        JsonObject capture = Capture("054c-0ce6-bluetooth/054c-0ce6-bluetooth-2026-09-27.json");
        HidPad pad = Open(capture);
        _clock.Now = 1000;
        pad.Take(_session, _clock.Now, 1, Convert.FromHexString(capture["steps"]![0]!["reports"]![0]!["data"]!.GetValue<string>()));
        long first = pad.Id;

        // The pad switched to its full report, with a good checksum.
        var full = new byte[77];
        full[1] = full[2] = full[3] = full[4] = 128;
        full[8] = 0x28;
        uint crc = SonyCrc.Compute(SonyCrc.InputSeed, 0x31, full.AsSpan(0, 73));
        BitConverter.GetBytes(crc).CopyTo(full, 73);
        _clock.Now = 2000;
        pad.Take(_session, _clock.Now, 0x31, full);

        Assert.AreNotEqual(first, pad.Id);
        List<EngineMessage> sent = _output.Take();
        Assert.IsTrue(sent.OfType<RemovedMessage>().Any(removed => removed.Id == first));
        DeviceMessage again = sent.OfType<DeviceMessage>().Last();
        Assert.AreEqual(pad.Id, again.Id);
        Assert.IsTrue(again.Buttons.Any(button => button.Id == "misc1"), "the full report has Mute");
        Assert.AreEqual("1", string.Join(",", again.State.Held), "✕ held, from the report that declared it");
    }

    [TestMethod]
    public void AReportTheDecoderCannotReadIsPassedOnRawAndCounted()
    {
        JsonObject capture = Capture("054c-0ce6-usb/054c-0ce6-usb-2026-09-27.json");
        HidPad pad = Open(capture);
        _clock.Now = 1000;
        pad.Take(_session, _clock.Now, 1, Convert.FromHexString(capture["steps"]![0]!["reports"]![0]!["data"]!.GetValue<string>()));
        for (int i = 0; i < 4; i++)
        {
            _clock.Now += 1000;
            pad.Take(_session, _clock.Now, 0x05, [1, 2, 3]);
        }

        _clock.Now = EngineSession.RateIntervalUs + 1000;
        _session.Tick();
        List<EngineMessage> sent = _output.Take();
        BatchMessage batch = sent.OfType<BatchMessage>().Single();
        Assert.AreEqual("010203", batch.R!.Single(report => report.Id == 5).Data);
        Assert.IsGreaterThan(0, sent.OfType<RateMessage>().Single().Hz);
    }

    [TestMethod]
    public void NoRawReportGoesOutWhileDetached()
    {
        _session.Handle(new CommandLine(0, LineStatus.Complete, Encoding.UTF8.GetBytes("""{"type":"detach"}""")));
        JsonObject capture = Capture("054c-0ce6-usb/054c-0ce6-usb-2026-09-27.json");
        HidPad pad = Open(capture);
        _clock.Now = 1000;
        pad.Take(_session, _clock.Now, 1, Convert.FromHexString(capture["steps"]![0]!["reports"]![0]!["data"]!.GetValue<string>()));
        _clock.Now += EngineSession.BatchIntervalUs;
        _session.Tick();
        Assert.IsFalse(_output.Take().OfType<BatchMessage>().Any());
    }
}
