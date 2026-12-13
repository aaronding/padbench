using System.Collections.Concurrent;
using System.Diagnostics.CodeAnalysis;
using System.Globalization;
using System.Runtime.InteropServices;
using Engine.Core;
using Engine.Core.Hid;
using Microsoft.Win32.SafeHandles;

namespace Engine.Windows;

/// <summary>
/// Reads HID pads report by report: those Engine.Core has a decoder of their own for
/// (Engine.Core.Hid.Decoders), such as a DualSense over USB or Bluetooth, and every other gamepad,
/// joystick or multi-axis controller but Nintendo's, by the decoder its report descriptor makes
/// (Engine.Core.Hid.Generic), from the items rebuilt from what Windows gives of it
/// (<see cref="HidItems"/>), as WebHID reads them. They are found among every HID interface
/// SetupAPI lists, skipping XInput devices (their path carries IG_), which the XInput backend
/// already reads, and opened for reading only and shared, so the engine never takes a pad from a
/// game or a browser.
///
/// Each pad gets a thread of its own that blocks in ReadFile, so the pad sets the pace and every
/// report is timestamped as it arrives, however busy the session is. The thread queues the report
/// and wakes the session loop, which hands it to the pad's <see cref="HidPad"/> on the session's
/// own thread; the decoding, and everything the session is told, is platform-free and tested with
/// real captures. A pad whose read fails is gone, and so is one whose reports come all the time but
/// went silent, as a Bluetooth DualSense, or a DualShock 4 in its full report, turned off does
/// while Windows keeps its device; its read goes on, so it comes back when it reports again. The
/// list is scanned again every two seconds for pads plugged in or paired since.
///
/// A pad is written to through its reader, to rumble it and set its lights and triggers: the
/// reader stays the same while the pad is declared again under new ids, and opens a second handle
/// to the pad, for writing, on its first write (see <see cref="Writer"/>).
///
/// A model that sends its full report only once a host has shaken hands with it, as the Switch Pro
/// Controller does, gives its pad a link (see <see cref="SwitchProLink"/>), which shakes hands with
/// it as it opens and paces every write after. The pad hands the link every report, on the
/// session's thread, which drives the link after each report and on every poll, at least every
/// 16 ms, handing the pad's writer each report the link asks for; the pad is declared on its first
/// report after the handshake, its sticks by the calibration the handshake read. Its rumble, its
/// tones and its lights go to the link, which writes them in its own time, and as the engine exits
/// the link puts back what it set, and the writes it still owes reach the pad, spaced as it asks,
/// before the pad closes. See docs/plan.md, Nintendo's handshake.
///
/// A Switch 2 Pro Controller sends nothing until it is set up through its second interface, which
/// HID does not reach: one silent for a tenth of a second after its reader starts is set up through
/// WinUSB (see <see cref="Switch2Usb"/>), on a thread of its own, and declared from its first
/// report with the sticks' calibration the setup read from its memory; one that reports was set up
/// already, by another program, and is read as it is. How the setup went is logged. Once its setup
/// or its reads reached it through WinUSB, its player lights are set the same way, by their command
/// alone. See docs/plan.md, The Switch 2 Pro Controller.
///
/// A Steam Controller presents a keyboard, a mouse and a vendor-defined collection, which holds its
/// controls, and Windows gives each top-level collection a path of its own, keeping the keyboard and
/// mouse to itself. So a model whose controls are in a vendor-defined collection is opened there,
/// by its ids, and only there, and through its Puck only on the interfaces SDL reads a pad through,
/// 2 to 5, as Windows names them in their paths (<c>&amp;mi_02</c> and so on). Its link turns its
/// mouse and keyboard off as it opens, and keeps them off, through a feature report, which the
/// writer sends as Windows sends feature reports, through <c>HidD_SetFeature</c>. See docs/plan.md,
/// The Steam Controller.
///
/// A DualSense over USB is also a USB audio device, whose third and fourth channels drive its
/// actuators, and plays its tones there, through <see cref="PadAudio"/>: its interface's container,
/// which its audio endpoint shares, is watched, and the pad declares tones while Windows mixes that
/// endpoint in four channels, looked at again every two seconds. Before a tone after a rumble the
/// pad is written the report that hands its actuators back to its audio; a rumble stops the tone.
/// See docs/plan.md, The DualSense's haptics.
/// </summary>
public sealed class HidBackend(IEngineClock clock) : IInputBackend, IPadOutputs
{
    private const long RescanIntervalUs = 2_000_000;
    private const int IdleIntervalMs = 16;

    /// <summary>How long a pad that sends nothing until it is set up is watched for a report
    /// before it is set up, and how long the interface it is set up through is looked for, at
    /// every scan, while Windows may still be binding its driver, in microseconds.</summary>
    private const long SetupWatchUs = 100_000;
    private const long SetupFindUs = 10_000_000;

    /// <summary>How long after a pad's reads alone failed at a call they are written once more,
    /// before they are taken as failed, in microseconds: what held its second interface, as a
    /// browser setting its lights through WebUSB, may have let it go by then.</summary>
    private const long ReadsAgainUs = 1_000_000;

    /// <summary>Joystick, gamepad and multi-axis controller: the top-level collections a pad's
    /// interface has, as WebHID's picker filters by.</summary>
    private static readonly ushort[] ControllerUsages = [0x04, 0x05, 0x08];

    /// <summary>The first vendor-defined usage page: those from it on are a vendor's own.</summary>
    private const ushort VendorDefined = 0xff00;

