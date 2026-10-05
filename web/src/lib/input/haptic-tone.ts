// The Web Audio side of a DualSense's tones in Chrome (haptic-audio.svelte.ts), loaded only as the
// player first asks for the pad's audio, since the page needs none of it before: the microphone
// opened for a moment and closed at once, nothing recorded, then the outputs listed and the pad's
// found by its name, and an AudioContext set to it with setSinkId, its destination at four discrete
// channels, a sine on the third, the left actuator's, or the fourth, the right's, or both.

import type { AudioPlatform, HapticAudioState } from './haptic-audio.svelte';
import type { ToneSide } from './hid/formats';

/** How long a side's level takes to come within a twentieth of the one asked for, about: its time
 * constant is a third of it, so no change clicks, which the actuators would play as a knock. */
const RAMP_S = 0.005;

/** How long silence lasts before the context is suspended, so it holds the pad's audio only while
 * the test plays, in milliseconds. */
const IDLE_MS = 1000;

/** The names Windows gives a DualSense's output, with the speakers' name around it, and an older
 * one some systems give, which a DualShock 4 shares, taken only where no output has the first. */
const DUALSENSE_NAME = /dualsense wireless controller/i;
const OLDER_NAME = /wireless controller/i;

/** The ids Chrome gives the outputs Windows picks, beside each output's own. */
const PICKED = new Set(['default', 'communications']);

/**
 * Looks for the pad's output, the microphone asked for first, which Chrome asks the player about
 * the first time, and closed as soon as it opens: the pad is the one plugged in by USB, as the
 * motor test asks only for one, and its output is found by its name. Resolves with what was
 * found, and where it was, what plays there; nothing where `wanted` says the look is no longer
 * wanted, as another pad was asked for meanwhile, before it opens the output.
 */
export async function findTone(
  platform: AudioPlatform,
  wanted: () => boolean
): Promise<{ state: Exclude<HapticAudioState, 'unasked' | 'asking'>; tone?: PadTone } | undefined> {
  try {
    const stream = await platform.mediaDevices.getUserMedia({ audio: true });
    for (const track of stream.getTracks()) track.stop();
  } catch {
    return { state: 'denied' };
  }
  const outputs = (await platform.mediaDevices.enumerateDevices().catch(() => [])).filter(
    (output) => output.kind === 'audiooutput' && !PICKED.has(output.deviceId)
  );
  const named = outputs.filter((output) => DUALSENSE_NAME.test(output.label));
  const pads = named.length > 0 ? named : outputs.filter((o) => OLDER_NAME.test(o.label));
  if (pads.length === 0) return { state: 'missing' };
  if (pads.length > 1) return { state: 'several' };
  if (!wanted()) return undefined;
  let context: AudioContext;
  try {
    context = platform.context(pads[0].deviceId);
  } catch {
    return { state: 'missing' };
  }
  if (context.destination.maxChannelCount < 4) {
    void context.close().catch(() => {});
    return { state: 'stereo' };
  }
  return { state: 'found', tone: new PadTone(context) };
}

/** The tone on a pad's output: a sine into its actuators' channels, each side's level of its own,
 * the context suspended while it is silent. */
export class PadTone {
  readonly #context: AudioContext;
  readonly #oscillator: OscillatorNode;
  readonly #left: GainNode;
  readonly #right: GainNode;
  #hold: ReturnType<typeof setTimeout> | undefined;
  #idle: ReturnType<typeof setTimeout> | undefined;

  constructor(context: AudioContext) {
    context.destination.channelCount = 4;
    context.destination.channelCountMode = 'explicit';
    context.destination.channelInterpretation = 'discrete';
    const oscillator = context.createOscillator();
    const merger = context.createChannelMerger(4);
    const left = context.createGain();
    const right = context.createGain();
    left.gain.value = 0;
    right.gain.value = 0;
    oscillator.connect(left).connect(merger, 0, 2);
    oscillator.connect(right).connect(merger, 0, 3);
    merger.connect(context.destination);
    oscillator.start();
    void context.suspend().catch(() => {});
    this.#context = context;
    this.#oscillator = oscillator;
    this.#left = left;
    this.#right = right;
  }

  /**
   * Plays `hz` on `side`, or both, at `amplitude` thousandths of full scale, the other side
   * silent, for `durationMs`, after which it falls silent unless asked again, as the engine stops a
   * tone at its deadline; an amplitude of 0 silences both.
   */
  play(side: ToneSide, hz: number, amplitude: number, durationMs: number): void {
    const context = this.#context;
    const level = Math.min(1000, Math.max(0, amplitude)) / 1000;
    const now = context.currentTime;
    // Falling silent, it keeps its frequency, so the ramp down plays the tone that was playing.
    if (level > 0) this.#oscillator.frequency.setValueAtTime(hz, now);
    this.#left.gain.setTargetAtTime(side === 'right' ? 0 : level, now, RAMP_S / 3);
    this.#right.gain.setTargetAtTime(side === 'left' ? 0 : level, now, RAMP_S / 3);
    clearTimeout(this.#hold);
    clearTimeout(this.#idle);
    if (level > 0) {
      if (context.state !== 'running') void context.resume().catch(() => {});
      this.#hold = setTimeout(() => this.silence(), durationMs);
    } else {
      this.#idle = setTimeout(() => void context.suspend().catch(() => {}), IDLE_MS);
    }
  }

  silence(): void {
    this.play('both', this.#oscillator.frequency.value, 0, 0);
  }

  /** Lets the pad's output go, as another pad is looked for. */
  close(): void {
    clearTimeout(this.#hold);
    clearTimeout(this.#idle);
    void this.#context.close().catch(() => {});
  }
}
