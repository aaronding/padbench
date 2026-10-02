namespace Engine.Core.Hid;

/// <summary>
/// What the engine has set on one pad through its output report, and the parts of the report not
/// yet written, between the session's thread, which asks for writes, and the thread that writes
/// to the pad, which takes them. Parts asked for faster than the pad takes them are written
/// together, from what was set last, as web/src/lib/input/hid/reader.ts writes them for WebHID.
/// A model whose light bar must be handed over gets the report that does it before the first
/// light.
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
    /// <paramref name="parts"/>, beside whatever was asked for and not yet taken.</summary>
    public void Want(OutputParts parts, Action<OutputState> change)
    {
        ArgumentNullException.ThrowIfNull(change);
        lock (_gate)
        {
            change(_state);
            _wanted |= parts;
        }
    }

    /// <summary>Asks for the lights set on the pad to go out and the trigger effects set on it to
    /// go off, each only where the engine set it.</summary>
    public void PutBack()
    {
        lock (_gate)
        {
            if (_state.Light is not null)
            {
                _state.Light = (0, 0, 0);
                _wanted |= OutputParts.Light;
            }

            if (_state.Players is not (null or 0))
            {
                _state.Players = 0;
                _wanted |= OutputParts.Players;
            }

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
    /// bar's hand-over before the first report that sets a light, where the model needs one.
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

        if (_lightReady || !Output.Sets.Setup || (wanted & (OutputParts.Light | OutputParts.Players)) == 0)
        {
            return [wanted];
        }

        _lightReady = true;
        return [OutputParts.Setup, wanted];
    }
}
