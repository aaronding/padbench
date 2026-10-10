using System.Runtime.InteropServices;
using Engine.Core;
using Engine.Core.Hid;
using Microsoft.Win32;
using Microsoft.Win32.SafeHandles;

namespace Engine.Windows;

/// <summary>
/// Sets a Switch 2 Pro Controller up through WinUSB, so its reports reach the HID reader (see
/// docs/plan.md, The Switch 2 Pro Controller): the requests <see cref="Switch2Setup"/> takes the
/// pad through, written to its second interface's bulk OUT endpoint, and their replies read from
/// its bulk IN one, as SDL writes and reads them with libusb and the website with WebUSB.
///
/// Its second interface is found as Chrome finds an interface of a composite device: its device
/// node, USB\VID_057E&amp;PID_2069&amp;MI_01, in the container the pad's HID interface is in; the
/// interface GUIDs Windows keeps in that node's Device Parameters key once WinUSB is bound to it;
/// and the device path SetupAPI gives the node under one of them. None where no WinUSB is bound.
///
/// A thread of its own drives the setup, so the session never waits on a transfer: each request is
/// written, and its reply read, a packet at a time, each read giving up after
/// <see cref="ReplyPollMs"/> so the setup can move on when its reply is late. Once every request is
/// answered or given up on, the interface is let go, so Steam or a browser can reach it, and the
/// setup waits for the pad's first report, which the reader says it heard. What its reads of the
/// pad's memory give of the sticks' calibration is kept as soon as the reads are over, before the
/// command that starts the reports, so the pad is declared with it from its first report. A pad set
/// up already, by another program, is written the reads alone, which find its sticks' calibration
/// all the same, its report heard before them; and a pad's player lights are set the same way, by
/// their command alone (<see cref="SetLights"/>).
/// </summary>
internal sealed class Switch2Usb : IDisposable
{
    /// <summary>How long a read of a reply waits before the setup is asked again, in
    /// milliseconds, and how long a write may take.</summary>
    private const uint ReplyPollMs = 10;
    private const uint WriteMs = 1000;

    /// <summary>The start of the instance id of its second interface's device node.</summary>
    private const string SecondInterface = @"USB\VID_057E&PID_2069&MI_01\";

    private readonly Switch2Setup _setup;
    private readonly string _path;
    private readonly IEngineClock _clock;
    private long _heard = -1;
    private volatile bool _stopping;
    private volatile bool _memoryRead;
    private volatile IReadOnlyList<AxisRange>? _sticks;
    private volatile Switch2SetupOutcome? _outcome;
    private volatile string? _failure;
    private volatile int _error;

    /// <summary>Writes <paramref name="requests"/>, SDL's where null, to the pad whose second
    /// interface is at <paramref name="path"/>; to one that reports already, set up before, its
    /// report heard as it starts.</summary>
    private Switch2Usb(string path, IEngineClock clock, IReadOnlyList<Switch2Setup.Request>? requests, bool reporting)
    {
        _path = path;
        _clock = clock;
        _setup = new Switch2Setup(requests);
        if (reporting)
        {
            _heard = clock.Now;
        }
    }

    /// <summary>Whether it writes the reads alone, to a pad set up already.</summary>
    public bool ReadsAlone { get; private init; }

    /// <summary>What its reads of the pad's memory give of each stick axis's range, once the reads
    /// are over; null before, or where neither stick has a calibration.</summary>
    public IReadOnlyList<AxisRange>? Sticks => _memoryRead ? _sticks : null;

    /// <summary>How it went, once it is over without failing.</summary>
    public Switch2SetupOutcome? Outcome => _outcome;

    /// <summary>The call that failed, where one did, and the error Windows gave; or
    /// <c>endpoints</c>, where the interface has no bulk endpoints.</summary>
    public string? Failure => _failure;

    public int Error => _error;

    /// <summary>Whether it is over: a report came, or none came for a second after its last
    /// request, or a call failed.</summary>
    public bool Over => _outcome is not null || _failure is not null;

    /// <summary>Sets up the pad whose second interface is at <paramref name="path"/>, on a thread
    /// of its own, or where it was set up already, <paramref name="readsAlone"/>, reads its memory
    /// alone.</summary>
    public static Switch2Usb Start(string path, IEngineClock clock, bool readsAlone = false) =>
        Begin(new Switch2Usb(path, clock, readsAlone ? Switch2Setup.Reads : null, readsAlone) { ReadsAlone = readsAlone });

    /// <summary>Sets the player lights of the pad whose second interface is at
    /// <paramref name="path"/>, set up already, on a thread of its own: those lit in
    /// <paramref name="lit"/>, a bit each from the left. It is over once the pad answered or the
    /// command was given up on, and its outcome says which.</summary>
    public static Switch2Usb SetLights(string path, IEngineClock clock, byte lit) =>
        Begin(new Switch2Usb(path, clock, [Switch2Setup.Lights(lit)], reporting: true));

