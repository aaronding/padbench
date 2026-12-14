using System.Runtime.InteropServices;

namespace Engine.Core.Hid;

/// <summary>
/// One HID pad the engine decodes, turned from raw reports into what the session is told: the
/// device, declared on its first report the decoder can read; its button changes and axis rows;
/// its touch and motion rows and battery readings, each only when it changed; every report, raw,
/// for the raw report view; and one report more for its rate each time. It
/// knows nothing of how reports are read, so the tests feed it the captures in
/// shared/fixtures/hid/, and the Windows reader feeds it what <c>ReadFile</c> returns.
///
/// Which format a report is in follows <see cref="PadModel.FormatOf"/>: on the bus the descriptor
/// gives, never by a report's length alone, since Windows pads a Bluetooth DualSense's reduced
/// report to the length of its full one. A report in another format than the one the pad was
/// declared with, such as a Bluetooth Sony pad switched to its full report, changes the controls,
/// so the device is removed and declared again under a new id, as the protocol asks; but another
/// of a generic pad's report ids declares the very same controls, reading its own of them (see
/// <see cref="Generic"/>), so it is read as the pad's own, and an axis only another report carries
/// rests at its centre until that report comes. A report the decoder cannot read, damaged or of an
/// unknown id, is still passed on raw and counted.
///
/// A model that sends its full report only once a host has shaken hands with it, as the Switch Pro
/// Controller does, gives the pad a link (see <see cref="IPadLink"/>), which takes every report:
/// while its handshake runs, every report is the link's alone, and the pad is declared on its first
/// report after, its sticks by the calibration the handshake read, with the colours it read and
/// its player lights, which a batch carries again whenever the pad says they changed. The reader
/// drives the link, writing what it asks for.
/// </summary>
public sealed class HidPad
{
    /// <summary>How long a pad that reports continuously may send nothing before it is taken as
    /// gone, in microseconds.</summary>
    public const long SilentUs = 1_000_000;

    private PadModel _model;
    private readonly Bus? _bus;
    private readonly string? _name;
    private readonly HidDescription _hid;

    private ReportFormat? _format;
    private long _lastAt;
    private bool[] _held = [];
    private bool[] _read = [];
    private long[] _axes = [];
    private long[] _readAxes = [];
    private readonly List<ButtonChange> _changes = [];

    // The touch and motion values, battery reading and touch sensors touched as last sent, and
    // where a report's are read into, sized for the format's extras.
    private long[] _touch = [];
    private long[] _readTouch = [];
    private long[] _motion = [];
    private long[] _readMotion = [];
    private (long Level, BatteryStatus Status) _battery;
    private (long Level, BatteryStatus Status) _readBattery;
    private int _capsense;
    private int _readCapSense;

    // Whether its sticks are declared by what its link read; whether it was declared with player
    // lights; and what they showed as last sent.
    private bool _calibrated;
    private bool _readsLights;
    private PlayerLightsState? _lights;

    // Whether the engine can play tones on its actuators, or set its player lights, through
    // something beside its reports and its link, as its reader says (see SetTones and SetPlayers).
    private WriteSupport _tones = WriteSupport.None;
    private WriteSupport _players = WriteSupport.None;

    /// <summary>A pad of <paramref name="model"/>, its descriptor's input reports in
    /// <paramref name="hid"/> and its output reports in <paramref name="outputs"/>, each id to its
    /// length in bytes after the id, which a model's link writes by.</summary>
    public HidPad(PadModel model, string? name, HidDescription hid, IReadOnlyDictionary<byte, int>? outputs = null)
    {
        ArgumentNullException.ThrowIfNull(model);
        ArgumentNullException.ThrowIfNull(hid);
        _model = model;
        _name = name;
        _hid = hid;
        var declared = new Dictionary<byte, int>();
        foreach (HidTopLevel collection in hid.Collections)
        {
            foreach (int[] report in collection.InputReports)
            {
                declared[(byte)report[0]] = report[1];
            }
        }

        _bus = model.BusOf(declared);
        Link = model.Link?.Invoke(Bus, outputs ?? new Dictionary<byte, int>());
    }

    /// <summary>The device's id in the session, or 0 before its first readable report.</summary>
    public long Id { get; private set; }

    /// <summary>How the pad is connected, from its descriptor.</summary>
    public Bus Bus => _bus ?? Bus.Unknown;

    /// <summary>The pad's link, where its model has one, which its reader drives.</summary>
    public IPadLink? Link { get; }

    /// <summary>Whether the pad sent anything while its link's handshake ran.</summary>
    public bool Heard { get; private set; }

