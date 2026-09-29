using System.Collections.Concurrent;
using System.Diagnostics.CodeAnalysis;
using System.Runtime.InteropServices;
using Engine.Core;
using Engine.Core.Hid;
using Microsoft.Win32.SafeHandles;

namespace Engine.Windows;

/// <summary>
/// Reads the HID pads the engine decodes (Engine.Core.Hid.Decoders), such as a DualSense over USB
/// or Bluetooth, report by report. Finding and opening them follows sf6-input-check's
/// agent/HidSampler.cs: every HID interface SetupAPI lists, skipping XInput devices (their path
/// carries IG_), which the XInput backend already reads; opened for reading only and shared, so
/// the engine never takes a pad from a game or a browser.
///
/// Each pad gets a thread of its own that blocks in ReadFile, so the pad sets the pace and every
/// report is timestamped as it arrives, however busy the session is. The thread queues the report
/// and wakes the session loop, which hands it to the pad's <see cref="HidPad"/> on the session's
/// own thread; the decoding, and everything the session is told, is platform-free and tested with
/// real captures. A pad whose read fails is gone, and so is one that reports continuously but went
/// silent, as a Bluetooth DualSense turned off does while Windows keeps its device; its read goes
/// on, so it comes back when it reports again. The list is scanned again every two seconds for
/// pads plugged in or paired since.
///
/// A pad is rumbled through its reader, which stays the same while the pad is declared again
/// under new ids, and which opens a second handle to the pad, for writing, on its first rumble
/// (see <see cref="Writer"/>).
/// </summary>
public sealed class HidBackend(IEngineClock clock) : IInputBackend, IRumble
{
    private const long RescanIntervalUs = 2_000_000;
    private const int IdleIntervalMs = 16;

    /// <summary>Joystick, gamepad and multi-axis controller: the top-level collections a pad's
    /// interface has, as WebHID's picker filters by.</summary>
    private static readonly ushort[] ControllerUsages = [0x04, 0x05, 0x08];

    private readonly Dictionary<string, Reader> _readers = new(StringComparer.OrdinalIgnoreCase);

    /// <summary>Interfaces looked at and passed over, such as keyboards, mice and pads the engine
    /// does not decode, so each scan does not open them again.</summary>
    private readonly HashSet<string> _passed = new(StringComparer.OrdinalIgnoreCase);

    private EventWaitHandle? _wake;
    private long _scanAt;

    public void WaitForPoll(WaitHandle wake)
    {
        ArgumentNullException.ThrowIfNull(wake);
        wake.WaitOne(IdleIntervalMs);
    }

    public void Start(IBackendSink sink, EventWaitHandle wake)
    {
        ArgumentNullException.ThrowIfNull(sink);
        _wake = wake;
        sink.Log(LogLevel.Info, "Reading HID pads the engine decodes: the DualSense.", standing: true);
    }

    public void Poll(IBackendSink sink)
    {
        ArgumentNullException.ThrowIfNull(sink);
        if (clock.Now >= _scanAt)
        {
            Scan(sink);
            _scanAt = clock.Now + RescanIntervalUs;
        }

        List<string>? gone = null;
        foreach ((string path, Reader reader) in _readers)
        {
            // Read before the queue is drained: the thread queues its last report before it says
            // it is gone, so that report is drained too.
            bool isGone = reader.Gone;
            while (reader.Reports.TryDequeue(out Report report))
            {
                reader.Pad.Take(sink, report.T, report.Id, report.Data);
            }

            if (isGone)
            {
                reader.Pad.Remove(sink, clock.Now);
                reader.Dispose();
                (gone ??= []).Add(path);
            }
            else if (reader.Pad.RemoveIfSilent(sink, clock.Now))
            {
                sink.Log(LogLevel.Info, "A HID pad stopped reporting, so it was turned off or went out of range.");
            }
        }

        foreach (string path in gone ?? [])
        {
            _readers.Remove(path);
            sink.Log(LogLevel.Info, "A HID pad was unplugged or turned off.");
        }
    }

