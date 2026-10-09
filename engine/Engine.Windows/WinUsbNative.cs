using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace Engine.Windows;

/// <summary>
/// WinUSB and the SetupAPI calls that find a device node's interfaces, for a Switch 2 Pro
/// Controller's setup through its second interface (see <see cref="Switch2Usb"/>), with
/// LibraryImport, as the rest of the backends' interop, for NativeAOT.
/// </summary>
internal static partial class WinUsbNative
{
    /// <summary>Every device class, present devices alone.</summary>
    public const uint DigcfAllClasses = 0x04;

    /// <summary>A file opened for overlapped I/O, which WinUSB asks of the handle it is given;
    /// its own calls still wait where they are given no OVERLAPPED.</summary>
    public const uint FileFlagOverlapped = 0x40000000;

    /// <summary>USBD_PIPE_TYPE's bulk pipe, and the direction bit of an endpoint's
    /// address.</summary>
    public const int PipeTypeBulk = 2;
    public const byte EndpointIn = 0x80;

    /// <summary>PIPE_TRANSFER_TIMEOUT: how long a transfer on a pipe waits, in
    /// milliseconds.</summary>
    public const uint PipeTransferTimeout = 0x03;

    public const int ErrorFileNotFound = 2;
    public const int ErrorAccessDenied = 5;
    public const int ErrorSharingViolation = 32;
    public const int ErrorSemTimeout = 121;

    /// <summary>USB_INTERFACE_DESCRIPTOR, as WinUSB gives it.</summary>
    [StructLayout(LayoutKind.Sequential, Pack = 1)]
    public struct InterfaceDescriptor
    {
        public byte Length;
        public byte DescriptorType;
        public byte InterfaceNumber;
        public byte AlternateSetting;
        public byte NumEndpoints;
        public byte InterfaceClass;
        public byte InterfaceSubClass;
        public byte InterfaceProtocol;
        public byte Interface;
    }

    /// <summary>WINUSB_PIPE_INFORMATION.</summary>
    [StructLayout(LayoutKind.Sequential)]
    public struct PipeInformation
    {
        public int PipeType;
        public byte PipeId;
        public ushort MaximumPacketSize;
        public byte Interval;
    }

    /// <summary>The device nodes of every class an enumerator such as USB lists.</summary>
    [LibraryImport("setupapi.dll", EntryPoint = "SetupDiGetClassDevsW", SetLastError = true, StringMarshalling = StringMarshalling.Utf16)]
    public static partial nint SetupDiGetClassDevsOf(nint classGuid, string enumerator, nint parent, uint flags);

    [LibraryImport("setupapi.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static partial bool SetupDiEnumDeviceInfo(nint set, uint index, ref HidNative.DeviceInfoData data);

    [LibraryImport("setupapi.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static unsafe partial bool SetupDiGetDeviceInstanceIdW(nint set, ref HidNative.DeviceInfoData data, char* id, uint size, out uint required);

    /// <summary>A device node's hardware key, its Device Parameters, read alone: DICS_FLAG_GLOBAL,
    /// DIREG_DEV and KEY_READ.</summary>
    public const uint DicsFlagGlobal = 0x01;
    public const uint DiregDev = 0x01;
    public const uint KeyRead = 0x20019;

    [LibraryImport("setupapi.dll", SetLastError = true)]
    public static partial nint SetupDiOpenDevRegKey(nint set, ref HidNative.DeviceInfoData data, uint scope, uint profile, uint keyType, uint access);

    [LibraryImport("winusb.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static partial bool WinUsb_Initialize(SafeFileHandle device, out nint handle);

    [LibraryImport("winusb.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static partial bool WinUsb_Free(nint handle);

    [LibraryImport("winusb.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static partial bool WinUsb_QueryInterfaceSettings(nint handle, byte alternate, out InterfaceDescriptor descriptor);

    [LibraryImport("winusb.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static partial bool WinUsb_QueryPipe(nint handle, byte alternate, byte index, out PipeInformation pipe);

    [LibraryImport("winusb.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static unsafe partial bool WinUsb_SetPipePolicy(nint handle, byte pipe, uint policy, uint length, void* value);

    [LibraryImport("winusb.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static unsafe partial bool WinUsb_WritePipe(nint handle, byte pipe, byte* buffer, uint length, out uint written, nint overlapped);

    [LibraryImport("winusb.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static unsafe partial bool WinUsb_ReadPipe(nint handle, byte pipe, byte* buffer, uint length, out uint read, nint overlapped);
}
