using System.Runtime.InteropServices;
using System.Runtime.InteropServices.Marshalling;

namespace Engine.Windows;

/// <summary>
/// Windows' core audio interop for <see cref="PadAudio"/>: the endpoint enumerator, an endpoint,
/// its property store, and the audio client that plays to it in shared mode, each declared in its
/// vtable's order as mmdeviceapi.h, propsys.h and audioclient.h have them. NativeAOT has no
/// built-in COM, so they are source-generated COM interfaces, made through
/// <see cref="StrategyBasedComWrappers"/>; every method keeps its HRESULT, which the caller reads.
/// </summary>
internal static partial class AudioNative
{
    /// <summary>EDataFlow's eRender, DEVICE_STATE_ACTIVE, and STGM_READ.</summary>
    public const int Render = 0;
    public const uint DeviceStateActive = 1;
    public const uint StorageRead = 0;

    /// <summary>CLSCTX_ALL, and COINIT_MULTITHREADED.</summary>
    public const uint ClassContextAll = 0x17;
    public const uint MultiThreaded = 0;

    /// <summary>AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_EVENTCALLBACK and
    /// AUDCLNT_BUFFERFLAGS_SILENT.</summary>
    public const int SharedMode = 0;
    public const uint EventCallback = 0x00040000;
    public const uint BufferSilent = 0x2;

    /// <summary>The PROPVARIANT type of a GUID.</summary>
    public const ushort VariantClsid = 72;

    /// <summary>WAVE_FORMAT_PCM, WAVE_FORMAT_IEEE_FLOAT and WAVE_FORMAT_EXTENSIBLE.</summary>
    public const ushort FormatPcm = 1;
    public const ushort FormatFloat = 3;
    public const ushort FormatExtensible = 0xfffe;

    public static readonly Guid EnumeratorClass = new("BCDE0395-E52F-467C-8E3D-C4579291692E");
    public static readonly Guid AudioClientId = new("1CB9AD4C-DBFA-4C32-B178-C2F568A703B2");
    public static readonly Guid RenderClientId = new("F294ACFC-3146-4483-A7BF-ADDCA7C260E2");

    /// <summary>KSDATAFORMAT_SUBTYPE_PCM and KSDATAFORMAT_SUBTYPE_IEEE_FLOAT.</summary>
    public static readonly Guid SubtypePcm = new("00000001-0000-0010-8000-00AA00389B71");
    public static readonly Guid SubtypeFloat = new("00000003-0000-0010-8000-00AA00389B71");

    /// <summary>PKEY_Device_ContainerId, which every endpoint's property store holds: the
    /// container of the device that implements it, which every device node of one physical
    /// device shares.</summary>
    public static readonly PropertyKey ContainerId = new(new Guid("8C7ED206-3F8A-4827-B3AB-AE9E1FAEFC6C"), 2);

    /// <summary>The wrappers every COM object of the engine's is made through.</summary>
    public static readonly StrategyBasedComWrappers Wrappers = new();

    /// <summary>EDataFlow and a PROPERTYKEY: a format id and a property id.</summary>
    [StructLayout(LayoutKind.Sequential)]
    public readonly struct PropertyKey(Guid format, uint id)
    {
        public readonly Guid Format = format;
        public readonly uint Id = id;
    }

    /// <summary>A PROPVARIANT, 24 bytes on 64-bit Windows: its type, three reserved words, then
    /// the value, of which only a pointer's worth is read here.</summary>
    [StructLayout(LayoutKind.Sequential)]
    public struct PropVariant
    {
        public ushort Type;
        public ushort Reserved1;
        public ushort Reserved2;
        public ushort Reserved3;
        public nint Value;
        public nint More;
    }

    [GeneratedComInterface]
    [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6")]
    public partial interface IMMDeviceEnumerator
    {
        [PreserveSig]
        int EnumAudioEndpoints(int dataFlow, uint stateMask, out IMMDeviceCollection? devices);

        [PreserveSig]
        int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice? endpoint);

        [PreserveSig]
        int GetDevice(nint id, out IMMDevice? device);

        [PreserveSig]
        int RegisterEndpointNotificationCallback(nint client);

        [PreserveSig]
        int UnregisterEndpointNotificationCallback(nint client);
    }

