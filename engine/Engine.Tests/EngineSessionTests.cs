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
            """{"type":"hello","req":42,"session":"5e55","protocol":"0.3","engine":"1.2.3","t":8000,"keyboard":false}""",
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
