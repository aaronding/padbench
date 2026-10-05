using System.Collections.Concurrent;
using System.Runtime.InteropServices;
using Engine.Core;
using static Engine.Windows.AudioNative;

namespace Engine.Windows;

/// <summary>
/// Plays tones on a DualSense's actuators over USB, as sound (see docs/plan.md, The DualSense's
/// haptics). Over USB the pad is also a USB audio device, whose third and fourth channels drive its
/// left and right actuators with whatever wave they are given; this plays the pad's
/// <see cref="ToneWave"/> on them through WASAPI in shared mode, at the format Windows mixes the
/// pad's endpoint in. That has four channels only once the pad's speakers are set to Quadraphonic:
/// in stereo, Windows would fold the actuators' channels into the speaker, so a pad mixed in fewer
/// plays no tones, and the reader declares none.
///
/// A pad is matched to its endpoint by the container id Windows gives every device node of one
/// physical device, which the pad's HID interface and its audio endpoint share. The reader asks for
/// the containers of the DualSenses it reads over USB to be watched, and every two seconds the
/// playback endpoints are looked at again, so a pad set to Quadraphonic since, or unplugged, is
/// seen.
///
/// Every call into Windows' audio is made on a thread of this one's own, in the multithreaded
/// apartment, which also fills each playing endpoint's buffer as Windows asks for more. A stream
/// opens on a pad's first tone and closes once the tone has been silent for a second, so it holds
/// the pad's audio only while the motor test plays on it. What goes wrong is queued for the reader
/// to log.
/// </summary>
internal sealed class PadAudio : IDisposable
{
    private const int LookIntervalMs = 2000;
    private const long LingerMs = 1000;

    /// <summary>The buffer each stream asks Windows for, in hundreds of nanoseconds: 40 ms.</summary>
    private const long BufferDuration = 400_000;

    /// <summary>AUDCLNT_E_DEVICE_INVALIDATED: the endpoint went away, or changed its format.</summary>
    private const int DeviceInvalidated = unchecked((int)0x88890004);

    private static readonly Guid EnumeratorId = new("A95664D2-9614-4F35-A746-DE8DB63617E6");

    private readonly Lock _gate = new();
    private readonly HashSet<Guid> _watched = [];
    private readonly Dictionary<Guid, ToneWave> _waves = [];
    private readonly AutoResetEvent _wake = new(false);
    private readonly Thread _thread;
    private volatile bool _stopping;
    private volatile bool _lookNow;
    private volatile Dictionary<Guid, Endpoint> _found = [];

    public PadAudio()
    {
        _thread = new Thread(Run) { IsBackground = true, Name = "padengine audio" };
        _thread.Start();
    }

    /// <summary>A watched pad's endpoint as last looked at: how many channels Windows mixes it in,
    /// and whether this plays on it, at four channels in a format it fills.</summary>
    public readonly record struct Endpoint(int Channels, bool Plays);

    /// <summary>What went wrong on the audio thread, each a sentence for the log.</summary>
    public ConcurrentQueue<string> Problems { get; } = new();

    /// <summary>Looks for the endpoint of the pad in <paramref name="container"/>, from the next
    /// look on.</summary>
    public void Watch(Guid container)
    {
        lock (_gate)
        {
            if (!_watched.Add(container))
            {
                return;
            }
        }

        _lookNow = true;
        _wake.Set();
    }

    /// <summary>Stops looking for the pad in <paramref name="container"/>, and stops its tone.</summary>
    public void Forget(Guid container)
    {
        lock (_gate)
        {
            _watched.Remove(container);
            _waves.Remove(container);
        }

        _wake.Set();
    }

    /// <summary>The endpoint of the pad in <paramref name="container"/> at the last look, or null
    /// where none was found.</summary>
    public Endpoint? Found(Guid container) => _found.TryGetValue(container, out Endpoint endpoint) ? endpoint : null;

    /// <summary>Hands the pad in <paramref name="container"/> a tone, which the audio thread plays
    /// from its next buffer, opening the pad's stream for it; false where the last look found no
    /// endpoint it plays on.</summary>
    public bool Play(Guid container, ToneSide side, int hz, int amplitude)
    {
        if (Found(container) is not { Plays: true })
        {
            return false;
        }

        ToneWave? wave;
        lock (_gate)
        {
            if (!_waves.TryGetValue(container, out wave))
            {
                wave = new ToneWave();
                _waves.Add(container, wave);
            }
        }

        wave.Set(side, hz, amplitude);
        _wake.Set();
        return true;
    }

