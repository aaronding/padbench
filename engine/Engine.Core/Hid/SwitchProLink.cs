using System.Buffers.Binary;

namespace Engine.Core.Hid;

/// <summary>
/// Nintendo's handshake and what follows it (docs/plan.md, Nintendo's handshake): a Switch Pro
/// Controller's link, which shakes hands with it before it sends its full report, then writes what
/// the player asks of it, paced, as web/src/lib/input/hid/switchpro-link.ts takes the same steps
/// for WebHID, both checked against the pads played in
/// shared/fixtures/hid/switch-pro-handshake.json and the writes in switch-pro-output.json. From
/// Linux's hid-nintendo driver, SDL's Switch driver, Chromium's nintendo_controller.cc and
/// dekuNukem's Nintendo_Switch_Reverse_Engineering notes.
///
/// It first watches the pad: a reply it did not ask for is another program shaking hands with it,
/// as Chrome's Gamepad API does, so it waits for that to end; a pad sending its full report already
/// gets no USB command and no report mode. Then, over USB, report 0x80's commands, each answered in
/// 0x81 with its own number: the handshake, 3 Mbit/s, the handshake again, and no timeout, which is
/// not answered. Then subcommands in output report 0x01, each answered in input report 0x21: four
/// reads of the pad's memory, which change nothing, motion on and the full report; then, after it,
/// so that a copy ignoring them still sends it, vibration on, reads of its colours, and a read of
/// its player lights. Reads at the addresses Chrome reads use Chrome's lengths, so a reply either
/// takes holds what both asked for.
///
/// Then what is asked of it: the actuators' rumble or tone in report 0x10, written again every
/// 50 ms while it plays and twice to stop it; the player lights, read again after; and the Home
/// ring. No write goes sooner than 30 ms after the one before, and each carries the actuators'
/// bytes, as every subcommand report does. A full report whose motion reads zero after it ran has
/// motion turned on again, at most every three seconds, and a reply naming the player lights'
/// setting, whoever set them, has them read again.
///
/// Reports after the id: 0x81 gives the command at 0. A reply, 0x21, gives the controls in 0 to
/// 11, as the full report does (see <see cref="SwitchPro"/>), its ACK byte at 12, top bit set where
/// it took the subcommand, and the subcommand at 13; a read's reply then gives the address,
/// little-endian, at 14 to 17, the length at 18, which copies change, and the bytes from 19, and
/// the player lights' gives them at 14. The full report, 0x30, gives three motion samples in 12 to
/// 47.
/// </summary>
public sealed class SwitchProLink : IPadLink
{
    /// <summary>How long it watches before writing; how long another program's replies must stop
    /// for; and the most it waits for them, from when it was first asked. In microseconds.</summary>
    private const long LookUs = 100_000;
    private const long QuietUs = 300_000;
    private const long MostWaitUs = 3_000_000;

    /// <summary>How long a request waits for its reply, how many times it is written, and how many
    /// requests in a row may go unanswered before the pad is taken as not listening.</summary>
    private const long ReplyUs = 100_000;
    private const int Tries = 3;
    private const int Misses = 2;

    /// <summary>How often motion may be turned on again once the pad turned it off.</summary>
    private const long MotionAgainUs = 3_000_000;

    /// <summary>After the handshake: how soon a write may follow the one before, and how soon a
    /// rumble playing, or its stop, is written again; and how many times its stop is
    /// written.</summary>
    private const long SpacingUs = 30_000;
    private const long RefreshUs = 50_000;
    private const int Stops = 2;

    private const byte UsbCommand = 0x80;
    private const byte UsbReply = 0x81;
    private const byte SubcommandReport = 0x01;
    private const byte RumbleReport = 0x10;
    private const byte Reply = 0x21;
    private const byte Full = 0x30;

    /// <summary>The commands of report 0x80 it sends.</summary>
    private const byte Handshake = 0x02;
    private const byte HighSpeed = 0x03;
    private const byte NoTimeout = 0x04;