    /// <summary>The reader of the pad with this id, when its model can be rumbled.</summary>
    public IRumbleTarget? Find(long id)
    {
        foreach (Reader reader in _readers.Values)
        {
            if (reader.Pad.Id == id && reader.Rumble is not null)
            {
                return reader;
            }
        }

        return null;
    }

    public void Dispose()
    {
        foreach (Reader reader in _readers.Values)
        {
            reader.Dispose();
        }

        _readers.Clear();
    }

    private void Scan(IBackendSink sink)
    {
        var present = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (string path in InterfacePaths())
        {
            present.Add(path);
            if (_readers.ContainsKey(path) || _passed.Contains(path))
            {
                continue;
            }

            Reader? reader = path.Contains("IG_", StringComparison.OrdinalIgnoreCase) ? null : Open(path);
            if (reader is null)
            {
                _passed.Add(path);
                continue;
            }

            _readers.Add(path, reader);
            sink.Log(LogLevel.Info, $"Reading {reader.Name ?? "a HID pad"} through HID, over {reader.Pad.Bus.ToString().ToLowerInvariant()}.");
            if (reader.Rumble?.Length(reader.Pad.Bus) is int length && reader.OutputLength > length)
            {
                sink.Log(LogLevel.Info, $"Windows gives {reader.Name ?? "the HID pad"}'s output reports as {reader.OutputLength} bytes, so its rumble reports of {length} are padded with zeros.");
            }

            reader.Start(clock, _wake);
        }

        // An interface that went away may come back under the same path, and is looked at afresh.
        _passed.IntersectWith(present);
    }

    /// <summary>Opens an interface if it is a pad the engine decodes, or returns null.</summary>
    private static Reader? Open(string path)
    {
        // First with no access at all, which any HID interface allows, even a keyboard's, to ask
        // what it is before asking to read it.
        HidNative.Attributes attributes = new() { Size = Marshal.SizeOf<HidNative.Attributes>() };
        using (SafeFileHandle query = HidNative.CreateFile(path, 0, HidNative.FileShareRead | HidNative.FileShareWrite, 0, HidNative.OpenExisting, 0, 0))
        {
            if (query.IsInvalid || HidNative.HidD_GetAttributes(query, ref attributes) == 0)
            {
                return null;
            }
        }

        PadModel? model = Decoders.For(attributes.VendorId, attributes.ProductId);
        if (model is null)
        {
            return null;
        }

        SafeFileHandle device = HidNative.CreateFile(
            path,
            HidNative.GenericRead,
            HidNative.FileShareRead | HidNative.FileShareWrite,
            0,
            HidNative.OpenExisting,
            0,
            0);
        if (device.IsInvalid)
        {
            device.Dispose();
            return null;
        }

        if (HidNative.HidD_GetPreparsedData(device, out nint preparsed) == 0)
        {
            device.Dispose();
            return null;
        }

        try
        {
            if (HidNative.HidP_GetCaps(preparsed, out HidNative.Caps caps) != HidNative.HidpStatusSuccess
                || caps.UsagePage != 0x01
                || !ControllerUsages.Contains(caps.Usage)
                || caps.InputReportByteLength < 2)
            {
                device.Dispose();
                return null;
            }

            string? name = ProductName(device);
            var description = new HidDescription
            {
                ProductName = name ?? string.Empty,
                Collections =
                [
                    new HidTopLevel
                    {
                        UsagePage = caps.UsagePage,
                        Usage = caps.Usage,
                        InputReports = DeclaredReports(preparsed, caps),
                    },
                ],
            };
            return new Reader(
                path,
                device,
                caps.InputReportByteLength,
                caps.OutputReportByteLength,
                caps.FeatureReportByteLength,
                name,
                new HidPad(model, name, description),
                model.Rumble);
        }
        finally
        {
            HidNative.HidD_FreePreparsedData(preparsed);
        }
    }