    /// <summary>Silences the pad's tone, if it plays one.</summary>
    public void Silence(Guid container)
    {
        ToneWave? wave;
        lock (_gate)
        {
            _waves.TryGetValue(container, out wave);
        }

        wave?.Silence();
        _wake.Set();
    }

    public void Dispose()
    {
        _stopping = true;
        _wake.Set();

        // The thread stops every stream as it ends; one stuck in Windows is left to the process.
        if (_thread.Join(500))
        {
            _wake.Dispose();
        }
    }

    private void Run()
    {
        if (CoInitializeEx(0, MultiThreaded) < 0)
        {
            Problems.Enqueue("Windows' audio would not start on the engine's audio thread, so no DualSense's audio plays tones.");
            return;
        }

        IMMDeviceEnumerator? enumerator = null;
        var devices = new Dictionary<Guid, IMMDevice>();
        var streams = new Dictionary<Guid, Stream>();
        try
        {
            if (CoCreateInstance(EnumeratorClass, 0, ClassContextAll, EnumeratorId, out nint instance) < 0
                || Wrap<IMMDeviceEnumerator>(instance) is not { } found)
            {
                Problems.Enqueue("Windows would not list its playback devices, so no DualSense's audio plays tones.");
                return;
            }

            enumerator = found;
            long lookAt = 0;
            while (!_stopping)
            {
                // A pad newly watched is looked for at once, not at the next look.
                if (_lookNow || Environment.TickCount64 >= lookAt)
                {
                    _lookNow = false;
                    Look(enumerator, devices);
                    lookAt = Environment.TickCount64 + LookIntervalMs;
                }

                (Guid Container, ToneWave Wave)[] waves;
                lock (_gate)
                {
                    waves = [.. _waves.Select(pair => (pair.Key, pair.Value))];
                }

                Play(waves, devices, streams);
                WaitHandle[] handles = [_wake, .. streams.Values.Select(stream => stream.Ready)];
                _ = WaitHandle.WaitAny(handles, (int)Math.Clamp(lookAt - Environment.TickCount64, 1, LookIntervalMs));
            }
        }
        finally
        {
            foreach (Stream stream in streams.Values)
            {
                stream.Dispose();
            }

            Release(enumerator);
            CoUninitialize();
        }
    }

    /// <summary>
    /// Looks at every active playback endpoint, keeping each watched pad's, and publishes what each
    /// was found to be. The endpoints, their list and their property stores are left to the
    /// collector to let go of: the wrappers the generated marshalling hands back may be shared, so
    /// only an audio client, which holds the pad's audio, is let go of at once.
    /// </summary>
    private void Look(IMMDeviceEnumerator enumerator, Dictionary<Guid, IMMDevice> devices)
    {
        HashSet<Guid> watched;
        lock (_gate)
        {
            watched = [.. _watched];
        }

        devices.Clear();
        var found = new Dictionary<Guid, Endpoint>();
        if (watched.Count > 0
            && enumerator.EnumAudioEndpoints(Render, DeviceStateActive, out IMMDeviceCollection? collection) >= 0
            && collection is not null)
        {
            if (collection.GetCount(out uint count) >= 0)
            {
                for (uint i = 0; i < count; i++)
                {
                    if (collection.Item(i, out IMMDevice? device) < 0 || device is null)
                    {
                        continue;
                    }

                    if (ContainerOf(device) is Guid container && watched.Contains(container) && !devices.ContainsKey(container))
                    {
                        devices.Add(container, device);
                        found.Add(container, Describe(device));
                    }
                }
            }
        }

        _found = found;
    }

    /// <summary>The container of the device behind an endpoint, from its property store.</summary>
    private static unsafe Guid? ContainerOf(IMMDevice device)
    {
        if (device.OpenPropertyStore(StorageRead, out IPropertyStore? store) < 0
            || store is null
            || store.GetValue(ContainerId, out PropVariant value) < 0)
        {
            return null;
        }

        try
        {
            return value.Type == VariantClsid && value.Value != 0 ? *(Guid*)value.Value : null;
        }
        finally
        {
            _ = PropVariantClear(ref value);
        }
    }

