using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace Engine.Windows;

/// <summary>
/// HID, SetupAPI and file interop for the HID reader, with LibraryImport rather than DllImport so
/// the marshalling is generated at compile time for NativeAOT, and without the struct marshalling
/// NativeAOT cannot generate: HIDP_CAPS has its reserved words as a fixed buffer, and the button
/// and value caps are read as raw bytes.
/// </summary>
internal static partial class HidNative
{
    public const int HidpInput = 0;
    public const int HidpOutput = 1;
    public const int HidpStatusSuccess = 0x00110000;

    /// <summary>The button page, whose usages a report's buttons have.</summary>
    public const ushort ButtonPage = 0x09;

    public const uint DigcfPresent = 0x02;
    public const uint DigcfDeviceInterface = 0x10;

    public const uint GenericRead = 0x80000000;
    public const uint GenericWrite = 0x40000000;
    public const uint FileShareRead = 1;
    public const uint FileShareWrite = 2;
    public const uint OpenExisting = 3;

    /// <summary>HIDP_BUTTON_CAPS and HIDP_VALUE_CAPS are both 72 bytes, with the report id in the
    /// byte at offset 2, after the usage page.</summary>
    public const int CapsEntrySize = 72;
    public const int CapsReportIdOffset = 2;

    [StructLayout(LayoutKind.Sequential)]
    public struct DeviceInterfaceData
    {
        public uint Size;
        public Guid InterfaceClassGuid;
        public uint Flags;
        public nint Reserved;
    }

    /// <summary>SP_DEVINFO_DATA: the device node an interface belongs to.</summary>
    [StructLayout(LayoutKind.Sequential)]
    public struct DeviceInfoData
    {
        public uint Size;
        public Guid ClassGuid;
        public uint DevInst;
        public nint Reserved;
    }

    /// <summary>DEVPROPKEY: a property's format id and property id.</summary>
    [StructLayout(LayoutKind.Sequential)]
    public readonly struct DevicePropertyKey(Guid format, uint id)
    {
        public readonly Guid Format = format;
        public readonly uint Id = id;
    }

    /// <summary>DEVPKEY_Device_ContainerId, which every device node of one physical device shares,
    /// its audio endpoints' too, and DEVPROP_TYPE_GUID, its type.</summary>
    public static readonly DevicePropertyKey ContainerId = new(new Guid("8C7ED206-3F8A-4827-B3AB-AE9E1FAEFC6C"), 2);
    public const uint DevicePropertyGuid = 0x0d;

    [StructLayout(LayoutKind.Sequential)]
    public struct Attributes
    {
        public int Size;
        public ushort VendorId;
        public ushort ProductId;
        public ushort VersionNumber;
    }

    [StructLayout(LayoutKind.Sequential)]
    public unsafe struct Caps
    {
        public ushort Usage;
        public ushort UsagePage;
        public ushort InputReportByteLength;
        public ushort OutputReportByteLength;
        public ushort FeatureReportByteLength;
        public fixed ushort Reserved[17];
        public ushort NumberLinkCollectionNodes;
        public ushort NumberInputButtonCaps;
        public ushort NumberInputValueCaps;
        public ushort NumberInputDataIndices;
        public ushort NumberOutputButtonCaps;
        public ushort NumberOutputValueCaps;
        public ushort NumberOutputDataIndices;
        public ushort NumberFeatureButtonCaps;
        public ushort NumberFeatureValueCaps;
        public ushort NumberFeatureDataIndices;
    }

    [LibraryImport("hid.dll")]
    public static partial void HidD_GetHidGuid(out Guid guid);

    // The HidD_ functions return BOOLEAN, one byte, not BOOL.
    [LibraryImport("hid.dll")]
    public static partial byte HidD_GetAttributes(SafeFileHandle device, ref Attributes attributes);

    [LibraryImport("hid.dll")]
    public static partial byte HidD_GetPreparsedData(SafeFileHandle device, out nint preparsed);

    [LibraryImport("hid.dll")]
    public static partial byte HidD_FreePreparsedData(nint preparsed);

    [LibraryImport("hid.dll")]
    public static unsafe partial byte HidD_GetProductString(SafeFileHandle device, void* buffer, uint length);

    /// <summary>Reads the feature report whose id is in the buffer's first byte into the
    /// buffer, which Windows wants the device's whole feature report length.</summary>
    [LibraryImport("hid.dll")]
    public static unsafe partial byte HidD_GetFeature(SafeFileHandle device, void* buffer, uint length);

    /// <summary>Writes the feature report whose id is in the buffer's first byte, which Windows
    /// wants the device's whole feature report length.</summary>
    [LibraryImport("hid.dll")]
    public static unsafe partial byte HidD_SetFeature(SafeFileHandle device, void* buffer, uint length);

    [LibraryImport("hid.dll")]
    public static partial int HidP_GetCaps(nint preparsed, out Caps caps);