    /// <summary>One report, read at <paramref name="t"/>: its id, and the bytes after the
    /// id.</summary>
    public void Take(IBackendSink sink, long t, byte reportId, ReadOnlySpan<byte> data)
    {
        ArgumentNullException.ThrowIfNull(sink);
        _lastAt = t;
        if (Link is { } link)
        {
            // While its handshake runs, every report is its link's alone; after, the link still
            // takes each, for what the pad says of its player lights and its motion.
            bool shaking = !link.Done;
            link.Take(t, reportId, data);
            if (shaking)
            {
                Heard = true;
                return;
            }

            // Its sticks are declared from now on by the calibration the handshake read.
            if (!_calibrated)
            {
                _calibrated = true;
                if (link.Sticks is { } sticks && _model.Calibrate is { } calibrate)
                {
                    _model = calibrate(sticks);
                }
            }
        }

        ReportFormat? format = _model.FormatOf(reportId, data.Length, _bus);
        if (format is null || !Read(format, data))
        {
            // Not a report the decoder reads, or a damaged one, such as a reply to the link: raw
            // and counted, after what it says of the player lights.
            if (Id != 0)
            {
                SendLights(sink, t);
                sink.Input(Id, t, [], [], 1);
                sink.Report(Id, t, reportId, data);
            }

            return;
        }

        bool declares = format != _format && !SameControls(format, _format);
        ReadExtras(format, data, declares);
        if (declares)
        {
            Declare(sink, format, t);
            sink.Report(Id, t, reportId, data);
            return;
        }

        _format = format;
        _changes.Clear();
        for (int i = 0; i < _read.Length; i++)
        {
            if (_read[i] != _held[i])
            {
                _changes.Add(new ButtonChange(i, _read[i]));
                _held[i] = _read[i];
            }
        }

        // A row only when an axis moved, so a still pad reporting a thousand times a second sends
        // its buttons' changes and its rate, not a thousand identical rows.
        bool moved = !_readAxes.AsSpan().SequenceEqual(_axes);
        if (moved)
        {
            _readAxes.CopyTo(_axes, 0);
        }

        // The report's touch, motion and player lights go first, so a press it carries, which goes
        // out at once, takes them in the same batch.
        if (format.Extras is not null)
        {
            SendExtras(sink, t);
        }

        SendLights(sink, t);
        sink.Input(Id, t, CollectionsMarshal.AsSpan(_changes), moved ? _axes : [], 1);
        sink.Report(Id, t, reportId, data);
    }

    /// <summary>
    /// Says whether the engine can play tones on the pad's actuators through something beside its
    /// reports, as its reader finds a DualSense's audio over USB, which it looks at again at every
    /// scan (see docs/plan.md, The DualSense's haptics); a pad with a link plays its own. A change
    /// changes the pad's caps, under the same id, so its device line says so; before its first
    /// readable report, the pad is declared with it then.
    /// </summary>
    public void SetTones(IBackendSink sink, WriteSupport tones, long t)
    {
        ArgumentNullException.ThrowIfNull(sink);
        if (tones == _tones)
        {
            return;
        }

        _tones = tones;
        if (Id != 0 && _format is { } format)
        {
            sink.ChangeCaps(Id, t, Caps(format));
        }
    }

    /// <summary>
    /// Says whether the engine can set the pad's player lights through something beside its
    /// reports and its link, as its reader reaches a Switch 2 Pro Controller's second interface
    /// through WinUSB (see docs/plan.md, The Switch 2 Pro Controller). A change changes the pad's
    /// caps, under the same id, as <see cref="SetTones"/> does.
    /// </summary>
    public void SetPlayers(IBackendSink sink, WriteSupport players, long t)
    {
        ArgumentNullException.ThrowIfNull(sink);
        if (players == _players)
        {
            return;
        }

        _players = players;
        if (Id != 0 && _format is { } format)
        {
            sink.ChangeCaps(Id, t, Caps(format));
        }
    }

    /// <summary>
    /// Declares the pad's sticks from now on by a calibration read apart from its reports, as a
    /// Switch 2 Pro Controller's setup reads it from its memory (see <see cref="Switch2Setup"/>):
    /// each stick axis's range, in the order its model declares them. A pad declared already is
    /// declared again by its next report, under a new id, as for any change of its controls.
    /// </summary>
    public void Calibrate(IReadOnlyList<AxisRange> sticks)
    {
        ArgumentNullException.ThrowIfNull(sticks);
        if (_model.Calibrate is { } calibrate)
        {
            _model = calibrate(sticks);
            _calibrated = true;
        }
    }

    /// <summary>The pad is gone. A report after this declares it anew, under a new id.</summary>
    public void Remove(IBackendSink sink, long t)
    {
        ArgumentNullException.ThrowIfNull(sink);
        _format = null;
        if (Id != 0)
        {
            sink.RemoveDevice(Id, t);
            Id = 0;
        }
    }