    private readonly Dictionary<string, Reader> _readers = new(StringComparer.OrdinalIgnoreCase);

    /// <summary>Interfaces looked at and passed over, such as keyboards, mice and controllers whose
    /// descriptors declare nothing the engine reads, so each scan does not open them again.</summary>
    private readonly HashSet<string> _passed = new(StringComparer.OrdinalIgnoreCase);

    private EventWaitHandle? _wake;
    private long _scanAt;

    /// <summary>What plays tones on DualSenses over USB, from the first one found.</summary>
    private PadAudio? _audio;

    public void WaitForPoll(WaitHandle wake)
    {
        ArgumentNullException.ThrowIfNull(wake);
        wake.WaitOne(IdleIntervalMs);
    }

    public void Start(IBackendSink sink, EventWaitHandle wake)
    {
        ArgumentNullException.ThrowIfNull(sink);
        _wake = wake;
        sink.Log(
            LogLevel.Info,
            "Reading HID pads: the DualSense, the DualShock 4, the Switch Pro Controller, the Switch 2 Pro Controller and the Steam Controller by decoders of their own, and every other gamepad, joystick or multi-axis controller but Nintendo's by its report descriptor.",
            standing: true);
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
            // A pad that sends nothing until it is set up, before its reports are taken, so they
            // are declared with the sticks' calibration its setup read.
            if (reader.SetupContainer is Guid container)
            {
                SetUp(sink, reader, container);
                WriteLights(sink, reader);
            }

            // Read before the queue is drained: the thread queues its last report before it says
            // it is gone, so that report is drained too.
            bool isGone = reader.Gone;
            while (reader.Reports.TryDequeue(out Report report))
            {
                reader.Reported = true;
                reader.Setup?.Heard(report.T);
                // A pad with a link hands it the report, which may answer what it asked or ask for
                // a write, as motion turned off again does.
                reader.Pad.Take(sink, report.T, report.Id, report.Data);
                Drive(sink, reader);
            }

            // And what falls due with no report, such as a rumble's refresh.
            Drive(sink, reader);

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

        // What a DualSense's audio was found to be, which decides its tones, and what went wrong
        // playing them.
        if (_audio is { } audio)
        {
            while (audio.Problems.TryDequeue(out string? problem))
            {
                sink.Log(LogLevel.Warn, problem);
            }

            foreach (Reader reader in _readers.Values)
            {
                reader.TellTones(sink, clock.Now);
            }
        }
    }

    /// <summary>
    /// For a Switch 2 Pro Controller: sets it up through WinUSB once it has sent nothing for
    /// <see cref="SetupWatchUs"/> since its reader started, looking for its second interface again
    /// at every scan for <see cref="SetupFindUs"/>, as a pad plugged in for the first time may get
    /// its WinUSB driver after its HID one; or, where it reports already, set up by another
    /// program, reads its memory alone, once, or where the reads fail at a call, once more
    /// <see cref="ReadsAgainUs"/> later; declares its sticks by the calibration the reads gave, once
    /// they are over; and logs how the setup went as it ends.
    /// </summary>
    private void SetUp(IBackendSink sink, Reader reader, Guid container)
    {
        const string Pad = "The Switch 2 Pro Controller";
        if (reader.Setup is not { } setup)
        {
            bool reporting = reader.Reported || !reader.Reports.IsEmpty;
            if (reader.SetupGivenUp
                || clock.Now < reader.SetupLookAt
                || (!reporting && clock.Now < reader.StartedAt + SetupWatchUs))
            {
                return;
            }

            if (Switch2Usb.InterfacePath(container) is not string path)
            {
                if (!reporting && clock.Now < reader.StartedAt + SetupFindUs)
                {
                    reader.SetupLookAt = clock.Now + RescanIntervalUs;
                    return;
                }

                reader.SetupGivenUp = true;
                sink.Log(
                    reporting ? LogLevel.Info : LogLevel.Warn,
                    reporting
                        ? $"{Pad} was set up already, and Windows has bound no WinUSB driver to its second interface, so the engine cannot read its sticks' calibration, and declares them with the default range."
                        : $"{Pad} sends nothing until it is set up through its second interface, and Windows has bound no WinUSB driver to that interface, so the engine cannot set it up.");
                return;
            }

            reader.SetupPath = path;
            if (reporting)
            {
                if (!reader.ReadsAgain)
                {
                    sink.Log(LogLevel.Info, $"{Pad} was set up already, by another program, so the engine reads only its memory through WinUSB, for its sticks' calibration.");
                }

                reader.Setup = Switch2Usb.Start(path, clock, readsAlone: true);
                return;
            }

            sink.Log(LogLevel.Info, $"{Pad} sends nothing until it is set up, so the engine sets it up through WinUSB on its second interface.");
            reader.Setup = Switch2Usb.Start(path, clock);
            return;
        }

        if (!reader.Calibrated && setup.Sticks is { } sticks)
        {
            reader.Calibrated = true;
            reader.Pad.Calibrate(sticks);
        }

        if (!setup.Over || reader.SetupTold)
        {
            return;
        }

        if (setup.ReadsAlone && setup.Outcome is null && setup.Failure != "endpoints" && !reader.ReadsAgain)
        {
            reader.ReadsAgain = true;
            reader.Setup = null;
            reader.SetupLookAt = clock.Now + ReadsAgainUs;
            sink.Log(LogLevel.Info, $"{Pad}'s memory could not be read through WinUSB: {Failed(setup)}; the engine tries once more in a second.");
            setup.Dispose();
            return;
        }

        reader.SetupTold = true;
        if (setup.Outcome is { } outcome)
        {
            sink.Log(
                outcome.Reported ? LogLevel.Info : LogLevel.Warn,
                setup.ReadsAlone ? $"{Pad}'s memory read through WinUSB: {outcome.Answers}." : $"{Pad}'s setup through WinUSB: {outcome}.");

            // Reached through its second interface, so its player lights can be set through it.
            reader.Reached = true;
            reader.Pad.SetPlayers(sink, WriteSupport.Write, clock.Now);
        }
        else if (setup.Failure == "endpoints")
        {
            sink.Log(
                LogLevel.Warn,
                setup.ReadsAlone
                    ? $"{Pad}'s memory could not be read: its second interface has no bulk endpoints."
                    : $"{Pad} could not be set up: its second interface has no bulk endpoints.");
        }
        else
        {
            string failed = Failed(setup);
            sink.Log(
                LogLevel.Warn,
                setup.ReadsAlone
                    ? $"{Pad}'s memory could not be read through WinUSB: {failed}."
                    : $"{Pad} could not be set up through WinUSB: {failed}.");
        }
    }