    private static Switch2Usb Begin(Switch2Usb usb)
    {
        var thread = new Thread(usb.Run)
        {
            IsBackground = true,
            Name = "padengine switch 2 setup",
        };
        thread.Start();
        return usb;
    }

    /// <summary>
    /// The device path WinUSB gives the second interface of the Switch 2 Pro Controller in
    /// <paramref name="container"/>, or of the first one found where it is empty, as where Windows
    /// gives no container; null where none is present, or no WinUSB is bound to it.
    /// </summary>
    public static unsafe string? InterfacePath(Guid container)
    {
        nint set = WinUsbNative.SetupDiGetClassDevsOf(0, "USB", 0, WinUsbNative.DigcfAllClasses | HidNative.DigcfPresent);
        if (set == -1)
        {
            return null;
        }

        const int MaxId = 512;
        char* id = stackalloc char[MaxId];
        try
        {
            var node = new HidNative.DeviceInfoData { Size = (uint)sizeof(HidNative.DeviceInfoData) };
            for (uint index = 0; WinUsbNative.SetupDiEnumDeviceInfo(set, index, ref node); index++)
            {
                if (!WinUsbNative.SetupDiGetDeviceInstanceIdW(set, ref node, id, MaxId, out _))
                {
                    continue;
                }

                string instance = new(id);
                if (!instance.StartsWith(SecondInterface, StringComparison.OrdinalIgnoreCase)
                    || (container != Guid.Empty && HidBackend.ContainerOf(set, ref node) != container))
                {
                    continue;
                }

                foreach (Guid guid in InterfaceGuids(set, ref node))
                {
                    if (PathOf(guid, node.DevInst) is string path)
                    {
                        return path;
                    }
                }
            }
        }
        finally
        {
            HidNative.SetupDiDestroyDeviceInfoList(set);
        }

        return null;
    }

    /// <summary>Takes that the pad sent an input report at <paramref name="t"/>; the first says
    /// the setup took.</summary>
    public void Heard(long t) => Interlocked.CompareExchange(ref _heard, t, -1);

    /// <summary>Stops the setup where it is; its thread lets the interface go.</summary>
    public void Dispose() => _stopping = true;

    /// <summary>The interface GUIDs Windows keeps for a device node WinUSB is bound to, from its
    /// Device Parameters key, as libusb reads them: DeviceInterfaceGUIDs, as a device's Microsoft
    /// OS descriptors give them, or DeviceInterfaceGUID, as an INF can.</summary>
    private static List<Guid> InterfaceGuids(nint set, ref HidNative.DeviceInfoData node)
    {
        nint handle = WinUsbNative.SetupDiOpenDevRegKey(set, ref node, WinUsbNative.DicsFlagGlobal, 0, WinUsbNative.DiregDev, WinUsbNative.KeyRead);
        if (handle == -1)
        {
            return [];
        }

        using RegistryKey key = RegistryKey.FromHandle(new SafeRegistryHandle(handle, ownsHandle: true));
        object? value = key.GetValue("DeviceInterfaceGUIDs") ?? key.GetValue("DeviceInterfaceGUID");
        string[] texts = value switch
        {
            string[] many => many,
            string one => [one],
            _ => [],
        };
        var guids = new List<Guid>();
        foreach (string text in texts)
        {
            if (Guid.TryParse(text, out Guid guid))
            {
                guids.Add(guid);
            }
        }

        return guids;
    }

    /// <summary>The path of the interface of class <paramref name="guid"/> that the device node
    /// <paramref name="node"/> has, where it has one.</summary>
    private static unsafe string? PathOf(Guid guid, uint node)
    {
        nint set = HidNative.SetupDiGetClassDevsW(in guid, 0, 0, HidNative.DigcfPresent | HidNative.DigcfDeviceInterface);
        if (set == -1)
        {
            return null;
        }

        const int MaxDetail = 4096;
        byte* detail = stackalloc byte[MaxDetail];
        try
        {
            var data = new HidNative.DeviceInterfaceData { Size = (uint)Marshal.SizeOf<HidNative.DeviceInterfaceData>() };
            for (uint index = 0; HidNative.SetupDiEnumDeviceInterfaces(set, 0, in guid, index, ref data); index++)
            {
                _ = HidNative.SetupDiGetDeviceInterfaceDetailW(set, ref data, null, 0, out uint needed, 0);
                if (needed is < 8 or > MaxDetail)
                {
                    continue;
                }

                new Span<byte>(detail, (int)needed).Clear();

                // The fixed part of SP_DEVICE_INTERFACE_DETAIL_DATA_W, as HidBackend sizes it.
                *(uint*)detail = nint.Size == 8 ? 8u : 6u;
                var owner = new HidNative.DeviceInfoData { Size = (uint)sizeof(HidNative.DeviceInfoData) };
                if (HidNative.SetupDiGetDeviceInterfaceDetailW(set, ref data, detail, needed, out _, (nint)(&owner))
                    && owner.DevInst == node)
                {
                    return new string((char*)(detail + sizeof(uint)));
                }
            }
        }
        finally
        {
            HidNative.SetupDiDestroyDeviceInfoList(set);
        }

        return null;
    }

