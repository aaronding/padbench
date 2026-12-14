using System.Text;
using Engine.Core;

namespace Engine.Tests;

/// <summary>The session's protocol rules, driven by hand as a backend would drive them, on a clock
/// the test moves.</summary>
[TestClass]
public sealed class EngineSessionTests
{
    private readonly ManualClock _clock = new();
    private readonly RecordingOutput _output = new();
    private readonly EngineSession _session;

    // Where each device's stick is, so a button packet carries it as a real one would.
    private readonly Dictionary<long, long[]> _sticks = [];

    public EngineSessionTests() => _session = new EngineSession(_output, _clock, "5e55", "1.2.3");

    /// <summary>Three buttons and a stick, counting state changes like XInput.</summary>
    private static readonly DeviceDescription Pad = new()
    {
        Vendor = 0x045e,
        Product = 0x028e,
        Bus = Bus.Usb,
        Buttons = [new ButtonInfo { Id = "south", Raw = "B0" }, new ButtonInfo { Id = "east" }, new ButtonInfo { Id = "west" }],
        Axes =
        [
            new AxisInfo { Id = "leftx", Raw = "X", Min = -100, Max = 100, Center = 0, Inverted = false },
            new AxisInfo { Id = "lefty", Raw = "Y", Min = -100, Max = 100, Center = 0, Inverted = true },
        ],
        Caps = new Capabilities
        {
            ButtonChanges = new SampledButtonChanges { IntervalUs = 1000 },
            ReportRate = ReportRate.StateChanges,
        },
    };

    private const string PadDeclaration =
        """
        "vendor":1118,"product":654,"bus":"usb",
        "buttons":[{"id":"south","raw":"B0"},{"id":"east"},{"id":"west"}],
        "axes":[{"id":"leftx","raw":"X","min":-100,"max":100,"center":0,"inverted":false},
                {"id":"lefty","raw":"Y","min":-100,"max":100,"center":0,"inverted":true}],
        "caps":{"buttonChanges":{"kind":"sampled","intervalUs":1000},"reportRate":"state_changes"}
        """;

    /// <summary>A pad that reads its four player lights and stores its colours, as a Switch Pro
    /// Controller does, with one button and one axis.</summary>
    private static readonly DeviceDescription Switch = new()
    {
        Vendor = 0x057e,
        Product = 0x2009,
        Bus = Bus.Usb,
        Buttons = [new ButtonInfo { Id = "south" }],
        Axes = [new AxisInfo { Id = "left_trigger", Raw = "[4].7", Min = 0, Max = 1, Center = 0, Inverted = false }],
        PlayerLights = new PlayerLightsInfo { Count = 4 },
        Colours = new PadColours { Body = [50, 50, 50], Buttons = [230, 230, 230], Grips = [[30, 30, 30], [40, 40, 40]] },
        Caps = new Capabilities
        {
            ButtonChanges = new CompleteButtonChanges(),
            ReportRate = ReportRate.Reports,
            Players = WriteSupport.Write,
            Home = WriteSupport.Write,
            Tones = WriteSupport.Write,
            PlayerLights = ExtraSupport.Read,
        },
    };

    private const string SwitchColours =
        """
        "colours":{"body":[50,50,50],"buttons":[230,230,230],"grips":[[30,30,30],[40,40,40]]},
        """;

    private const string SwitchDeclaration =
        $$"""
        "vendor":1406,"product":8201,"bus":"usb",
        "buttons":[{"id":"south"}],
        "axes":[{"id":"left_trigger","raw":"[4].7","min":0,"max":1,"center":0,"inverted":false}],
        "playerLights":{"count":4},{{SwitchColours}}
        "caps":{"buttonChanges":{"kind":"complete"},"reportRate":"reports","players":"write","home":"write","tones":"write","playerLights":"read"}
        """;

    [TestMethod]
    public void SendsOnlyAnswersAndLogsBeforeTheFirstAttach()
    {
        long id = Add(t: 100);
        Press(id, t: 200, 0);
        Move(id, t: 300, 5, 6);
        _session.Log(LogLevel.Info, "Hello.");
        Command("""{"type":"clock","req":1}""", at: 400);
        _clock.Now = 5_000_000;
        _session.Tick();
        _session.RemoveDevice(id, 5_000_000);

        List<EngineMessage> sent = _output.Take();
        Assert.HasCount(2, sent);
        Assert.IsInstanceOfType<LogMessage>(sent[0]);
        Json.AssertLine("""{"type":"clock","req":1,"t":400}""", sent[1]);
    }