    /// <summary>
    /// The input reports the descriptor declares, as [id, bytes after the id]: every report id
    /// its input buttons and values sit in. Windows reads every input report at the length of the
    /// longest, so that is the length each is given, as WebHID gives it on Windows too.
    /// </summary>
    private static unsafe int[][] DeclaredReports(nint preparsed, HidNative.Caps caps)
    {
        var ids = new SortedSet<byte>();
        ReadReportIds(caps.NumberInputButtonCaps, preparsed, buttons: true, ids);
        ReadReportIds(caps.NumberInputValueCaps, preparsed, buttons: false, ids);
        int bytes = caps.InputReportByteLength - 1;
        return [.. ids.Select(id => new[] { (int)id, bytes })];
    }

    private static unsafe void ReadReportIds(ushort count, nint preparsed, bool buttons, SortedSet<byte> ids)
    {
        if (count == 0)
        {
            return;
        }

        byte[] entries = new byte[count * HidNative.CapsEntrySize];
        ushort length = count;
        fixed (byte* pointer = entries)
        {
            int status = buttons
                ? HidNative.HidP_GetButtonCaps(HidNative.HidpInput, pointer, ref length, preparsed)
                : HidNative.HidP_GetValueCaps(HidNative.HidpInput, pointer, ref length, preparsed);
            if (status != HidNative.HidpStatusSuccess)
            {
                return;
            }
        }

        for (int i = 0; i < length; i++)
        {
            ids.Add(entries[(i * HidNative.CapsEntrySize) + HidNative.CapsReportIdOffset]);
        }
    }

    private static unsafe string? ProductName(SafeFileHandle device)
    {
        // The product string is at most 126 characters and a terminator, by the USB spec.
        char* buffer = stackalloc char[128];
        if (HidNative.HidD_GetProductString(device, buffer, 128 * sizeof(char)) == 0)
        {
            return null;
        }

        string name = new string(buffer).Trim();
        return name.Length == 0 ? null : name;
    }

    /// <summary>The device path of every HID interface present, from SetupAPI.</summary>
    private static unsafe List<string> InterfacePaths()
    {
        var paths = new List<string>();
        HidNative.HidD_GetHidGuid(out Guid hid);
        nint set = HidNative.SetupDiGetClassDevsW(in hid, 0, 0, HidNative.DigcfPresent | HidNative.DigcfDeviceInterface);
        if (set == -1)
        {
            return paths;
        }

        const int MaxDetail = 4096;
        byte* detail = stackalloc byte[MaxDetail];
        try
        {
            var data = new HidNative.DeviceInterfaceData { Size = (uint)Marshal.SizeOf<HidNative.DeviceInterfaceData>() };
            for (uint index = 0; HidNative.SetupDiEnumDeviceInterfaces(set, 0, in hid, index, ref data); index++)
            {
                _ = HidNative.SetupDiGetDeviceInterfaceDetailW(set, ref data, null, 0, out uint needed, 0);
                if (needed is < 8 or > MaxDetail)
                {
                    continue;
                }

                new Span<byte>(detail, (int)needed).Clear();

                // The size here is the fixed part of SP_DEVICE_INTERFACE_DETAIL_DATA_W, not of the
                // buffer: 8 on 64-bit Windows, where the path is aligned after the size.
                *(uint*)detail = nint.Size == 8 ? 8u : 6u;
                if (HidNative.SetupDiGetDeviceInterfaceDetailW(set, ref data, detail, needed, out _, 0))
                {
                    string path = new((char*)(detail + sizeof(uint)));
                    if (path.Length > 0)
                    {
                        paths.Add(path);
                    }
                }
            }
        }
        finally
        {
            HidNative.SetupDiDestroyDeviceInfoList(set);
        }

        return paths;
    }

