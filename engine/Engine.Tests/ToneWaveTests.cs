using Engine.Core;

namespace Engine.Tests;

/// <summary>The tone a DualSense's audio plays on its actuators: on the third and fourth of its
/// four channels alone, at the frequency and level asked, with no click as it starts, changes or
/// stops.</summary>
[TestClass]
public sealed class ToneWaveTests
{
    private const int Rate = 48_000;
    private const int Channels = 4;

    /// <summary>A second of frames, as Windows mixes them.</summary>
    private static float[] Second(ToneWave wave)
    {
        float[] samples = new float[Rate * Channels];
        wave.Fill(samples, Channels, Rate);
        return samples;
    }

    private static float[] Channel(float[] samples, int channel) =>
        [.. Enumerable.Range(0, samples.Length / Channels).Select(frame => samples[(frame * Channels) + channel])];

    /// <summary>How many times a channel's sine crosses zero going up.</summary>
    private static int Rises(float[] channel)
    {
        int rises = 0;
        for (int i = 1; i < channel.Length; i++)
        {
            if (channel[i - 1] < 0 && channel[i] >= 0)
            {
                rises++;
            }
        }

        return rises;
    }

    [TestMethod]
    public void IsSilentUntilATonePlays()
    {
        var wave = new ToneWave();
        Assert.IsTrue(wave.Silent);
        Assert.IsTrue(Second(wave).All(sample => sample == 0));
        Assert.IsTrue(wave.Silent);
    }

    [TestMethod]
    public void PlaysASideOnItsActuatorsChannelAloneAtTheFrequencyAndLevelAsked()
    {
        var wave = new ToneWave();
        wave.Set(ToneSide.Left, 160, 500);
        float[] samples = Second(wave);
        float[] left = Channel(samples, ToneWave.LeftChannel);

        // 160 rises a second, at half of full scale once it has ramped up.
        Assert.AreEqual(160, Rises(left), 1);
        Assert.AreEqual(0.5, left.Skip(Rate / 10).Max(), 0.001);
        Assert.AreEqual(-0.5, left.Skip(Rate / 10).Min(), 0.001);

        // The headset jack's channels and the other actuator's are silent.
        foreach (int other in new[] { 0, 1, ToneWave.RightChannel })
        {
            Assert.IsTrue(Channel(samples, other).All(sample => sample == 0), $"channel {other}");
        }

        Assert.IsFalse(wave.Silent);
    }

    [TestMethod]
    public void PlaysBothSidesAlikeAndTheRightAlone()
    {
        var wave = new ToneWave();
        wave.Set(ToneSide.Both, 250, 1000);
        float[] both = Second(wave);
        CollectionAssert.AreEqual(Channel(both, ToneWave.LeftChannel), Channel(both, ToneWave.RightChannel));
        Assert.AreEqual(1, Channel(both, ToneWave.RightChannel).Max(), 0.001);

        wave.Set(ToneSide.Right, 250, 1000);
        float[] right = Second(wave);
        Assert.AreEqual(0, Channel(right, ToneWave.LeftChannel).Skip(Rate / 10).Max(sample => Math.Abs(sample)));
        Assert.AreEqual(250, Rises(Channel(right, ToneWave.RightChannel)), 1);
    }

    [TestMethod]
    public void StartsChangesAndStopsWithoutAJump()
    {
        var wave = new ToneWave();
        wave.Set(ToneSide.Left, 1000, 1000);
        float[] first = new float[480 * Channels];
        wave.Fill(first, Channels, Rate);
        float[] start = Channel(first, ToneWave.LeftChannel);

        // From nothing, never straight to full: the level ramps over five milliseconds.
        Assert.IsLessThan(0.01, Math.Abs(start[1]));
        Assert.IsLessThan(0.5, start.Take(120).Max(sample => Math.Abs(sample)));

        // A sweep's next frequency carries on from where the sine was, buffer to buffer, so no two
        // frames are apart by more than the faster sine's step and the ramp's.
        wave.Set(ToneSide.Left, 41, 1000);
        float[] next = new float[480 * Channels];
        wave.Fill(next, Channels, Rate);
        float[] joined = [.. start, .. Channel(next, ToneWave.LeftChannel)];
        double most = (2 * Math.PI * 1000 / Rate) + (1 / (0.005 * Rate));
        for (int i = 1; i < joined.Length; i++)
        {
            Assert.IsLessThanOrEqualTo(most + 0.001, Math.Abs(joined[i] - joined[i - 1]), $"frame {i}");
        }

        // Silenced, it ramps down rather than stopping dead, then stays silent.
        wave.Silence();
        Assert.IsFalse(wave.Silent);
        float[] end = new float[480 * Channels];
        wave.Fill(end, Channels, Rate);
        float[] stop = Channel(end, ToneWave.LeftChannel);
        Assert.IsGreaterThan(0, stop.Take(120).Max(sample => Math.Abs(sample)));
        Assert.IsTrue(stop.Skip(240).All(sample => sample == 0));
        Assert.IsTrue(wave.Silent);
    }

    [TestMethod]
    public void AnAmplitudeOfNothingSilencesBothAndFrequenciesKeepToTheToneCommandsLimits()
    {
        var wave = new ToneWave();
        wave.Set(ToneSide.Both, 300, 800);
        _ = Second(wave);
        wave.Set(ToneSide.Both, 300, 0);
        _ = Second(wave);
        Assert.IsTrue(wave.Silent);

        wave.Set(ToneSide.Left, 5_000, 1000);
        Assert.AreEqual(Tone.HighestHz, Rises(Channel(Second(wave), ToneWave.LeftChannel)), 1);
    }

    [TestMethod]
    public void FillsSixteenBitSamplesAsThePadsOwnFormatHasThem()
    {
        var floats = new ToneWave();
        var shorts = new ToneWave();
        floats.Set(ToneSide.Right, 200, 750);
        shorts.Set(ToneSide.Right, 200, 750);
        float[] a = new float[Rate * Channels];
        short[] b = new short[Rate * Channels];
        floats.Fill(a, Channels, Rate);
        shorts.Fill(b, Channels, Rate);
        for (int i = 0; i < a.Length; i++)
        {
            Assert.AreEqual(Math.Round(a[i] * short.MaxValue), b[i], 1, $"sample {i}");
        }

        Assert.AreEqual(Math.Round(0.75 * short.MaxValue), b.Max(), 1);
    }

    [TestMethod]
    public void TakesOnlyWholeFramesOfAtLeastFourChannels()
    {
        var wave = new ToneWave();
        wave.Set(ToneSide.Both, 100, 1000);
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(() => wave.Fill(new float[8], 2, Rate));

        // A buffer that ends part way through a frame leaves the part untouched.
        float[] samples = new float[(3 * Channels) + 2];
        Array.Fill(samples, 9f);
        wave.Fill(samples, Channels, Rate);
        Assert.AreEqual(9f, samples[^1]);
        Assert.AreEqual(9f, samples[^2]);
    }
}