    [TestMethod]
    public void AttachSendsHelloThenEveryDeviceThenTheAck()
    {
        long first = Add(t: 100, held: [2], axes: [7, -7]);
        long second = Add(t: 150);
        Press(first, t: 200, 0);
        Move(second, t: 250, 1, 2);
        _session.Log(LogLevel.Error, "XInput is missing.", ReasonCode.XinputUnavailable, standing: true);
        _ = _output.Take();

        _clock.Now = 9_000;
        Command("""{"type":"attach","req":42}""", at: 8_000);

        List<EngineMessage> sent = _output.Take();
        Assert.HasCount(5, sent);
        Json.AssertLine(
            """{"type":"hello","req":42,"session":"5e55","protocol":"0.13","engine":"1.2.3","t":8000,"keyboard":false}""",
            sent[0]);
        Json.AssertLine(
            $$"""{"type":"device","id":1,"t":200,{{PadDeclaration}},"state":{"held":[0,2],"axes":[7,-7]},"n":1,"stream":"thinned"}""",
            sent[1]);
        Json.AssertLine(
            $$"""{"type":"device","id":2,"t":250,{{PadDeclaration}},"state":{"held":[],"axes":[1,2]},"n":0,"stream":"thinned"}""",
            sent[2]);
        Json.AssertLine("""{"type":"ack","req":42,"ok":true,"code":"ok"}""", sent[3]);
        Json.AssertLine(
            """{"type":"log","level":"error","message":"XInput is missing.","code":"xinput_unavailable"}""",
            sent[4]);
        Assert.AreEqual(1, first);
        Assert.AreEqual(2, second);
    }

    /// <summary>Rows held from before an attach are in its snapshot's state, and never sent after
    /// it.</summary>
    [TestMethod]
    public void NeverRepeatsInputFromBeforeAnAttach()
    {
        long id = Add(t: 100);
        Attach(1, at: 110);
        Move(id, t: 120, 3, 3);
        Command("""{"type":"detach"}""", at: 130);
        Press(id, t: 140, 1);
        _ = _output.Take();

        _clock.Now = 150;
        Attach(2, at: 150);
        List<EngineMessage> snapshot = _output.Take();
        Json.AssertLine(
            $$"""{"type":"device","id":1,"t":140,{{PadDeclaration}},"state":{"held":[1],"axes":[3,3]},"n":1,"stream":"thinned"}""",
            snapshot[1]);

        _clock.Now = 100_000;
        _session.Tick();
        Assert.IsEmpty(_output.Take(), "nothing from before the attach is left to send");

        Release(id, t: 100_010, 1);
        Json.AssertLine("""{"type":"batch","id":1,"n":1,"b":[[100010,1,0]],"a":[[100010,3,3]]}""", _output.Take().Single());
    }

    /// <summary>
    /// The usual re-attach: the page attaches again after a gap in seq, and the host writes the
    /// attach with no detach before it, so the rows held for the old page are still pending. They
    /// are in the new snapshot's state, and never sent after it.
    /// </summary>
    [TestMethod]
    public void NeverRepeatsPendingInputAfterAnAttachWhileAttached()
    {
        long id = Add(t: 100);
        _clock.Now = 110;
        Attach(1, at: 110);
        Press(id, t: 120, 1);
        Move(id, t: 130, 3, 3);
        Move(id, t: 140, 4, 4);
        _ = _output.Take();

        _clock.Now = 150;
        Attach(2, at: 150);
        List<EngineMessage> snapshot = _output.Take();
        Json.AssertLine(
            $$"""{"type":"device","id":1,"t":140,{{PadDeclaration}},"state":{"held":[1],"axes":[4,4]},"n":1,"stream":"thinned"}""",
            snapshot[1]);

        _clock.Now = 150 + EngineSession.BatchIntervalUs;
        _session.Tick();
        Assert.IsEmpty(_output.Take(), "the rows pending at the attach are not sent after it");

        Move(id, t: 20_000, 5, 5);
        _clock.Now = 150 + (2 * EngineSession.BatchIntervalUs);
        _session.Tick();
        Json.AssertLine("""{"type":"batch","id":1,"n":1,"b":[],"a":[[20000,5,5]]}""", _output.Take().Single());
    }

