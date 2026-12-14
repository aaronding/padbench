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
///
/// Keyboard capture, when the engine has one, runs only between a keyboard command with keys and
/// the next without; the keyboard is then one more device, declared from the map.
///
/// A rumble or a tone runs until its duration has passed, whatever the page does: the session
/// keeps the stop by the physical pad, not its id, turns the motors off on the first tick that
/// finds it due, and turns off every pad still rumbling when the engine stops, so a reload or a
/// crash never leaves a pad rumbling. Lights and trigger effects stay as the page set them until it
/// sets them again, and as the engine stops it puts back the lights and sets off the triggers it
/// set, by physical pad too.
/// </summary>
public sealed class EngineSession(
    IMessageOutput output,
    IEngineClock clock,
    string session,
    string engineVersion,
    IKeyboardCapture? keyboard = null,
    IPadOutputs? outputs = null) : IBackendSink
{
    /// <summary>About 60 batches a second per device, when nothing sends one sooner.</summary>
    public const long BatchIntervalUs = 16_667;

    /// <summary>A rate line once a second per device.</summary>
    public const long RateIntervalUs = 1_000_000;

    /// <summary>What a write could not do, for the log line that says why.</summary>
    private const string Rumbles = "Rumble could not start";
    private const string Lights = "The lights could not be set";
    private const string Triggers = "The trigger effect could not be set";
    private const string Tones = "The tone could not play";

    // In id order, which is the order they appeared: ids only ever grow.
    private readonly List<Device> _devices = [];
    private readonly List<LogMessage> _standing = [];
    private long _lastId;
    private bool _attached;

    /// <summary>The keyboard's device while capture is on, and which capture its changes must
    /// come from: one more for every map.</summary>
    private KeyboardDevice? _keyboard;
    private int _keyboardGeneration;

    private readonly RumbleSchedule _rumbles = new();

    /// <summary>The pads whose lights or triggers the engine set, to put back as it stops.</summary>
    private readonly HashSet<IPadOutput> _written = new(ReferenceEqualityComparer.Instance);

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
            case AcceptedCommand { Command: KeyboardCommand keys }:
                SetKeyboard(keys);
                break;
            case AcceptedCommand { Command: RumbleCommand motors }:
                SetRumble(motors);
                break;
            case AcceptedCommand { Command: LightCommand lights }:
                SetLights(lights);
                break;
            case AcceptedCommand { Command: TriggerCommand trigger }:
                SetTrigger(trigger);
                break;
            case AcceptedCommand { Command: ToneCommand tone }:
                SetTone(tone);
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

    /// <summary>Sends every batch and rate that is due, and stops every rumble that is. The loop
    /// calls it after each poll.</summary>
    public void Tick()
    {
        TakeKeys();
        long now = clock.Now;
        _rumbles.Stop(now);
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

    public long AddDevice(DeviceDescription description, long t, ReadOnlySpan<int> held, ReadOnlySpan<long> axes, ExtrasState? extras = null)
    {
        ArgumentNullException.ThrowIfNull(description);
        extras ??= new ExtrasState();
        if (description.Vendor.HasValue != description.Product.HasValue)
        {
            throw new ArgumentException("A device has both a vendor and a product id, or neither.", nameof(description));
        }

        if (axes.Length != description.Axes.Length)
        {
            throw new ArgumentException("A device's state has one value per declared axis.", nameof(axes));
        }

        if (extras.Touch?.Length != TouchValues(description.Touch)
            || extras.Motion?.Length != MotionValues(description.Motion)
            || (extras.Battery is null) != (description.Battery is null))
        {
            throw new ArgumentException("A device's state has its touch, motion and battery exactly when it declares them.", nameof(extras));
        }

        if (extras.PlayerLights is { } lights && !Shows(description.PlayerLights, lights.Lit, lights.Flashing))
        {
            throw new ArgumentException("A device's state has its player lights only when it declares them, and only those it has.", nameof(extras));
        }

        if ((extras.CapSense is null) != (description.CapSense is null) || (extras.CapSense is int touched && !Senses(description.CapSense, touched)))
        {
            throw new ArgumentException("A device's state has its touch sensors exactly when it declares them, and only those it has.", nameof(extras));
        }

        var device = new Device(++_lastId, description, t, axes.ToArray(), extras);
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

        t = Advance(device, t);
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
                device.Rows.Add(Row(t, axes));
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

    public void Touch(long id, long t, ReadOnlySpan<long> values)
    {
        Device device = Find(id);
        if (device.Touch is null || values.Length != device.Touch.Length)
        {
            throw new ArgumentException("A touch row has three values for each declared contact.", nameof(values));
        }

        t = Advance(device, t);
        values.CopyTo(device.Touch);
        if (_attached)
        {
            device.TouchRows.Add(Row(t, values));
        }
    }

    public void Motion(long id, long t, ReadOnlySpan<long> values)
    {
        Device device = Find(id);
        if (device.Motion is null || values.Length != device.Motion.Length)
        {
            throw new ArgumentException("A motion row has the values its declaration gives.", nameof(values));
        }

        t = Advance(device, t);
        values.CopyTo(device.Motion);
        if (_attached)
        {
            device.MotionRows.Add(Row(t, values));
        }
    }

    public void Battery(long id, long t, long level, BatteryStatus status)
    {
        Device device = Find(id);
        if (device.Description.Battery is not { } battery || level < 0 || level > battery.Max)
        {
            throw new ArgumentException("A battery's level is from 0 to its declared most.", nameof(level));
        }

        t = Advance(device, t);
        device.Battery = new BatteryState { Level = level, Status = status };
        if (_attached)
        {
            // Only the latest goes: the battery is state, not a stream.
            device.PendingBattery = new BatteryReading { T = t, Level = level, Status = status };
        }
    }

    public void PlayerLights(long id, long t, int lit, int flashing)
    {
        Device device = Find(id);
        if (!Shows(device.Description.PlayerLights, lit, flashing))
        {
            throw new ArgumentException("A device's player lights are those it declares, each lit or flashing, never both.", nameof(lit));
        }

        t = Advance(device, t);
        device.PlayerLights = new PlayerLightsState { Lit = lit, Flashing = flashing };
        if (_attached)
        {
            // Only the latest goes: the player lights are state, as the battery is.
            device.PendingLights = new PlayerLightsReading { T = t, Lit = lit, Flashing = flashing };
        }
    }

    public void CapSense(long id, long t, int touched)
    {
        Device device = Find(id);
        if (!Senses(device.Description.CapSense, touched))
        {
            throw new ArgumentException("A device's touch sensors touched are those it declares.", nameof(touched));
        }

        t = Advance(device, t);
        device.CapSense = touched;
        if (_attached)
        {
            // Every change goes, as button changes do: a touch can be shorter than a batch.
            device.CapSenseRows.Add([t, touched]);
        }
    }

    /// <summary>
    /// What the engine can write to a device changed: the batch it has pending goes first, as it
    /// was read, then its device line with the new caps at <paramref name="t"/>, so the page knows
    /// what it can write from there on. While detached, the next attach's snapshot declares them.
    /// </summary>
    public void ChangeCaps(long id, long t, Capabilities caps)
    {
        ArgumentNullException.ThrowIfNull(caps);
        Device device = Find(id);
        Capabilities declared = device.Description.Caps;
        if (caps == declared)
        {
            return;
        }

        Capabilities reads = caps with
        {
            Rumble = declared.Rumble,
            Light = declared.Light,
            Players = declared.Players,
            Triggers = declared.Triggers,
            Home = declared.Home,
            Tones = declared.Tones,
            TriggerRumble = declared.TriggerRumble,
        };
        if (reads != declared)
        {
            throw new ArgumentException("Only what the engine can write to a device may change under its id.", nameof(caps));
        }

        if (_attached)
        {
            SendBatch(device, clock.Now);
        }

        _ = Advance(device, t);
        device.Description = device.Description with { Caps = caps };
        if (_attached)
        {
            output.Send(Declare(device));
        }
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

    /// <summary>Turns off every pad still rumbling or playing a tone, and puts back the lights and
    /// sets off the triggers the engine set. The loop calls it as the engine stops, while the
    /// backends can still reach the pads.</summary>
    public void PutBack()
    {
        _rumbles.StopAll();
        foreach (IPadOutput target in _written)
        {
            target.PutBack();
        }

        _written.Clear();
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
            Keyboard = _keyboard is not null,
        });

        long now = clock.Now;
        foreach (Device device in _devices)
        {
            // The snapshot's state already has these rows, and a new page never sees rows from
            // before its own snapshot.
            device.ClearPending();
            device.Thinning.Reset(device.Axes);
            device.TouchThinning.Reset(device.Touch);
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

    /// <summary>
    /// Turns keyboard capture on with a new map, or off. The old keyboard goes first, with its
    /// pending batch and its removal; then the keyboard line, the new keyboard's device line, and
    /// the ack. An engine that cannot capture keys says why in the log, and acks the command as
    /// invalid with capture off.
    /// </summary>
    private void SetKeyboard(KeyboardCommand command)
    {
        if (_keyboard is { } old)
        {
            _keyboard = null;
            RemoveDevice(old.Id, clock.Now);
        }

        if (command.Keys.Count == 0)
        {
            keyboard?.Release();
            output.Send(new KeyboardMessage { On = false });
            output.Send(new AckMessage { Req = command.Req, Ok = true, Code = ReasonCode.Ok });
            return;
        }

        (DeviceDescription description, int[] keys) = Keyboard.Declare(command.Keys);
        int generation = ++_keyboardGeneration;
        if (keyboard is null || !keyboard.Capture(generation, keys))
        {
            keyboard?.Release();
            Log(LogLevel.Warn, keyboard is null
                ? "Keyboard capture is not available on this system."
                : "Keyboard capture could not start: the system refused to deliver keys.");
            output.Send(new KeyboardMessage { On = false });
            output.Send(new AckMessage { Req = command.Req, Ok = false, Code = ReasonCode.InvalidCommand });
            return;
        }

        output.Send(new KeyboardMessage { On = true });
        long id = AddDevice(description, clock.Now, [], new long[description.Axes.Length]);
        _keyboard = new KeyboardDevice(id, generation, description.Buttons.Length, description.Axes.Length);
        output.Send(new AckMessage { Req = command.Req, Ok = true, Code = ReasonCode.Ok });
    }

    /// <summary>
    /// Sets a device's motors and acks once they are set, keeping when they stop; all at 0 stop
    /// them at once. A device the engine does not have is acked as invalid, as a stream command's
    /// is; one it cannot rumble, one whose <c>caps.triggerRumble</c> is not <c>write</c> asked for
    /// its trigger motors, even to stop them, or one whose motors could not be set, is acked as
    /// invalid after a log line saying why. Attached or not, the same.
    /// </summary>
    private void SetRumble(RumbleCommand command)
    {
        Device? device = _devices.Find(device => device.Id == command.Id);
        if (device is null)
        {
            output.Send(new AckMessage { Req = command.Req, Ok = false, Code = ReasonCode.InvalidCommand });
            return;
        }

        if (!Writes(device.Description.Caps.Rumble) || outputs?.Find(device.Id) is not { } target)
        {
            Refuse(command.Req, Rumbles, "the engine cannot rumble this device");
            return;
        }

        if (command.NamesTriggers && device.Description.Caps.TriggerRumble != WriteSupport.Write)
        {
            Refuse(command.Req, Rumbles, "the engine cannot rumble this device's trigger motors");
            return;
        }

        ushort left = command.LeftTrigger ?? 0;
        ushort right = command.RightTrigger ?? 0;
        string? failure;
        bool set = command.NamesTriggers
            ? target.TrySetRumble(command.Strong, command.Weak, left, right, out failure)
            : target.TrySetMotors(command.Strong, command.Weak, out failure);
        if (!set)
        {
            Refuse(command.Req, Rumbles, failure!);
            return;
        }

        if (command.Strong == 0 && command.Weak == 0 && left == 0 && right == 0)
        {
            _rumbles.Cancel(target);
        }
        else
        {
            _rumbles.Start(target, clock.Now + command.DurationUs);
        }

        output.Send(new AckMessage { Req = command.Req, Ok = true, Code = ReasonCode.Ok });
    }

    /// <summary>
    /// Sets a device's light bar, its player lights, with those that flash, its Home ring, or
    /// several, and acks once the report that sets them is handed to the pad's writer, or, on a
    /// pad with a link, once its link has them; they stay until set again, and as the engine stops
    /// it puts back only player lights the pad said how they were. A device the engine does not
    /// have is acked as invalid, as a stream command's is; one whose caps do not say the engine can
    /// set what the command sets, one that declares fewer player lights than the command names, one
    /// that declares none and is asked to flash them, or one whose lights could not be set, is
    /// acked as invalid after a log line saying why.
    /// </summary>
    private void SetLights(LightCommand command)
    {
        Device? device = _devices.Find(device => device.Id == command.Id);
        if (device is null)
        {
            output.Send(new AckMessage { Req = command.Req, Ok = false, Code = ReasonCode.InvalidCommand });
            return;
        }

        Capabilities caps = device.Description.Caps;
        bool can = (command.Light is null || Writes(caps.Light))
            && (command.Players is null || Writes(caps.Players))
            && (command.Home is null || Writes(caps.Home));
        if (!can || outputs?.Find(device.Id) is not { } target)
        {
            Refuse(command.Req, Lights, "the engine cannot set this device's lights");
            return;
        }

        // A pad whose player lights the engine reads says how many it has, and only it flashes
        // them; one that reads none takes as many as the command may name.
        if (device.Description.PlayerLights is { } declared)
        {
            int beyond = ~((1 << declared.Count) - 1);
            if ((command.Players & beyond) is not (null or 0) || (command.Flashing & beyond) is not (null or 0))
            {
                Refuse(command.Req, Lights, $"this device has {declared.Count} player lights");
                return;
            }
        }
        else if (command.Flashing is not null)
        {
            Refuse(command.Req, Lights, "the engine cannot flash this device's player lights");
            return;
        }

        (byte, byte, byte)? light = command.Light is [int red, int green, int blue] ? ((byte)red, (byte)green, (byte)blue) : null;
        byte? players = command.Players is int lit ? (byte)lit : null;
        byte? flashing = command.Flashing is int flashes ? (byte)flashes : null;
        byte? home = command.Home is int brightness ? (byte)brightness : null;
        if (!target.TrySetLights(light, players, flashing, home, out string? failure))
        {
            Refuse(command.Req, Lights, failure);
            return;
        }

        _written.Add(target);
        output.Send(new AckMessage { Req = command.Req, Ok = true, Code = ReasonCode.Ok });
    }

    /// <summary>
    /// Plays a tone on a device's actuators and acks once its link has it, which writes it within
    /// its spacing, keeping when it stops, as a rumble's stop is kept; an amplitude of 0 stops it
    /// at once. Refused as <see cref="SetRumble"/> refuses, by the device's <c>caps.tones</c>.
    /// </summary>
    private void SetTone(ToneCommand command)
    {
        Device? device = _devices.Find(device => device.Id == command.Id);
        if (device is null)
        {
            output.Send(new AckMessage { Req = command.Req, Ok = false, Code = ReasonCode.InvalidCommand });
            return;
        }

        if (!Writes(device.Description.Caps.Tones) || outputs?.Find(device.Id) is not { } target)
        {
            Refuse(command.Req, Tones, "the engine cannot play tones on this device");
            return;
        }

        if (!target.TrySetTone(command.Side, command.Hz, command.Amplitude, out string? failure))
        {
            Refuse(command.Req, Tones, failure);
            return;
        }

        // A tone replaces the rumble or tone going on, and its stop.
        if (command.Amplitude == 0)
        {
            _rumbles.Cancel(target);
        }
        else
        {
            _rumbles.Start(target, clock.Now + command.DurationUs);
        }

        output.Send(new AckMessage { Req = command.Req, Ok = true, Code = ReasonCode.Ok });
    }

    /// <summary>
    /// Sets the effect on a device's left trigger, its right, or both, and acks once the report
    /// that sets it is handed to the pad's writer; it stays until set again, and the engine sets
    /// the triggers off as it stops. Refused as <see cref="SetLights"/> refuses.
    /// </summary>
    private void SetTrigger(TriggerCommand command)
    {
        Device? device = _devices.Find(device => device.Id == command.Id);
        if (device is null)
        {
            output.Send(new AckMessage { Req = command.Req, Ok = false, Code = ReasonCode.InvalidCommand });
            return;
        }

        if (!Writes(device.Description.Caps.Triggers) || outputs?.Find(device.Id) is not { } target)
        {
            Refuse(command.Req, Triggers, "the engine cannot set this device's triggers");
            return;
        }

        byte[] effect = Convert.FromHexString(command.Effect);
        byte[]? left = command.Side is TriggerSide.Left or TriggerSide.Both ? effect : null;
        byte[]? right = command.Side is TriggerSide.Right or TriggerSide.Both ? effect : null;
        if (!target.TrySetTriggers(left, right, out string? failure))
        {
            Refuse(command.Req, Triggers, failure);
            return;
        }

        _written.Add(target);
        output.Send(new AckMessage { Req = command.Req, Ok = true, Code = ReasonCode.Ok });
    }

    /// <summary>Whether a device's caps say the engine can write that part of it: at once, or by
    /// switching it.</summary>
    private static bool Writes(WriteSupport? support) => support is WriteSupport.Write or WriteSupport.AfterSwitch;

    /// <summary>Whether <paramref name="touched"/> names only touch sensors
    /// <paramref name="capsense"/> declares, a bit each.</summary>
    private static bool Senses(CapSenseInfo? capsense, int touched) =>
        capsense is not null && touched >= 0 && touched < (1 << capsense.Sensors.Length);

    /// <summary>Whether player lights lit and flashing are what a device that declares
    /// <paramref name="lights"/> can show: only its own, and none both.</summary>
    private static bool Shows(PlayerLightsInfo? lights, int lit, int flashing)
    {
        if (lights is null)
        {
            return false;
        }

        int beyond = ~((1 << lights.Count) - 1);
        return ((lit | flashing) & beyond) == 0 && (lit & flashing) == 0;
    }

    /// <summary>Says why a write could not be made, then acks it as invalid.</summary>
    private void Refuse(uint req, string what, string why)
    {
        Log(LogLevel.Warn, $"{what}: {why}.");
        output.Send(new AckMessage { Req = req, Ok = false, Code = ReasonCode.InvalidCommand });
    }

    /// <summary>Takes the key changes the capture read since the last tick, for the current map
    /// only: a key's repeats while held, and changes read for an earlier map, are dropped.</summary>
    private void TakeKeys()
    {
        if (keyboard is null)
        {
            return;
        }

        while (keyboard.TryTake(out KeyChange change))
        {
            if (_keyboard is not { } device || change.Generation != device.Generation)
            {
                continue;
            }

            if (change.Slot < device.Held.Length)
            {
                if (device.Held[change.Slot] == change.Pressed)
                {
                    continue;
                }

                device.Held[change.Slot] = change.Pressed;
                Input(device.Id, change.T, [new ButtonChange(change.Slot, change.Pressed)], [], 0);
            }
            else
            {
                int axis = change.Slot - device.Held.Length;
                long value = change.Pressed ? 1 : 0;
                if (device.Axes[axis] == value)
                {
                    continue;
                }

                device.Axes[axis] = value;
                Input(device.Id, change.T, [], device.Axes, 0);
            }
        }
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
            Touch = description.Touch,
            Motion = description.Motion,
            Battery = description.Battery,
            PlayerLights = description.PlayerLights,
            CapSense = description.CapSense,
            Colours = description.Colours,
            Caps = description.Caps,
            State = new DeviceState
            {
                Held = held,
                Axes = [.. device.Axes],
                Touch = device.Touch is null ? null : [.. device.Touch],
                Motion = device.Motion is null ? null : [.. device.Motion],
                Battery = device.Battery,
                PlayerLights = device.PlayerLights,
                CapSense = device.CapSense,
            },
            N = device.N,
            Stream = device.Stream,
            Hid = description.Hid,
            Keyboard = description.Keyboard ? true : null,
        };
    }

    private void SendBatch(Device device, long now)
    {
        device.NextBatchAt = now + BatchIntervalUs;
        if (!device.HasPending)
        {
            return;
        }

        // Every row goes through the thinning, which keeps the triggers' state and which finger
        // is on each contact, and a device asked for its full stream then sends them all.
        bool full = device.Stream == StreamMode.Full;
        List<long[]> thinned = device.Thinning.Thin(device.Rows);
        List<long[]> touch = device.TouchThinning.Thin(device.TouchRows);
        output.Send(new BatchMessage
        {
            Id = device.Id,
            N = device.N - device.Changes.Count,
            B = [.. device.Changes],
            A = full ? [.. device.Rows] : [.. thinned],
            C = device.TouchRows.Count == 0 ? null : full ? [.. device.TouchRows] : [.. touch],
            M = device.MotionRows.Count == 0 ? null : full ? [.. device.MotionRows] : [.. MotionThinning.Thin(device.MotionRows)],
            P = device.PendingBattery,
            L = device.PendingLights,
            K = device.CapSenseRows.Count == 0 ? null : [.. device.CapSenseRows],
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

    /// <summary>
    /// The time a device's input read at <paramref name="t"/> is sent with. Every change after a
    /// device line must be later than its t, and times never go back. The backend reads the clock
    /// after the state the line carried, so this only matters for two reads within one
    /// microsecond; it keeps the rule without dropping anything.
    /// </summary>
    private static long Advance(Device device, long t)
    {
        t = Math.Max(t, Math.Max(device.T, device.DeclaredAt + 1));
        device.T = t;
        return t;
    }

    private static long[] Row(long t, ReadOnlySpan<long> values)
    {
        long[] row = new long[values.Length + 1];
        row[0] = t;
        values.CopyTo(row.AsSpan(1));
        return row;
    }

    private static int? TouchValues(TouchInfo? touch) => touch is null ? null : touch.Contacts * 3;

    private static int? MotionValues(MotionInfo? motion) => motion is null ? null : motion.Clock is null ? 6 : 7;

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

    /// <summary>The keyboard's device: its id, the capture its changes come from, and which of its
    /// keys are down.</summary>
    private sealed class KeyboardDevice(long id, int generation, int buttons, int axes)
    {
        public long Id { get; } = id;

        public int Generation { get; } = generation;

        public bool[] Held { get; } = new bool[buttons];

        public long[] Axes { get; } = new long[axes];
    }

    private sealed class Device
    {
        public Device(long id, DeviceDescription description, long t, long[] axes, ExtrasState extras)
        {
            Id = id;
            Description = description;
            T = t;
            DeclaredAt = t;
            Held = new bool[description.Buttons.Length];
            Axes = axes;
            Touch = extras.Touch is null ? null : [.. extras.Touch];
            Motion = extras.Motion is null ? null : [.. extras.Motion];
            Battery = extras.Battery;
            PlayerLights = extras.PlayerLights;
            CapSense = extras.CapSense;
            Thinning = new Thinning(description.Axes, axes);
            TouchThinning = new TouchThinning(Touch);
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

        /// <summary>As declared, with the write caps as last changed.</summary>
        public DeviceDescription Description { get; set; }

        /// <summary>The time of the state below: when the device was last read with
        /// input.</summary>
        public long T { get; set; }

        /// <summary>The t of the device's latest device line.</summary>
        public long DeclaredAt { get; set; }

        public bool[] Held { get; }

        public long[] Axes { get; }

        /// <summary>Its latest touch and motion values and battery reading, when it declares them,
        /// and what its player lights show, once the pad has said.</summary>
        public long[]? Touch { get; }

        public long[]? Motion { get; }

        public BatteryState? Battery { get; set; }

        public PlayerLightsState? PlayerLights { get; set; }

        /// <summary>Its touch sensors touched, when it declares them.</summary>
        public int? CapSense { get; set; }

        /// <summary>How many button changes the device has made.</summary>
        public long N { get; set; }

        public StreamMode Stream { get; set; }

        /// <summary>Thins the rows as they go out, unless the stream is full.</summary>
        public Thinning Thinning { get; }

        public TouchThinning TouchThinning { get; }

        /// <summary>Button changes and axis rows not yet sent, kept only while attached.</summary>
        public List<long[]> Changes { get; } = [];

        public List<long[]> Rows { get; } = [];

        /// <summary>Touch and motion rows not yet sent, and the battery's and the player lights'
        /// latest readings since the last batch, kept only while attached.</summary>
        public List<long[]> TouchRows { get; } = [];

        public List<long[]> MotionRows { get; } = [];

        public BatteryReading? PendingBattery { get; set; }

        public PlayerLightsReading? PendingLights { get; set; }

        /// <summary>Every change of its touch sensors touched not yet sent, kept only while
        /// attached and never thinned.</summary>
        public List<long[]> CapSenseRows { get; } = [];

        /// <summary>The latest raw report of each report id since the last batch, kept only while
        /// attached.</summary>
        public Dictionary<byte, (long T, byte[] Data)> Reports { get; } = [];

        /// <summary>The time of the latest raw report, which the next may not go back
        /// from.</summary>
        public long LastReportAt { get; set; }

        public bool HasPending =>
            Changes.Count != 0
            || Rows.Count != 0
            || Reports.Count != 0
            || TouchRows.Count != 0
            || MotionRows.Count != 0
            || PendingBattery is not null
            || PendingLights is not null
            || CapSenseRows.Count != 0;

        public long NextBatchAt { get; set; }

        public RateCounter? Rate { get; }

        public RateKind RateKind { get; }

        public long NextRateAt { get; set; }

        public void ClearPending()
        {
            Changes.Clear();
            Rows.Clear();
            Reports.Clear();
            TouchRows.Clear();
            MotionRows.Clear();
            PendingBattery = null;
            PendingLights = null;
            CapSenseRows.Clear();
        }
    }
}