    [GeneratedComInterface]
    [Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E")]
    public partial interface IMMDeviceCollection
    {
        [PreserveSig]
        int GetCount(out uint count);

        [PreserveSig]
        int Item(uint index, out IMMDevice? device);
    }

    [GeneratedComInterface]
    [Guid("D666063F-1587-4E43-81F1-B948E807363F")]
    public partial interface IMMDevice
    {
        [PreserveSig]
        int Activate(in Guid iid, uint context, nint activationParams, out nint instance);

        [PreserveSig]
        int OpenPropertyStore(uint access, out IPropertyStore? properties);

        [PreserveSig]
        int GetId(out nint id);

        [PreserveSig]
        int GetState(out uint state);
    }

    [GeneratedComInterface]
    [Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99")]
    public partial interface IPropertyStore
    {
        [PreserveSig]
        int GetCount(out uint count);

        [PreserveSig]
        int GetAt(uint index, out PropertyKey key);

        [PreserveSig]
        int GetValue(in PropertyKey key, out PropVariant value);

        [PreserveSig]
        int SetValue(in PropertyKey key, in PropVariant value);

        [PreserveSig]
        int Commit();
    }

    [GeneratedComInterface]
    [Guid("1CB9AD4C-DBFA-4C32-B178-C2F568A703B2")]
    public partial interface IAudioClient
    {
        [PreserveSig]
        int Initialize(int shareMode, uint streamFlags, long bufferDuration, long periodicity, nint format, nint sessionGuid);

        [PreserveSig]
        int GetBufferSize(out uint frames);

        [PreserveSig]
        int GetStreamLatency(out long latency);

        [PreserveSig]
        int GetCurrentPadding(out uint frames);

        [PreserveSig]
        int IsFormatSupported(int shareMode, nint format, out nint closest);

        [PreserveSig]
        int GetMixFormat(out nint format);

        [PreserveSig]
        int GetDevicePeriod(out long defaultPeriod, out long minimumPeriod);

        [PreserveSig]
        int Start();

        [PreserveSig]
        int Stop();

        [PreserveSig]
        int Reset();

        [PreserveSig]
        int SetEventHandle(nint handle);

        [PreserveSig]
        int GetService(in Guid iid, out nint service);
    }

    [GeneratedComInterface]
    [Guid("F294ACFC-3146-4483-A7BF-ADDCA7C260E2")]
    public partial interface IAudioRenderClient
    {
        [PreserveSig]
        int GetBuffer(uint frames, out nint data);

        [PreserveSig]
        int ReleaseBuffer(uint frames, uint flags);
    }

    [LibraryImport("ole32.dll")]
    public static partial int CoInitializeEx(nint reserved, uint concurrency);

    [LibraryImport("ole32.dll")]
    public static partial void CoUninitialize();

    [LibraryImport("ole32.dll")]
    public static partial int CoCreateInstance(in Guid classId, nint outer, uint context, in Guid interfaceId, out nint instance);

    [LibraryImport("ole32.dll")]
    public static partial int PropVariantClear(ref PropVariant value);

    /// <summary>The object behind a COM pointer the engine was handed, as <typeparamref name="T"/>,
    /// releasing the pointer's own reference, which the wrapper holds one of its own for; null for
    /// none.</summary>
    public static T? Wrap<T>(nint instance)
        where T : class
    {
        if (instance == 0)
        {
            return null;
        }

        try
        {
            return (T)Wrappers.GetOrCreateObjectForComInstance(instance, CreateObjectFlags.UniqueInstance);
        }
        finally
        {
            Marshal.Release(instance);
        }
    }

    /// <summary>Lets go of a COM object now, rather than when the collector finds it, as an audio
    /// client must, to free its endpoint.</summary>
    public static void Release(object? instance)
    {
        if (instance is ComObject com)
        {
            com.FinalRelease();
        }
    }
}
