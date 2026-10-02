using Engine.Core;
using Engine.Windows;

// The engine's front end: the whole engine over stdin and stdout. It runs until stdin closes,
// which is how the host tells it to stop, so it never outlives the app.

// stdout carries the protocol and nothing else, so anything written through Console.Out, by this
// code or a library, goes to stderr, which the host only logs.
Console.SetOut(Console.Error);

using Stream stdin = Console.OpenStandardInput();
using Stream stdout = Console.OpenStandardOutput();
var clock = new StopwatchClock();

// On Windows, XInput for Xbox and XInput-mode pads, paced at a millisecond, and HID for the pads
// the engine decodes, read as they report; each writes to the pads it reads. Elsewhere the engine
// still speaks the protocol, with no devices, so the host and the page can be tested on any OS.
CompositeBackend? backend = OperatingSystem.IsWindows()
    ? new CompositeBackend(new XInputBackend(clock), new HidBackend(clock))
    : null;

// The keyboard, read through Raw Input only while the page has keyboard capture on. Elsewhere
// the engine has no capture, and refuses to turn it on.
IKeyboardCapture? keyboard = OperatingSystem.IsWindows() ? new RawInputCapture(clock) : null;

EngineRunner.Run(stdin, stdout, backend, clock, keyboard, outputs: backend);
return 0;
