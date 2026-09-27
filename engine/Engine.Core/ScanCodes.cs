namespace Engine.Core;

/// <summary>
/// The keys of <see cref="Keyboard.KeyCodes"/> by the scan codes Windows' Raw Input gives them:
/// the key's make code in scan code set 1, and whether it came after an E0 prefix. These are the
/// codes the UI Events spec's <c>code</c> values are defined by, so a key reads the same here as
/// in a browser. Keys outside the list, such as Escape, have no entry, and are never read.
/// </summary>
public static class ScanCodes
{
    /// <summary>How many scan code indices there are (see <see cref="Index"/>): every make code,
    /// and each again after E0.</summary>
    public const int Count = 0x200;

    private const int E0 = 0x100;

    private static readonly (int Code, string Key)[] Table =
    [
        (0x02, "Digit1"), (0x03, "Digit2"), (0x04, "Digit3"), (0x05, "Digit4"), (0x06, "Digit5"),
        (0x07, "Digit6"), (0x08, "Digit7"), (0x09, "Digit8"), (0x0A, "Digit9"), (0x0B, "Digit0"),
        (0x0C, "Minus"), (0x0D, "Equal"), (0x0E, "Backspace"), (0x0F, "Tab"),
        (0x10, "KeyQ"), (0x11, "KeyW"), (0x12, "KeyE"), (0x13, "KeyR"), (0x14, "KeyT"),
        (0x15, "KeyY"), (0x16, "KeyU"), (0x17, "KeyI"), (0x18, "KeyO"), (0x19, "KeyP"),
        (0x1A, "BracketLeft"), (0x1B, "BracketRight"), (0x1C, "Enter"), (0x1D, "ControlLeft"),
        (0x1E, "KeyA"), (0x1F, "KeyS"), (0x20, "KeyD"), (0x21, "KeyF"), (0x22, "KeyG"),
        (0x23, "KeyH"), (0x24, "KeyJ"), (0x25, "KeyK"), (0x26, "KeyL"), (0x27, "Semicolon"),
        (0x28, "Quote"), (0x29, "Backquote"), (0x2A, "ShiftLeft"), (0x2B, "Backslash"),
        (0x2C, "KeyZ"), (0x2D, "KeyX"), (0x2E, "KeyC"), (0x2F, "KeyV"), (0x30, "KeyB"),
        (0x31, "KeyN"), (0x32, "KeyM"), (0x33, "Comma"), (0x34, "Period"), (0x35, "Slash"),
        (0x36, "ShiftRight"), (0x37, "NumpadMultiply"), (0x38, "AltLeft"), (0x39, "Space"),
        (0x3B, "F1"), (0x3C, "F2"), (0x3D, "F3"), (0x3E, "F4"), (0x3F, "F5"), (0x40, "F6"),
        (0x41, "F7"), (0x42, "F8"), (0x43, "F9"), (0x44, "F10"),
        (0x47, "Numpad7"), (0x48, "Numpad8"), (0x49, "Numpad9"), (0x4A, "NumpadSubtract"),
        (0x4B, "Numpad4"), (0x4C, "Numpad5"), (0x4D, "Numpad6"), (0x4E, "NumpadAdd"),
        (0x4F, "Numpad1"), (0x50, "Numpad2"), (0x51, "Numpad3"), (0x52, "Numpad0"),
        (0x53, "NumpadDecimal"), (0x56, "IntlBackslash"), (0x57, "F11"), (0x58, "F12"),
        (0x73, "IntlRo"), (0x7D, "IntlYen"),
        (E0 | 0x1C, "NumpadEnter"), (E0 | 0x1D, "ControlRight"), (E0 | 0x35, "NumpadDivide"),
        (E0 | 0x38, "AltRight"), (E0 | 0x47, "Home"), (E0 | 0x48, "ArrowUp"), (E0 | 0x49, "PageUp"),
        (E0 | 0x4B, "ArrowLeft"), (E0 | 0x4D, "ArrowRight"), (E0 | 0x4F, "End"),
        (E0 | 0x50, "ArrowDown"), (E0 | 0x51, "PageDown"), (E0 | 0x52, "Insert"),
        (E0 | 0x53, "Delete"),
    ];

    /// <summary>For each key in <see cref="Keyboard.KeyCodes"/>, by index, its scan code as
    /// <see cref="Index"/> gives it.</summary>
    private static readonly int[] CodeOfKey = Build();

    /// <summary>A scan code's index: its make code, plus 0x100 after E0. Null for what no key
    /// here sends: an E1 sequence (Pause), a make code of 0 or past 0x7F, or 0xFF, the keyboard's
    /// overrun.</summary>
    public static int? Index(ushort makeCode, bool e0, bool e1) =>
        e1 || makeCode == 0 || makeCode > 0x7F ? null : makeCode | (e0 ? E0 : 0);

    /// <summary>
    /// A table from scan code index to the place of its key in <paramref name="keys"/>, indices
    /// into <see cref="Keyboard.KeyCodes"/>; −1 for every scan code whose key is not among them,
    /// which is how a capture drops every key it was not given, the moment it arrives.
    /// </summary>
    public static int[] Slots(ReadOnlySpan<int> keys)
    {
        int[] slots = new int[Count];
        Array.Fill(slots, -1);
        for (int slot = 0; slot < keys.Length; slot++)
        {
            slots[CodeOfKey[keys[slot]]] = slot;
        }

        return slots;
    }

    private static int[] Build()
    {
        int[] codes = new int[Keyboard.KeyCodes.Length];
        Array.Fill(codes, -1);
        foreach ((int code, string key) in Table)
        {
            codes[Array.IndexOf(Keyboard.KeyCodes, key)] = code;
        }

        return codes;
    }
}
