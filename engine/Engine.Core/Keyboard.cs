namespace Engine.Core;

/// <summary>
/// The keyboard read as a controller: the keys a map may use and the controls they stand for,
/// from the contract's <c>KEY_CODES</c> and <c>KEYBOARD_CONTROLS</c>, and the device a map
/// declares. Keys never leave the capture that reads them: the session is told only which of the
/// mapped keys changed, by its place in the map. See docs/plan.md, Keyboard source.
/// </summary>
public static class Keyboard
{
    /// <summary>The keys a map may use, by <c>KeyboardEvent.code</c>. A capture turns what it
    /// reads into these names, and reports a key by its index here.</summary>
    public static readonly string[] KeyCodes =
    [
        .. "ABCDEFGHIJKLMNOPQRSTUVWXYZ".Select(letter => $"Key{letter}"),
        .. "0123456789".Select(digit => $"Digit{digit}"),
        "Minus", "Equal", "BracketLeft", "BracketRight", "Backslash", "Semicolon", "Quote",
        "Backquote", "Comma", "Period", "Slash", "IntlBackslash", "IntlRo", "IntlYen",
        "Space", "Enter", "Tab", "Backspace",
        "ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight", "AltLeft", "AltRight",
        "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
        "Insert", "Delete", "Home", "End", "PageUp", "PageDown",
        .. Enumerable.Range(1, 12).Select(n => $"F{n}"),
        .. "0123456789".Select(digit => $"Numpad{digit}"),
        "NumpadDecimal", "NumpadAdd", "NumpadSubtract", "NumpadMultiply", "NumpadDivide", "NumpadEnter",
    ];

    /// <summary>The controls a key can stand for, in the order the mapping lists them.</summary>
    public static readonly string[] Controls =
    [
        "dpad_up", "dpad_down", "dpad_left", "dpad_right", "south", "east", "west", "north",
        "left_shoulder", "right_shoulder", "left_trigger", "right_trigger", "back", "start",
        "left_stick", "right_stick", "guide", "misc1",
    ];

    /// <summary>The buttons among <see cref="Controls"/>, in SDL's order, which is the order a
    /// keyboard declares them in; then the triggers, left first.</summary>
    private static readonly string[] ButtonOrder =
    [
        "south", "east", "west", "north", "back", "guide", "start", "left_stick", "right_stick",
        "left_shoulder", "right_shoulder", "dpad_up", "dpad_down", "dpad_left", "dpad_right", "misc1",
    ];

    private static readonly string[] Triggers = ["left_trigger", "right_trigger"];

    private static readonly Capabilities Caps = new()
    {
        ButtonChanges = new CompleteButtonChanges(),
        ReportRate = ReportRate.None,
        Touch = ExtraSupport.None,
        Motion = ExtraSupport.None,
        Battery = ExtraSupport.None,
        PlayerLights = ExtraSupport.None,
        Rumble = WriteSupport.None,
        Light = WriteSupport.None,
        Players = WriteSupport.None,
        Triggers = WriteSupport.None,
        Home = WriteSupport.None,
        Tones = WriteSupport.None,
    };

    /// <summary>Whether a command's keys are a map: every control and key on the lists, and no key
    /// on two controls. A control named twice never gets this far, since the parser refuses any
    /// member named twice.</summary>
    public static bool IsMap(IReadOnlyDictionary<string, string> keys)
    {
        ArgumentNullException.ThrowIfNull(keys);
        var used = new HashSet<string>(StringComparer.Ordinal);
        foreach ((string control, string key) in keys)
        {
            if (!Controls.Contains(control, StringComparer.Ordinal)
                || !KeyCodes.Contains(key, StringComparer.Ordinal)
                || !used.Add(key))
            {
                return false;
            }
        }

        return true;
    }

    /// <summary>
    /// What a map declares, and which key each of its controls is on: the mapped buttons in SDL's
    /// order, then the mapped triggers as axes from 0 to 1, with no raw names. <c>keys</c> holds,
    /// for each control in that order, its key's index in <see cref="KeyCodes"/>, which is what a
    /// capture is given, and whose position a key change reports.
    /// </summary>
    public static (DeviceDescription Description, int[] Keys) Declare(IReadOnlyDictionary<string, string> map)
    {
        ArgumentNullException.ThrowIfNull(map);
        string[] buttons = [.. ButtonOrder.Where(map.ContainsKey)];
        string[] triggers = [.. Triggers.Where(map.ContainsKey)];
        int[] keys = [.. buttons.Concat(triggers).Select(control => Array.IndexOf(KeyCodes, map[control]))];
        var description = new DeviceDescription
        {
            Bus = Bus.Unknown,
            Buttons = [.. buttons.Select(id => new ButtonInfo { Id = id })],
            Axes = [.. triggers.Select(id => new AxisInfo { Id = id, Raw = "", Min = 0, Max = 1, Center = 0, Inverted = false })],
            Caps = Caps,
            Keyboard = true,
        };
        return (description, keys);
    }
}

/// <summary>One of the mapped keys pressed or released, at engine time <paramref name="T"/>:
/// <paramref name="Slot"/> is its place in the keys the capture was given, and
/// <paramref name="Generation"/> the capture it was read for.</summary>
public readonly record struct KeyChange(long T, int Slot, bool Pressed, int Generation);

/// <summary>
/// Reads keys system-wide, such as Raw Input on Windows. It reads only the keys it is given, drops
/// every other key as it arrives, and reports a key only by its place in them, never by its code.
/// The session calls it from its own thread; a capture reads on a thread of its own and wakes the
/// session loop when a key changes.
/// </summary>
public interface IKeyboardCapture : IDisposable
{
    /// <summary>Called once, before anything else, with the handle that wakes the session
    /// loop.</summary>
    void Start(EventWaitHandle wake);

    /// <summary>
    /// Reads these keys, by index in <see cref="Keyboard.KeyCodes"/>, in place of any it read
    /// before; every change it reads from now on carries <paramref name="generation"/>. Returns
    /// false when it cannot capture keys here, and then reads none.
    /// </summary>
    bool Capture(int generation, ReadOnlySpan<int> keys);

    /// <summary>Stops reading keys, and lets go of whatever it held to read them.</summary>
    void Release();

    /// <summary>Takes the next key change read, in the order they were read.</summary>
    bool TryTake(out KeyChange change);
}
