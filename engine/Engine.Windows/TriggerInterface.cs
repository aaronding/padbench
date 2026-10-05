using System.Collections.Concurrent;
using System.Diagnostics.CodeAnalysis;
using System.Runtime.InteropServices;
using Engine.Core;
using Microsoft.Win32.SafeHandles;

namespace Engine.Windows;

/// <summary>
/// The HID interface Windows gives an Xbox One or Series pad on a cable or the adapter, through
/// which the engine sets the pad's four motors (see <see cref="XboxTriggers"/>). Its path is marked
/// IG_, as every XInput pad's is, and its ids are 045e:02ff whichever pad it is, so the XInput
/// backend finds which slot's it is by <see cref="PressPairing{TSlot, TInterface}"/>. It is opened
/// shared, as the HID reader opens a pad: for reading, on a thread of its own that blocks in
/// ReadFile and notes each time a button goes down, by the button usages Windows' parser finds in
/// each report; and from its first write, for writing, through a <see cref="HidBackend.Writer"/>,
/// so the session never waits on the pad.
/// </summary>
internal sealed class TriggerInterface : IDisposable
{
    private readonly SafeFileHandle _device;
    private readonly nint _preparsed;
    private readonly int _reportLength;
    private volatile bool _stopping;
    private volatile bool _gone;
    private HidBackend.Writer? _writer;
    private bool _unwritable;

    private TriggerInterface(string path, SafeFileHandle device, nint preparsed, int reportLength)
    {
        Path = path;
        _device = device;
        _preparsed = preparsed;
        _reportLength = reportLength;
    }

    public string Path { get; }

    /// <summary>When a button went down on the pad, as read, for the backend to pair it by.</summary>
    public ConcurrentQueue<long> Presses { get; } = new();

    /// <summary>The read failed: the pad was unplugged or turned off.</summary>
    public bool Gone => _gone;

    /// <summary>The interface would not open for writing, or a write failed, as when Windows
    /// refuses the report, or the pad went before its read failed.</summary>
    public bool Refused => _unwritable || _writer?.Failed == true;

    /// <summary>
    /// Opens the interface at <paramref name="path"/> and starts reading it, if it is one an Xbox
    /// pad's motors are written through: its ids 045e:02ff and its descriptor declaring the report
    /// (see <see cref="XboxTriggers.Takes"/>). Returns null for any other, with
    /// <paramref name="declined"/> true where its ids were those but its descriptor was not.
    /// </summary>
    public static TriggerInterface? Open(string path, IEngineClock clock, out bool declined)
    {
        declined = false;

        // First with no access at all, which any HID interface allows, to ask what it is.
        HidNative.Attributes attributes = new() { Size = Marshal.SizeOf<HidNative.Attributes>() };
        using (SafeFileHandle query = HidNative.CreateFile(path, 0, HidNative.FileShareRead | HidNative.FileShareWrite, 0, HidNative.OpenExisting, 0, 0))
        {
            if (query.IsInvalid || HidNative.HidD_GetAttributes(query, ref attributes) == 0)
            {
                return null;
            }
        }

        if (attributes.VendorId != XboxTriggers.Vendor || attributes.ProductId != XboxTriggers.InterfaceProduct)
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
        if (device.IsInvalid || HidNative.HidD_GetPreparsedData(device, out nint preparsed) == 0)
        {
            device.Dispose();
            return null;
        }

        var ids = new SortedSet<byte>();
        bool parsed = HidNative.HidP_GetCaps(preparsed, out HidNative.Caps caps) == HidNative.HidpStatusSuccess;
        if (parsed)
        {
            HidBackend.ReadReportIds(HidNative.HidpOutput, caps.NumberOutputButtonCaps, preparsed, buttons: true, ids);
            HidBackend.ReadReportIds(HidNative.HidpOutput, caps.NumberOutputValueCaps, preparsed, buttons: false, ids);
        }

        if (!parsed || caps.InputReportByteLength < 2 || !XboxTriggers.Takes(caps.OutputReportByteLength, ids))
        {
            declined = parsed;
            _ = HidNative.HidD_FreePreparsedData(preparsed);
            device.Dispose();
            return null;
        }

        var found = new TriggerInterface(path, device, preparsed, caps.InputReportByteLength);
        var thread = new Thread(() => found.Read(clock))
        {
            IsBackground = true,
            Name = "padengine xbox triggers",
        };
        thread.Start();
        return found;
    }

    /// <summary>Hands the writer the report that sets the pad's four motors, each from 0 to 65535,
    /// opening the writer on the first; the writer writes it on its own thread.</summary>
    public bool TrySend(ushort strong, ushort weak, ushort leftTrigger, ushort rightTrigger, [NotNullWhen(false)] out string? failure)
    {
        if (_stopping || _gone)
        {
            failure = "the pad is gone";
            return false;
        }

        _writer ??= HidBackend.Writer.Open(Path, output: null, Bus.Usb, XboxTriggers.ReportLength, featureLength: 0);
        if (_writer is null)
        {
            _unwritable = true;
            failure = "the pad's HID interface would not open for writing";
            return false;
        }

        byte[] report = new byte[XboxTriggers.ReportLength];
        XboxTriggers.Write(report, strong, weak, leftTrigger, rightTrigger);
        _writer.Send(report);
        failure = null;
        return true;
    }

    public void Dispose()
    {
        // The thread may be blocked in ReadFile; the handle closes once that read returns, and the
        // thread, a background one, then stops, or goes with the process.
        _stopping = true;
        _device.Dispose();

        // The writer first writes the last report it was handed, such as the motors' stop.
        _writer?.Dispose();
    }

    private unsafe void Read(IEngineClock clock)
    {
        byte[] buffer = new byte[_reportLength];
        uint most = Math.Max(1u, HidNative.HidP_MaxUsageListLength(HidNative.HidpInput, HidNative.ButtonPage, _preparsed));
        ushort[] held = new ushort[most];
        ushort[] before = new ushort[most];
        int heldBefore = 0;
        try
        {
            fixed (byte* report = buffer)
            fixed (ushort* usages = held)
            {
                while (!_stopping)
                {
                    if (!HidNative.ReadFile(_device, report, buffer.Length, out int read, 0) || read < 1)
                    {
                        break;
                    }

                    long t = clock.Now;
                    uint count = most;
                    int status = HidNative.HidP_GetUsages(
                        HidNative.HidpInput,
                        HidNative.ButtonPage,
                        0,
                        usages,
                        ref count,
                        _preparsed,
                        report,
                        (uint)buffer.Length);
                    if (status != HidNative.HidpStatusSuccess)
                    {
                        continue;
                    }

                    // A press is a button down now that was not in the report before.
                    ReadOnlySpan<ushort> down = held.AsSpan(0, (int)count);
                    foreach (ushort usage in down)
                    {
                        if (!before.AsSpan(0, heldBefore).Contains(usage))
                        {
                            Presses.Enqueue(t);
                            break;
                        }
                    }

                    down.CopyTo(before);
                    heldBefore = down.Length;
                }
            }
        }
        catch (ObjectDisposedException)
        {
            // Closed while stopping.
        }
        finally
        {
            // Only this thread reads with the parsed descriptor, so it lets it go as it stops.
            _ = HidNative.HidD_FreePreparsedData(_preparsed);
        }

        _gone = true;
    }
}