    /// <summary>The subcommands it sends.</summary>
    private const byte ReadMemory = 0x10;
    private const byte MotionOn = 0x40;
    private const byte ReportMode = 0x03;
    private const byte Vibration = 0x48;
    private const byte SetPlayers = 0x30;
    private const byte Players = 0x31;
    private const byte HomeLight = 0x38;

    /// <summary>The full scales a raw 32768 stands for (see <see cref="SwitchPro"/>).</summary>
    private const double AccelRange = 8;
    private const double GyroRange = 2294;

    /// <summary>What SDL takes as a wrong calibration: a bias beyond this, or a scale more than half
    /// from nominal.</summary>
    private const int MostBias = 1024;
    private const double MostScaleOff = 0.5;

    /// <summary>Where the pad keeps what it reads: the sticks' factory calibration and the user's
    /// own, the motion sensors' factory calibration and the user's own, its colours, and whether it
    /// stores them, each with its length.</summary>
    public static readonly (uint Address, byte Length) SticksFactory = (0x603d, 0x12);
    public static readonly (uint Address, byte Length) SticksUser = (0x8010, 0x16);
    public static readonly (uint Address, byte Length) MotionFactory = (0x6020, 0x18);
    public static readonly (uint Address, byte Length) MotionUser = (0x8026, 0x1a);
    public static readonly (uint Address, byte Length) ColourBytes = (0x6050, 0x0c);
    public static readonly (uint Address, byte Length) ColoursStored = (0x601b, 0x01);

    /// <summary>As SDL takes a stick axis with no calibration: centred at 2048, 1433 either
    /// way, and assumed, as a range in the place of the pad's own unread.</summary>
    public static readonly AxisRange DefaultRange = new(615, 2048, 3481, Assumed: true);

    /// <summary>Both actuators' bytes at rest, which every report carries while nothing
    /// plays.</summary>
    private static readonly byte[] Resting = [.. SwitchProRumble.Encode(SwitchProRumble.Rest), .. SwitchProRumble.Encode(SwitchProRumble.Rest)];

    private readonly Bus _bus;

    /// <summary>Each output report's length after its id, as the descriptor declares them.</summary>
    private readonly IReadOnlyDictionary<byte, int> _outputs;

    /// <summary>What its reads gave, by address.</summary>
    private readonly Dictionary<uint, byte[]> _memory = [];

    // When it was first asked what to do; the latest reply it did not ask for; the latest full
    // report.
    private long? _start;
    private long? _other;
    private long? _full;

    // What it asks, once it has looked; which it is at, how many times it has written it, and when
    // it last did; and how many requests in a row went unanswered.
    private List<Request>? _requests;
    private int _at;
    private int _tries;
    private long? _sent;
    private int _misses;

    // The subcommand and rumble reports written, which each counts from 0 to 15, and when it last
    // wrote any report.
    private int _count;
    private long? _wrote;

    // Whether the full report's motion has run, and when it was last turned on again.
    private bool _moved;
    private long? _again;

    // The actuators' eight bytes, which every report carries; whether they play; and how many more
    // reports must carry their rest to stop them.
    private byte[] _actuators = Resting;
    private bool _playing;
    private int _stops;

    // What was asked and is not yet written, and what it owes of its own accord: a read of the
    // player lights, and motion on.
    private bool _askedActuators;
    private byte? _askedPlayers;
    private byte? _askedHome;
    private bool _readPlayers;
    private bool _motionOn;

    // The player lights as last asked, and as the pad said they were before they were first set.
    private int? _playersSet;
    private PlayerLightsState? _before;

    // The player lights the engine last wrote, which every read after the handshake carries: a
    // genuine pad reads none, but a GP2040-CE board in its Switch Pro mode takes a read's byte as
    // its lights and answers with it, so it keeps what the engine set.
    private byte _written;

