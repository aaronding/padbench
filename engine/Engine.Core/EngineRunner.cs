namespace Engine.Core;

/// <summary>
/// A whole engine over two streams: commands in, protocol lines out. The program runs it on stdin
/// and stdout, and the tests on in-memory pipes.
///
/// Three threads, each with one job:
/// - the caller's reads stdin, stamps each line and hands it on, so a command's time is taken as
///   it arrives, however busy the session is;
/// - the session loop polls the backend at its pace, carries out commands, sends batches and rates
///   and stops rumbles when they are due; everything that makes a line happens here;
/// - the writer serializes and writes every line.
///
/// The engine stops when stdin closes, which is how the host tells it to: every command read
/// before then is still carried out and answered, and every line is written, before
/// <see cref="Run"/> returns.
/// </summary>
public static class EngineRunner
{
    /// <summary>How long the loop waits between rounds when there is no backend to poll.</summary>
    private const int IdleIntervalMs = 16;

    /// <summary>Runs until <paramref name="input"/> ends. The backend and the keyboard capture are
    /// the engine's from then on: the loop disposes them as it stops, once it has turned off every
    /// pad still rumbling through <paramref name="outputs"/>, which is usually the backend itself,
    /// and put out the lights and set off the triggers it set.</summary>
    public static void Run(
        Stream input,
        Stream output,
        IInputBackend? backend,
        IEngineClock clock,
        IKeyboardCapture? keyboard = null,
        IPadOutputs? outputs = null)
    {
        ArgumentNullException.ThrowIfNull(input);
        ArgumentNullException.ThrowIfNull(output);
        ArgumentNullException.ThrowIfNull(clock);

        using var writer = new LineWriter(output);
        var session = new EngineSession(
            writer,
            clock,
            EngineProtocol.NewSessionId(),
            EngineProtocol.EngineVersion,
            keyboard,
            outputs);
        using var loop = new SessionLoop(session, backend, keyboard);

        var reader = new CommandLineReader(input, clock);
        try
        {
            while (reader.TryRead(out CommandLine line))
            {
                loop.Post(line);
            }
        }
        catch (IOException)
        {
            // A broken stdin means the host is gone, the same as a closed one.
        }

        loop.Stop();
        writer.Complete();
    }

    private sealed class SessionLoop : IDisposable
    {
        private readonly EngineSession _session;
        private readonly IInputBackend? _backend;
        private readonly IKeyboardCapture? _keyboard;
        private readonly Queue<CommandLine> _lines = new();
        private readonly Lock _gate = new();
        private readonly AutoResetEvent _wake = new(false);
        private readonly Thread _thread;
        private bool _stopping;

        public SessionLoop(EngineSession session, IInputBackend? backend, IKeyboardCapture? keyboard)
        {
            _session = session;
            _backend = backend;
            _keyboard = keyboard;
            _thread = new Thread(Run) { IsBackground = true, Name = "padengine session" };
            _thread.Start();
        }

        public void Post(CommandLine line)
        {
            lock (_gate)
            {
                _lines.Enqueue(line);
            }

            _wake.Set();
        }

        public void Stop()
        {
            lock (_gate)
            {
                _stopping = true;
            }

            _wake.Set();
            _thread.Join();
        }

        public void Dispose() => _wake.Dispose();

        private void Run()
        {
            try
            {
                _keyboard?.Start(_wake);
                _backend?.Start(_session, _wake);
                while (true)
                {
                    // Read together, so a stop is only seen once every line posted before it has
                    // been taken.
                    bool stopping;
                    CommandLine[] lines;
                    lock (_gate)
                    {
                        stopping = _stopping;
                        lines = _lines.Count == 0 ? [] : [.. _lines];
                        _lines.Clear();
                    }

                    foreach (CommandLine line in lines)
                    {
                        _session.Handle(line);
                    }

                    if (stopping)
                    {
                        return;
                    }

                    _backend?.Poll(_session);
                    _session.Tick();

                    // A posted line wakes the loop at once, so an answer never waits for the next
                    // poll.
                    if (_backend is null)
                    {
                        _wake.WaitOne(IdleIntervalMs);
                    }
                    else
                    {
                        _backend.WaitForPoll(_wake);
                    }
                }
            }
            finally
            {
                // Before the backends go, while they can still reach the pads.
                _session.PutBack();
                _backend?.Dispose();
                _keyboard?.Dispose();
            }
        }
    }
}
