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

// XInput is the only backend so far. Elsewhere the engine still speaks the protocol, with no
// devices, so the host and the page can be tested on any OS.
IInputBackend? backend = OperatingSystem.IsWindows() ? new XInputBackend(clock) : null;

EngineRunner.Run(stdin, stdout, backend, clock);
return 0;