    /// <summary>
    /// For a Switch 2 Pro Controller its setup or its reads reached through WinUSB: writes the
    /// player lights last asked for through its second interface, by their command alone, once the
    /// setup or the write before has let the interface go, the latest only; and logs a write that
    /// failed, or that the pad did not answer.
    /// </summary>
    private void WriteLights(IBackendSink sink, Reader reader)
    {
        const string Pad = "The Switch 2 Pro Controller";
        if (reader.Lights is { Over: true } written)
        {
            reader.Lights = null;
            if (written.Outcome is { } outcome)
            {
                if (outcome.Answered < outcome.Requests)
                {
                    sink.Log(LogLevel.Warn, $"{Pad} did not answer the command that sets its player lights.");
                }
            }
            else
            {
                string failed = written.Failure == "endpoints" ? "its second interface has no bulk endpoints" : Failed(written);
                sink.Log(LogLevel.Warn, $"{Pad}'s player lights could not be set through WinUSB: {failed}.");
            }
        }

        if (reader.LightsAsked is not byte lit
            || reader.Lights is not null
            || reader.Setup is not { Over: true }
            || reader.SetupPath is not string path)
        {
            return;
        }

        reader.LightsAsked = null;
        reader.Lights = Switch2Usb.SetLights(path, clock, lit);
    }

    /// <summary>The call through WinUSB that failed, and the error Windows gave, in
    /// words.</summary>
    private static string Failed(Switch2Usb usb)
    {
        string held = usb.Error is WinUsbNative.ErrorAccessDenied or WinUsbNative.ErrorSharingViolation
            ? ", as when another program, such as Steam or a browser through WebUSB, holds its second interface"
            : string.Empty;
        return $"{usb.Failure} failed with error {usb.Error}{held}";
    }

    /// <summary>Takes a pad's link as far as it goes now, and logs a pad that answered nothing of
    /// its handshake as it ends.</summary>
    private void Drive(IBackendSink sink, Reader reader)
    {
        if (reader.Drive(clock.Now) && !reader.Pad.Heard)
        {
            sink.Log(LogLevel.Info, $"{reader.Name ?? "A HID pad"} answered nothing of its handshake, so it shows once it reports.");
        }
    }

    /// <summary>The reader of the pad with this id, when the engine can write to its model,
    /// through its output report or its link.</summary>
    public IPadOutput? Find(long id)
    {
        foreach (Reader reader in _readers.Values)
        {
            if (reader.Pad.Id == id && (reader.Output is not null || reader.Pad.Link is not null))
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
            // What a pad's link set goes back, and the writes it owes reach the pad, before the pad
            // closes.
            reader.Drain(clock);
            reader.Dispose();
        }

        _readers.Clear();

        // After the readers, whose tones it stops.
        _audio?.Dispose();
        _audio = null;
    }

    private void Scan(IBackendSink sink)
    {
        var present = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach ((string path, Guid? container) in InterfacePaths())
        {
            present.Add(path);
            if (_readers.ContainsKey(path) || _passed.Contains(path))
            {
                continue;
            }

            Reader? reader = path.Contains("IG_", StringComparison.OrdinalIgnoreCase) ? null : Open(path, container);
            if (reader is null)
            {
                _passed.Add(path);
                continue;
            }

            _readers.Add(path, reader);
            if (reader.Container is Guid audible)
            {
                _audio ??= new PadAudio();
                _audio.Watch(audible);
                reader.Audio = _audio;
            }

            sink.Log(
                LogLevel.Info,
                reader.ByDescriptor
                    ? $"Reading {reader.Name ?? "a HID pad"} through HID, by the controls its report descriptor declares."
                    : $"Reading {reader.Name ?? "a HID pad"} through HID, over {reader.Pad.Bus.ToString().ToLowerInvariant()}.");
            if (reader.Output?.Length(reader.Pad.Bus) is int length && reader.OutputLength > length)
            {
                sink.Log(LogLevel.Info, $"Windows gives {reader.Name ?? "the HID pad"}'s output reports as {reader.OutputLength} bytes, so its reports of {length} are padded with zeros.");
            }

            reader.Start(clock, _wake);
        }

        // An interface that went away may come back under the same path, and is looked at afresh.
        _passed.IntersectWith(present);
    }

