namespace Engine.Core;

/// <summary>
/// The protocol's logic for one engine session: the devices, their state and change counts, the
/// pending batches, and the answers to commands. Everything runs on one thread, the session
/// loop's, which also drives the backend, so nothing here needs a lock, and every line reaches the
/// writer in the order it was made. That order is what keeps an attach's snapshot contiguous: its
/// lines are sent back to back, with no chance for another line to come between them.
///
/// Until the first attach, and after a detach, only answers and log lines are sent. The devices
/// are still read the whole time, so the next snapshot is exact.
/// </summary>
public sealed class EngineSession(
    IMessageOutput output,
    IEngineClock clock,
    string session,
    string engineVersion) : IBackendSink
{
    /// <summary>About 60 batches a second per device, when nothing sends one sooner.</summary>
    public const long BatchIntervalUs = 16_667;

    /// <summary>A rate line once a second per device.</summary>
    public const long RateIntervalUs = 1_000_000;

    // In id order, which is the order they appeared: ids only ever grow.
    private readonly List<Device> _devices = [];
    private readonly List<LogMessage> _standing = [];
    private long _lastId;
    private bool _attached;

    public bool Attached => _attached;

    /// <summary>Carries out one command line, and answers it.</summary>
    public void Handle(in CommandLine line)
    {
        CommandParseResult result;
        try
        {
            result = CommandParser.Parse(line);
        }
        catch (Exception)
        {
            // A last guard: this runs on the session thread, and an exception escaping it would
            // stop the engine and leave the page with nothing. The parser answers every mistake
            // itself, with an ack whenever the req is readable; what escapes it anyway was thrown
            // before the req could be trusted, so the answer goes to the log.
            result = new RejectedCommand(null, ReasonCode.InvalidCommand, "Skipped a command the engine could not read.");
        }

        switch (result)
        {
            case AcceptedCommand { Command: AttachCommand attach }:
                Attach(attach.Req, line.ReadAt);
                break;
            case AcceptedCommand { Command: DetachCommand detach }:
                Detach();
                if (detach.Req is uint detachReq)
                {
                    output.Send(new AckMessage { Req = detachReq, Ok = true, Code = ReasonCode.Ok });
                }

                break;
            case AcceptedCommand { Command: ClockCommand clockCommand }:
                output.Send(new ClockMessage { Req = clockCommand.Req, T = line.ReadAt });
                break;
            case AcceptedCommand { Command: StreamCommand stream }:
                SetStream(stream);
                break;
            case RejectedCommand { Req: uint req } rejected:
                output.Send(new AckMessage { Req = req, Ok = false, Code = rejected.Code });
                break;
            case RejectedCommand rejected:
                output.Send(new LogMessage
                {
                    Level = LogLevel.Warn,
                    Message = rejected.Message,
                    Code = rejected.Code,
                });
                break;
        }
    }

    /// <summary>Sends every batch and rate that is due. The loop calls it after each poll.</summary>
    public void Tick()
    {
        long now = clock.Now;
        foreach (Device device in _devices)
        {
            if (_attached && device.HasPending && now >= device.NextBatchAt)
            {
                SendBatch(device, now);
            }

            if (device.Rate is { } rate && now >= device.NextRateAt)
            {
                // Counted whether or not a page is attached; while detached the window closes
                // unsent, so the first rate after an attach covers at most a second.
                (long hz, long window) = rate.Take(now);
                device.NextRateAt = now + RateIntervalUs;
                if (_attached)
                {
                    output.Send(new RateMessage
                    {
                        Id = device.Id,
                        T = now,
                        Hz = hz,
                        Kind = device.RateKind,
                        WindowUs = window,
                    });
                }
            }
        }
    }

    public long AddDevice(DeviceDescription description, long t, ReadOnlySpan<int> held, ReadOnlySpan<long> axes)
    {
        ArgumentNullException.ThrowIfNull(description);
        if (description.Vendor.HasValue != description.Product.HasValue)
        {
            throw new ArgumentException("A device has both a vendor and a product id, or neither.", nameof(description));
        }

        if (axes.Length != description.Axes.Length)
        {
            throw new ArgumentException("A device's state has one value per declared axis.", nameof(axes));
        }

        var device = new Device(++_lastId, description, t, axes.ToArray());
        foreach (int index in held)
        {
            device.Held[index] = true;
        }

        _devices.Add(device);
        if (_attached)
        {
            output.Send(Declare(device));
        }

        return device.Id;
    }

    public void Input(long id, long t, ReadOnlySpan<ButtonChange> changes, ReadOnlySpan<long> axes, int reports)
    {
        Device device = Find(id);
        if (axes.Length != 0 && axes.Length != device.Axes.Length)
        {
            throw new ArgumentException("An axis row has one value per declared axis.", nameof(axes));
        }

        // Every change after a device line must be later than its t, and times never go back.
        // The backend reads the clock after the state the line carried, so this only matters
        // for two reads within one microsecond; it keeps the rule without dropping anything.
        t = Math.Max(t, Math.Max(device.T, device.DeclaredAt + 1));
        device.T = t;
        device.Rate?.Tick(reports);

        bool changed = false;
        foreach (ButtonChange change in changes)
        {
            // Changes alternate by construction: one that matches the state is no change at all.
            if (device.Held[change.Index] == change.Pressed)
            {
                continue;
            }

            device.Held[change.Index] = change.Pressed;
            device.N++;
            changed = true;
            if (_attached)
            {
                device.Changes.Add([t, change.Index, change.Pressed ? 1 : 0]);
            }
        }

        if (axes.Length != 0)
        {
            axes.CopyTo(device.Axes);
            if (_attached)
            {
                long[] row = new long[axes.Length + 1];
                row[0] = t;
                axes.CopyTo(row.AsSpan(1));
                device.Rows.Add(row);
            }
        }

        // A button change goes out at once, with the rows before it, rather than waiting up to a
        // frame behind the browser's own Gamepad API.
        if (changed && _attached)
        {
            SendBatch(device, clock.Now);
        }
    }

    public void Report(long id, long t, byte reportId, ReadOnlySpan<byte> data)
    {
        Device device = Find(id);
        if (!_attached)
        {
            return;
        }

        // A report may have its device line's time, since the report that gave the state is
        // passed on raw too, and times never go back within a batch's reports.
        t = Math.Max(t, Math.Max(device.DeclaredAt, device.LastReportAt));
        device.LastReportAt = t;
        device.Reports[reportId] = (t, data.ToArray());
    }

    public void RemoveDevice(long id, long t)
    {
        Device device = Find(id);
        _devices.Remove(device);
        if (_attached)
        {
            SendBatch(device, clock.Now);
            output.Send(new RemovedMessage { Id = id, T = Math.Max(t, device.T) });
        }
    }

    public void Log(LogLevel level, string message, ReasonCode? code = null, bool standing = false)
    {
        var line = new LogMessage { Level = level, Message = message, Code = code };
        if (standing)
        {
            _standing.Add(line with { });
        }

        output.Send(line);
    }

    private void Attach(uint req, long readAt)
    {
        _attached = true;
        output.Send(new HelloMessage
        {
            Req = req,
            Session = session,
            Protocol = EngineProtocol.Version,
            Engine = engineVersion,
            T = readAt,
            Keyboard = false,
        });

        long now = clock.Now;
        foreach (Device device in _devices)
        {
            // The snapshot's state already has these rows, and a new page never sees rows from
            // before its own snapshot.
            device.ClearPending();
            device.Thinning.Reset(device.Axes);
            device.Stream = StreamMode.Thinned;
            device.NextBatchAt = now + BatchIntervalUs;
            output.Send(Declare(device));
        }

        output.Send(new AckMessage { Req = req, Ok = true, Code = ReasonCode.Ok });

        foreach (LogMessage standing in _standing)
        {
            output.Send(standing with { });
        }
    }

    /// <summary>
    /// Sets a device's stream. Its pending batch goes first, sent as the stream it was read for,
    /// so everything before the device line comes before it; then the device line with the new
    /// stream, and the ack. While detached only the ack goes, and the next attach resets it.
    /// </summary>
    private void SetStream(StreamCommand command)
    {
        Device? device = _devices.Find(device => device.Id == command.Id);
        if (device is null)
        {
            output.Send(new AckMessage { Req = command.Req, Ok = false, Code = ReasonCode.InvalidCommand });
            return;
        }

        if (_attached && device.Stream != command.Stream)
        {
            SendBatch(device, clock.Now);
            device.Stream = command.Stream;
            output.Send(Declare(device));
        }
        else
        {
            device.Stream = command.Stream;
        }

        output.Send(new AckMessage { Req = command.Req, Ok = true, Code = ReasonCode.Ok });
    }

    private void Detach()
    {
        _attached = false;
        foreach (Device device in _devices)
        {
            device.ClearPending();
        }
    }

    private static DeviceMessage Declare(Device device)
    {
        device.DeclaredAt = device.T;
        DeviceDescription description = device.Description;
        int[] held = [.. Enumerable.Range(0, device.Held.Length).Where(index => device.Held[index])];
        return new DeviceMessage
        {
            Id = device.Id,
            T = device.T,
            Name = description.Name,
            Vendor = description.Vendor,
            Product = description.Product,
            Bus = description.Bus,
            Buttons = description.Buttons,
            Axes = description.Axes,
            Caps = description.Caps,
            State = new DeviceState { Held = held, Axes = [.. device.Axes] },
            N = device.N,
            Stream = device.Stream,
            Hid = description.Hid,
        };
    }

    private void SendBatch(Device device, long now)
    {
        device.NextBatchAt = now + BatchIntervalUs;
        if (!device.HasPending)
        {
            return;
        }

        // Every row goes through the thinning, which keeps the triggers' state, and a device asked
        // for its full stream then sends them all.
        List<long[]> thinned = device.Thinning.Thin(device.Rows);
        output.Send(new BatchMessage
        {
            Id = device.Id,
            N = device.N - device.Changes.Count,
            B = [.. device.Changes],
            A = device.Stream == StreamMode.Full ? [.. device.Rows] : [.. thinned],
            R = device.Reports.Count == 0
                ? null
                : [
                    .. device.Reports
                        .OrderBy(report => report.Value.T)
                        .Select(report => new WireReport
                        {
                            T = report.Value.T,
                            Id = report.Key,
                            Data = Convert.ToHexStringLower(report.Value.Data),
                        }),
                ],
        });
        device.ClearPending();
    }

    private Device Find(long id)
    {
        foreach (Device device in _devices)
        {
            if (device.Id == id)
            {
                return device;
            }
        }

        throw new ArgumentException($"No device has id {id}.", nameof(id));
    }

    private sealed class Device
    {
        public Device(long id, DeviceDescription description, long t, long[] axes)
        {
            Id = id;
            Description = description;
            T = t;
            DeclaredAt = t;
            Held = new bool[description.Buttons.Length];
            Axes = axes;
            Thinning = new Thinning(description.Axes, axes);
            if (description.Caps.ReportRate != ReportRate.None)
            {
                Rate = new RateCounter(t);
                RateKind = description.Caps.ReportRate switch
                {
                    ReportRate.Reports => RateKind.Reports,
                    ReportRate.StateChanges => RateKind.StateChanges,
                    _ => RateKind.Capped,
                };
            }

            NextRateAt = t + RateIntervalUs;
        }

        public long Id { get; }

        public DeviceDescription Description { get; }

        /// <summary>The time of the state below: when the device was last read with
        /// input.</summary>
        public long T { get; set; }

        /// <summary>The t of the device's latest device line.</summary>
        public long DeclaredAt { get; set; }

        public bool[] Held { get; }

        public long[] Axes { get; }

        /// <summary>How many button changes the device has made.</summary>
        public long N { get; set; }

        public StreamMode Stream { get; set; }

        /// <summary>Thins the rows as they go out, unless the stream is full.</summary>
        public Thinning Thinning { get; }

        /// <summary>Button changes and axis rows not yet sent, kept only while attached.</summary>
        public List<long[]> Changes { get; } = [];

        public List<long[]> Rows { get; } = [];

        /// <summary>The latest raw report of each report id since the last batch, kept only while
        /// attached.</summary>
        public Dictionary<byte, (long T, byte[] Data)> Reports { get; } = [];

        /// <summary>The time of the latest raw report, which the next may not go back
        /// from.</summary>
        public long LastReportAt { get; set; }

        public bool HasPending => Changes.Count != 0 || Rows.Count != 0 || Reports.Count != 0;

        public long NextBatchAt { get; set; }

        public RateCounter? Rate { get; }

        public RateKind RateKind { get; }

        public long NextRateAt { get; set; }

        public void ClearPending()
        {
            Changes.Clear();
            Rows.Clear();
            Reports.Clear();
        }
    }
}