    [LibraryImport("hid.dll")]
    public static unsafe partial int HidP_GetButtonCaps(int reportType, void* caps, ref ushort length, nint preparsed);

    [LibraryImport("hid.dll")]
    public static unsafe partial int HidP_GetValueCaps(int reportType, void* caps, ref ushort length, nint preparsed);

    /// <summary>The button caps or the value caps of a report type, each entry its
    /// <see cref="CapsEntrySize"/> bytes, as many as Windows gives; empty where it gives
    /// none.</summary>
    public static unsafe byte[] CapsEntries(int reportType, ushort count, nint preparsed, bool buttons)
    {
        if (count == 0)
        {
            return [];
        }

        byte[] entries = new byte[count * CapsEntrySize];
        ushort length = count;
        fixed (byte* pointer = entries)
        {
            int status = buttons
                ? HidP_GetButtonCaps(reportType, pointer, ref length, preparsed)
                : HidP_GetValueCaps(reportType, pointer, ref length, preparsed);
            if (status != HidpStatusSuccess)
            {
                return [];
            }
        }

        return entries[..(Math.Min(length, count) * CapsEntrySize)];
    }

    /// <summary>Sets buttons in a report, by their usages: as many as <paramref name="length"/>
    /// says on the way in, and on the way out how many it set. A link collection of 0 is any
    /// collection's.</summary>
    [LibraryImport("hid.dll")]
    public static unsafe partial int HidP_SetUsages(
        int reportType,
        ushort usagePage,
        ushort linkCollection,
        ushort* usages,
        ref uint length,
        nint preparsed,
        byte* report,
        uint reportLength);

    /// <summary>Sets a value in a report, its first field where it has several.</summary>
    [LibraryImport("hid.dll")]
    public static unsafe partial int HidP_SetUsageValue(
        int reportType,
        ushort usagePage,
        ushort linkCollection,
        ushort usage,
        uint value,
        nint preparsed,
        byte* report,
        uint reportLength);

    /// <summary>Sets every field of a value that has several, from their bits packed in
    /// <paramref name="values"/>.</summary>
    [LibraryImport("hid.dll")]
    public static unsafe partial int HidP_SetUsageValueArray(
        int reportType,
        ushort usagePage,
        ushort linkCollection,
        ushort usage,
        byte* values,
        ushort valuesLength,
        nint preparsed,
        byte* report,
        uint reportLength);

    /// <summary>The most usages of a page a report can hold at once, such as its buttons.</summary>
    [LibraryImport("hid.dll")]
    public static partial uint HidP_MaxUsageListLength(int reportType, ushort usagePage, nint preparsed);

    /// <summary>The usages of a page held in a report, such as its buttons that are down: as many
    /// as <paramref name="length"/> says on the way in, and how many on the way out. A link
    /// collection of 0 is every collection's.</summary>
    [LibraryImport("hid.dll")]
    public static unsafe partial int HidP_GetUsages(
        int reportType,
        ushort usagePage,
        ushort linkCollection,
        ushort* usages,
        ref uint length,
        nint preparsed,
        byte* report,
        uint reportLength);

    [LibraryImport("setupapi.dll", SetLastError = true)]
    public static partial nint SetupDiGetClassDevsW(in Guid classGuid, nint enumerator, nint parent, uint flags);

    [LibraryImport("setupapi.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static partial bool SetupDiEnumDeviceInterfaces(
        nint set,
        nint deviceInfo,
        in Guid classGuid,
        uint index,
        ref DeviceInterfaceData data);

    [LibraryImport("setupapi.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static unsafe partial bool SetupDiGetDeviceInterfaceDetailW(
        nint set,
        ref DeviceInterfaceData data,
        void* detail,
        uint detailSize,
        out uint required,
        nint deviceInfo);

    [LibraryImport("setupapi.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static unsafe partial bool SetupDiGetDevicePropertyW(
        nint set,
        ref DeviceInfoData deviceInfo,
        in DevicePropertyKey key,
        out uint type,
        void* buffer,
        uint bufferSize,
        out uint required,
        uint flags);

    [LibraryImport("setupapi.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static partial bool SetupDiDestroyDeviceInfoList(nint set);

    [LibraryImport("kernel32.dll", EntryPoint = "CreateFileW", SetLastError = true, StringMarshalling = StringMarshalling.Utf16)]
    public static partial SafeFileHandle CreateFile(
        string name,
        uint access,
        uint share,
        nint security,
        uint disposition,
        uint flags,
        nint template);

    [LibraryImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static unsafe partial bool ReadFile(SafeFileHandle file, byte* buffer, int toRead, out int read, nint overlapped);

    [LibraryImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static unsafe partial bool WriteFile(SafeFileHandle file, byte* buffer, int toWrite, out int written, nint overlapped);
}
