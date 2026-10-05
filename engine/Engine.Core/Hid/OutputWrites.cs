namespace Engine.Core.Hid;

/// <summary>
/// What the engine has set on one pad through its output report, and the parts of the report not
/// yet written, between the session's thread, which asks for writes, and the thread that writes
/// to the pad, which takes them. Parts asked for faster than the pad takes them are written
/// together, from what was set last, as web/src/lib/input/hid/reader.ts writes them for WebHID.
/// A model whose light bar must be handed over gets the report that does it before the first
/// colour, and player lights set alone get nothing before them.
/// </summary>
public sealed class OutputWrites(IOutputReport output)
{
    private readonly Lock _gate = new();
    private readonly OutputState _state = new();
    private OutputParts _wanted;

    /// <summary>Whether the light bar has been handed over. The writing thread's alone.</summary>
    private bool _lightReady;

    public IOutputReport Output { get; } = output;

    /// <summary>Changes what is set on the pad, and asks for the report that sets
    /// <paramref name="parts"/>, beside whatever was asked for and not yet taken. The motors and
    /// the hand-back to the pad's audio undo each other, so of the two the later asked for is
    /// written.</summary>
    public void Want(OutputParts parts, Action<OutputState> change)
    {
        ArgumentNullException.ThrowIfNull(change);
        lock (_gate)
        {
            change(_state);
            if (parts.HasFlag(OutputParts.Audio))
            {
                _wanted &= ~OutputParts.Motors;
            }

            if (parts.HasFlag(OutputParts.Motors))
            {
                _wanted &= ~OutputParts.Audio;
            }

            _wanted |= parts;
        }
    }

    /// <summary>Asks for the trigger effects set on the pad to go off, each only where the engine
    /// set it. The lights stay as the engine set them, since no Sony pad says what they showed
    /// before.</summary>
    public void PutBack()
    {
        lock (_gate)
        {
            if (_state.Left is { } left && left[0] != TriggerEffect.Off[0])
            {
                _state.Left = TriggerEffect.Off.ToArray();
                _wanted |= OutputParts.Left;
            }

            if (_state.Right is { } right && right[0] != TriggerEffect.Off[0])
            {
                _state.Right = TriggerEffect.Off.ToArray();
                _wanted |= OutputParts.Right;
            }
        }
    }

    /// <summary>
    /// Takes the reports to write now, in order, each the parts it sets, with what is set on the
    /// pad to write them from: none when nothing was asked for since the last take; the light
    /// bar's hand-over before the first report that sets a colour, where the model needs one,
    /// which the colour then lights again; and none before player lights set alone, which leave
    /// the light bar as it is.
    /// </summary>
    public IReadOnlyList<OutputParts> Take(out OutputState state)
    {
        OutputParts wanted;
        lock (_gate)
        {
            wanted = _wanted;
            _wanted = OutputParts.None;
            state = _state with { };
        }

        if (wanted == OutputParts.None)
        {
            return [];
        }

        if (_lightReady || !Output.Sets.Setup || !wanted.HasFlag(OutputParts.Light))
        {
            return [wanted];
        }

        _lightReady = true;
        return [OutputParts.Setup, wanted];
    }
}
