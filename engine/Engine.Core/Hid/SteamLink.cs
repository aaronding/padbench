using System.Buffers.Binary;

namespace Engine.Core.Hid;

/// <summary>
/// The Steam Controller's link (docs/plan.md, The Steam Controller): what keeps it a controller,
/// and what rumbles it, as SDL's SDL_hidapi_steam_triton.c does, and as
/// web/src/lib/input/hid/steam-link.ts takes the same steps for WebHID, both checked against
/// shared/fixtures/hid/steam-output.json. It acts as a mouse and keyboard until a host turns that
/// off, and turns it back on by itself when nothing has for a while; and it sends its motion only
/// while a host asks for it, as a player's pad showed, its motion sensors' readings standing still
/// in its reports between the moments it takes them for itself. So the link writes the settings
/// that turn its mouse and keyboard off and its motion on as the reader opens the pad, and again
/// every 3 seconds while it reads it, as SDL does while a program reads its sensors. As the reader
/// lets the pad go, the link stops writing them, and the pad soon turns its mouse and keyboard back
/// on by itself. With no handshake to wait for, the link is done from the start.
///
/// Then Vibrate's motors in output report 0x80, the strong as the left motor's speed and the weak
/// as the right's, written again every 40 ms while either plays, since the pad stops a motor it
/// hears nothing about for about 50 ms (SDL), and its rest twice to stop them.
///
/// Feature report 0x01, 63 bytes after its id, is a message: its type, 0x87 to set settings, the
/// length of what follows, 3 for each setting, then each setting's number and its value, 16 bits
/// little-endian: 9 for the mouse and keyboard, 0 for off, and 48 for the motion, 0x18 for the
/// accelerometer's and the gyroscope's raw readings (SDL's controller_structs.h and
/// controller_constants.h). Output report 0x80 after its id: a type and an intensity, both 0, then
/// each motor's speed, 16 bits little-endian, and gain, 0, the left's at 3 and the right's at 6.
/// </summary>
public sealed class SteamLink : IPadLink
{
    /// <summary>The feature report that carries settings, its length after its id, and the
    /// settings it writes, each its number and its value: the mouse and keyboard off, and the
    /// motion's raw readings on.</summary>
    private const byte Settings = 0x01;
    private const int SettingsLength = 63;
    private const byte SetSettings = 0x87;
    private static readonly (byte Setting, ushort Value)[] Written = [(9, 0), (48, 0x08 | 0x10)];

    /// <summary>Output report 0x80, where each motor's speed sits in it after its id, and how long
    /// it must be to hold the right motor's gain.</summary>
    private const byte RumbleReport = 0x80;
    private const int Left = 3;
    private const int Right = 6;
    private const int LeastLength = Right + 3;

    /// <summary>How often the settings are written again, and a rumble playing, or its stop, in
    /// microseconds; and how many times its stop is written.</summary>
    private const long SettingAgainUs = 3_000_000;
    private const long RumbleAgainUs = 40_000;
    private const int Stops = 2;

    /// <summary>The length its descriptor declares report 0x80 at, after its id, where it holds
    /// both motors'.</summary>
    private readonly int? _length;

    // When it last wrote the settings, and whether the reader let the pad go, after which it writes
    // the settings no more.
    private long? _set;
    private bool _letGo;

    // Each motor's level; whether either plays; how many more reports must carry their rest to
    // stop them; whether what was asked is not yet written; and when it last wrote a rumble.
    private int _strong;
    private int _weak;
    private bool _playing;
    private int _stops;
    private bool _asked;
    private long? _rumbled;

    /// <summary>For a pad whose descriptor declares <paramref name="outputs"/>, each output
    /// report's id to its length in bytes after the id.</summary>
    public SteamLink(IReadOnlyDictionary<byte, int> outputs)
    {
        ArgumentNullException.ThrowIfNull(outputs);
        _length = outputs.TryGetValue(RumbleReport, out int length) && length >= LeastLength ? length : null;
    }

    public bool Done => true;

    public IReadOnlyList<AxisRange>? Sticks => null;

    public MotionCalibration? Motion => null;

    public PadColours? Colours => null;

    public PlayerLightsState? PlayerLights => null;

    /// <summary>The feature report that turns the pad's mouse and keyboard off and its motion on,
    /// its bytes after its id.</summary>
    public static byte[] PadSettings()
    {
        byte[] data = new byte[SettingsLength];
        data[0] = SetSettings;
        data[1] = (byte)(3 * Written.Length);
        for (int i = 0; i < Written.Length; i++)
        {
            data[2 + (3 * i)] = Written[i].Setting;
            BinaryPrimitives.WriteUInt16LittleEndian(data.AsSpan(3 + (3 * i)), Written[i].Value);
        }

        return data;
    }

    /// <summary>Output report 0x80's bytes after its id, <paramref name="length"/> long, for
    /// Vibrate's motors from 0 to 255: each a motor's speed, scaled to 16 bits as SDL takes
    /// it.</summary>
    public static byte[] RumbleBytes(int strong, int weak, int length)
    {
        byte[] data = new byte[length];
        BinaryPrimitives.WriteUInt16LittleEndian(data.AsSpan(Left), (ushort)(strong * 257));
        BinaryPrimitives.WriteUInt16LittleEndian(data.AsSpan(Right), (ushort)(weak * 257));
        return data;
    }

    public void Take(long t, byte id, ReadOnlySpan<byte> data)
    {
    }

    public LinkStep Advance(long t)
    {
        long? setting = _letGo ? null : _set is long set ? set + SettingAgainUs : t;
        if (setting is long due && t >= due)
        {
            _set = t;
            return new LinkStep(new LinkWrite(Settings, PadSettings(), Feature: true), null);
        }

        if (RumbleDue() is not int length)
        {
            return new LinkStep(null, setting);
        }

        long at = _asked || _rumbled is not long rumbled ? t : rumbled + RumbleAgainUs;
        if (t < at)
        {
            return new LinkStep(null, setting is long next ? Math.Min(at, next) : at);
        }

        byte[] data = RumbleBytes(_strong, _weak, length);
        _rumbled = t;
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
        _strong = strong;
        _weak = weak;
        _playing = strong > 0 || weak > 0;
        _stops = _playing ? 0 : Stops;
        _asked = true;
    }

    // It plays no tones and has no lights padbench sets.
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
        _letGo = true;
        if (_playing)
        {
            Rumble(0, 0);
        }
    }

    /// <summary>The length of the rumble report owed, where one is: something asked, a rumble
    /// playing, or its stop.</summary>
    private int? RumbleDue() => _length is int length && (_asked || _playing || _stops > 0) ? length : null;
}
