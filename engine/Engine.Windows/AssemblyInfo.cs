using System.Runtime.InteropServices;
using System.Runtime.Versioning;

// Everything in this library calls Windows APIs, so the compiler warns any caller that might run
// on another OS.
[assembly: SupportedOSPlatform("windows")]

// Every DLL this library loads is part of Windows, so it is only ever loaded from System32, never
// from the app's folder or the current directory, where another file of the same name could sit.
[assembly: DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