    [TestMethod]
    public void CountsChangesAndAlternatesEachButton()
    {
        long id = Add(t: 100);
        Attach(1, at: 100);
        _ = _output.Take();

        // A thinning window apart, so every row is kept: see ThinningTests for rows closer.
        Press(id, t: 200, 0);
        Press(id, t: 4_300, 0);
        Release(id, t: 8_400, 0);
        _session.Input(id, 12_500, [new ButtonChange(1, true), new ButtonChange(2, true), new ButtonChange(0, false)], [0, 0], 2);
        Release(id, t: 16_600, 1, 2);

        List<EngineMessage> sent = _output.Take();
        Assert.HasCount(4, sent);
        Json.AssertLine("""{"type":"batch","id":1,"n":0,"b":[[200,0,1]],"a":[[200,0,0]]}""", sent[0]);
        Json.AssertLine("""{"type":"batch","id":1,"n":1,"b":[[8400,0,0]],"a":[[4300,0,0],[8400,0,0]]}""", sent[1]);
        Json.AssertLine("""{"type":"batch","id":1,"n":2,"b":[[12500,1,1],[12500,2,1]],"a":[[12500,0,0]]}""", sent[2]);
        Json.AssertLine("""{"type":"batch","id":1,"n":4,"b":[[16600,1,0],[16600,2,0]],"a":[[16600,0,0]]}""", sent[3]);
    }

    [TestMethod]
    public void BatchesRowsAboutSixtyTimesASecond()
    {
        long id = Add(t: 0);
        Attach(1, at: 0);
        _ = _output.Take();

        // A thinning window apart, so every row is kept: see ThinningTests for rows closer.
        for (long t = Thinning.WindowUs; t <= 16_000; t += Thinning.WindowUs)
        {
            _clock.Now = t;
            Move(id, t, t, -t);
            _session.Tick();
        }

        Assert.IsEmpty(_output.Take(), "no batch before a frame has passed");

        _clock.Now = EngineSession.BatchIntervalUs;
        _session.Tick();
        BatchMessage batch = Json.As<BatchMessage>(_output.Take().Single());
        Assert.HasCount(4, batch.A);
        Assert.IsEmpty(batch.B);

        _clock.Now = 100_000;
        _session.Tick();
        Assert.IsEmpty(_output.Take(), "no empty batches");
    }

    [TestMethod]
    public void DetachSilencesEverythingButAnswers()
    {
        long id = Add(t: 0);
        Attach(1, at: 0);
        Move(id, t: 10, 1, 1);
        _ = _output.Take();

        Command("""{"type":"detach","req":2}""", at: 20);
        Json.AssertLine("""{"type":"ack","req":2,"ok":true,"code":"ok"}""", _output.Take().Single());

        Press(id, t: 30, 0);
        _session.AddDevice(Pad, 40, [], [0, 0]);
        _clock.Now = 3_000_000;
        _session.Tick();
        _session.RemoveDevice(id, 3_000_000);
        _session.Log(LogLevel.Warn, "Still logging.");
        Command("""{"type":"clock","req":3}""", at: 3_000_010);
        Command("""{"type":"nope","req":4}""", at: 3_000_020);

        List<EngineMessage> sent = _output.Take();
        Assert.HasCount(3, sent);
        Assert.IsInstanceOfType<LogMessage>(sent[0]);
        Json.AssertLine("""{"type":"clock","req":3,"t":3000010}""", sent[1]);
        Json.AssertLine("""{"type":"ack","req":4,"ok":false,"code":"unknown_command"}""", sent[2]);

        // Ids are never reused: the device added while detached is 2, and the next is 3.
        Attach(5, at: 3_000_030);
        List<EngineMessage> snapshot = _output.Take();
        Assert.AreEqual(2, Json.As<DeviceMessage>(snapshot[1]).Id);
        Assert.AreEqual(3, Add(t: 3_000_040));
    }

    [TestMethod]
    public void AnswersAClockWithTheTimeItsLineWasRead()
    {
        _clock.Now = 999_999;
        Command("""{"type":"clock","req":7}""", at: 777);
        Json.AssertLine("""{"type":"clock","req":7,"t":777}""", _output.Take().Single());
    }

    [TestMethod]
    public void SendsTheLastBatchBeforeRemoved()
    {
        long id = Add(t: 0);
        Attach(1, at: 0);
        Move(id, t: 100, 4, 4);
        Move(id, t: 200, 5, 5);
        _ = _output.Take();

        _session.RemoveDevice(id, 300);
        List<EngineMessage> sent = _output.Take();
        Assert.HasCount(2, sent);
        Json.AssertLine("""{"type":"batch","id":1,"n":0,"b":[],"a":[[100,4,4],[200,5,5]]}""", sent[0]);
        Json.AssertLine("""{"type":"removed","id":1,"t":300}""", sent[1]);
    }

