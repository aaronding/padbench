namespace Engine.Core;

/// <summary>
/// A tone played as sound on a pad's actuators, as a DualSense over USB takes it on the third and
/// fourth channels of its audio (see docs/plan.md, The DualSense's haptics): a sine at the
/// frequency asked, on the side's channel or both, every other channel silent, at the share of full
/// scale its amplitude asks, in thousandths. The session's thread sets it and the thread that plays
/// the pad's audio fills each buffer from it. The sine keeps its phase as its frequency changes, as
/// a sweep changes it, and each side's level moves to the one asked for over a few milliseconds, so
/// no change clicks: the actuators would play a click as a knock.
/// </summary>
public sealed class ToneWave
{
    /// <summary>The channels, from 0, that a DualSense's audio plays on its left and right
    /// actuators; the first two are its headset jack's.</summary>
    public const int LeftChannel = 2;

    public const int RightChannel = 3;

    /// <summary>How long a side's level takes to go from nothing to full, in seconds.</summary>
    private const double RampSeconds = 0.005;

    private readonly Lock _gate = new();
    private double _hz = Tone.LowestHz;
    private double _leftTarget;
    private double _rightTarget;

    // The playing thread's alone: where the sine is, and each side's level as it ramps.
    private double _phase;
    private double _left;
    private double _right;

    /// <summary>Plays <paramref name="hz"/> on <paramref name="side"/>'s actuator, or both, at
    /// <paramref name="amplitude"/> thousandths of full scale, the other side silent; an amplitude
    /// of 0 silences both.</summary>
    public void Set(ToneSide side, int hz, int amplitude)
    {
        double level = Math.Clamp(amplitude, 0, Tone.MostAmplitude) / (double)Tone.MostAmplitude;
        lock (_gate)
        {
            _hz = Math.Clamp(hz, Tone.LowestHz, Tone.HighestHz);
            _leftTarget = side == ToneSide.Right ? 0 : level;
            _rightTarget = side == ToneSide.Left ? 0 : level;
        }
    }

    /// <summary>Silences both sides, each ramping down from where it is.</summary>
    public void Silence()
    {
        lock (_gate)
        {
            _leftTarget = 0;
            _rightTarget = 0;
        }
    }

    /// <summary>Whether both sides are silent and asked to stay so, after the last buffer filled,
    /// so the stream playing it may stop. The playing thread's to ask.</summary>
    public bool Silent
    {
        get
        {
            lock (_gate)
            {
                return _left == 0 && _right == 0 && _leftTarget == 0 && _rightTarget == 0;
            }
        }
    }

    /// <summary>Fills <paramref name="samples"/>, whole frames of <paramref name="channels"/>
    /// interleaved 32-bit float samples at <paramref name="rate"/> frames a second, as Windows mixes
    /// in shared mode.</summary>
    public void Fill(Span<float> samples, int channels, int rate)
    {
        Steps steps = Begin(channels, rate);
        int frames = samples.Length / channels;
        for (int frame = 0; frame < frames; frame++)
        {
            Next(steps, out double left, out double right);
            Span<float> at = samples.Slice(frame * channels, channels);
            at.Clear();
            at[LeftChannel] = (float)left;
            at[RightChannel] = (float)right;
        }

        End();
    }

    /// <summary>Fills <paramref name="samples"/> as <see cref="Fill(Span{float}, int, int)"/> does,
    /// in 16-bit integer samples, as the pad's own format has them.</summary>
    public void Fill(Span<short> samples, int channels, int rate)
    {
        Steps steps = Begin(channels, rate);
        int frames = samples.Length / channels;
        for (int frame = 0; frame < frames; frame++)
        {
            Next(steps, out double left, out double right);
            Span<short> at = samples.Slice(frame * channels, channels);
            at.Clear();
            at[LeftChannel] = (short)Math.Round(left * short.MaxValue);
            at[RightChannel] = (short)Math.Round(right * short.MaxValue);
        }

        End();
    }

    /// <summary>What one buffer is filled toward: how far the sine moves a frame, how far a level
    /// may, and each side's level asked for, as they stood when it began.</summary>
    private readonly record struct Steps(double Phase, double Ramp, double Left, double Right);

    private Steps Begin(int channels, int rate)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(channels, RightChannel + 1);
        ArgumentOutOfRangeException.ThrowIfLessThan(rate, 1);
        lock (_gate)
        {
            return new Steps(2 * Math.PI * _hz / rate, 1 / (RampSeconds * rate), _leftTarget, _rightTarget);
        }
    }

    /// <summary>One frame's left and right samples, from -1 to 1.</summary>
    private void Next(Steps steps, out double left, out double right)
    {
        _left = Toward(_left, steps.Left, steps.Ramp);
        _right = Toward(_right, steps.Right, steps.Ramp);
        double sine = Math.Sin(_phase);
        left = _left * sine;
        right = _right * sine;
        _phase += steps.Phase;
        if (_phase >= 2 * Math.PI)
        {
            _phase -= 2 * Math.PI;
        }
    }

    /// <summary>A sine silent on both sides starts again from nothing, so a tone after silence
    /// starts smoothly.</summary>
    private void End()
    {
        if (_left == 0 && _right == 0)
        {
            _phase = 0;
        }
    }

    private static double Toward(double level, double target, double ramp) =>
        level < target ? Math.Min(target, level + ramp) : Math.Max(target, level - ramp);
}