    /// <summary>How many channels Windows mixes an endpoint in, and whether this plays on it.</summary>
    private static Endpoint Describe(IMMDevice device)
    {
        IAudioClient? client = Activate(device);
        if (client is null)
        {
            return new Endpoint(0, Plays: false);
        }

        try
        {
            if (client.GetMixFormat(out nint format) < 0 || format == 0)
            {
                return new Endpoint(0, Plays: false);
            }

            try
            {
                Format mix = Format.Of(format);
                return new Endpoint(mix.Channels, mix.Plays);
            }
            finally
            {
                Marshal.FreeCoTaskMem(format);
            }
        }
        finally
        {
            Release(client);
        }
    }

    private static IAudioClient? Activate(IMMDevice device) =>
        device.Activate(AudioClientId, ClassContextAll, 0, out nint instance) < 0 ? null : Wrap<IAudioClient>(instance);

    /// <summary>Opens a stream for each pad whose tone plays and has none, fills every stream, and
    /// closes those whose tone has been silent a while, or whose pad is gone.</summary>
    private void Play((Guid Container, ToneWave Wave)[] waves, Dictionary<Guid, IMMDevice> devices, Dictionary<Guid, Stream> streams)
    {
        foreach ((Guid container, ToneWave wave) in waves)
        {
            if (streams.ContainsKey(container) || wave.Silent || !devices.TryGetValue(container, out IMMDevice? device))
            {
                continue;
            }

            Stream? stream = Stream.Open(device, wave, out string? failure);
            if (stream is null)
            {
                Problems.Enqueue($"A DualSense's audio would not play its tone: {failure}.");

                // Not tried again until it is asked for again.
                wave.Silence();
                continue;
            }

            streams.Add(container, stream);
        }

        foreach ((Guid container, Stream stream) in streams.ToArray())
        {
            bool asked = waves.Any(entry => entry.Container == container && ReferenceEquals(entry.Wave, stream.Wave));
            int filled = asked ? stream.Fill() : 0;
            if (filled < 0)
            {
                Problems.Enqueue(filled == DeviceInvalidated
                    ? "A DualSense's audio went away while it played, as when the pad is unplugged or its speakers set otherwise."
                    : $"A DualSense's audio stopped while it played, Windows saying 0x{filled:x8}.");
            }

            if (filled < 0 || !asked || stream.SilentFor() >= LingerMs)
            {
                stream.Dispose();
                streams.Remove(container);
            }
        }
    }

    /// <summary>The format Windows mixes an endpoint in, from its WAVEFORMATEX, and the
    /// WAVEFORMATEXTENSIBLE around it where it has one: its channels, its rate, and whether its
    /// samples are 32-bit floats or 16-bit integers, the two this fills; the extensible format's
    /// subtype follows its channel mask, at byte 24.</summary>
    private readonly record struct Format(int Channels, int Rate, bool Float, bool Plays)
    {
        public static unsafe Format Of(nint format)
        {
            byte* at = (byte*)format;
            ushort tag = *(ushort*)at;
            ushort channels = *(ushort*)(at + 2);
            uint rate = *(uint*)(at + 4);
            ushort bits = *(ushort*)(at + 14);
            ushort extra = *(ushort*)(at + 16);
            bool extensible = tag == FormatExtensible && extra >= 22;
            Guid subtype = extensible ? *(Guid*)(at + 24) : Guid.Empty;
            bool floats = bits == 32 && (tag == FormatFloat || (extensible && subtype == SubtypeFloat));
            bool shorts = bits == 16 && (tag == FormatPcm || (extensible && subtype == SubtypePcm));

            // Four channels, whichever speakers Windows names them, are the pad's own four in
            // order, so the actuators are the third and fourth.
            return new Format(channels, (int)rate, floats, channels == 4 && (floats || shorts) && rate > 0);
        }
    }

    /// <summary>One pad's shared-mode stream, filled from its tone each time Windows signals that
    /// it has room.</summary>
    private sealed class Stream : IDisposable
    {
        private readonly IAudioClient _client;
        private readonly IAudioRenderClient _render;
        private readonly uint _frames;
        private readonly Format _format;
        private long _silentSince = -1;