    /// <summary>Opens an interface if it is a controller the engine reads, by its model's decoder
    /// or by the one its descriptor makes, or returns null; the container Windows gives its device
    /// node is kept for a model whose actuators play its audio, over USB, where it has
    /// audio.</summary>
    private static Reader? Open(string path, Guid? container)
    {
        // First with no access at all, which any HID interface allows, even a keyboard's, to ask
        // what it is before asking to read it: its ids, and what its descriptor declares.
        HidNative.Attributes attributes = new() { Size = Marshal.SizeOf<HidNative.Attributes>() };
        HidNative.Caps caps;
        HidTopLevel collection;
        Dictionary<byte, int> outputs;
        using (SafeFileHandle query = HidNative.CreateFile(path, 0, HidNative.FileShareRead | HidNative.FileShareWrite, 0, HidNative.OpenExisting, 0, 0))
        {
            if (query.IsInvalid
                || HidNative.HidD_GetAttributes(query, ref attributes) == 0
                || HidNative.HidD_GetPreparsedData(query, out nint preparsed) == 0)
            {
                return null;
            }

            try
            {
                if (HidNative.HidP_GetCaps(preparsed, out caps) != HidNative.HidpStatusSuccess
                    || !ReadsThrough(path, attributes.VendorId, attributes.ProductId, caps.UsagePage, caps.Usage)
                    || caps.InputReportByteLength < 2)
                {
                    return null;
                }

                collection = new HidTopLevel
                {
                    UsagePage = caps.UsagePage,
                    Usage = caps.Usage,
                    InputReports = DeclaredReports(preparsed, caps),
                    Items = HidItems.Read(preparsed, caps),
                };
                outputs = DeclaredOutputs(preparsed, caps);
            }
            finally
            {
                HidNative.HidD_FreePreparsedData(preparsed);
            }
        }

        PadModel? model = Decoders.Of(attributes.VendorId, attributes.ProductId, [collection]);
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

        string? name = ProductName(device);
        var description = new HidDescription { ProductName = name ?? string.Empty, Collections = [collection] };
        var pad = new HidPad(model, name, description, outputs);
        return new Reader(
            path,
            device,
            caps.InputReportByteLength,
            caps.OutputReportByteLength,
            caps.FeatureReportByteLength,
            name,
            pad,
            model.Output,
            model.HapticAudio && pad.Bus == Bus.Usb ? container : null)
        {
            ByDescriptor = Decoders.For(attributes.VendorId, attributes.ProductId) is null,

            // Empty where Windows gives no container, which leaves the setup to the first
            // Switch 2 Pro Controller it finds.
            SetupContainer = model == Switch2Pro.Model ? container ?? Guid.Empty : null,
        };
    }

    /// <summary>
    /// Whether the engine reads a pad through the top-level collection at <paramref name="path"/>,
    /// of <paramref name="usagePage"/> and <paramref name="usage"/>, on a device of
    /// <paramref name="vendor"/> and <paramref name="product"/>: for a model whose controls are in a
    /// vendor-defined collection, as the Steam Controller's are, that collection alone, on one of
    /// the interfaces the model carries pads through where it names them; for every other pad, a
    /// joystick's, gamepad's or multi-axis controller's, as WebHID's picker filters by.
    /// </summary>
    public static bool ReadsThrough(string path, ushort vendor, ushort product, ushort usagePage, ushort usage)
    {
        ArgumentNullException.ThrowIfNull(path);
        if (Decoders.For(vendor, product) is { VendorCollection: true } model)
        {
            return usagePage >= VendorDefined
                && (model.Interfaces is not { } interfaces || (InterfaceOf(path) is int number && interfaces.Contains(number)));
        }

        return usagePage == 0x01 && ControllerUsages.Contains(usage);
    }

    /// <summary>The USB interface an interface's path names, as Windows names a composite device's
    /// interfaces, <c>&amp;mi_02</c> for its interface 2, in either case; null where it names
    /// none.</summary>
    public static int? InterfaceOf(string path)
    {
        ArgumentNullException.ThrowIfNull(path);
        const string Token = "&mi_";
        int at = path.IndexOf(Token, StringComparison.OrdinalIgnoreCase);
        return at >= 0
            && at + Token.Length + 2 <= path.Length
            && int.TryParse(path.AsSpan(at + Token.Length, 2), NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out int number)
            ? number
            : null;
    }

    /// <summary>
    /// The input reports the descriptor declares, as [id, bytes after the id]: every report id
    /// its input buttons and values sit in. Windows reads every input report at the length of the
    /// longest, so that is the length each is given, as WebHID gives it on Windows too.
    /// </summary>
    private static int[][] DeclaredReports(nint preparsed, HidNative.Caps caps)
    {
        var ids = new SortedSet<byte>();
        ReadReportIds(HidNative.HidpInput, caps.NumberInputButtonCaps, preparsed, buttons: true, ids);
        ReadReportIds(HidNative.HidpInput, caps.NumberInputValueCaps, preparsed, buttons: false, ids);
        int bytes = caps.InputReportByteLength - 1;
        return [.. ids.Select(id => new[] { (int)id, bytes })];
    }

    /// <summary>The output reports the descriptor declares, each id to its bytes after the id,
    /// which a model's link writes by: every one at the length of the longest, as Windows writes
    /// them.</summary>
    private static Dictionary<byte, int> DeclaredOutputs(nint preparsed, HidNative.Caps caps)
    {
        var ids = new SortedSet<byte>();
        ReadReportIds(HidNative.HidpOutput, caps.NumberOutputButtonCaps, preparsed, buttons: true, ids);
        ReadReportIds(HidNative.HidpOutput, caps.NumberOutputValueCaps, preparsed, buttons: false, ids);
        int bytes = caps.OutputReportByteLength - 1;
        return ids.ToDictionary(id => id, _ => bytes);
    }

