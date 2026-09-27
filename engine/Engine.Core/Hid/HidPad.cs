using System.Runtime.InteropServices;

namespace Engine.Core.Hid;

/// <summary>
/// One HID pad the engine decodes, turned from raw reports into what the session is told: the
/// device, declared on its first report the decoder can read; its button changes and axis rows;
/// every report, raw, for the raw report view; and one report more for its rate each time. It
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
    private readonly PadModel _model;
    private readonly Bus? _bus;
    private readonly string? _name;
    private readonly HidDescription _hid;

    private ReportFormat? _format;
    private bool[] _held = [];
    private bool[] _read = [];
    private long[] _axes = [];
    private long[] _readAxes = [];
    private readonly List<ButtonChange> _changes = [];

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

    /// <summary>One report, read at <paramref name="t"/>: its id, and the bytes after the
    /// id.</summary>
    public void Take(IBackendSink sink, long t, byte reportId, ReadOnlySpan<byte> data)
    {
        ArgumentNullException.ThrowIfNull(sink);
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

        sink.Input(Id, t, CollectionsMarshal.AsSpan(_changes), moved ? _axes : [], 1);
        sink.Report(Id, t, reportId, data);
    }

    /// <summary>The pad is gone.</summary>
    public void Remove(IBackendSink sink, long t)
    {
        ArgumentNullException.ThrowIfNull(sink);
        if (Id != 0)
        {
            sink.RemoveDevice(Id, t);
            Id = 0;
        }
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

    /// <summary>Declares the pad with <paramref name="format"/>'s controls, in the state just
    /// read, removing it first if it was declared with another format's.</summary>
    private void Declare(IBackendSink sink, ReportFormat format, long t)
    {
        Remove(sink, t);
        _format = format;
        _held = (bool[])_read.Clone();
        _axes = (long[])_readAxes.Clone();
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
                Caps = new Capabilities { ButtonChanges = new CompleteButtonChanges(), ReportRate = ReportRate.Reports },
                Hid = _hid,
            },
            t,
            held,
            _axes);
    }
}