        private Stream(IAudioClient client, IAudioRenderClient render, uint frames, Format format, ToneWave wave, AutoResetEvent ready)
        {
            _client = client;
            _render = render;
            _frames = frames;
            _format = format;
            Wave = wave;
            Ready = ready;
        }

        public ToneWave Wave { get; }

        /// <summary>Set by Windows each time the stream has room for more.</summary>
        public AutoResetEvent Ready { get; }

        /// <summary>Opens and starts a stream on an endpoint at the format Windows mixes it in,
        /// silence first, or returns null, with <paramref name="failure"/> saying why.</summary>
        public static unsafe Stream? Open(IMMDevice device, ToneWave wave, out string? failure)
        {
            IAudioClient? client = Activate(device);
            if (client is null)
            {
                failure = "Windows would not open it";
                return null;
            }

            var ready = new AutoResetEvent(false);
            IAudioRenderClient? render = null;
            bool opened = false;
            try
            {
                if (client.GetMixFormat(out nint mix) < 0 || mix == 0)
                {
                    failure = "Windows gave no format for it";
                    return null;
                }

                Format format;
                int hr;
                try
                {
                    format = Format.Of(mix);
                    if (!format.Plays)
                    {
                        failure = $"Windows mixes it in {format.Channels} channels, where its actuators need four";
                        return null;
                    }

                    hr = client.Initialize(SharedMode, EventCallback, BufferDuration, 0, mix, 0);
                }
                finally
                {
                    Marshal.FreeCoTaskMem(mix);
                }

                uint frames = 0;
                nint service = 0;
                if (hr >= 0)
                {
                    hr = client.SetEventHandle(ready.SafeWaitHandle.DangerousGetHandle());
                }

                if (hr >= 0)
                {
                    hr = client.GetBufferSize(out frames);
                }

                if (hr >= 0)
                {
                    hr = client.GetService(RenderClientId, out service);
                }

                if (hr < 0 || (render = Wrap<IAudioRenderClient>(service)) is null)
                {
                    failure = $"Windows would not play to it, saying 0x{hr:x8}";
                    return null;
                }

                // A buffer of silence first, so the stream starts with no gap.
                hr = render.GetBuffer(frames, out _);
                if (hr >= 0)
                {
                    hr = render.ReleaseBuffer(frames, BufferSilent);
                }

                if (hr >= 0)
                {
                    hr = client.Start();
                }

                if (hr < 0)
                {
                    failure = $"Windows would not start it, saying 0x{hr:x8}";
                    return null;
                }

                opened = true;
                failure = null;
                return new Stream(client, render, frames, format, wave, ready);
            }
            finally
            {
                if (!opened)
                {
                    Release(render);
                    Release(client);
                    ready.Dispose();
                }
            }
        }

        /// <summary>Fills what the stream has room for from its tone: the frames filled, or a
        /// failing HRESULT where the endpoint went away.</summary>
        public unsafe int Fill()
        {
            int hr = _client.GetCurrentPadding(out uint padding);
            if (hr < 0)
            {
                return hr;
            }

            uint frames = _frames - Math.Min(padding, _frames);
            if (frames == 0)
            {
                return 0;
            }

            hr = _render.GetBuffer(frames, out nint data);
            if (hr < 0)
            {
                return hr;
            }

            int samples = (int)frames * _format.Channels;
            if (_format.Float)
            {
                Wave.Fill(new Span<float>((void*)data, samples), _format.Channels, _format.Rate);
            }
            else
            {
                Wave.Fill(new Span<short>((void*)data, samples), _format.Channels, _format.Rate);
            }

            hr = _render.ReleaseBuffer(frames, 0);
            if (Wave.Silent)
            {
                _silentSince = _silentSince < 0 ? Environment.TickCount64 : _silentSince;
            }
            else
            {
                _silentSince = -1;
            }

            return hr < 0 ? hr : (int)frames;
        }

        /// <summary>How long its tone has been silent, in milliseconds, or 0 while it plays.</summary>
        public long SilentFor() => _silentSince < 0 ? 0 : Environment.TickCount64 - _silentSince;

        public void Dispose()
        {
            _ = _client.Stop();
            Release(_render);
            Release(_client);
            Ready.Dispose();
        }
    }
}