    /// <summary>What the engine can write to a device changes under its id: the batch it has
    /// pending goes first, then its device line with the new caps, holding what it holds, and
    /// input after it is later than its t. The same caps again send nothing; caps that read the
    /// device otherwise are no change one id may carry; and while detached nothing goes, the next
    /// snapshot declaring them.</summary>
    [TestMethod]
    public void ChangesWhatADeviceCanWriteUnderItsId()
    {
        long id = Add(t: 0);
        Attach(1, at: 0);
        Press(id, t: 100, 1);
        _ = _output.Take();
        Move(id, t: 200, 5, 5);

        Capabilities caps = Pad.Caps with { Rumble = WriteSupport.Write, TriggerRumble = WriteSupport.Write };
        _session.ChangeCaps(id, 300, caps);
        List<EngineMessage> sent = _output.Take();
        Assert.HasCount(2, sent);
        Json.AssertLine("""{"type":"batch","id":1,"n":1,"b":[],"a":[[200,5,5]]}""", sent[0]);
        DeviceMessage again = Json.As<DeviceMessage>(sent[1]);
        Assert.AreEqual(id, again.Id);
        Assert.AreEqual(300, again.T);
        Assert.AreEqual(caps, again.Caps);
        Expect.Strings(again.State.Held.Select(held => $"{held}"), "1");
        Expect.Strings(again.State.Axes.Select(axis => $"{axis}"), "5", "5");
        Assert.AreEqual(1, again.N);

        Press(id, t: 300, 2);
        Assert.AreEqual(301, Json.As<BatchMessage>(_output.Take().Single()).B[0][0]);

        _session.ChangeCaps(id, 400, caps);
        Assert.IsEmpty(_output.Take(), "the same caps again");
        Assert.ThrowsExactly<ArgumentException>(() => _session.ChangeCaps(id, 500, caps with { ReportRate = ReportRate.Reports }));

        Command("""{"type":"detach","req":2}""", at: 600);
        _ = _output.Take();
        _session.ChangeCaps(id, 700, Pad.Caps);
        Assert.IsEmpty(_output.Take());
        Attach(3, at: 800);
        Assert.AreEqual(Pad.Caps, _output.Take().OfType<DeviceMessage>().Single().Caps);
    }

    [TestMethod]
    public void ReportsARateOnceASecond()
    {
        long id = Add(t: 0);
        Attach(1, at: 0);
        _ = _output.Take();

        for (int t = 1; t <= 250; t++)
        {
            Move(id, t * 1_000, t, t, reports: 3);
        }

        _clock.Now = 999_999;
        _session.Tick();
        _ = _output.Take();

        _clock.Now = 1_000_000;
        _session.Tick();
        Json.AssertLine(
            """{"type":"rate","id":1,"t":1000000,"hz":750,"kind":"state_changes","windowUs":1000000}""",
            _output.Take().OfType<RateMessage>().Single());

        _clock.Now = 2_500_000;
        _session.Tick();
        Json.AssertLine(
            """{"type":"rate","id":1,"t":2500000,"hz":0,"kind":"state_changes","windowUs":1500000}""",
            _output.Take().Single());
    }

    /// <summary>Every change and row after a device line is later than its t, even when the
    /// backend reads twice inside one microsecond.</summary>
    [TestMethod]
    public void KeepsInputLaterThanTheDeviceLine()
    {
        long id = Add(t: 500);
        Attach(1, at: 500);
        _ = _output.Take();

        Press(id, t: 500, 0);
        Json.AssertLine("""{"type":"batch","id":1,"n":0,"b":[[501,0,1]],"a":[[501,0,0]]}""", _output.Take().Single());
    }

