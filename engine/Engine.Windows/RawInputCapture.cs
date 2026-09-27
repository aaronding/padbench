using System.Collections.Concurrent;
using System.Runtime.InteropServices;
using Engine.Core;
using static Engine.Windows.RawInputNative;

namespace Engine.Windows;

/// <summary>
/// Reads the mapped keys system-wide through Raw Input, which needs no permission, even while a
/// game has focus. It captures only while the session asks: a thread of its own makes a
/// message-only window and registers it for keyboards with RIDEV_INPUTSINK, and releasing
/// unregisters it and ends the thread, so no key reaches the engine while capture is off.
///
/// Every WM_INPUT is looked up at once in a table from scan code to the key's place in the map
/// (<see cref="ScanCodes.Slots"/>), and a key that is not in the map is dropped there and then,
/// before it is timed, queued or seen by anything else. What is queued is the key's place in the
/// map and whether it went down or up, never its scan code, virtual key or character. Nothing
/// here writes to a log or to stderr. It does not ask for RIDEV_NOLEGACY or RIDEV_NOHOTKEYS, so
/// every key still reaches whatever has focus, as it would without padbench.
/// </summary>
public sealed class RawInputCapture(IEngineClock clock) : IKeyboardCapture
{
    private const string ClassName = "padbench.RawInputCapture";

    /// <summary>The capture the window procedure delivers to: one at a time in a process.</summary>
    private static RawInputCapture? s_current;

    private static ushort s_class;

    private readonly ConcurrentQueue<KeyChange> _changes = new();

    /// <summary>The map being read, which the window's thread reads once per key and the session
    /// swaps whole, so a key is always read against one map.</summary>
    private volatile Map? _map;

    private EventWaitHandle? _wake;
    private Thread? _thread;
    private nint _window;

    public void Start(EventWaitHandle wake) => _wake = wake;

    public bool Capture(int generation, ReadOnlySpan<int> keys)
    {
        _map = new Map(generation, ScanCodes.Slots(keys));
        if (_thread is not null)
        {
            return true;
        }

        var started = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        _thread = new Thread(() => Run(started)) { IsBackground = true, Name = "padengine keyboard" };
        _thread.Start();
        if (started.Task.GetAwaiter().GetResult())
        {
            return true;
        }

        _thread.Join();
        _thread = null;
        _map = null;
        return false;
    }

    public void Release()
    {
        _map = null;
        if (_thread is { } thread)
        {
            _ = PostMessage(_window, WmClose, 0, 0);
            thread.Join();
            _thread = null;
        }

        _changes.Clear();
    }

    public bool TryTake(out KeyChange change) => _changes.TryDequeue(out change);

    public void Dispose() => Release();

    /// <summary>The window's thread: registers for keyboards, then pumps messages until the window
    /// is closed, and unregisters as it goes.</summary>
    private unsafe void Run(TaskCompletionSource<bool> started)
    {
        nint instance = GetModuleHandle(0);
        if (s_class == 0)
        {
            fixed (char* name = ClassName)
            {
                var windowClass = new WndClassEx
                {
                    Size = (uint)sizeof(WndClassEx),
                    WndProc = (nint)(delegate* unmanaged<nint, uint, nint, nint, nint>)&WindowProc,
                    Instance = instance,
                    ClassName = (nint)name,
                };
                s_class = RegisterClassEx(windowClass);
            }
        }

        nint window = s_class == 0 ? 0 : CreateWindowEx(0, ClassName, null, 0, 0, 0, 0, 0, HwndMessage, 0, instance, 0);
        var device = new RawInputDevice
        {
            UsagePage = UsagePageGeneric,
            Usage = UsageKeyboard,
            Flags = RidevInputSink,
            Target = window,
        };
        if (window == 0 || !RegisterRawInputDevices(device, 1, (uint)sizeof(RawInputDevice)))
        {
            if (window != 0)
            {
                _ = DestroyWindow(window);
            }

            started.SetResult(false);
            return;
        }

        _window = window;
        s_current = this;
        started.SetResult(true);
        while (GetMessage(out Msg message, 0, 0, 0) > 0)
        {
            _ = DispatchMessage(message);
        }

        s_current = null;
    }

    /// <summary>One key from Raw Input: dropped unless it is in the map, otherwise queued as its
    /// place in the map.</summary>
    private void Take(in RawKeyboard key)
    {
        Map? map = _map;
        if (map is null
            || ScanCodes.Index(key.MakeCode, (key.Flags & RiKeyE0) != 0, (key.Flags & RiKeyE1) != 0) is not int code
            || map.Slots[code] is not (>= 0 and var slot))
        {
            return;
        }

        _changes.Enqueue(new KeyChange(clock.Now, slot, (key.Flags & RiKeyBreak) == 0, map.Generation));
        _wake?.Set();
    }

    [UnmanagedCallersOnly]
    private static unsafe nint WindowProc(nint window, uint message, nint wParam, nint lParam)
    {
        try
        {
            switch (message)
            {
                case WmInput:
                    uint size = (uint)sizeof(RawInputNative.RawInputKeyboard);
                    // Too small for anything but a keyboard's input, which is all this window is
                    // registered for; anything larger is refused unread.
                    if (GetRawInputData(lParam, RidInput, out RawInputNative.RawInputKeyboard input, ref size, (uint)sizeof(RawInputHeader)) != uint.MaxValue
                        && input.Header.Type == RimTypeKeyboard)
                    {
                        s_current?.Take(input.Keyboard);
                    }

                    // Raw Input asks for DefWindowProc, which cleans up after the input.
                    break;
                case WmClose:
                    _ = DestroyWindow(window);
                    return 0;
                case WmDestroy:
                    var device = new RawInputDevice
                    {
                        UsagePage = UsagePageGeneric,
                        Usage = UsageKeyboard,
                        Flags = RidevRemove,
                        Target = 0,
                    };
                    _ = RegisterRawInputDevices(device, 1, (uint)sizeof(RawInputDevice));
                    PostQuitMessage(0);
                    return 0;
            }
        }
        catch (Exception)
        {
            // Nothing may escape into Windows' own code, which called this. A key lost here is
            // lost, and what it was is not written anywhere.
        }

        return DefWindowProc(window, message, wParam, lParam);
    }

    /// <summary>A map as the window's thread reads it: which capture it is, and each scan code's
    /// place in it, or −1.</summary>
    private sealed class Map(int generation, int[] slots)
    {
        public int Generation { get; } = generation;

        public int[] Slots { get; } = slots;
    }
}