    /// <summary>For a pad on <paramref name="bus"/>, whose descriptor declares
    /// <paramref name="outputs"/>, each output report's length after its id; one it leaves out is
    /// written at the length the pad declares on that bus.</summary>
    public SwitchProLink(Bus bus, IReadOnlyDictionary<byte, int> outputs)
    {
        ArgumentNullException.ThrowIfNull(outputs);
        _bus = bus;
        _outputs = outputs;
    }

    public bool Done { get; private set; }

    public IReadOnlyList<AxisRange>? Sticks { get; private set; }

    public MotionCalibration? Motion { get; private set; }

    public PadColours? Colours { get; private set; }

    public PlayerLightsState? PlayerLights { get; private set; }

    public void Take(long t, byte id, ReadOnlySpan<byte> data)
    {
        if (id == Full && data.Length >= 48)
        {
            _full = t;
            if (Done)
            {
                WatchMotion(t, data);
            }
        }

        if (Done)
        {
            if (id == Reply)
            {
                Replied(data);
            }

            return;
        }

        if (_requests is null)
        {
            if (id is Reply or UsbReply)
            {
                _other = t;
            }

            return;
        }

        if (_sent is null || _at >= _requests.Count || !Answers(_requests[_at], id, data))
        {
            return;
        }

        _misses = 0;
        Next();
    }

    public LinkStep Advance(long t)
    {
        if (!Done && Shake(t) is { } step)
        {
            return step;
        }

        return After(t);
    }

    public bool Can(LinkWrites part) =>
        _outputs.ContainsKey(part is LinkWrites.Motors or LinkWrites.Tones ? RumbleReport : SubcommandReport);

    public void Rumble(int strong, int weak) =>
        Actuate(SwitchProRumble.MotorBands(strong), SwitchProRumble.MotorBands(weak));

    public void Tone(ToneSide side, int hz, int amplitude)
    {
        Bands bands = SwitchProRumble.ToneBands(hz, amplitude);
        Actuate(side == ToneSide.Right ? SwitchProRumble.Rest : bands, side == ToneSide.Left ? SwitchProRumble.Rest : bands);
    }

    public void SetPlayerLights(int lit, int flashing)
    {
        if (_playersSet is null)
        {
            _before = PlayerLights;
        }

        int value = (lit & 0x0f) | ((flashing & ~lit & 0x0f) << 4);
        _playersSet = value;
        _askedPlayers = (byte)value;
    }

    public void SetHome(int brightness) => _askedHome = (byte)Math.Clamp(brightness, 0, 15);

    public void PutBack()
    {
        if (_playing)
        {
            Rumble(0, 0);
        }

        if (_playersSet is int set && _before is { } before && set != (before.Lit | (before.Flashing << 4)))
        {
            SetPlayerLights(before.Lit, before.Flashing);
        }

        _playersSet = null;
    }

    /// <summary>
    /// A stick's x and y ranges from its nine calibration bytes at <paramref name="at"/>, as Linux
    /// reads them: the left stick's reach above centre, centre and reach below, the right's centre,
    /// below and above. None where its centre reads 0xFFF, blank memory, as SDL takes it, or an end
    /// does not fall either side of the centre within 12 bits, as Linux takes it.
    /// </summary>
    public static (AxisRange X, AxisRange Y)? ReadStick(ReadOnlySpan<byte> bytes, int at, bool left)
    {
        Span<(int X, int Y)> pairs = stackalloc (int, int)[3];
        for (int i = 0; i < 3; i++)
        {
            ReadOnlySpan<byte> pair = bytes.Slice(at + (3 * i), 3);
            pairs[i] = (pair[0] | ((pair[1] & 0x0f) << 8), (pair[1] >> 4) | (pair[2] << 4));
        }

        ((int X, int Y) above, (int X, int Y) center, (int X, int Y) below) = left
            ? (pairs[0], pairs[1], pairs[2])
            : (pairs[2], pairs[0], pairs[1]);
        var x = new AxisRange(center.X - below.X, center.X, center.X + above.X);
        var y = new AxisRange(center.Y - below.Y, center.Y, center.Y + above.Y);
        return Sound(x) && Sound(y) ? (x, y) : null;

        static bool Sound(AxisRange range) =>
            range.Center != 0xfff && range.Min >= 0 && range.Min < range.Center && range.Center < range.Max && range.Max <= 0xfff;
    }

