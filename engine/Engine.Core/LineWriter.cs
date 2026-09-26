using System.Buffers;
using System.Collections.Concurrent;
using System.Text.Json;

namespace Engine.Core;

/// <summary>Where the session sends its lines.</summary>
public interface IMessageOutput
{
    void Send(EngineMessage message);
}

/// <summary>
/// The only thing that writes stdout: one thread, fed by an unbounded queue, so a slow pipe never
/// stalls whoever sends a line, and lines never interleave. It numbers each line as it writes it,
/// so <c>seq</c> follows the order lines reach the pipe, from 1.
///
/// Each line is UTF-8 without a byte-order mark, ended by a single LF. Lines that are already
/// queued are written together and flushed once, so a burst, such as an attach's snapshot, costs
/// one write to the pipe.
///
/// A message belongs to the writer once sent: it sets the message's seq, and its sender must not
/// touch it or any array in it again.
/// </summary>
public sealed class LineWriter : IMessageOutput, IDisposable
{
    private const int FlushAt = 64 * 1024;

    private readonly BlockingCollection<EngineMessage> _queue = new(new ConcurrentQueue<EngineMessage>());
    private readonly Stream _output;
    private readonly ArrayBufferWriter<byte> _buffer = new(FlushAt);
    private readonly Utf8JsonWriter _json;
    private readonly Thread _thread;
    private long _seq;
    private bool _broken;

    public LineWriter(Stream output)
    {
        _output = output;
        _json = new Utf8JsonWriter(_buffer);
        _thread = new Thread(Run) { IsBackground = true, Name = "padengine writer" };
        _thread.Start();
    }

    public void Send(EngineMessage message) => _queue.Add(message);

    /// <summary>Writes every line already sent, then stops the thread. Nothing may be sent
    /// after.</summary>
    public void Complete()
    {
        if (!_queue.IsAddingCompleted)
        {
            _queue.CompleteAdding();
        }

        _thread.Join();
    }

    public void Dispose()
    {
        Complete();
        _json.Dispose();
        _queue.Dispose();
    }

    private void Run()
    {
        while (_queue.TryTake(out EngineMessage? message, Timeout.Infinite))
        {
            Write(message);
            while (_buffer.WrittenCount < FlushAt && _queue.TryTake(out message))
            {
                Write(message);
            }

            Flush();
        }
    }

    private void Write(EngineMessage message)
    {
        message.Seq = ++_seq;
        _json.Reset();
        JsonSerializer.Serialize(_json, message, ProtocolJson.Default.EngineMessage);
        _json.Flush();
        _buffer.GetSpan(1)[0] = (byte)'\n';
        _buffer.Advance(1);
    }

    private void Flush()
    {
        // Once the pipe is gone, so is the host that read it; the lines left have nowhere to go,
        // and the engine stops when its stdin closes too.
        if (!_broken)
        {
            try
            {
                _output.Write(_buffer.WrittenSpan);
                _output.Flush();
            }
            catch (IOException)
            {
                _broken = true;
            }
        }

        _buffer.ResetWrittenCount();
    }
}
