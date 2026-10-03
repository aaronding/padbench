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
/// so the device is removed and declared again under a new id, as the protocol asks. A report the
/// decoder cannot read, damaged or of an unknown id, is still passed on raw and counted.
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

    // The touch and motion values and battery reading as last sent, and where a report's are
    // read into, sized for the format's extras.
    private long[] _touch = [];
    private long[] _readTouch = [];
    private long[] _motion = [];
    private long[] _readMotion = [];
    private (long Level, BatteryStatus Status) _battery;
    private (long Level, BatteryStatus Status) _readBattery;

    public HidPad(PadModel model, string? name, HidDescription hid)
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
    }

    /// <summary>The device's id in the session, or 0 before its first readable report.</summary>
    public long Id { get; private set; }

    /// <summary>How the pad is connected, from its descriptor.</summary>
    public Bus Bus => _bus ?? Bus.Unknown;

    /// <summary>
    /// Declares the pad's sticks from now on by its own calibration, each stick axis's range, which
    /// its handshake read, where its model declares them so (see <see cref="PadModel.Calibrate"/>).
    /// A pad already declared keeps what it was declared with until it is declared again.
    /// </summary>
    public void Calibrate(IReadOnlyList<AxisRange> sticks)
    {
        ArgumentNullException.ThrowIfNull(sticks);
        if (_model.Calibrate is { } calibrate)
        {
            _model = calibrate(sticks);
        }
    }

    /// <summary>One report, read at <paramref name="t"/>: its id, and the bytes after the
    /// id.</summary>
    public void Take(IBackendSink sink, long t, byte reportId, ReadOnlySpan<byte> data)
    {
        ArgumentNullException.ThrowIfNull(sink);
        _lastAt = t;
        ReportFormat? format = _model.FormatOf(reportId, data.Length, _bus);
        if (format is null || !Read(format, data))
        {
            // Not a report the decoder reads, or a damaged one: raw and counted, nothing more.
            if (Id != 0)
            {
                sink.Input(Id, t, [], [], 1);
                sink.Report(Id, t, reportId, data);
            }

            return;
        }

        ReadExtras(format, data);
        if (format != _format)
        {
            Declare(sink, format, t);
            sink.Report(Id, t, reportId, data);
            return;
        }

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

        // The report's touch and motion go first, so a press it carries, which goes out at once,
        // takes them in the same batch.
        if (format.Extras is not null)
        {
            SendExtras(sink, t);
        }

        sink.Input(Id, t, CollectionsMarshal.AsSpan(_changes), moved ? _axes : [], 1);
        sink.Report(Id, t, reportId, data);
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
    /// Removes a pad that reports continuously but has sent nothing for <see cref="SilentUs"/> by
    /// <paramref name="now"/>, which releases whatever it held, such as the PS button held to turn
    /// it off. Its reader keeps reading, so a pad turned on again comes back under a new id.
    /// Returns whether it removed the pad.
    /// </summary>
    public bool RemoveIfSilent(IBackendSink sink, long now)
    {
        if (Id == 0 || !_model.Continuous || now - _lastAt < SilentUs)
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
            _readAxes = new long[format.Axes.Count];
        }

        return format.Read(data, _read, _readAxes);
    }

    /// <summary>Reads a report's touch, motion and battery into the scratch state, sized for
    /// <paramref name="format"/>'s extras; nothing for a format without them.</summary>
    private void ReadExtras(ReportFormat format, ReadOnlySpan<byte> data)
    {
        IReportExtras? extras = format.Extras;
        int touch = extras?.Touch is { } info ? info.Contacts * 3 : 0;
        int motion = extras?.Motion is { } sensors ? (sensors.Clock is null ? 6 : 7) : 0;
        if (_readTouch.Length != touch)
        {
            _readTouch = new long[touch];
        }

        if (_readMotion.Length != motion)
        {
            _readMotion = new long[motion];
        }

        if (extras is not null)
        {
            extras.Read(data, _readTouch, _readMotion, out long level, out BatteryStatus status);
            _readBattery = (level, status);
        }
    }

    /// <summary>Sends each of touch, motion and the battery that changed since it was last
    /// sent.</summary>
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
        IReportExtras? extras = format.Extras;
        int[] held = [.. Enumerable.Range(0, _held.Length).Where(i => _held[i])];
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
                Caps = new Capabilities
                {
                    ButtonChanges = new CompleteButtonChanges(),
                    ReportRate = ReportRate.Reports,
                    Touch = Support(format, e => e.Touch),
                    Motion = Support(format, e => e.Motion),
                    Battery = Support(format, e => e.Battery),
                    Rumble = OutputSupport(format, _ => true),
                    Light = OutputSupport(format, sets => sets.Light),
                    Players = OutputSupport(format, sets => sets.Players),
                    Triggers = OutputSupport(format, sets => sets.Triggers),
                },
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
            });
    }
}