    /// <summary>One report as read: when, its id, and the bytes after the id.</summary>
    private readonly record struct Report(long T, byte Id, byte[] Data);

    /// <summary>One open pad, the thread that reads it, and from its first rumble the writer that
    /// rumbles it. All but the reading runs on the session's thread.</summary>
    private sealed class Reader(
        string path,
        SafeFileHandle device,
        int reportLength,
        int outputLength,
        int featureLength,
        string? name,
        HidPad pad,
        IRumbleReport? rumble) : IRumbleTarget, IDisposable
    {
        private volatile bool _stopping;
        private volatile bool _gone;
        private Writer? _writer;

        public HidPad Pad { get; } = pad;

        public string? Name { get; } = name;

        /// <summary>How the pad's model is rumbled, when the engine can rumble it.</summary>
        public IRumbleReport? Rumble { get; } = rumble;

        /// <summary>The length Windows gives the pad's output reports, the id included, which
        /// every write must be.</summary>
        public int OutputLength { get; } = outputLength;

        public ConcurrentQueue<Report> Reports { get; } = new();

        /// <summary>The read failed: the pad was unplugged or turned off. Set after its last
        /// report is queued.</summary>
        public bool Gone => _gone;

        /// <summary>Hands the report that sets the motors to the pad's writer, opening it on the
        /// first rumble; the writer writes it on its own thread.</summary>
        public bool TrySet(ushort strong, ushort weak, [NotNullWhen(false)] out string? failure)
        {
            if (_stopping)
            {
                failure = "the pad is gone";
                return false;
            }

            if (Rumble?.Length(Pad.Bus) is not int length)
            {
                failure = "the engine cannot rumble this pad";
                return false;
            }

            if (OutputLength < length)
            {
                failure = $"Windows gives the pad's output reports as {OutputLength} bytes, fewer than a rumble report's {length}";
                return false;
            }

            _writer ??= Writer.Open(path, Rumble, Pad.Bus, OutputLength, featureLength);
            if (_writer is null)
            {
                failure = "the pad would not open for writing, as when another program holds it exclusively";
                return false;
            }

            _writer.Want(strong, weak);
            failure = null;
            return true;
        }

        public void Start(IEngineClock clock, EventWaitHandle? wake)
        {
            var thread = new Thread(() => Read(clock, wake))
            {
                IsBackground = true,
                Name = "padengine hid",
                Priority = ThreadPriority.AboveNormal,
            };
            thread.Start();
        }

        public void Dispose()
        {
            // The thread may be blocked in ReadFile; the handle closes once that read returns,
            // and the thread, a background one, then stops, or goes with the process.
            _stopping = true;
            device.Dispose();

            // The writer first writes the last report it was handed, such as a rumble's stop.
            _writer?.Dispose();
        }

        private unsafe void Read(IEngineClock clock, EventWaitHandle? wake)
        {
            byte[] buffer = new byte[reportLength];
            try
            {
                fixed (byte* pointer = buffer)
                {
                    while (!_stopping)
                    {
                        if (!HidNative.ReadFile(device, pointer, buffer.Length, out int read, 0) || read < 1)
                        {
                            break;
                        }

                        long t = clock.Now;

                        // The first byte is the report id, 0 for a device that uses none.
                        Reports.Enqueue(new Report(t, buffer[0], buffer.AsSpan(1, read - 1).ToArray()));
                        wake?.Set();
                    }
                }
            }
            catch (ObjectDisposedException)
            {
                // Closed while stopping.
            }

            _gone = true;
            wake?.Set();
        }
    }

    /// <summary>
    /// Rumbles one pad through a second handle to it, opened for writing only and shared, as the
    /// reader's is. A thread of its own reads the model's feature report once, then writes the
    /// latest report it was asked for and only that, so the session never waits on a write, and a
    /// pad slower than the rumbles sent to it skips to the newest. Every report is written at the
    /// length Windows gives the pad's output reports, as it asks, padded with zeros.
    /// </summary>
    private sealed class Writer : IDisposable
    {
        /// <summary>How long disposing waits for the last report asked for, such as a rumble's
        /// stop as the engine exits, to be written.</summary>
        private const int FlushTimeoutMs = 500;

