using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace Engine.Windows;

/// <summary>
/// XInput and timer interop, ported from sf6-input-check's agent/Native.cs, with LibraryImport in
/// place of DllImport so the marshalling is generated at compile time for NativeAOT. The
/// waitable timer is new here: see PollTimer.
/// </summary>
internal static partial class XInputNative
{
    public const uint ErrorSuccess = 0;

    [StructLayout(LayoutKind.Sequential)]
    public struct Gamepad
    {
        public ushort Buttons;
        public byte LeftTrigger;
        public byte RightTrigger;
        public short ThumbLx;
        public short ThumbLy;
        public short ThumbRx;
        public short ThumbRy;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct State
    {
        public uint PacketNumber;
        public Gamepad Gamepad;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct Vibration
    {
        public ushort LeftMotorSpeed;
        public ushort RightMotorSpeed;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct Capabilities
    {
        public byte Type;
        public byte SubType;
        public ushort Flags;
        public Gamepad Gamepad;
        public Vibration Vibration;
    }

    /// <summary>
    /// What undocumented ordinal 108 of xinput1_4.dll fills in: the only way to learn a slot's USB
    /// vendor and product id, since XInput itself exposes nothing but a subtype. Being
    /// undocumented, it may disappear without notice, so its absence is ordinary.
    /// </summary>
    [StructLayout(LayoutKind.Sequential)]
    public struct CapabilitiesEx
    {
        public Capabilities Capabilities;
        public ushort VendorId;
        public ushort ProductId;
        public ushort ProductVersion;
        public ushort Unknown1;
        public uint Unknown2;
    }

    public static partial class X14
    {
        public const string Dll = "xinput1_4.dll";

        [LibraryImport(Dll, EntryPoint = "XInputGetState")]
        public static partial uint GetState(uint index, ref State state);

        [LibraryImport(Dll, EntryPoint = "XInputSetState")]
        public static partial uint SetState(uint index, in Vibration vibration);
    }

    public static partial class X910
    {
        public const string Dll = "xinput9_1_0.dll";

        [LibraryImport(Dll, EntryPoint = "XInputGetState")]
        public static partial uint GetState(uint index, ref State state);

        [LibraryImport(Dll, EntryPoint = "XInputSetState")]
        public static partial uint SetState(uint index, in Vibration vibration);
    }

    /// <summary>Ordinal 108: see <see cref="CapabilitiesEx"/>. Null when the export is not
    /// there.</summary>
    public static unsafe delegate* unmanaged<uint, uint, uint, CapabilitiesEx*, uint> FindCapabilitiesEx() =>
        (delegate* unmanaged<uint, uint, uint, CapabilitiesEx*, uint>)FindOrdinal(108);

    /// <summary>
    /// Ordinal 100, XInputGetStateEx: XInputGetState's signature and state, except that it keeps
    /// the guide button, as bit 0x0400, where XInputGetState masks it out. It is undocumented, so
    /// like ordinal 108 it may disappear, but it is how Chromium's Gamepad API and SDL both read
    /// the guide button. Null when the export is not there.
    /// </summary>
    public static unsafe delegate* unmanaged<uint, State*, uint> FindGetStateEx() =>
        (delegate* unmanaged<uint, State*, uint>)FindOrdinal(100);

    /// <summary>
    /// An export of xinput1_4.dll, looked up by hand rather than through an import's <c>#108</c>
    /// entry point: that spelling is a runtime convention, and a missing export is easier to
    /// handle as a null pointer than as an exception on the poll thread. Zero when the export is
    /// not there.
    /// </summary>
    private static nint FindOrdinal(nint ordinal) =>
        NativeLibrary.TryLoad(X14.Dll, typeof(XInputNative).Assembly, DllImportSearchPath.System32, out nint module)
            ? GetProcAddress(module, ordinal)
            : 0;

    /// <summary>Takes an ordinal in place of a name, as MAKEINTRESOURCE does.</summary>
    [LibraryImport("kernel32.dll")]
    private static partial nint GetProcAddress(nint module, nint ordinal);

    /// <summary>
    /// Raising the system timer resolution makes a 1 ms wait last about 1.5 ms instead of up to
    /// 15.6. Only the fallback wait needs it: the high-resolution timer keeps its own time.
    /// </summary>
    [LibraryImport("winmm.dll", EntryPoint = "timeBeginPeriod")]
    public static partial uint TimeBeginPeriod(uint milliseconds);

    [LibraryImport("winmm.dll", EntryPoint = "timeEndPeriod")]
    public static partial uint TimeEndPeriod(uint milliseconds);

    public const uint CreateWaitableTimerHighResolution = 0x2;
    public const uint TimerAllAccess = 0x1F0003;

    /// <summary>A waitable timer; with <see cref="CreateWaitableTimerHighResolution"/>, one that
    /// fires within a fraction of a millisecond whatever the system timer resolution. The handle
    /// is invalid when the timer could not be made.</summary>
    [LibraryImport("kernel32.dll", EntryPoint = "CreateWaitableTimerExW")]
    public static partial SafeWaitHandle CreateWaitableTimerEx(nint attributes, nint name, uint flags, uint access);

    /// <summary>Arms the timer once. A negative due time is relative, in 100 ns units.</summary>
    [LibraryImport("kernel32.dll", EntryPoint = "SetWaitableTimerEx")]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static partial bool SetWaitableTimerEx(
        SafeWaitHandle timer,
        in long dueTime,
        int period,
        nint completion,
        nint argument,
        nint wakeContext,
        uint tolerableDelay);
}
