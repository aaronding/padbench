using System.Diagnostics.CodeAnalysis;

namespace Engine.Core;

/// <summary>
/// The rumble command's limits, and how the session reaches a pad's motors. A rumble names a
/// device by its id, but runs on the physical pad behind it, which may be declared again under a
/// new id while it rumbles, as a Bluetooth DualSense is when the rumble's own write switches it to
/// its full report; so the session asks for the pad's <see cref="IRumbleTarget"/> once, and keeps
/// the target, not the id, until the rumble stops.
/// </summary>
public static class Rumble
{
    /// <summary>The longest rumble a command may ask for, in microseconds.</summary>
    public const long MaxDurationUs = 5_000_000;
}

/// <summary>
/// Finds the physical pad behind a device id, to rumble it, such as an XInput slot or a HID pad's
/// reader on Windows. The session calls it from its own thread, which also drives the backends,
/// so a backend that rumbles its own pads needs no locks for it. Tests use a fake one.
/// </summary>
public interface IRumble
{
    /// <summary>The pad the device with this id is read from, or null when this cannot rumble it.
    /// The same pad gives the same target under every id it is declared with.</summary>
    IRumbleTarget? Find(long id);
}

/// <summary>One physical pad's two motors.</summary>
public interface IRumbleTarget
{
    /// <summary>
    /// Sets the motors: <paramref name="strong"/> the low-frequency one, <paramref name="weak"/>
    /// the high-frequency one, each from 0, off, to 65535. Returns false when they could not be
    /// set, with <paramref name="failure"/> saying why as the end of a sentence for the log, such
    /// as "the pad would not open for writing", never quoting what the command held.
    /// </summary>
    bool TrySet(ushort strong, ushort weak, [NotNullWhen(false)] out string? failure);
}

/// <summary>
/// When each rumbling pad's motors must stop. It is kept by pad rather than by device id, so a
/// stop reaches a pad declared again under a new id while it rumbles, and a later rumble on the
/// same pad replaces the earlier one's stop. A stop is not retried: it fails only when the pad is
/// gone, and a pad that is gone is not rumbling.
/// </summary>
public sealed class RumbleSchedule
{
    private readonly Dictionary<IRumbleTarget, long> _stops = new(ReferenceEqualityComparer.Instance);

    /// <summary>Stops the pad at <paramref name="stopAt"/>, in place of any stop it had.</summary>
    public void Start(IRumbleTarget target, long stopAt) => _stops[target] = stopAt;

    /// <summary>Forgets the pad's stop, once its motors are off.</summary>
    public void Cancel(IRumbleTarget target) => _stops.Remove(target);

    /// <summary>Turns off every pad whose stop is due by <paramref name="now"/>.</summary>
    public void Stop(long now)
    {
        if (_stops.Count == 0)
        {
            return;
        }

        foreach ((IRumbleTarget target, long stopAt) in _stops.ToArray())
        {
            if (now >= stopAt)
            {
                _ = target.TrySet(0, 0, out _);
                _stops.Remove(target);
            }
        }
    }

    /// <summary>Turns off every pad still rumbling.</summary>
    public void StopAll() => Stop(long.MaxValue);
}
