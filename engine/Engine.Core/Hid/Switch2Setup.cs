using System.Buffers.Binary;
using System.Globalization;

namespace Engine.Core.Hid;

/// <summary>
/// The Switch 2 Pro Controller's setup (docs/plan.md, The Switch 2 Pro Controller): the requests
/// that make it send its reports through HID, written to its second interface's bulk endpoints,
/// which WinUSB reaches, as SDL's SDL_hidapi_switch2.c writes them, in its order and with its bytes.
/// It is a step machine its reader drives, as web/src/lib/input/hid/switch2-setup.ts is for WebHID,
/// so both take the same steps, and both are checked against the pads played in
/// shared/fixtures/hid/switch2-setup.json.
///
/// A request is an 8-byte header, then its data: the command, 0x91, 0x00 for USB, the subcommand,
/// a 0, the data's length and two 0s. Its reply has the same header with 0x01 in place of 0x91
/// (ndeadly's switch2_controller_research). SDL first reads the pad's memory, 64 bytes at an
/// address, each reply giving the address at 12 to 15 and the bytes from 16, 80 bytes in all, which
/// come in two transfers of the endpoint's 64 bytes at most; then it sets what the pad sends, and
/// last starts its reports. Each request is written once and given a tenth of a second for its
/// reply, as SDL gives it, and the setup goes on whether or not one comes, as SDL's does; a read's
/// reply part of which is taken by then, as when the reader was held up between its two transfers,
/// gets another tenth of a second for the rest. The pad's first input report says the setup took,
/// and after which request it came; none within a second of the last request says it did not. The
/// reads give each stick's calibration (<see cref="SticksFrom"/>), which the decoder declares the
/// sticks with (<see cref="Switch2Pro"/>). A pad set up already, by another program, is written the
/// reads alone (<see cref="Reads"/>), which find its sticks' calibration all the same. Its player
/// lights are set by a command of their own, written alone in the same way (<see cref="Lights"/>).
/// </summary>
public sealed class Switch2Setup
{
    /// <summary>The interface whose bulk endpoints take the requests and give the replies, and the
    /// most a transfer on them carries.</summary>
    public const int Interface = 1;
    public const int Packet = 64;

    /// <summary>How long a request waits for its reply, and how long after the last one the pad
    /// may take to report before the setup is taken as not having taken, in
    /// microseconds.</summary>
    public const long ReplyUs = 100_000;
    public const long SilentUs = 1_000_000;

    private const byte RequestCode = 0x91;
    private const byte ReplyCode = 0x01;
    private const byte Usb = 0x00;
    private const int Header = 8;

    /// <summary>A read of the pad's memory; where its reply gives the address read and the bytes
    /// read, how many it reads, and the reply's length.</summary>
    private const byte ReadCommand = 0x02;
    private const byte ReadSubcommand = 0x01;
    private const int ReadAddress = 12;
    private const int ReadData = 16;
    private const int ReadLength = 64;
    private const int ReadReply = 0x50;

    /// <summary>The two bytes before a calibration of the user's own, where there is
    /// one.</summary>
    private static readonly byte[] UserMagic = [0xb2, 0xa1];

    /// <summary>Where each stick's factory calibration is, as a block the setup reads and the place
    /// in it, 0x28 into each stick's block; and the user's own after its magic, the left's at
    /// 0x1FC040, and the right's at 0x1FC060, as ndeadly's notes put it, or failing one there at
    /// 0x1FC080, where SDL reads it.</summary>
    private static readonly (uint Block, int At) FactoryLeft = (0x13080, 0x28);
    private static readonly (uint Block, int At) FactoryRight = (0x130c0, 0x28);
    private static readonly (uint Block, int At)[] UserLeft = [(0x1fc040, 0)];
    private static readonly (uint Block, int At)[] UserRight = [(0x1fc040, 0x20), (0x1fc080, 0)];