    /// <summary>A pad whose player lights the engine reads declares them and the colours it
    /// stores, and its state carries what its lights show once it has said, in the snapshot of
    /// every attach.</summary>
    [TestMethod]
    public void TheDeviceLineAndTheSnapshotCarryColoursAndPlayerLights()
    {
        long id = _session.AddDevice(Switch, 100, [], [0], new ExtrasState { PlayerLights = new PlayerLightsState { Lit = 1, Flashing = 0 } });
        long unread = _session.AddDevice(Switch with { Colours = null }, 150, [], [0]);
        Attach(1, at: 200);
        List<EngineMessage> snapshot = _output.Take();
        Json.AssertLine(
            $$$"""{"type":"device","id":{{{id}}},"t":100,{{{SwitchDeclaration}}},"state":{"held":[],"axes":[0],"playerLights":{"lit":1,"flashing":0}},"n":0,"stream":"thinned"}""",
            snapshot[1]);
        Json.AssertLine(
            $$"""{"type":"device","id":{{unread}},"t":150,{{SwitchDeclaration.Replace(SwitchColours, string.Empty, StringComparison.Ordinal)}},"state":{"held":[],"axes":[0]},"n":0,"stream":"thinned"}""",
            snapshot[2]);

        _session.PlayerLights(id, 300, 3, 4);
        _session.PlayerLights(unread, 310, 0, 15);
        Attach(2, at: 400);
        snapshot = _output.Take();
        Assert.AreEqual(new PlayerLightsState { Lit = 3, Flashing = 4 }, Json.As<DeviceMessage>(snapshot[1]).State.PlayerLights);
        Assert.AreEqual(new PlayerLightsState { Lit = 0, Flashing = 15 }, Json.As<DeviceMessage>(snapshot[2]).State.PlayerLights);
    }

    /// <summary>A batch carries what the player lights show as the latest reading since the batch
    /// before, never a row of them, and nothing of them while detached.</summary>
    [TestMethod]
    public void ABatchCarriesOnlyThePlayerLightsLatestReading()
    {
        long id = _session.AddDevice(Switch, 0, [], [0]);
        Attach(1, at: 0);
        _ = _output.Take();

        _session.PlayerLights(id, 100, 1, 0);
        _session.PlayerLights(id, 200, 3, 4);
        _clock.Now = EngineSession.BatchIntervalUs;
        _session.Tick();
        Json.AssertLine("""{"type":"batch","id":1,"n":0,"b":[],"a":[],"l":{"t":200,"lit":3,"flashing":4}}""", _output.Take().Single());

        _clock.Now = 2 * EngineSession.BatchIntervalUs;
        _session.Tick();
        Assert.IsEmpty(_output.Take(), "nothing new to say");

        Command("""{"type":"detach"}""", at: 40_000);
        _session.PlayerLights(id, 40_100, 0, 0);
        _clock.Now = 100_000;
        _session.Tick();
        Assert.IsEmpty(_output.Take());
        Attach(2, at: 100_000);
        Assert.AreEqual(new PlayerLightsState { Lit = 0, Flashing = 0 }, Json.As<DeviceMessage>(_output.Take()[1]).State.PlayerLights);
    }

    /// <summary>Player lights are only a declaring device's, and only those it has, none both lit
    /// and flashing.</summary>
    [TestMethod]
    public void PlayerLightsAreOnlyThoseADeviceDeclares()
    {
        long pad = Add(t: 0);
        long lights = _session.AddDevice(Switch, 0, [], [0]);
        Assert.ThrowsExactly<ArgumentException>(() => _session.PlayerLights(pad, 10, 1, 0));
        Assert.ThrowsExactly<ArgumentException>(() => _session.PlayerLights(lights, 10, 16, 0));
        Assert.ThrowsExactly<ArgumentException>(() => _session.PlayerLights(lights, 10, 1, 1));
        Assert.ThrowsExactly<ArgumentException>(() => _session.PlayerLights(lights, 10, -1, 0));
        Assert.ThrowsExactly<ArgumentException>(
            () => _session.AddDevice(Pad, 0, [], [0, 0], new ExtrasState { PlayerLights = new PlayerLightsState { Lit = 1, Flashing = 0 } }));
    }

    /// <summary>A pad with touch sensors, as the Steam Controller has, with one button and one
    /// axis.</summary>
    private static readonly DeviceDescription Sensing = new()
    {
        Vendor = 0x28de,
        Product = 0x1302,
        Bus = Bus.Usb,
        Buttons = [new ButtonInfo { Id = "south" }],
        Axes = [new AxisInfo { Id = "left_trigger", Raw = "[5]-[6]", Min = 0, Max = 32767, Center = 0, Inverted = false }],
        CapSense = new CapSenseInfo { Raw = "[3].4-[4].5", Sensors = [CapSense.LeftStick, CapSense.RightStick, CapSense.LeftGrip, CapSense.RightGrip] },
        Caps = new Capabilities { ButtonChanges = new CompleteButtonChanges(), ReportRate = ReportRate.Reports, CapSense = ExtraSupport.Read },
    };