        private readonly SafeFileHandle _device;
        private readonly IRumbleReport _rumble;
        private readonly Bus _bus;
        private readonly int _outputLength;
        private readonly int _featureLength;
        private readonly Lock _gate = new();
        private readonly AutoResetEvent _asked = new(false);
        private readonly Thread _thread;
        private (ushort Strong, ushort Weak)? _wanted;
        private bool _stopping;

        private Writer(SafeFileHandle device, IRumbleReport rumble, Bus bus, int outputLength, int featureLength)
        {
            _device = device;
            _rumble = rumble;
            _bus = bus;
            _outputLength = outputLength;
            _featureLength = featureLength;
            _thread = new Thread(Write) { IsBackground = true, Name = "padengine hid writer" };
            _thread.Start();
        }

        /// <summary>Opens the pad at <paramref name="path"/> for writing and starts the thread, or
        /// returns null when the pad will not open, as when another program holds it
        /// exclusively.</summary>
        public static Writer? Open(string path, IRumbleReport rumble, Bus bus, int outputLength, int featureLength)
        {
            SafeFileHandle device = HidNative.CreateFile(
                path,
                HidNative.GenericWrite,
                HidNative.FileShareRead | HidNative.FileShareWrite,
                0,
                HidNative.OpenExisting,
                0,
                0);
            if (device.IsInvalid)
            {
                device.Dispose();
                return null;
            }

            return new Writer(device, rumble, bus, outputLength, featureLength);
        }

        /// <summary>Asks for the motors to be set, in place of whatever was asked for and not yet
        /// written.</summary>
        public void Want(ushort strong, ushort weak)
        {
            lock (_gate)
            {
                _wanted = (strong, weak);
            }

            _asked.Set();
        }

        public void Dispose()
        {
            lock (_gate)
            {
                _stopping = true;
            }

            _asked.Set();

            // A write still blocked by then is left to return by itself, and the handle closes
            // once it does; the thread then finds it is stopping, and waits for nothing more.
            _thread.Join(FlushTimeoutMs);
            _device.Dispose();
            _asked.Dispose();
        }

        private unsafe void Write()
        {
            try
            {
                byte[] feature = ReadFeature();
                byte[] report = new byte[_outputLength];
                int sequence = 0;
                fixed (byte* pointer = report)
                {
                    while (true)
                    {
                        (ushort Strong, ushort Weak)? wanted;
                        bool stopping;
                        lock (_gate)
                        {
                            wanted = _wanted;
                            _wanted = null;
                            stopping = _stopping;
                        }

                        if (wanted is { } motors)
                        {
                            Array.Clear(report);
                            _rumble.Write(report, _bus, feature, sequence++, motors.Strong, motors.Weak);

                            // A write that fails is not tried again: the next report asked for is.
                            _ = HidNative.WriteFile(_device, pointer, report.Length, out _, 0);
                        }
                        else if (stopping)
                        {
                            return;
                        }
                        else
                        {
                            _asked.WaitOne();
                        }
                    }
                }
            }
            catch (ObjectDisposedException)
            {
                // Closed while stopping.
            }
        }

        /// <summary>The model's feature report as the pad gives it, its id first, or empty when
        /// the model has none or the read fails.</summary>
        private unsafe byte[] ReadFeature()
        {
            if (_rumble.Feature is not byte id || _featureLength < 1)
            {
                return [];
            }

            byte[] buffer = new byte[_featureLength];
            buffer[0] = id;
            fixed (byte* pointer = buffer)
            {
                return HidNative.HidD_GetFeature(_device, pointer, (uint)buffer.Length) != 0 ? buffer : [];
            }
        }
    }
}
