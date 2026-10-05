import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HapticAudio, type AudioPlatform } from './haptic-audio.svelte';

/** A browser whose outputs are `labels`, its pad's mixed in `channels`, which records what the
 * context it makes is told. */
function platform(labels: string[], { channels = 4, allow = true } = {}) {
  const seen = {
    asked: 0,
    sinks: [] as string[],
    hz: [] as number[],
    left: [] as number[],
    right: [] as number[],
    states: [] as string[],
    closed: 0
  };
  const param = (into: number[]) => ({
    value: 0,
    setValueAtTime: (value: number) => into.push(value),
    setTargetAtTime: (value: number) => into.push(value)
  });
  let gains = 0;
  const node = () => ({ connect: (target: unknown) => target });
  const context = () => {
    const made = {
      state: 'running',
      currentTime: 0,
      destination: {
        maxChannelCount: channels,
        channelCount: 2,
        channelCountMode: 'max',
        channelInterpretation: 'speakers'
      },
      createOscillator: () => ({ ...node(), frequency: param(seen.hz), start() {} }),
      createGain: () => ({ ...node(), gain: param(gains++ === 0 ? seen.left : seen.right) }),
      createChannelMerger: () => node(),
      resume: async () => void seen.states.push((made.state = 'running')),
      suspend: async () => void seen.states.push((made.state = 'suspended')),
      close: async () => void seen.closed++
    };
    return made;
  };
  const audio: AudioPlatform = {
    mediaDevices: {
      getUserMedia: async () => {
        seen.asked++;
        if (!allow) throw new DOMException('denied', 'NotAllowedError');
        return { getTracks: () => [{ stop() {} }] } as unknown as MediaStream;
      },
      enumerateDevices: async () =>
        [
          { kind: 'audiooutput', deviceId: 'default', label: 'Default - ' + (labels[0] ?? '') },
          ...labels.map((label, i) => ({ kind: 'audiooutput', deviceId: `out-${i}`, label })),
          {
            kind: 'audioinput',
            deviceId: 'mic',
            label: 'Microphone (DualSense Wireless Controller)'
          }
        ] as MediaDeviceInfo[]
    },
    context(sinkId) {
      seen.sinks.push(sinkId);
      return context() as unknown as AudioContext;
    }
  };
  return { audio, seen };
}

describe('HapticAudio', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('finds the output named as a DualSense, leaving the ones Windows picks and inputs aside', async () => {
    const { audio, seen } = platform([
      'Speakers (Realtek(R) Audio)',
      'Speakers (DualSense Wireless Controller)'
    ]);
    const haptics = new HapticAudio(audio);
    expect(haptics.available).toBe(true);
    expect(haptics.stateOf('webhid:0')).toBe('unasked');
    expect(await haptics.find('webhid:0')).toBe('found');
    expect(seen.asked).toBe(1);
    expect(seen.sinks).toEqual(['out-1']);
    expect(haptics.plays('webhid:0')).toBe(true);
    // Another pad's state is its own.
    expect(haptics.stateOf('webhid:1')).toBe('unasked');
  });

  it('takes the older name a DualShock 4 shares only where no output has the DualSense’s', async () => {
    const older = platform(['Speakers (Wireless Controller)']);
    expect(await new HapticAudio(older.audio).find('webhid:0')).toBe('found');
    const both = platform([
      'Speakers (Wireless Controller)',
      'Speakers (DualSense Wireless Controller)'
    ]);
    expect(await new HapticAudio(both.audio).find('webhid:0')).toBe('found');
    expect(both.seen.sinks).toEqual(['out-1']);
  });

  it('says why it found none: refused, missing, several, or mixed in stereo', async () => {
    const refused = platform(['Speakers (DualSense Wireless Controller)'], { allow: false });
    expect(await new HapticAudio(refused.audio).find('webhid:0')).toBe('denied');
    expect(refused.seen.sinks).toEqual([]);
    expect(await new HapticAudio(platform([]).audio).find('webhid:0')).toBe('missing');
    const several = platform([
      'Speakers (DualSense Wireless Controller)',
      'Speakers (2- DualSense Wireless Controller)'
    ]);
    expect(await new HapticAudio(several.audio).find('webhid:0')).toBe('several');
    const stereo = platform(['Speakers (DualSense Wireless Controller)'], { channels: 2 });
    const haptics = new HapticAudio(stereo.audio);
    expect(await haptics.find('webhid:0')).toBe('stereo');
    expect(stereo.seen.closed).toBe(1);
    expect(haptics.play('webhid:0', 'left', 160, 500, 1000)).toBe(false);
    expect(new HapticAudio(undefined).available).toBe(false);
  });

  it('plays a side at its level, the other silent, until its hold ends, then suspends', async () => {
    const { audio, seen } = platform(['Speakers (DualSense Wireless Controller)']);
    const haptics = new HapticAudio(audio);
    await haptics.find('webhid:0');
    expect(seen.states).toEqual(['suspended']);
    expect(haptics.play('webhid:1', 'left', 160, 500, 1000)).toBe(false);

    expect(haptics.play('webhid:0', 'left', 160, 500, 1000)).toBe(true);
    expect([seen.hz.at(-1), seen.left.at(-1), seen.right.at(-1)]).toEqual([160, 0.5, 0]);
    await vi.advanceTimersByTimeAsync(0);
    expect(seen.states.at(-1)).toBe('running');

    // Asked again before it runs out, it goes on, at the new frequency and side.
    await vi.advanceTimersByTimeAsync(500);
    haptics.play('webhid:0', 'right', 300, 1000, 1000);
    expect([seen.hz.at(-1), seen.left.at(-1), seen.right.at(-1)]).toEqual([300, 0, 1]);
    await vi.advanceTimersByTimeAsync(999);
    expect(seen.right.at(-1)).toBe(1);

    // Not asked again, it falls silent at its hold's end, keeping its frequency, and is suspended
    // a second later.
    await vi.advanceTimersByTimeAsync(1);
    expect([seen.hz.at(-1), seen.left.at(-1), seen.right.at(-1)]).toEqual([300, 0, 0]);
    expect(seen.states.at(-1)).toBe('running');
    await vi.advanceTimersByTimeAsync(1000);
    expect(seen.states.at(-1)).toBe('suspended');
  });

  it('lets one pad’s output go as another pad’s is looked for', async () => {
    const { audio, seen } = platform(['Speakers (DualSense Wireless Controller)']);
    const haptics = new HapticAudio(audio);
    await haptics.find('webhid:0');
    await haptics.find('webhid:1');
    expect(seen.closed).toBe(1);
    expect(haptics.plays('webhid:0')).toBe(false);
    expect(haptics.plays('webhid:1')).toBe(true);
  });
});