    /// <summary>The touch sensors touched are in the device line's state, and a batch carries
    /// every change of them, each a row, never only the latest, and nothing of them while
    /// detached.</summary>
    [TestMethod]
    public void ABatchCarriesEveryChangeOfTheTouchSensors()
    {
        long id = _session.AddDevice(Sensing, 0, [], [0], new ExtrasState { CapSense = 0b0100 });
        Attach(1, at: 0);
        List<EngineMessage> snapshot = _output.Take();
        DeviceMessage device = Json.As<DeviceMessage>(snapshot[1]);
        Assert.AreEqual(0b0100, device.State.CapSense);
        Assert.AreEqual(Sensing.CapSense, device.CapSense);

        _session.CapSense(id, 100, 0b0110);
        _session.CapSense(id, 200, 0b0010);
        _clock.Now = EngineSession.BatchIntervalUs;
        _session.Tick();
        Json.AssertLine("""{"type":"batch","id":1,"n":0,"b":[],"a":[],"k":[[100,6],[200,2]]}""", _output.Take().Single());

        Command("""{"type":"detach"}""", at: 40_000);
        _session.CapSense(id, 40_100, 0);
        _clock.Now = 100_000;
        _session.Tick();
        Assert.IsEmpty(_output.Take());
        Attach(2, at: 100_000);
        Assert.AreEqual(0, Json.As<DeviceMessage>(_output.Take()[1]).State.CapSense);
    }

    /// <summary>Touch sensors are only a declaring device's, and only those it has, and its state
    /// has them exactly when it declares them.</summary>
    [TestMethod]
    public void TouchSensorsAreOnlyThoseADeviceDeclares()
    {
        long pad = Add(t: 0);
        long sensing = _session.AddDevice(Sensing, 0, [], [0], new ExtrasState { CapSense = 0 });
        Assert.ThrowsExactly<ArgumentException>(() => _session.CapSense(pad, 10, 1));
        Assert.ThrowsExactly<ArgumentException>(() => _session.CapSense(sensing, 10, 16));
        Assert.ThrowsExactly<ArgumentException>(() => _session.CapSense(sensing, 10, -1));
        Assert.ThrowsExactly<ArgumentException>(() => _session.AddDevice(Sensing, 0, [], [0]));
        Assert.ThrowsExactly<ArgumentException>(() => _session.AddDevice(Pad, 0, [], [0, 0], new ExtrasState { CapSense = 0 }));
    }

    [TestMethod]
    public void RepeatsStandingLogsAfterEveryAck()
    {
        _session.Log(LogLevel.Info, "Reading XInput through xinput1_4.dll.", standing: true);
        _session.Log(LogLevel.Info, "Once only.");
        Attach(1, at: 0);
        Attach(2, at: 0);

        string[] types = [.. _output.Take().Select(message => message.GetType().Name)];
        CollectionAssert.AreEqual(
            new[]
            {
                nameof(LogMessage), nameof(LogMessage),
                nameof(HelloMessage), nameof(AckMessage), nameof(LogMessage),
                nameof(HelloMessage), nameof(AckMessage), nameof(LogMessage),
            },
            types);
    }

    private long Add(long t, int[]? held = null, long[]? axes = null)
    {
        axes ??= [0, 0];
        long id = _session.AddDevice(Pad, t, held ?? [], axes);
        _sticks[id] = axes;
        return id;
    }

    /// <summary>A packet that only moves the stick.</summary>
    private void Move(long id, long t, long x, long y, int reports = 1)
    {
        _sticks[id] = [x, y];
        _session.Input(id, t, [], _sticks[id], reports);
    }

    private void Press(long id, long t, params int[] buttons) => Change(id, t, pressed: true, buttons);

    private void Release(long id, long t, params int[] buttons) => Change(id, t, pressed: false, buttons);

    /// <summary>A packet with these button changes, and the stick where it was.</summary>
    private void Change(long id, long t, bool pressed, int[] buttons) =>
        _session.Input(id, t, [.. buttons.Select(button => new ButtonChange(button, pressed))], _sticks[id], 1);

    private void Attach(uint req, long at) => Command($$"""{"type":"attach","req":{{req}}}""", at);

    private void Command(string json, long at) =>
        _session.Handle(new CommandLine(at, LineStatus.Complete, Encoding.UTF8.GetBytes(json)));
}
