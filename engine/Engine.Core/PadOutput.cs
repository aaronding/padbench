using System.Diagnostics.CodeAnalysis;

namespace Engine.Core;

/// <summary>
/// The rumble command's limits. A write to a pad, a rumble, its lights or its triggers, names a
/// device by its id, but goes to the physical pad behind it, which may be declared again under a
/// new id meanwhile, as a Bluetooth DualSense is when a write switches it to its full report; so
/// the session asks for the pad's <see cref="IPadOutput"/> once, and keeps that, not the id, for
/// as long as it has something to undo, such as a rumble to stop.
/// </summary>
public static class Rumble
{
    /// <summary>The longest rumble a command may ask for, in microseconds, which is a tone's
    /// longest too.</summary>
    public const long MaxDurationUs = 5_000_000;
}

/// <summary>The tone command's limits: the frequencies a tone may have, in hertz, from the low
/// band's lowest to the high band's highest, and the most its amplitude may be, in thousandths of
/// the most the actuators play safely.</summary>
public static class Tone
{
    public const int LowestHz = 41;
    public const int HighestHz = 1253;
    public const int MostAmplitude = 1000;
}

/// <summary>
/// Finds the physical pad behind a device id, to write to it, such as an XInput slot or a HID pad's
/// reader on Windows. The session calls it from its own thread, which also drives the backends,
/// so a backend that writes to its own pads needs no locks for it. Tests use a fake one.
/// </summary>
public interface IPadOutputs
{
    /// <summary>The pad the device with this id is read from, or null when the engine cannot write
    /// to it. The same pad gives the same output under every id it is declared with.</summary>
    IPadOutput? Find(long id);
}

/// <summary>
/// One physical pad's motors and, where it has them and the engine can set them, its lights,
/// adaptive triggers and tones. Each write returns false when it could not be made, with
/// <paramref name="failure"/> saying why as the end of a sentence for the log, such as "the pad
/// would not open for writing", never quoting what the command held. A pad that has only motors,
/// as an XInput pad has, leaves the rest as these defaults have them.
/// </summary>
public interface IPadOutput
{
    /// <summary>Sets the motors: <paramref name="strong"/> the low-frequency one,
    /// <paramref name="weak"/> the high-frequency one, each from 0, off, to 65535; on a pad with
    /// actuators, as a Switch Pro Controller has, the left and the right, which also stops a
    /// tone. On a pad with trigger motors, all at 0 stops those too.</summary>
    bool TrySetMotors(ushort strong, ushort weak, [NotNullWhen(false)] out string? failure);

    /// <summary>Sets the grips' motors as <see cref="TrySetMotors"/> does and, on a pad with trigger
    /// motors, as an Xbox One or Series pad has, the triggers' too, each from 0 to 65535. A pad with
    /// none takes only triggers at 0.</summary>
    bool TrySetRumble(ushort strong, ushort weak, ushort leftTrigger, ushort rightTrigger, [NotNullWhen(false)] out string? failure)
    {
        if (leftTrigger != 0 || rightTrigger != 0)
        {
            failure = "the engine cannot rumble this pad's trigger motors";
            return false;
        }

        return TrySetMotors(strong, weak, out failure);
    }

    /// <summary>Sets the light bar, the player lights, with those that flash, the Home ring, or
    /// several, each where given, until set again.</summary>
    bool TrySetLights(
        (byte Red, byte Green, byte Blue)? light,
        byte? players,
        byte? flashing,
        byte? home,
        [NotNullWhen(false)] out string? failure)
    {
        failure = "the engine cannot set this pad's lights";
        return false;
    }

    /// <summary>Plays a tone on <paramref name="side"/>'s actuator, or both, at
    /// <paramref name="hz"/> and <paramref name="amplitude"/> thousandths of the most they play
    /// safely, the other at rest, until the motors are set again; an amplitude of 0 stops
    /// it.</summary>
    bool TrySetTone(ToneSide side, int hz, int amplitude, [NotNullWhen(false)] out string? failure)
    {
        failure = "the engine cannot play tones on this pad";
        return false;
    }

    /// <summary>Sets the effect on the left trigger, the right, or both, each its eleven bytes,
    /// until set again.</summary>
    bool TrySetTriggers(byte[]? left, byte[]? right, [NotNullWhen(false)] out string? failure)
    {
        failure = "the engine cannot set this pad's triggers";
        return false;
    }

    /// <summary>Puts back the lights and sets off the triggers the engine set on the pad, as it
    /// exits.</summary>
    void PutBack()
    {
    }
}

/// <summary>
/// When each rumbling pad's motors must stop, a tone's as a rumble's. It is kept by pad rather than
/// by device id, so a stop reaches a pad declared again under a new id while it rumbles, and a
/// later rumble or tone on the same pad replaces the earlier one's stop. A stop is not retried: it
/// fails only when the pad is gone, and a pad that is gone is not rumbling.
/// </summary>
public sealed class RumbleSchedule
{
    private readonly Dictionary<IPadOutput, long> _stops = new(ReferenceEqualityComparer.Instance);

    /// <summary>Stops the pad at <paramref name="stopAt"/>, in place of any stop it had.</summary>
    public void Start(IPadOutput target, long stopAt) => _stops[target] = stopAt;

    /// <summary>Forgets the pad's stop, once its motors are off.</summary>
    public void Cancel(IPadOutput target) => _stops.Remove(target);

    /// <summary>Turns off every pad whose stop is due by <paramref name="now"/>.</summary>
    public void Stop(long now)
    {
        if (_stops.Count == 0)
        {
            return;
        }

        foreach ((IPadOutput target, long stopAt) in _stops.ToArray())
        {
            if (now >= stopAt)
            {
                _ = target.TrySetMotors(0, 0, out _);
                _stops.Remove(target);
            }
        }
    }

    /// <summary>Turns off every pad still rumbling.</summary>
    public void StopAll() => Stop(long.MaxValue);
}