    /// <summary>
    /// SDL's requests, in its order: reads of the serial number, the motion sensors' biases, each
    /// stick's factory calibration and the user's own; then a request whose purpose is unknown, the
    /// features it sends (buttons, sticks, motion and rumble, 0x27), another unknown, what may be its
    /// rumble's settings, the features turned on, two more unknowns, the charging grip's buttons,
    /// input report 0x05, and the command that starts the reports, given a host's Bluetooth
    /// address, which can be any: ff ff ff ff ff ff, so nothing pairs. SDL also reads 0x13140 on
    /// the GameCube controller alone, and sets the player lights after, which padbench sets only as
    /// the player asks (<see cref="Lights"/>).
    /// </summary>
    public static IReadOnlyList<Request> Requests { get; } =
    [
        Request.Read(0x13000),
        Request.Read(0x13040),
        Request.Read(0x13080),
        Request.Read(0x130c0),
        Request.Read(0x13100),
        Request.Read(0x1fc040),
        Request.Read(0x1fc080),
        Request.Command(0x07, 0x01),
        Request.Command(0x0c, 0x02, [0x27, 0, 0, 0]),
        Request.Command(0x11, 0x01),
        Request.Command(0x0a, 0x08, [0x01, .. Enumerable.Repeat((byte)0xff, 8), 0x35, 0x00, 0x46, .. new byte[8]]),
        Request.Command(0x0c, 0x04, [0x27, 0, 0, 0]),
        Request.Command(0x01, 0x0c),
        Request.Command(0x01, 0x01),
        Request.Command(0x08, 0x02, [0x01, 0, 0, 0]),
        Request.Command(0x03, 0x0a, [0x05, 0, 0, 0]),
        Request.Command(0x03, 0x0d, [0x01, 0x00, .. Enumerable.Repeat((byte)0xff, 6)]),
    ];

    /// <summary>The setup's reads alone, in its order, for a pad set up already: they set nothing,
    /// and give its sticks' calibration all the same.</summary>
    public static IReadOnlyList<Request> Reads { get; } = [.. Requests.Where(request => request.IsRead)];

    /// <summary>The command that sets the player lights, as SDL writes it: those lit in
    /// <paramref name="lit"/>, a bit each from the left, in its first byte, a pattern of the four,
    /// as ndeadly's notes give 0x09 0x07. Nothing reads them back.</summary>
    public static Request Lights(byte lit) => Request.Command(0x09, 0x07, [(byte)(lit & 0x0f), 0, 0, 0, 0, 0, 0, 0]);

    // What it writes: SDL's requests, or for a pad set up already its reads alone.
    private readonly IReadOnlyList<Request> _requests;

    // The request it is at; when it was written; and the bytes of a read's reply gathered so far.
    private int _at;
    private long? _sent;
    private List<byte>? _reply;

    // Whether the pad answered each request, once each is answered or given up on.
    private readonly bool?[] _answered;

    // The request written last; when the pad first reported, and the request written last before
    // that, -1 where it was before any; and when its last request was answered or given up on.
    private int _wrote = -1;
    private long? _heard;
    private int? _after;
    private long? _ended;

    // When it found part of a read's reply taken past the reply's tenth of a second, from which
    // the rest gets another.
    private long? _partSeen;

    /// <summary>A setup that writes <paramref name="requests"/>: SDL's, <see cref="Requests"/>,
    /// unless given its reads alone, <see cref="Reads"/>.</summary>
    public Switch2Setup(IReadOnlyList<Request>? requests = null)
    {
        _requests = requests ?? Requests;
        _answered = new bool?[_requests.Count];
    }

    /// <summary>Whether it is over: a report came, or none came for a second after its last
    /// request.</summary>
    public bool Over { get; private set; }

    /// <summary>Whether every request has been written, and answered or given up on, after which
    /// its USB connection can close.</summary>
    public bool Written => _ended is not null;

    /// <summary>Whether every read of the pad's memory is answered or given up on, after which
    /// <see cref="Memory"/> holds all it will, and the reports, which come after, can be declared
    /// with what it gives.</summary>
    public bool MemoryRead => _at >= _requests.Count(request => request.IsRead);

    /// <summary>What the reads gave: 64 bytes of the pad's memory, by the address each
    /// read.</summary>
    public Dictionary<uint, byte[]> Memory { get; } = [];

    /// <summary>How it went, as far as it has.</summary>
    public Switch2SetupOutcome Outcome => new()
    {
        Answered = _answered.Count(answered => answered == true),
        Requests = _requests.Count,
        Unanswered = [.. _requests.Where((_, i) => _answered[i] == false).Select(request => request.Name)],
        Reported = _heard is not null,
        After = _after is int after && after >= 0 ? _requests[after].Name : null,
    };

    /// <summary>A request's bytes, as it is written: its header, then its data.</summary>
    public static byte[] BytesOf(Request request)
    {
        ArgumentNullException.ThrowIfNull(request);
        byte[] data = request.Data;
        byte[] bytes = new byte[Header + data.Length];
        bytes[0] = request.Code;
        bytes[1] = RequestCode;
        bytes[2] = Usb;
        bytes[3] = request.Subcommand;
        bytes[5] = checked((byte)data.Length);
        data.CopyTo(bytes, Header);
        return bytes;
    }