    /// <summary>
    /// Removes a pad whose reports are in a format it sends all the time
    /// (<see cref="ReportFormat.Continuous"/>) but that has sent nothing for
    /// <see cref="SilentUs"/> by <paramref name="now"/>, which releases whatever it held, such as
    /// the PS button held to turn it off. Its reader keeps reading, so a pad turned on again comes
    /// back under a new id. Returns whether it removed the pad.
    /// </summary>
    public bool RemoveIfSilent(IBackendSink sink, long now)
    {
        if (Id == 0 || _format is not { Continuous: true } || now - _lastAt < SilentUs)
        {
            return false;
        }

        Remove(sink, now);
        return true;
    }

    /// <summary>Reads a report of <paramref name="format"/> into the scratch state, sized for it;
    /// false for a damaged one.</summary>
    private bool Read(ReportFormat format, ReadOnlySpan<byte> data)
    {
        if (_read.Length != format.Buttons.Count)
        {
            _read = new bool[format.Buttons.Count];
        }

        if (_readAxes.Length != format.Axes.Count)
        {
            _readAxes = [.. format.Axes.Select(axis => axis.Center)];
        }

        return format.Read(data, _read, _readAxes);
    }

    /// <summary>Whether two formats declare the very same controls, as a generic pad's report ids
    /// do, each reading its own of them: a pad declared in one reads a report of the other without
    /// being declared again.</summary>
    private static bool SameControls(ReportFormat format, ReportFormat? other) =>
        other is not null && format.Buttons == other.Buttons && format.Axes == other.Axes;

    /// <summary>
    /// Reads a report's touch, motion, battery and touch sensors into the scratch state, sized for
    /// <paramref name="format"/>'s extras; nothing for a format without them. For a pad about to
    /// be declared, with <paramref name="fresh"/>, they start afresh, as
    /// web/src/lib/input/hid/reader.ts's <c>extrasFor</c> starts them, and stay so until a report
    /// says otherwise: no finger down, the motion at 0 and the battery's status unknown, for a pad
    /// whose touch or battery comes in another report than the one it is declared from, as the
    /// Steam Controller's battery does (see <see cref="Steam"/>).
    /// </summary>
    private void ReadExtras(ReportFormat format, ReadOnlySpan<byte> data, bool fresh)
    {
        IReportExtras? extras = format.Extras;
        int touch = extras?.Touch is { } info ? info.Contacts * 3 : 0;
        int motion = extras?.Motion is { } sensors ? (sensors.Clock is null ? 6 : 7) : 0;
        if (fresh || _readTouch.Length != touch)
        {
            _readTouch = new long[touch];
            for (int i = 0; i < touch; i += 3)
            {
                _readTouch[i] = -1;
            }
        }

        if (fresh || _readMotion.Length != motion)
        {
            _readMotion = new long[motion];
        }

        if (fresh)
        {
            _readBattery = (0, BatteryStatus.Unknown);
            _readCapSense = 0;
        }

        extras?.Read(data, _readTouch, _readMotion, ref _readBattery.Level, ref _readBattery.Status);
        extras?.ReadCapSense(data, ref _readCapSense);
    }

    /// <summary>Sends each of touch, motion, the battery and the touch sensors that changed since it
    /// was last sent.</summary>
    private void SendExtras(IBackendSink sink, long t)
    {
        if (!_readTouch.AsSpan().SequenceEqual(_touch))
        {
            _readTouch.CopyTo(_touch, 0);
            sink.Touch(Id, t, _touch);
        }

        if (!_readMotion.AsSpan().SequenceEqual(_motion))
        {
            _readMotion.CopyTo(_motion, 0);
            sink.Motion(Id, t, _motion);
        }

        if (_format!.Extras!.Battery is not null && _readBattery != _battery)
        {
            _battery = _readBattery;
            sink.Battery(Id, t, _battery.Level, _battery.Status);
        }

        if (_format.Extras.CapSense is not null && _readCapSense != _capsense)
        {
            _capsense = _readCapSense;
            sink.CapSense(Id, t, _capsense);
        }
    }

    /// <summary>Sends what the pad's player lights show, where it was declared with them and its
    /// link heard something new since they were last sent.</summary>
    private void SendLights(IBackendSink sink, long t)
    {
        if (_readsLights && Link?.PlayerLights is { } lights && lights != _lights)
        {
            _lights = lights;
            sink.PlayerLights(Id, t, lights.Lit, lights.Flashing);
        }
    }