    internal static void ReadReportIds(int reportType, ushort count, nint preparsed, bool buttons, SortedSet<byte> ids)
    {
        byte[] entries = HidNative.CapsEntries(reportType, count, preparsed, buttons);
        for (int offset = 0; offset < entries.Length; offset += HidNative.CapsEntrySize)
        {
            ids.Add(entries[offset + HidNative.CapsReportIdOffset]);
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

    /// <summary>The device path of every HID interface present, from SetupAPI, with the container
    /// of its device node where SetupAPI gives one; the XInput backend looks among them for the
    /// interfaces an Xbox pad's trigger motors are written through.</summary>
    internal static unsafe List<(string Path, Guid? Container)> InterfacePaths()
    {
        var paths = new List<(string, Guid?)>();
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
                var node = new HidNative.DeviceInfoData { Size = (uint)sizeof(HidNative.DeviceInfoData) };
                if (HidNative.SetupDiGetDeviceInterfaceDetailW(set, ref data, detail, needed, out _, (nint)(&node)))
                {
                    string path = new((char*)(detail + sizeof(uint)));
                    if (path.Length > 0)
                    {
                        paths.Add((path, ContainerOf(set, ref node)));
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

    /// <summary>The container Windows gives a device node, which every node of one physical device
    /// shares, or null where it gives none.</summary>
    internal static unsafe Guid? ContainerOf(nint set, ref HidNative.DeviceInfoData node)
    {
        Guid container;
        return HidNative.SetupDiGetDevicePropertyW(set, ref node, HidNative.ContainerId, out uint type, &container, (uint)sizeof(Guid), out _, 0)
            && type == HidNative.DevicePropertyGuid
            ? container
            : null;
    }

    /// <summary>One report as read: when, its id, and the bytes after the id.</summary>
    private readonly record struct Report(long T, byte Id, byte[] Data);

    /// <summary>One open pad, the thread that reads it, and from its first write the writer that
    /// writes to it, through the pad's link where its model has one. All but the reading runs on
    /// the session's thread.</summary>
    private sealed class Reader(
        string path,
        SafeFileHandle device,
        int reportLength,
        int outputLength,
        int featureLength,
        string? name,
        HidPad pad,
        IOutputReport? output,
        Guid? container) : IPadOutput, IDisposable
    {
        /// <summary>The longest a link's last writes may take as the engine exits, in
        /// microseconds: what falls due later is dropped.</summary>
        private const long DrainUs = 150_000;

        /// <summary>The most steps a link is taken through as the engine exits. A link owes a
        /// handful of writes at most; the bound only guards against one that never ends.</summary>
        private const int DrainSteps = 32;

        private volatile bool _stopping;
        private volatile bool _gone;
        private Writer? _writer;

        // Whether the last report written to the pad gave its actuators to the rumble, as every
        // one that sets the motors does: so until a tone hands them back, since another program
        // may have rumbled the pad. And its audio as the reader last told the session of it.
        private bool _rumbled = true;
        private PadAudio.Endpoint? _endpoint;

        public HidPad Pad { get; } = pad;

        public string? Name { get; } = name;

        /// <summary>How the engine writes to the pad's model through its output report, when it
        /// can.</summary>
        public IOutputReport? Output { get; } = output;

        /// <summary>The length Windows gives the pad's output reports, the id included, which
        /// every write must be.</summary>
        public int OutputLength { get; } = outputLength;

        /// <summary>For a pad whose actuators play its audio, over USB: the container its audio
        /// endpoint shares with it.</summary>
        public Guid? Container { get; } = container;

        /// <summary>Whether the pad is read by the decoder its report descriptor makes, having none
        /// of its own.</summary>
        public bool ByDescriptor { get; init; }

        /// <summary>What plays its tones, once its container is watched.</summary>
        public PadAudio? Audio { get; set; }

        /// <summary>For a pad that sends nothing until it is set up through another of its
        /// interfaces, as a Switch 2 Pro Controller: the container that interface shares with this
        /// one, empty where Windows gives none; null for every other pad.</summary>
        public Guid? SetupContainer { get; init; }

        /// <summary>When its reading started, and whether any report has come since.</summary>
        public long StartedAt { get; private set; }

        public bool Reported { get; set; }

        /// <summary>Its setup, once one runs; when to look for the interface it runs through
        /// again, and whether that was given up; whether how it went was logged; whether the
        /// pad's sticks were declared by what it read; and whether its reads alone failed at a call
        /// once, so the run under way or the latest is their second.</summary>
        public Switch2Usb? Setup { get; set; }

        public long SetupLookAt { get; set; }

        public bool SetupGivenUp { get; set; }

        public bool SetupTold { get; set; }

        public bool Calibrated { get; set; }

        public bool ReadsAgain { get; set; }

        /// <summary>For a Switch 2 Pro Controller: the path WinUSB gives its second interface, once
        /// found; whether its setup or its reads reached the pad through it, after which its player
        /// lights are set the same way; the lights last asked for, until they are written; and the
        /// write under way.</summary>
        public string? SetupPath { get; set; }

        public bool Reached { get; set; }

        public byte? LightsAsked { get; set; }

        public Switch2Usb? Lights { get; set; }

        public ConcurrentQueue<Report> Reports { get; } = new();

        /// <summary>The read failed: the pad was unplugged or turned off. Set after its last
        /// report is queued.</summary>
        public bool Gone => _gone;

        /// <summary>Takes the pad's link as far as it goes at <paramref name="t"/>, handing the
        /// writer each report it asks for. Returns true the one time its handshake ends.</summary>
        public bool Drive(long t)
        {
            if (Pad.Link is not { } link)
            {
                return false;
            }

            bool shaking = !link.Done;
            for (LinkStep step = link.Advance(t); step.Write is { } write; step = link.Advance(t))
            {
                Send(write);
            }

            return shaking && link.Done;
        }

        /// <summary>
        /// As the engine exits: has the pad's link put back what it set, and hands the writer every
        /// write it still owes, each when it falls due, waiting between them, so the pad takes them
        /// before it closes; what falls due more than <see cref="DrainUs"/> on is dropped. Nothing
        /// for a pad whose handshake never ended, or that is gone.
        /// </summary>
        public void Drain(IEngineClock clock)
        {
            if (Pad.Link is not { Done: true } link || _stopping || _gone)
            {
                return;
            }

            link.PutBack();
            long end = clock.Now + DrainUs;
            for (int steps = 0; steps < DrainSteps; steps++)
            {
                long t = clock.Now;
                LinkStep step = link.Advance(t);
                if (step.Write is { } write)
                {
                    Send(write);
                }
                else if (step.Wake is long wake && wake <= end)
                {
                    // In whole milliseconds, rounded up, so the write is due on waking.
                    Thread.Sleep((int)((wake - t + 999) / 1000));
                }
                else
                {
                    break;
                }
            }
        }

        /// <summary>Hands the writer a report the pad's link asks for, at the length Windows gives
        /// the pad's output reports, or its feature reports for a feature report, opening the
        /// writer on the first. A report of a kind the pad's descriptor declares none of is
        /// dropped.</summary>
        public void Send(LinkWrite write)
        {
            int length = write.Feature ? featureLength : OutputLength;
            if (_stopping || length < 1)
            {
                return;
            }

            _writer ??= Writer.Open(path, Output, Pad.Bus, OutputLength, featureLength);
            if (_writer is null)
            {
                return;
            }

            byte[] report = new byte[length];
            report[0] = write.Id;
            write.Data.AsSpan(0, Math.Min(write.Data.Length, length - 1)).CopyTo(report.AsSpan(1));
            _writer.Send(report, write.Feature);
        }

        /// <summary>Hands the report that sets the motors to the pad's writer, opening it on the
        /// first write; the writer writes it on its own thread. A rumble stops a tone the pad's
        /// audio plays, and a stop while nothing rumbles, as at a tone's deadline, writes nothing.
        /// A pad with a link asks its link for them instead, from 0 to 255 each, which also stops a
        /// tone.</summary>
        public bool TrySetMotors(ushort strong, ushort weak, [NotNullWhen(false)] out string? failure)
        {
            if (Pad.Link is not { } link)
            {
                if (Audio is { } audio && Container is Guid container)
                {
                    audio.Silence(container);
                    if (strong == 0 && weak == 0 && !_rumbled)
                    {
                        failure = null;
                        return true;
                    }
                }

                if (!TryWrite(OutputParts.Motors, state => state.Motors = ((byte)(strong >> 8), (byte)(weak >> 8)), out failure))
                {
                    return false;
                }

                _rumbled = true;
                return true;
            }

            if (!link.Can(LinkWrites.Motors))
            {
                failure = "the engine cannot rumble this pad";
                return false;
            }

            if (!Writable(out failure))
            {
                return false;
            }

            link.Rumble(strong >> 8, weak >> 8);
            return true;
        }

        /// <summary>Hands the report that sets the lights to the pad's writer, as
        /// <see cref="TrySetMotors"/> does; a pad with a link asks its link for its player lights,
        /// with those that flash, and its Home ring; and a Switch 2 Pro Controller's player lights
        /// wait for its second interface (see <see cref="HidBackend.WriteLights"/>).</summary>
        public bool TrySetLights(
            (byte Red, byte Green, byte Blue)? light,
            byte? players,
            byte? flashing,
            byte? home,
            [NotNullWhen(false)] out string? failure)
        {
            if (SetupContainer is not null)
            {
                // Its player lights alone, none flashing, once its setup or its reads reached it.
                if (!Reached || light is not null || home is not null || flashing > 0 || players is not byte lit)
                {
                    failure = "the engine cannot set this pad's lights";
                    return false;
                }

                LightsAsked = lit;
                failure = null;
                return true;
            }

            if (Pad.Link is { } link)
            {
                if (light is not null
                    || (players is not null && !link.Can(LinkWrites.Players))
                    || (home is not null && !link.Can(LinkWrites.Home)))
                {
                    failure = "the engine cannot set this pad's lights";
                    return false;
                }

                if (!Writable(out failure))
                {
                    return false;
                }

                if (players is byte lit)
                {
                    link.SetPlayerLights(lit, flashing ?? 0);
                }

                if (home is byte brightness)
                {
                    link.SetHome(brightness);
                }

                return true;
            }

            if ((light is not null && Output?.Sets.Light != true)
                || (players is not null && Output?.Sets.Players != true)
                || flashing is not null
                || home is not null)
            {
                failure = "the engine cannot set this pad's lights";
                return false;
            }

            OutputParts parts = (light is null ? OutputParts.None : OutputParts.Light)
                | (players is null ? OutputParts.None : OutputParts.Players);
            return TryWrite(
                parts,
                state =>
                {
                    state.Light = light ?? state.Light;
                    state.Players = players ?? state.Players;
                },
                out failure);
        }

        /// <summary>Asks the pad's link for a tone on its actuators, where it has a link that can
        /// play one; or hands a DualSense's tone to its audio, after the report that hands its
        /// actuators back from a rumble, where one gave them to it.</summary>
        public bool TrySetTone(ToneSide side, int hz, int amplitude, [NotNullWhen(false)] out string? failure)
        {
            if (Pad.Link is { } link)
            {
                if (!link.Can(LinkWrites.Tones))
                {
                    failure = "the engine cannot play tones on this pad";
                    return false;
                }

                if (!Writable(out failure))
                {
                    return false;
                }

                link.Tone(side, hz, amplitude);
                return true;
            }

            if (Audio is not { } audio || Container is not Guid container)
            {
                failure = "the engine cannot play tones on this pad";
                return false;
            }

            if (amplitude == 0)
            {
                audio.Silence(container);
                failure = null;
                return true;
            }

            if (_rumbled)
            {
                if (!TryWrite(OutputParts.Audio, _ => { }, out failure))
                {
                    return false;
                }

                _rumbled = false;
            }

            if (!audio.Play(container, side, hz, amplitude))
            {
                failure = "Windows does not mix the pad's audio in four channels";
                return false;
            }

            failure = null;
            return true;
        }

        /// <summary>Declares whether the pad plays tones through its audio, as it was found at the
        /// last look, logging what was found each time it changes; an endpoint no longer found
        /// plays none.</summary>
        public void TellTones(IBackendSink sink, long t)
        {
            if (Audio is not { } audio || Container is not Guid container)
            {
                return;
            }

            PadAudio.Endpoint? endpoint = audio.Found(container);
            if (endpoint == _endpoint)
            {
                return;
            }

            _endpoint = endpoint;
            Pad.SetTones(sink, endpoint is { Plays: true } ? WriteSupport.Write : WriteSupport.None, t);
            string pad = Name ?? "the DualSense";
            sink.Log(
                LogLevel.Info,
                endpoint switch
                {
                    null => $"Windows no longer lists {pad}'s audio, so it plays no tones.",
                    { Plays: true } => $"Playing {pad}'s tones on its actuators through its audio.",
                    _ => $"Windows mixes {pad}'s audio in {endpoint.Value.Channels} channels, where its actuators need four, so it plays no tones until its speakers are set to Quadraphonic.",
                });
        }

        /// <summary>Hands the report that sets the triggers' effects to the pad's writer, as
        /// <see cref="TrySetMotors"/> does.</summary>
        public bool TrySetTriggers(byte[]? left, byte[]? right, [NotNullWhen(false)] out string? failure)
        {
            if (Output?.Sets.Triggers != true)
            {
                failure = "the engine cannot set this pad's triggers";
                return false;
            }

            OutputParts parts = (left is null ? OutputParts.None : OutputParts.Left)
                | (right is null ? OutputParts.None : OutputParts.Right);
            return TryWrite(
                parts,
                state =>
                {
                    state.Left = left ?? state.Left;
                    state.Right = right ?? state.Right;
                },
                out failure);
        }

        /// <summary>Sets off the triggers the engine set, through the writer, which writes it before
        /// it closes, and leaves the lights as the engine set them; a pad with a link has its link
        /// put back what it set, whose writes go out as the link is driven, or as the engine exits.
        /// A pad gone, its writer closed with it, has nothing left to put back.</summary>
        public void PutBack()
        {
            if (_stopping)
            {
                return;
            }

            if (Pad.Link is { } link)
            {
                link.PutBack();
            }
            else
            {
                _writer?.PutBack();
            }
        }

        /// <summary>Changes what the engine has set on the pad, and hands the writer the parts of
        /// the report that set it, opening the writer on the first write.</summary>
        private bool TryWrite(OutputParts parts, Action<OutputState> change, [NotNullWhen(false)] out string? failure)
        {
            if (_stopping)
            {
                failure = "the pad is gone";
                return false;
            }

            if (Output?.Length(Pad.Bus) is not int length)
            {
                failure = "the engine cannot write to this pad";
                return false;
            }

            if (OutputLength < length)
            {
                failure = $"Windows gives the pad's output reports as {OutputLength} bytes, fewer than its model's report of {length}";
                return false;
            }

            if (!Writable(out failure))
            {
                return false;
            }

            _writer!.Want(parts, change);
            return true;
        }

        /// <summary>Whether the pad can be written to: it is not gone, and its writer is open,
        /// opened here on the first write.</summary>
        private bool Writable([NotNullWhen(false)] out string? failure)
        {
            if (_stopping)
            {
                failure = "the pad is gone";
                return false;
            }

            _writer ??= Writer.Open(path, Output, Pad.Bus, OutputLength, featureLength);
            if (_writer is null)
            {
                failure = "the pad would not open for writing, as when another program holds it exclusively";
                return false;
            }

            failure = null;
            return true;
        }

        public void Start(IEngineClock clock, EventWaitHandle? wake)
        {
            StartedAt = clock.Now;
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
            if (Audio is { } audio && Container is Guid container)
            {
                audio.Forget(container);
            }

            // The thread may be blocked in ReadFile; the handle closes once that read returns,
            // and the thread, a background one, then stops, or goes with the process.
            _stopping = true;
            device.Dispose();
            Setup?.Dispose();
            Lights?.Dispose();

            // The writer first writes the last report it was handed, such as a rumble's stop, or
            // the triggers set off.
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
    /// Writes to one pad through a second handle to it, opened for writing only and shared, as the
    /// reader's is. A thread of its own reads the model's feature report once, then writes each
    /// report a link handed it, in order, an output report or a feature report as the link asked,
    /// and what the pad's <see cref="OutputWrites"/> gives it each time it is asked, so the session
    /// never waits on a write, and a pad slower than the writes sent to it skips to what was set
    /// last. Every report is written at the length Windows gives the pad's reports of its kind, as
    /// it asks, padded with zeros. The XInput backend writes an
    /// Xbox pad's trigger motors through one, with whole reports alone.
    /// </summary>
    internal sealed class Writer : IDisposable
    {
        /// <summary>How long disposing waits for the last report asked for, such as a rumble's
        /// stop as the engine exits, to be written.</summary>
        private const int FlushTimeoutMs = 500;

        private readonly SafeFileHandle _device;
        private readonly OutputWrites? _writes;
        private readonly ConcurrentQueue<(byte[] Report, bool Feature)> _handed = new();
        private readonly Bus _bus;
        private readonly int _outputLength;
        private readonly int _featureLength;
        private readonly Lock _gate = new();
        private readonly AutoResetEvent _asked = new(false);
        private readonly Thread _thread;
        private bool _stopping;
        private volatile bool _failed;

        private Writer(SafeFileHandle device, IOutputReport? output, Bus bus, int outputLength, int featureLength)
        {
            _device = device;
            _writes = output is null ? null : new OutputWrites(output);
            _bus = bus;
            _outputLength = outputLength;
            _featureLength = featureLength;
            _thread = new Thread(Write) { IsBackground = true, Name = "padengine hid writer" };
            _thread.Start();
        }

        /// <summary>Whether a write has failed, as when Windows refuses the report: the next is
        /// still tried.</summary>
        public bool Failed => _failed;

        /// <summary>Opens the pad at <paramref name="path"/> for writing and starts the thread, or
        /// returns null when the pad will not open, as when another program holds it
        /// exclusively.</summary>
        public static Writer? Open(string path, IOutputReport? output, Bus bus, int outputLength, int featureLength)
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

            return new Writer(device, output, bus, outputLength, featureLength);
        }

        /// <summary>Changes what is set on the pad, and asks for the report that sets
        /// <paramref name="parts"/> (see <see cref="OutputWrites.Want"/>).</summary>
        public void Want(OutputParts parts, Action<OutputState> change)
        {
            _writes?.Want(parts, change);
            _asked.Set();
        }

        /// <summary>Asks for the triggers the engine set to go off (see
        /// <see cref="OutputWrites.PutBack"/>).</summary>
        public void PutBack()
        {
            _writes?.PutBack();
            _asked.Set();
        }

        /// <summary>Writes a whole report, its id first, after any handed before it: an output
        /// report, at the length Windows gives the pad's output reports, or with
        /// <paramref name="feature"/> a feature report, at the length it gives those.</summary>
        public void Send(byte[] report, bool feature = false)
        {
            _handed.Enqueue((report, feature));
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
                        bool stopping;
                        lock (_gate)
                        {
                            stopping = _stopping;
                        }

                        bool handed = false;
                        while (_handed.TryDequeue(out (byte[] Report, bool Feature) whole))
                        {
                            Write(whole.Report, whole.Feature);
                            handed = true;
                        }

                        OutputState? state = null;
                        IReadOnlyList<OutputParts> reports = _writes is null ? [] : _writes.Take(out state);
                        foreach (OutputParts parts in reports)
                        {
                            Send(report, pointer, state!, parts, feature, sequence++);
                        }

                        if (handed || reports.Count > 0)
                        {
                            continue;
                        }

                        if (stopping)
                        {
                            return;
                        }

                        _asked.WaitOne();
                    }
                }
            }
            catch (ObjectDisposedException)
            {
                // Closed while stopping.
            }
        }

        /// <summary>Writes the report that sets <paramref name="parts"/> from
        /// <paramref name="state"/>. A write that fails is not tried again: the next report asked
        /// for is.</summary>
        private unsafe void Send(byte[] report, byte* pointer, OutputState state, OutputParts parts, byte[] feature, int sequence)
        {
            Array.Clear(report);
            _writes!.Output.Write(report, _bus, state, parts, feature, sequence);
            if (!HidNative.WriteFile(_device, pointer, report.Length, out _, 0))
            {
                _failed = true;
            }
        }

        /// <summary>Writes a report handed whole, an output report through <c>WriteFile</c> or, with
        /// <paramref name="feature"/>, a feature report through <c>HidD_SetFeature</c>. A write
        /// that fails is not tried again, as
        /// <see cref="Send(byte[], byte*, OutputState, OutputParts, byte[], int)"/>'s is
        /// not.</summary>
        private unsafe void Write(byte[] whole, bool feature)
        {
            fixed (byte* pointer = whole)
            {
                bool written = feature
                    ? HidNative.HidD_SetFeature(_device, pointer, (uint)whole.Length) != 0
                    : HidNative.WriteFile(_device, pointer, whole.Length, out _, 0);
                if (!written)
                {
                    _failed = true;
                }
            }
        }

        /// <summary>The model's feature report as the pad gives it, its id first, or empty when
        /// the model has none or the read fails.</summary>
        private unsafe byte[] ReadFeature()
        {
            if (_writes?.Output.Feature is not byte id || _featureLength < 1)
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