    /// <summary>The interface's bulk OUT and IN endpoints, as WinUSB names their pipes.</summary>
    private static bool Endpoints(nint usb, out byte output, out byte input)
    {
        output = 0;
        input = 0;
        if (!WinUsbNative.WinUsb_QueryInterfaceSettings(usb, 0, out WinUsbNative.InterfaceDescriptor descriptor))
        {
            return false;
        }

        for (byte i = 0; i < descriptor.NumEndpoints; i++)
        {
            if (!WinUsbNative.WinUsb_QueryPipe(usb, 0, i, out WinUsbNative.PipeInformation pipe) || pipe.PipeType != WinUsbNative.PipeTypeBulk)
            {
                continue;
            }

            if ((pipe.PipeId & WinUsbNative.EndpointIn) != 0)
            {
                input = input == 0 ? pipe.PipeId : input;
            }
            else
            {
                output = output == 0 ? pipe.PipeId : output;
            }
        }

        return output != 0 && input != 0;
    }

    private unsafe void Run()
    {
        SafeFileHandle file = HidNative.CreateFile(
            _path,
            HidNative.GenericRead | HidNative.GenericWrite,
            HidNative.FileShareRead | HidNative.FileShareWrite,
            0,
            HidNative.OpenExisting,
            WinUsbNative.FileFlagOverlapped,
            0);
        nint usb = 0;
        try
        {
            if (file.IsInvalid)
            {
                Fail("CreateFile");
                return;
            }

            if (!WinUsbNative.WinUsb_Initialize(file, out usb))
            {
                Fail("WinUsb_Initialize");
                return;
            }

            if (!Endpoints(usb, out byte output, out byte input))
            {
                _failure = "endpoints";
                return;
            }

            uint replyMs = ReplyPollMs;
            uint writeMs = WriteMs;
            _ = WinUsbNative.WinUsb_SetPipePolicy(usb, input, WinUsbNative.PipeTransferTimeout, sizeof(uint), &replyMs);
            _ = WinUsbNative.WinUsb_SetPipePolicy(usb, output, WinUsbNative.PipeTransferTimeout, sizeof(uint), &writeMs);
            byte[] buffer = new byte[Switch2Setup.Packet];
            fixed (byte* read = buffer)
            {
                while (!_stopping && !_setup.Over)
                {
                    long now = _clock.Now;
                    long heard = Interlocked.Read(ref _heard);
                    if (heard >= 0)
                    {
                        _setup.Heard(heard);
                    }

                    (byte[]? write, long? wake) = _setup.Advance(now);
                    if (!_memoryRead && _setup.MemoryRead)
                    {
                        _sticks = Switch2Setup.SticksFrom(_setup.Memory);
                        _memoryRead = true;
                    }

                    if (write is not null)
                    {
                        fixed (byte* bytes = write)
                        {
                            if (!WinUsbNative.WinUsb_WritePipe(usb, output, bytes, (uint)write.Length, out _, 0))
                            {
                                Fail("WinUsb_WritePipe");
                                return;
                            }
                        }

                        continue;
                    }

                    if (_setup.Written && usb != 0)
                    {
                        // Every request answered or given up on: the interface goes, so another
                        // program can reach it, while the setup waits for the pad's first report.
                        _ = WinUsbNative.WinUsb_Free(usb);
                        usb = 0;
                        file.Dispose();
                    }

                    if (wake is not long due)
                    {
                        break;
                    }

                    if (usb == 0)
                    {
                        Thread.Sleep((int)Math.Clamp((due - now + 999) / 1000, 1, ReplyPollMs));
                    }
                    else if (WinUsbNative.WinUsb_ReadPipe(usb, input, read, (uint)buffer.Length, out uint got, 0))
                    {
                        _setup.Take(buffer.AsSpan(0, (int)got));
                    }
                    else if (Marshal.GetLastPInvokeError() != WinUsbNative.ErrorSemTimeout)
                    {
                        Fail("WinUsb_ReadPipe");
                        return;
                    }
                }
            }

            if (!_stopping)
            {
                _outcome = _setup.Outcome;
            }
        }
        catch (DllNotFoundException)
        {
            _failure = "winusb.dll is missing";
        }
        finally
        {
            if (usb != 0)
            {
                _ = WinUsbNative.WinUsb_Free(usb);
            }

            file.Dispose();
        }
    }

    /// <summary>Keeps that a call failed, and the error Windows gave.</summary>
    private void Fail(string call)
    {
        _error = Marshal.GetLastPInvokeError();
        _failure = call;
    }
}