    /// <summary>Whether the pad in <paramref name="format"/> reads an extra (<c>read</c>), has it
    /// only in the full report a reduced one is switched to (<c>after_switch</c>), or not at
    /// all.</summary>
    private ExtraSupport Support(ReportFormat format, Func<IReportExtras, object?> extra)
    {
        if (format.Extras is { } extras && extra(extras) is not null)
        {
            return ExtraSupport.Read;
        }

        return format.Reduced && _model.Formats.Any(other => other.Extras is { } more && extra(more) is not null)
            ? ExtraSupport.AfterSwitch
            : ExtraSupport.None;
    }

    /// <summary>Whether the engine can write a part of the pad's output report in
    /// <paramref name="format"/>: <c>write</c> when its model's report sets it on its bus,
    /// <c>after_switch</c> in a reduced report, since the write switches the pad to its full one,
    /// and <c>none</c> otherwise.</summary>
    private WriteSupport OutputSupport(ReportFormat format, Func<OutputSets, bool> part)
    {
        if (_model.Output is not { } output || output.Length(Bus) is null || !part(output.Sets))
        {
            return WriteSupport.None;
        }

        return format.Reduced ? WriteSupport.AfterSwitch : WriteSupport.Write;
    }

    /// <summary>Whether the engine can set a part through the pad's link: <c>write</c> where the
    /// link can, as the descriptor's output reports allow, and <c>none</c> otherwise, as for a pad
    /// with no link.</summary>
    private WriteSupport LinkSupport(LinkWrites part) => Link?.Can(part) == true ? WriteSupport.Write : WriteSupport.None;

    /// <summary>What the engine reads of the pad in <paramref name="format"/>, and what it can
    /// write to it.</summary>
    private Capabilities Caps(ReportFormat format) => new()
    {
        ButtonChanges = new CompleteButtonChanges(),
        ReportRate = ReportRate.Reports,
        Touch = Support(format, e => e.Touch),
        Motion = Support(format, e => e.Motion),
        Battery = Support(format, e => e.Battery),
        Rumble = Link is null ? OutputSupport(format, _ => true) : LinkSupport(LinkWrites.Motors),
        Light = Link is null ? OutputSupport(format, sets => sets.Light) : WriteSupport.None,
        Players = _players != WriteSupport.None ? _players
            : Link is null ? OutputSupport(format, sets => sets.Players) : LinkSupport(LinkWrites.Players),
        Triggers = Link is null ? OutputSupport(format, sets => sets.Triggers) : WriteSupport.None,
        Home = LinkSupport(LinkWrites.Home),
        Tones = Link is null ? _tones : LinkSupport(LinkWrites.Tones),
        PlayerLights = _readsLights ? ExtraSupport.Read : ExtraSupport.None,
        CapSense = format.Extras?.CapSense is null ? null : ExtraSupport.Read,
    };

    /// <summary>Declares the pad with <paramref name="format"/>'s controls, in the state just
    /// read, removing it first if it was declared with another format's.</summary>
    private void Declare(IBackendSink sink, ReportFormat format, long t)
    {
        Remove(sink, t);
        _format = format;
        _held = (bool[])_read.Clone();
        _axes = (long[])_readAxes.Clone();
        _touch = (long[])_readTouch.Clone();
        _motion = (long[])_readMotion.Clone();
        _battery = _readBattery;
        _capsense = _readCapSense;
        IReportExtras? extras = format.Extras;
        int[] held = [.. Enumerable.Range(0, _held.Length).Where(i => _held[i])];

        // A pad with a link reads what its player lights show, where its model says how many it
        // has, and is written to through the link alone, which sets no light bar or triggers.
        PlayerLightsInfo? lights = Link is null ? null : _model.PlayerLights;
        _readsLights = lights is not null;
        _lights = _readsLights ? Link!.PlayerLights : null;
        Id = sink.AddDevice(
            new DeviceDescription
            {
                Name = _name,
                Vendor = _model.Vendor,
                Product = _model.Product,
                Bus = Bus,
                Buttons = [.. format.Buttons],
                Axes = [.. format.Axes],
                Touch = extras?.Touch,
                Motion = extras?.Motion,
                Battery = extras?.Battery,
                PlayerLights = lights,
                CapSense = extras?.CapSense,
                Colours = Link?.Colours,
                Caps = Caps(format),
                Hid = _hid,
            },
            t,
            held,
            _axes,
            new ExtrasState
            {
                Touch = extras?.Touch is null ? null : [.. _touch],
                Motion = extras?.Motion is null ? null : [.. _motion],
                Battery = extras?.Battery is null ? null : new BatteryState { Level = _battery.Level, Status = _battery.Status },
                PlayerLights = _lights,
                CapSense = extras?.CapSense is null ? null : _capsense,
            });
    }
}
