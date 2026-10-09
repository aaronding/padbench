namespace Engine.Core.Hid;

/// <summary>
/// The Switch 2 Pro Controller's link (docs/plan.md, The Switch 2 Pro Controller): what rumbles it
/// once its setup has started its reports, as SDL's SDL_hidapi_switch2.c rumbles it, and as
/// web/src/lib/input/hid/switch2pro-link.ts takes the same steps for WebHID, both checked against
/// shared/fixtures/hid/switch2-output.json. Its setup through WinUSB stands in for a handshake
/// (see <see cref="Switch2Setup"/>), so the link is done from the start and writes only what is
/// asked of it: Vibrate's motors in output report 0x02, the strong on the left actuator and the
/// weak on the right, each playing both its bands at SDL's frequencies at the motor's share of
/// SDL's most; written again every 12 ms while either plays, as SDL writes it, no write sooner
/// than 12 ms after the one before, and its rest twice to stop it.
///
/// Report 0x02 after its id: each actuator's 16 bytes, the left's at 0 and the right's at 0x10
/// (ndeadly's switch2_controller_research), each a header, 0x50 and the count of reports written
/// from 0 to 15, then its two bands' five bytes, as SDL's EncodeHDRumble packs them: the high
/// band's frequency, ten bits, in the first byte and the second's low two bits; the top ten bits
/// of its 16-bit amplitude in the second's other six and the third's low four; the low band's
/// frequency in the third's top four bits and the fourth's low six; and the top ten bits of its
/// amplitude in the fourth's top two and the fifth.
/// </summary>
public sealed class Switch2ProLink : IPadLink
{
    /// <summary>Output report 0x02, where each actuator's bytes start in it after its id, and how
    /// long it must be to hold the right actuator's.</summary>
    private const byte RumbleReport = 0x02;
    private const int Left = 0x00;
    private const int Right = 0x10;
    private const int LeastLength = Right + 6;

    /// <summary>The bands' frequencies, in SDL's units, as SDL sets them, and the most amplitude
    /// SDL plays, which it keeps below the 16 bits' most so as not to strain the
    /// actuators.</summary>
    private const int High = 0x187;
    private const int Low = 0x112;
    private const int Most = 29000;

    /// <summary>How soon a write may follow the one before, and how soon a rumble playing, or its
    /// stop, is written again, in microseconds; and how many times its stop is written.</summary>
    private const long SpacingUs = 12_000;
    private const int Stops = 2;

    private static readonly byte[] Rest = MotorBytes(0);

    /// <summary>The length its descriptor declares report 0x02 at, after its id, where it holds
    /// both actuators' bytes.</summary>
    private readonly int? _length;

    // Each actuator's five bytes; whether either plays; how many more reports must carry their
    // rest to stop them; and whether what was asked is not yet written.
    private byte[] _left = Rest;
    private byte[] _right = Rest;
    private bool _playing;
    private int _stops;
    private bool _asked;

    // The reports written, which each counts from 0 to 15, and when it last wrote one.
    private int _count;
    private long? _wrote;

    /// <summary>For a pad whose descriptor declares <paramref name="outputs"/>, each output
    /// report's id to its length in bytes after the id.</summary>
    public Switch2ProLink(IReadOnlyDictionary<byte, int> outputs)
    {
        ArgumentNullException.ThrowIfNull(outputs);
        _length = outputs.TryGetValue(RumbleReport, out int length) && length >= LeastLength ? length : null;
    }

    public bool Done => true;

    public IReadOnlyList<AxisRange>? Sticks => null;

    public MotionCalibration? Motion => null;

    public PadColours? Colours => null;

    public PlayerLightsState? PlayerLights => null;

    /// <summary>An actuator's five bytes for its two bands, as SDL's EncodeHDRumble packs
    /// them.</summary>
    public static byte[] Encode(int high, int highAmplitude, int low, int lowAmplitude) =>
    [
        (byte)(high & 0xff),
        (byte)(((highAmplitude >> 4) & 0xfc) | ((high >> 8) & 0x03)),
        (byte)(((highAmplitude >> 12) | (low << 4)) & 0xff),
        (byte)((lowAmplitude & 0xc0) | ((low >> 4) & 0x3f)),
        (byte)((lowAmplitude >> 8) & 0xff),
    ];

    /// <summary>A motor of Vibrate's, <paramref name="level"/> from 0 to 255: both bands at SDL's
    /// frequencies, at the level's share of SDL's most.</summary>
    public static byte[] MotorBytes(int level)
    {
        int amplitude = level * Most / 255;
        return Encode(High, amplitude, Low, amplitude);
    }

    public void Take(long t, byte id, ReadOnlySpan<byte> data)
    {
    }

    public LinkStep Advance(long t)
    {
        if (_length is not int length || (!_asked && !_playing && _stops == 0))
        {
            return default;
        }

        long at = _wrote is long wrote ? wrote + SpacingUs : t;
        if (t < at)
        {
            return new LinkStep(null, at);
        }

        byte[] data = new byte[length];
        byte header = (byte)(0x50 | (_count++ & 0x0f));
        data[Left] = header;
        _left.CopyTo(data, Left + 1);
        data[Right] = header;
        _right.CopyTo(data, Right + 1);
        _wrote = t;
        if (!_playing && _stops > 0)
        {
            _stops--;
        }

        LinkPart? carries = _asked ? LinkPart.Actuators : null;
        _asked = false;
        return new LinkStep(new LinkWrite(RumbleReport, data, carries), null);
    }

    public bool Can(LinkWrites part) => part == LinkWrites.Motors && _length is not null;

    public void Rumble(int strong, int weak)
    {
        _left = MotorBytes(strong);
        _right = MotorBytes(weak);
        _playing = strong > 0 || weak > 0;
        _stops = _playing ? 0 : Stops;
        _asked = true;
    }

    // It plays no tones, and its player lights are set through the setup's interface, not here.
    public void Tone(ToneSide side, int hz, int amplitude)
    {
    }

    public void SetPlayerLights(int lit, int flashing)
    {
    }

    public void SetHome(int brightness)
    {
    }

    public void PutBack()
    {
        if (_playing)
        {
            Rumble(0, 0);
        }
    }
}
