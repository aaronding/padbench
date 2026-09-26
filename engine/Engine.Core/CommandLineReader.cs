using System.Text.Unicode;

namespace Engine.Core;

/// <summary>What the reader made of one line.</summary>
public enum LineStatus
{
    /// <summary>A line within the limit, of valid UTF-8, in <see cref="CommandLine.Bytes"/>.</summary>
    Complete,

    /// <summary>Over <see cref="EngineProtocol.MaxCommandBytes"/>: skipped through its LF, and
    /// its bytes are not kept.</summary>
    TooLong,

    /// <summary>Within the limit, but not UTF-8, so it cannot be JSON.</summary>
    InvalidUtf8,
}

/// <summary>One line of stdin, without its LF, and the engine time it was read at.</summary>
public readonly record struct CommandLine(long ReadAt, LineStatus Status, byte[] Bytes);

/// <summary>
/// Splits stdin into lines, as bytes: a line is everything before an LF, so a CR before it stays
/// part of the line and counts toward the limit, as the contract says (JSON reads it as
/// whitespace). A line over the limit is never held in memory, whatever its length: the reader
/// stops keeping it at the limit and skips on to its LF.
///
/// Each line is stamped with the engine time its LF arrived: the time the read that returned it
/// came back. That is as close as the engine can get to when the host wrote it, and it is the
/// time a clock answer reports, so the page's offset measures the pipe too.
///
/// At EOF, a last line with no LF is still a line, since the host may close stdin straight after
/// writing it; an empty one is nothing.
/// </summary>
public sealed class CommandLineReader(Stream input, IEngineClock clock)
{
    private readonly byte[] _buffer = new byte[8192];
    private readonly byte[] _line = new byte[EngineProtocol.MaxCommandBytes];
    private int _start;
    private int _end;
    private int _length;
    private bool _tooLong;
    private bool _pending;
    private long _readAt;
    private bool _ended;

    /// <summary>Reads the next line, blocking until one arrives. False at EOF.</summary>
    public bool TryRead(out CommandLine line)
    {
        while (true)
        {
            if (_start < _end)
            {
                ReadOnlySpan<byte> unread = _buffer.AsSpan(_start, _end - _start);
                int lf = unread.IndexOf((byte)'\n');
                Keep(lf < 0 ? unread : unread[..lf]);
                if (lf >= 0)
                {
                    _start += lf + 1;
                    line = Finish();
                    return true;
                }

                _start = _end;
            }

            if (_ended)
            {
                line = default;
                return false;
            }

            int read = input.Read(_buffer);
            _readAt = clock.Now;
            _start = 0;
            _end = read;
            if (read == 0)
            {
                _ended = true;
                if (_pending)
                {
                    line = Finish();
                    return true;
                }
            }
        }
    }

    private void Keep(ReadOnlySpan<byte> bytes)
    {
        _pending |= bytes.Length > 0;
        if (_tooLong)
        {
            return;
        }

        if (_length + bytes.Length > _line.Length)
        {
            _tooLong = true;
            return;
        }

        bytes.CopyTo(_line.AsSpan(_length));
        _length += bytes.Length;
    }

    private CommandLine Finish()
    {
        ReadOnlySpan<byte> bytes = _line.AsSpan(0, _length);
        CommandLine line = _tooLong
            ? new CommandLine(_readAt, LineStatus.TooLong, [])
            : Utf8.IsValid(bytes)
                ? new CommandLine(_readAt, LineStatus.Complete, bytes.ToArray())
                : new CommandLine(_readAt, LineStatus.InvalidUtf8, []);
        _length = 0;
        _tooLong = false;
        _pending = false;
        return line;
    }
}