    /// <summary>
    /// Each stick axis's range, leftx, lefty, rightx and righty, from the memory the handshake read:
    /// each stick's own calibration where its magic says it is there, otherwise the factory's, as
    /// Linux and SDL choose, and failing both, SDL's default.
    /// </summary>
    public static IReadOnlyList<AxisRange> ReadSticks(byte[]? factory, byte[]? user)
    {
        (AxisRange X, AxisRange Y) left = Stick(factory, user, left: true);
        (AxisRange X, AxisRange Y) right = Stick(factory, user, left: false);
        return [left.X, left.Y, right.X, right.Y];

        static (AxisRange X, AxisRange Y) Stick(byte[]? factory, byte[]? user, bool left)
        {
            (int magic, int own, int made) = left ? (0, 2, 0) : (11, 13, 9);
            return (IsUsers(user, magic) ? ReadStick(user, own, left) : null)
                ?? (factory is null ? null : ReadStick(factory, made, left))
                ?? (DefaultRange, DefaultRange);
        }
    }

    /// <summary>
    /// The motion sensors' calibration from its 24 bytes at <paramref name="at"/>: the
    /// accelerometer's origin and coefficient, then the gyroscope's, each x, y and z, little-endian
    /// signed 16-bit, in the sensors' own axes. Applied as SDL applies it: the accelerometer scaled
    /// by 4 g over its coefficient less its origin, the gyroscope by 936 degrees a second over the
    /// same, its origin left in, as a Sony pad's bias is; in the nominal units, for the motion row
    /// in the DualSense's axes, its gyroscope's y, z and x, then its accelerometer's. None where SDL
    /// would take it as wrong.
    /// </summary>
    public static MotionCalibration? ReadMotion(ReadOnlySpan<byte> bytes, int at)
    {
        Span<int> words = stackalloc int[12];
        for (int n = 0; n < 12; n++)
        {
            words[n] = BinaryPrimitives.ReadInt16LittleEndian(bytes[(at + (2 * n))..]);
        }

        double[] accel = new double[3];
        double[] gyro = new double[3];
        bool wrong = false;
        for (int i = 0; i < 3; i++)
        {
            accel[i] = 4.0 / (words[3 + i] - words[i]) * 32768 / AccelRange;
            gyro[i] = 936.0 / (words[9 + i] - words[6 + i]) * 32768 / GyroRange;
            wrong |= Math.Abs(words[6 + i]) > MostBias;
        }

        double[] scale = [gyro[1], gyro[2], gyro[0], accel[1], accel[2], accel[0]];

        // A span of nothing gives no scale, NaN or infinite, which fails this too.
        wrong |= scale.Any(s => !(Math.Abs(1 - s) <= MostScaleOff));
        return wrong ? null : new MotionCalibration(scale);
    }

    /// <summary>The colours in the twelve bytes at 0x6050, as the byte at 0x601B says the pad
    /// stores them: its body's and buttons' where it reads 1 or 2, and its grips' too where it
    /// reads 2.</summary>
    public static PadColours? ReadColours(byte[]? bytes, int? stored)
    {
        if (bytes is null || stored is not (1 or 2))
        {
            return null;
        }

        return new PadColours
        {
            Body = Rgb(bytes, 0),
            Buttons = Rgb(bytes, 3),
            Grips = stored == 2 ? [Rgb(bytes, 6), Rgb(bytes, 9)] : null,
        };

        static int[] Rgb(byte[] bytes, int at) => [bytes[at], bytes[at + 1], bytes[at + 2]];
    }

    /// <summary>The player lights in the byte a pad answers with: those lit in its low four bits and
    /// those flashing in its high four, from player 1's, a light that is both showing lit.</summary>
    public static PlayerLightsState ReadPlayers(byte value)
    {
        int lit = value & 0x0f;
        return new PlayerLightsState { Lit = lit, Flashing = (value >> 4) & ~lit & 0x0f };
    }