    /// <summary>
    /// A stick's x and y ranges from its nine calibration bytes at <paramref name="at"/>, as SDL
    /// reads them: its centre, its reach above the centre and its reach below, each two 12-bit
    /// values, x then y, y growing upward. None where the centre reads 0xFFF, blank memory, or an
    /// end does not fall either side of the centre within 12 bits, as a Switch Pro Controller's are
    /// taken.
    /// </summary>
    public static (AxisRange X, AxisRange Y)? StickRanges(ReadOnlySpan<byte> bytes, int at)
    {
        Span<long> values = stackalloc long[6];
        for (int i = 0; i < 3; i++)
        {
            byte a = bytes[at + (3 * i)];
            byte b = bytes[at + (3 * i) + 1];
            byte c = bytes[at + (3 * i) + 2];
            values[2 * i] = a | ((b & 0x0f) << 8);
            values[(2 * i) + 1] = (b >> 4) | (c << 4);
        }

        var x = new AxisRange(values[0] - values[4], values[0], values[0] + values[2]);
        var y = new AxisRange(values[1] - values[5], values[1], values[1] + values[3]);
        static bool Sound(AxisRange range) =>
            range.Center != 0xfff && range.Min >= 0 && range.Min < range.Center && range.Center < range.Max && range.Max <= 0xfff;
        return Sound(x) && Sound(y) ? (x, y) : null;
    }

    /// <summary>
    /// Each stick axis's range, leftx, lefty, rightx and righty, from the memory the setup read:
    /// each stick's own calibration where its magic says one is there, otherwise the factory's, as
    /// SDL chooses, and for a stick with neither, a Switch Pro Controller's default. None where
    /// neither stick has one, as where the reads went unanswered.
    /// </summary>
    public static IReadOnlyList<AxisRange>? SticksFrom(IReadOnlyDictionary<uint, byte[]> memory)
    {
        ArgumentNullException.ThrowIfNull(memory);
        (AxisRange X, AxisRange Y)? Stick((uint Block, int At)[] user, (uint Block, int At) factory)
        {
            foreach ((uint block, int at) in user)
            {
                if (!memory.TryGetValue(block, out byte[]? bytes) || bytes[at] != UserMagic[0] || bytes[at + 1] != UserMagic[1])
                {
                    continue;
                }

                if (StickRanges(bytes, at + UserMagic.Length) is { } own)
                {
                    return own;
                }
            }

            return memory.TryGetValue(factory.Block, out byte[]? found) ? StickRanges(found, factory.At) : null;
        }

        (AxisRange X, AxisRange Y)? left = Stick(UserLeft, FactoryLeft);
        (AxisRange X, AxisRange Y)? right = Stick(UserRight, FactoryRight);
        if (left is null && right is null)
        {
            return null;
        }

        AxisRange none = SwitchProLink.DefaultRange;
        (AxisRange X, AxisRange Y) l = left ?? (none, none);
        (AxisRange X, AxisRange Y) r = right ?? (none, none);
        return [l.X, l.Y, r.X, r.Y];
    }

    /// <summary>Takes a transfer the pad sent on its bulk IN endpoint.</summary>
    public void Take(ReadOnlySpan<byte> data)
    {
        if (_sent is null || _at >= _requests.Count)
        {
            return;
        }

        Request request = _requests[_at];
        if (!request.IsRead)
        {
            if (RepliesTo(data, request.Code, request.Subcommand))
            {
                Next(answered: true);
            }

            return;
        }

        if (_reply is null)
        {
            if (!RepliesTo(data, ReadCommand, ReadSubcommand))
            {
                return;
            }

            _reply = [];
        }

        List<byte> reply = _reply;
        reply.AddRange(data);
        if (reply.Count >= ReadAddress + 4 && AddressOf(reply) != request.Address)
        {
            // Another read's reply, come late, which this one's waits past.
            _reply = null;
        }
        else if (reply.Count >= ReadReply)
        {
            Memory[request.Address] = [.. reply.GetRange(ReadData, ReadLength)];
            Next(answered: true);
        }
        else if (data.Length < Packet)
        {
            // A transfer shorter than a packet ends the reply, short of the bytes asked for.
            _reply = null;
        }
    }

