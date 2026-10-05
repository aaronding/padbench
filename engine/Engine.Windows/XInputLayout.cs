using Engine.Core;

namespace Engine.Windows;

/// <summary>
/// The fixed table from XInput to SDL's control names, and how every XInput pad is declared. A
/// test checks it against the XInput device in shared/protocol/messages/session.jsonl.
///
/// XInputGetState reports 14 buttons; the guide button is masked out of it, and only the
/// undocumented XInputGetStateEx reads it (see XInputNative.FindGetStateEx). So a pad has
/// <c>guide</c>, declared last, exactly when the backend polls through that call; a device's
/// buttons never change once declared, so the backend decides once, at startup. Each button's raw
/// name is its bit, and each axis's is the XINPUT_GAMEPAD field it comes from.
/// </summary>
public static class XInputLayout
{
    /// <summary>The bit XInputGetStateEx reports the guide button in.</summary>
    public const ushort GuideBit = 0x0400;

    // Guide is last, so the declaration without it is the one with it minus its last button.
    private static readonly ushort[] AllBits =
    [
        0x1000, 0x2000, 0x4000, 0x8000,
        0x0020, 0x0010, 0x0040, 0x0080,
        0x0100, 0x0200,
        0x0001, 0x0002, 0x0004, 0x0008,
        GuideBit,
    ];

    private static readonly string[] ButtonIds =
    [
        "south", "east", "west", "north",
        "back", "start", "left_stick", "right_stick",
        "left_shoulder", "right_shoulder",
        "dpad_up", "dpad_down", "dpad_left", "dpad_right",
        "guide",
    ];

    private static readonly ButtonInfo[] AllButtons =
    [
        .. ButtonIds.Select((id, index) => new ButtonInfo { Id = id, Raw = $"0x{AllBits[index]:x4}" }),
    ];

    private static readonly ButtonInfo[] ButtonsWithoutGuide = AllButtons[..^1];

    // XInput's sticks grow upward, and SDL's y axes downward, so the y axes are inverted.
    private static readonly AxisInfo[] Axes =
    [
        Stick("leftx", "sThumbLX", inverted: false),
        Stick("lefty", "sThumbLY", inverted: true),
        Stick("rightx", "sThumbRX", inverted: false),
        Stick("righty", "sThumbRY", inverted: true),
        Trigger("left_trigger", "bLeftTrigger"),
        Trigger("right_trigger", "bRightTrigger"),
    ];

    /// <summary>The most buttons a pad declares.</summary>
    public static int MaxButtons => AllBits.Length;

    /// <summary>Each button's bit in <c>wButtons</c>, in declared order.</summary>
    public static ReadOnlySpan<ushort> Bits(bool guide) => guide ? AllBits : AllBits.AsSpan(..^1);

    /// <summary>
    /// How an XInput pad is declared: with <c>guide</c> when the backend reads it, its ids when
    /// ordinal 108 gave them, the interval the poll keeps (see PollTimer), and whether the backend
    /// can rumble its trigger motors. XInput knows no name, and none is made up, so the UI names
    /// the pad from its ids; nor does it know the bus, since a wired pad, a wireless adapter and
    /// Bluetooth all look alike through it.
    ///
    /// The poll reads once an interval, so a press and release inside one can be missed. The
    /// packet number moves only when the state changes, so the rate counts state changes.
    /// </summary>
    public static DeviceDescription Describe(
        ushort? vendor,
        ushort? product,
        bool guide,
        long intervalUs = PollTimer.TimerIntervalUs,
        WriteSupport triggerRumble = WriteSupport.None) => new()
        {
            Vendor = vendor,
            Product = product,
            Bus = Bus.Unknown,
            Buttons = guide ? AllButtons : ButtonsWithoutGuide,
            Axes = Axes,
            Caps = new Capabilities
            {
                ButtonChanges = new SampledButtonChanges { IntervalUs = intervalUs },
                ReportRate = ReportRate.StateChanges,

                // XInput pads have no touch or motion, and the engine reads no battery or player
                // lights through it.
                Touch = ExtraSupport.None,
                Motion = ExtraSupport.None,
                Battery = ExtraSupport.None,
                PlayerLights = ExtraSupport.None,

                // Every pad XInput reads takes XInputSetState, which sets its two motors, and
                // nothing more: an Xbox pad's guide light is Windows'. An Xbox One or Series pad's
                // trigger motors are written another way, once the backend finds it (see
                // XInputBackend).
                Rumble = WriteSupport.Write,
                Light = WriteSupport.None,
                Players = WriteSupport.None,
                Triggers = WriteSupport.None,
                Home = WriteSupport.None,
                Tones = WriteSupport.None,
                TriggerRumble = triggerRumble,
            },
        };

    private static AxisInfo Stick(string id, string raw, bool inverted) => new()
    {
        Id = id,
        Raw = raw,
        Min = short.MinValue,
        Max = short.MaxValue,
        Center = 0,
        Inverted = inverted,
    };

    private static AxisInfo Trigger(string id, string raw) => new()
    {
        Id = id,
        Raw = raw,
        Min = byte.MinValue,
        Max = byte.MaxValue,
        Center = 0,
        Inverted = false,
    };
}