    /// <summary>What it asks of a pad on <paramref name="bus"/>; <paramref name="full"/> when the
    /// pad already sends its full report.</summary>
    private static List<Request> Requests(Bus bus, bool full)
    {
        var requests = new List<Request>();
        if (bus == Bus.Usb && !full)
        {
            requests.Add(Request.Usb(Handshake));
            requests.Add(Request.Usb(HighSpeed));
            requests.Add(Request.Usb(Handshake));
            requests.Add(Request.Usb(NoTimeout, answered: false));
        }

        foreach ((uint address, byte length) in new[] { SticksFactory, SticksUser, MotionFactory, MotionUser })
        {
            requests.Add(Request.Read(address, length));
        }

        requests.Add(Request.Set(MotionOn, 0x01));
        if (!full)
        {
            requests.Add(Request.Set(ReportMode, Full));
        }

        requests.Add(Request.Set(Vibration, 0x01));
        requests.Add(Request.Read(ColourBytes.Address, ColourBytes.Length));
        requests.Add(Request.Read(ColoursStored.Address, ColoursStored.Length));
        requests.Add(Request.Lights());
        return requests;
    }

    /// <summary>Whether a calibration of the user's own starts at <paramref name="at"/>.</summary>
    private static bool IsUsers([System.Diagnostics.CodeAnalysis.NotNullWhen(true)] byte[]? bytes, int at) =>
        bytes is not null && bytes.Length > at + 1 && bytes[at] == 0xb2 && bytes[at + 1] == 0xa1;

    /// <summary>The handshake's next step at <paramref name="t"/>, or none once it has
    /// ended.</summary>
    private LinkStep? Shake(long t)
    {
        _start ??= t;
        if (_requests is null)
        {
            long until = _start.Value + LookUs;
            if (_other is long other)
            {
                until = Math.Min(Math.Max(until, other + QuietUs), _start.Value + MostWaitUs);
            }

            if (t < until)
            {
                return new LinkStep(null, until);
            }

            _requests = Requests(_bus, _full is long full && t - full <= LookUs);
        }

        while (_at < _requests.Count)
        {
            Request request = _requests[_at];
            if (_sent is null)
            {
                _tries++;
                _sent = t;
                LinkWrite write = Write(t, request);

                // No timeout is not answered, so nothing waits for it.
                if (request is { Kind: RequestKind.Usb, Answered: false })
                {
                    Next();
                }

                return new LinkStep(write, null);
            }

            long due = _sent.Value + ReplyUs;
            if (t < due)
            {
                return new LinkStep(null, due);
            }

            if (_tries < Tries)
            {
                _sent = null;
                continue;
            }

            _misses++;
            Next();
            if (_misses >= Misses)
            {
                break;
            }
        }

        Finish();
        return null;
    }

    /// <summary>After the handshake, what to do at <paramref name="t"/>: the next write owed, once
    /// it may go.</summary>
    private LinkStep After(long t)
    {
        if (Owed() is not long owed)
        {
            return default;
        }

        long at = Math.Max(owed, _wrote is long wrote ? wrote + SpacingUs : long.MinValue);
        return t < at ? new LinkStep(null, at) : new LinkStep(NextWrite(t), null);
    }

    /// <summary>When the next write is owed: at once for what was asked or what it owes of its own
    /// accord, otherwise a rumble's refresh, or its stop's again; none while nothing is.</summary>
    private long? Owed()
    {
        if (_askedActuators || _askedPlayers is not null || _askedHome is not null || _readPlayers || _motionOn)
        {
            return long.MinValue;
        }

        if (_playing || _stops > 0)
        {
            return _wrote is long wrote ? wrote + RefreshUs : long.MinValue;
        }

        return null;
    }