    /// <summary>Takes that the pad sent an input report at <paramref name="t"/>: the first says
    /// the setup took.</summary>
    public void Heard(long t)
    {
        if (_heard is not null)
        {
            return;
        }

        _heard = t;
        _after = _wrote;
    }

    /// <summary>What to do at <paramref name="t"/>: a request to write now, after which the reader
    /// asks again at once, or the time to ask again by. Nothing once it is over.</summary>
    public (byte[]? Write, long? Wake) Advance(long t)
    {
        if (Over)
        {
            return (null, null);
        }

        while (_at < _requests.Count)
        {
            if (_sent is not long sent)
            {
                _sent = t;
                _wrote = _at;
                return (BytesOf(_requests[_at]), null);
            }

            long due = sent + ReplyUs;
            if (t < due)
            {
                return (null, due);
            }

            if (_reply is not null)
            {
                _partSeen ??= t;
                long rest = _partSeen.Value + ReplyUs;
                if (t < rest)
                {
                    return (null, rest);
                }
            }

            Next(answered: false);
        }

        _ended ??= t;
        if (_heard is not null)
        {
            Over = true;
            return (null, null);
        }

        long until = _ended.Value + SilentUs;
        if (t < until)
        {
            return (null, until);
        }

        Over = true;
        return (null, null);
    }

    /// <summary>Whether a transfer starts a reply to a command and subcommand.</summary>
    private static bool RepliesTo(ReadOnlySpan<byte> data, byte code, byte subcommand) =>
        data.Length >= Header && data[0] == code && data[1] == ReplyCode && data[3] == subcommand;

    /// <summary>The address a read's reply gives.</summary>
    private static uint AddressOf(List<byte> reply)
    {
        Span<byte> address = stackalloc byte[4];
        for (int i = 0; i < 4; i++)
        {
            address[i] = reply[ReadAddress + i];
        }

        return BinaryPrimitives.ReadUInt32LittleEndian(address);
    }

    /// <summary>Moves on to the next request, the pad having answered this one or not.</summary>
    private void Next(bool answered)
    {
        _answered[_at] = answered;
        _at++;
        _sent = null;
        _reply = null;
        _partSeen = null;
    }

    /// <summary>A request: a read of 64 bytes of the pad's memory at an address, or a command of
    /// its own.</summary>
    public sealed record Request
    {
        public required bool IsRead { get; init; }

        public required byte Code { get; init; }

        public required byte Subcommand { get; init; }

        public uint Address { get; init; }

        public required byte[] Data { get; init; }

        /// <summary>Its name, as the test details give it: a read by its address, and a command by
        /// its command and subcommand.</summary>
        public string Name => IsRead
            ? string.Create(CultureInfo.InvariantCulture, $"0x{Address:X5}")
            : string.Create(CultureInfo.InvariantCulture, $"0x{Code:X2} 0x{Subcommand:X2}");

        public static Request Read(uint address)
        {
            byte[] data = new byte[8];
            BinaryPrimitives.WriteUInt32LittleEndian(data.AsSpan(4), address);
            return new Request { IsRead = true, Code = ReadCommand, Subcommand = ReadSubcommand, Address = address, Data = data };
        }

        public static Request Command(byte code, byte subcommand, byte[]? data = null) =>
            new() { IsRead = false, Code = code, Subcommand = subcommand, Data = data ?? [] };
    }
}

/// <summary>How a setup went, as far as it has: how many of its requests the pad answered, of how
/// many, and those it did not, by name; whether an input report came; and the request written last
/// before the first, by name, where any was.</summary>
public sealed record Switch2SetupOutcome
{
    public required int Answered { get; init; }

    public required int Requests { get; init; }

    public required IReadOnlyList<string> Unanswered { get; init; }

    public required bool Reported { get; init; }

    public string? After { get; init; }

    /// <summary>The outcome in words, as Copy details words it in the browser: after which request
    /// the reports came, or that none came, and how many requests the pad answered, and which it
    /// did not.</summary>
    public override string ToString()
    {
        string reports = Reported
            ? (After is null ? "reports came before its first request" : $"reports came after {After}")
            : "no report came";
        return $"{reports}; {Answers}";
    }

    /// <summary>How many requests the pad answered, of how many, and which it did not, as Copy
    /// details words it.</summary>
    public string Answers
    {
        get
        {
            string missed = Unanswered.Count == 0 ? string.Empty : $", not {string.Join(", ", Unanswered)}";
            return $"{Answered} of {Requests} requests answered{missed}";
        }
    }
}
