using System.Buffers.Binary;

namespace Engine.Core.Hid;

/// <summary>
/// Nintendo's handshake (docs/plan.md, Nintendo's handshake): what a Switch Pro Controller is
/// written before it sends its full report, as web/src/lib/input/hid/switchpro-handshake.ts takes
/// the same steps for WebHID, both checked against the pads played in
/// shared/fixtures/hid/switch-pro-handshake.json. From Linux's hid-nintendo driver, SDL's Switch
/// driver, Chromium's nintendo_controller.cc and dekuNukem's Nintendo_Switch_Reverse_Engineering
/// notes.
///
/// It first watches the pad: a reply it did not ask for is another program shaking hands with it,
/// as Chrome's Gamepad API does, so it waits for that to end; a pad sending its full report already
/// gets no USB command and no report mode. Then, over USB, report 0x80's commands, each answered in
/// 0x81 with its own number: the handshake, 3 Mbit/s, the handshake again, and no timeout, which is
/// not answered. Then subcommands in output report 0x01, each answered in input report 0x21: four
/// reads of the pad's memory, which change nothing, motion on, and the full report. Reads at the
/// addresses Chrome reads use Chrome's lengths, so a reply either takes holds what both asked for.
///
/// Reports after the id: 0x81 gives the command at 0. A reply, 0x21, gives the controls in 0 to
/// 11, as the full report does (see <see cref="SwitchPro"/>), its ACK byte at 12, top bit set where
/// it took the subcommand, and the subcommand at 13; a read's reply then gives the address,
/// little-endian, at 14 to 17, the length at 18, which copies change, and the bytes from 19. The
/// full report, 0x30, gives three motion samples in 12 to 47.
/// </summary>
public sealed class SwitchProHandshake : IHandshake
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

    private const byte UsbCommand = 0x80;
    private const byte UsbReply = 0x81;
    private const byte SubcommandReport = 0x01;
    private const byte Reply = 0x21;
    private const byte Full = 0x30;

    private const byte Handshake = 0x02;
    private const byte HighSpeed = 0x03;
    private const byte NoTimeout = 0x04;

    private const byte ReadMemory = 0x10;
    private const byte MotionOn = 0x40;
    private const byte ReportMode = 0x03;

    /// <summary>The full scales a raw 32768 stands for (see <see cref="SwitchPro"/>).</summary>
    private const double AccelRange = 8;
    private const double GyroRange = 2294;

    /// <summary>What SDL takes as a wrong calibration: a bias beyond this, or a scale more than half
    /// from nominal.</summary>
    private const int MostBias = 1024;
    private const double MostScaleOff = 0.5;

    /// <summary>Where the pad keeps what it reads, with each one's length.</summary>
    public static readonly (uint Address, byte Length) SticksFactory = (0x603d, 0x12);
    public static readonly (uint Address, byte Length) SticksUser = (0x8010, 0x16);
    public static readonly (uint Address, byte Length) MotionFactory = (0x6020, 0x18);
    public static readonly (uint Address, byte Length) MotionUser = (0x8026, 0x1a);

    /// <summary>As SDL takes a stick axis with no calibration: centred at 2048, 1433 either
    /// way.</summary>
    public static readonly AxisRange DefaultRange = new(615, 2048, 3481);

    /// <summary>The rumble's eight bytes at rest, which every subcommand report carries.</summary>
    private static ReadOnlySpan<byte> RumbleRest => [0x00, 0x01, 0x40, 0x40, 0x00, 0x01, 0x40, 0x40];

    private readonly Bus _bus;
    private readonly int _length;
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

    // The output reports written, which every subcommand report counts from 0 to 15.
    private int _count;

    // Whether the full report's motion has run, and when it was last turned on again.
    private bool _moved;
    private long? _again;

    /// <summary>For a pad on <paramref name="bus"/>, whose output reports are
    /// <paramref name="length"/> bytes after their id.</summary>
    public SwitchProHandshake(Bus bus, int length)
    {
        _bus = bus;
        _length = length;
    }

    public bool Done { get; private set; }

    public IReadOnlyList<AxisRange>? Sticks { get; private set; }

    public MotionCalibration? Motion { get; private set; }

    public void Take(long t, byte id, ReadOnlySpan<byte> data)
    {
        if (id == Full && data.Length >= 48)
        {
            _full = t;
        }

        if (Done)
        {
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

    public HandshakeStep Advance(long t)
    {
        if (Done)
        {
            return default;
        }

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
                return new HandshakeStep(null, until);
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
                HandshakeWrite write = Write(request);

                // No timeout is not answered, so nothing waits for it.
                if (request is { Kind: RequestKind.Usb, Answered: false })
                {
                    Next();
                }

                return new HandshakeStep(write, null);
            }

            long due = _sent.Value + ReplyUs;
            if (t < due)
            {
                return new HandshakeStep(null, due);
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
        return default;
    }

    public HandshakeWrite? Watch(long t, byte id, ReadOnlySpan<byte> data)
    {
        if (!Done || id != Full || data.Length < 48)
        {
            return null;
        }

        if (data[12..48].ContainsAnyExcept((byte)0))
        {
            _moved = true;
            return null;
        }

        if (!_moved || (_again is long again && t - again < MotionAgainUs))
        {
            return null;
        }

        _again = t;
        return Subcommand(MotionOn, [0x01]);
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

        return requests;
    }

    /// <summary>Whether a calibration of the user's own starts at <paramref name="at"/>.</summary>
    private static bool IsUsers([System.Diagnostics.CodeAnalysis.NotNullWhen(true)] byte[]? bytes, int at) =>
        bytes is not null && bytes.Length > at + 1 && bytes[at] == 0xb2 && bytes[at + 1] == 0xa1;

    /// <summary>Whether a report answers a request, keeping a read's bytes.</summary>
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

        if (data[13] != ReadMemory || (data[12] & 0x80) == 0 || data.Length < 19 + request.Length)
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

    private HandshakeWrite Write(Request request)
    {
        switch (request.Kind)
        {
            case RequestKind.Usb:
                byte[] data = new byte[_length];
                data[0] = request.Code;
                return new HandshakeWrite(UsbCommand, data);
            case RequestKind.Read:
                uint address = request.Address;
                return Subcommand(ReadMemory, [(byte)address, (byte)(address >> 8), (byte)(address >> 16), (byte)(address >> 24), request.Length]);
            default:
                return Subcommand(request.Code, [request.Value]);
        }
    }

    /// <summary>A subcommand report: the count, the rumble at rest, the subcommand and its
    /// arguments.</summary>
    private HandshakeWrite Subcommand(byte subcommand, ReadOnlySpan<byte> args)
    {
        byte[] data = new byte[_length];
        data[0] = (byte)(_count++ & 0x0f);
        RumbleRest.CopyTo(data.AsSpan(1));
        data[9] = subcommand;
        args.CopyTo(data.AsSpan(10));
        return new HandshakeWrite(SubcommandReport, data);
    }

    private void Finish()
    {
        Done = true;
        Sticks = ReadSticks(_memory.GetValueOrDefault(SticksFactory.Address), _memory.GetValueOrDefault(SticksUser.Address));
        byte[]? user = _memory.GetValueOrDefault(MotionUser.Address);
        byte[]? factory = _memory.GetValueOrDefault(MotionFactory.Address);
        Motion = (IsUsers(user, 0) ? ReadMotion(user, 2) : null) ?? (factory is null ? null : ReadMotion(factory, 0));
    }

    private enum RequestKind
    {
        Usb,
        Read,
        Set,
    }

    /// <summary>A request: a USB command, answered or not; a read of the pad's memory; or a
    /// subcommand that sets something, with its value.</summary>
    private readonly record struct Request(RequestKind Kind, byte Code, bool Answered, uint Address, byte Length, byte Value)
    {
        public static Request Usb(byte command, bool answered = true) => new(RequestKind.Usb, command, answered, 0, 0, 0);

        public static Request Read(uint address, byte length) => new(RequestKind.Read, ReadMemory, true, address, length, 0);

        public static Request Set(byte subcommand, byte value) => new(RequestKind.Set, subcommand, true, 0, 0, value);
    }
}