    private LinkWrite NextWrite(long t)
    {
        if (_askedActuators)
        {
            _askedActuators = false;
            return RumbleWrite(t, LinkPart.Actuators);
        }

        if (_askedPlayers is byte lights)
        {
            _askedPlayers = null;
            _readPlayers = true;
            _written = lights;
            return Subcommand(t, SetPlayers, [lights], LinkPart.Players);
        }

        if (_askedHome is byte level)
        {
            _askedHome = null;

            // As SDL sets it: one cycle of 8 ms, held at the brightness after it.
            return Subcommand(t, HomeLight, [0x01, (byte)(level << 4), (byte)(level << 4), 0x00], LinkPart.Home);
        }

        if (_readPlayers)
        {
            _readPlayers = false;
            return Subcommand(t, Players, [_written]);
        }

        if (_motionOn)
        {
            _motionOn = false;
            return Subcommand(t, MotionOn, [0x01]);
        }

        return RumbleWrite(t);
    }

    /// <summary>Asks for the actuators' bands, one with nothing on either band at rest.</summary>
    private void Actuate(Bands left, Bands right)
    {
        _actuators = [.. SwitchProRumble.Encode(Still(left)), .. SwitchProRumble.Encode(Still(right))];
        _playing = !_actuators.AsSpan().SequenceEqual(Resting);
        _stops = _playing ? 0 : Stops;
        _askedActuators = true;

        static Bands Still(Bands bands) => bands.LowAmplitude == 0 && bands.HighAmplitude == 0 ? SwitchProRumble.Rest : bands;
    }

    /// <summary>A full report after the handshake: its motion reading zero once it ran asks for
    /// motion on again, at most every three seconds.</summary>
    private void WatchMotion(long t, ReadOnlySpan<byte> data)
    {
        if (data[12..48].ContainsAnyExcept((byte)0))
        {
            _moved = true;
            return;
        }

        if (!_moved || (_again is long again && t - again < MotionAgainUs))
        {
            return;
        }

        _again = t;
        _motionOn = true;
    }

    /// <summary>A reply after the handshake: the player lights it gives, or that something set
    /// them.</summary>
    private void Replied(ReadOnlySpan<byte> data)
    {
        if (data.Length < 14)
        {
            return;
        }

        byte subcommand = data[13];
        if (subcommand == Players && (data[12] & 0x80) != 0 && data.Length >= 15)
        {
            Heard(data[14]);
        }
        else if (subcommand == SetPlayers)
        {
            _readPlayers = true;
        }
    }

    /// <summary>Keeps what the pad says its player lights show, as a new record where it
    /// changed.</summary>
    private void Heard(byte value)
    {
        PlayerLightsState lights = ReadPlayers(value);
        if (lights != PlayerLights)
        {
            PlayerLights = lights;
        }
    }

    /// <summary>Whether a report answers a request, keeping what a read gives.</summary>
    private bool Answers(Request request, byte id, ReadOnlySpan<byte> data)
    {
        if (request.Kind == RequestKind.Usb)
        {
            return id == UsbReply && data.Length >= 1 && data[0] == request.Code;
        }

        if (id != Reply || data.Length < 14)
        {
            return false;
        }

        if (request.Kind == RequestKind.Set)
        {
            return data[13] == request.Code;
        }

        bool took = (data[12] & 0x80) != 0;
        if (request.Kind == RequestKind.Players)
        {
            if (data[13] != Players || !took || data.Length < 15)
            {
                return false;
            }

            Heard(data[14]);
            return true;
        }

        if (data[13] != ReadMemory || !took || data.Length < 19 + request.Length)
        {
            return false;
        }

        if (BinaryPrimitives.ReadUInt32LittleEndian(data[14..]) != request.Address)
        {
            return false;
        }

        _memory[request.Address] = data.Slice(19, request.Length).ToArray();
        return true;
    }

    /// <summary>Moves on to the next request.</summary>
    private void Next()
    {
        _at++;
        _tries = 0;
        _sent = null;
    }

    private LinkWrite Write(long t, Request request)
    {
        switch (request.Kind)
        {
            case RequestKind.Usb:
                byte[] data = new byte[Math.Max(Length(UsbCommand), 1)];
                data[0] = request.Code;
                _wrote = t;
                return new LinkWrite(UsbCommand, data);
            case RequestKind.Read:
                uint address = request.Address;
                return Subcommand(t, ReadMemory, [(byte)address, (byte)(address >> 8), (byte)(address >> 16), (byte)(address >> 24), request.Length]);
            case RequestKind.Players:
                return Subcommand(t, Players, []);
            default:
                return Subcommand(t, request.Code, [request.Value]);
        }
    }

    /// <summary>The length after its id of an output report, as the descriptor declares it, or as
    /// the pad declares it on its bus where the descriptor leaves it out.</summary>
    private int Length(byte id) =>
        _outputs.TryGetValue(id, out int length) || _outputs.TryGetValue(SubcommandReport, out length)
            ? length
            : _bus == Bus.Bluetooth ? 48 : 63;

    /// <summary>Counts a report written at <paramref name="t"/>, which carries the actuators'
    /// bytes, and gives its count.</summary>
    private byte Counted(long t)
    {
        _wrote = t;
        if (!_playing && _stops > 0)
        {
            _stops--;
        }

        return (byte)(_count++ & 0x0f);
    }

    /// <summary>A rumble report: the count and the actuators' bytes. Never shorter than they are,
    /// whatever the descriptor declares.</summary>
    private LinkWrite RumbleWrite(long t, LinkPart? carries = null)
    {
        byte[] data = new byte[Math.Max(Length(RumbleReport), 1 + Resting.Length)];
        data[0] = Counted(t);
        _actuators.CopyTo(data, 1);
        return new LinkWrite(RumbleReport, data, carries);
    }

    /// <summary>A subcommand report: the count, the actuators' bytes, the subcommand and its
    /// arguments. Never shorter than they are, whatever the descriptor declares.</summary>
    private LinkWrite Subcommand(long t, byte subcommand, ReadOnlySpan<byte> args, LinkPart? carries = null)
    {
        byte[] data = new byte[Math.Max(Length(SubcommandReport), 10 + args.Length)];
        data[0] = Counted(t);
        _actuators.CopyTo(data, 1);
        data[9] = subcommand;
        args.CopyTo(data.AsSpan(10));
        return new LinkWrite(SubcommandReport, data, carries);
    }

    private void Finish()
    {
        Done = true;
        Sticks = ReadSticks(_memory.GetValueOrDefault(SticksFactory.Address), _memory.GetValueOrDefault(SticksUser.Address));

        // The user's own where it is there and sound, as Linux chooses it, otherwise the factory's.
        byte[]? user = _memory.GetValueOrDefault(MotionUser.Address);
        byte[]? factory = _memory.GetValueOrDefault(MotionFactory.Address);
        Motion = (IsUsers(user, 0) ? ReadMotion(user, 2) : null) ?? (factory is null ? null : ReadMotion(factory, 0));
        int? stored = _memory.GetValueOrDefault(ColoursStored.Address) is [byte first, ..] ? first : null;
        Colours = ReadColours(_memory.GetValueOrDefault(ColourBytes.Address), stored);
    }

    private enum RequestKind
    {
        Usb,
        Read,
        Set,
        Players,
    }

    /// <summary>A request: a USB command, answered or not; a read of the pad's memory; a
    /// subcommand that sets something, with its value; or a read of its player lights.</summary>
    private readonly record struct Request(RequestKind Kind, byte Code, bool Answered, uint Address, byte Length, byte Value)
    {
        public static Request Usb(byte command, bool answered = true) => new(RequestKind.Usb, command, answered, 0, 0, 0);

        public static Request Read(uint address, byte length) => new(RequestKind.Read, ReadMemory, true, address, length, 0);

        public static Request Set(byte subcommand, byte value) => new(RequestKind.Set, subcommand, true, 0, 0, value);

        public static Request Lights() => new(RequestKind.Players, Players, true, 0, 0, 0);
    }
}
