// A DualSense's haptics in Chrome (docs/plan.md, The DualSense's haptics): Web Audio plays the
// motor test's tones on the pad's actuators, through an AudioContext set to the pad's output with
// setSinkId, its destination at four discrete channels, a sine on the third, the left actuator's,
// or the fourth, the right's, or both. Chrome names its output devices, and lets a page play to one
// that is not the default, only once the page may use the microphone, so the pad's output is
// found only when the player asks: the microphone opened for a moment and closed at once, nothing
// recorded, then the outputs listed and the pad's found by its name. Chrome mixes it in shared mode,
// as the engine does, so it plays only where Windows mixes the pad in four channels. Here, where
// the look for a pad's output stands, which the motor test shows; what looks and plays loads only
// as the player first asks (haptic-tone.ts), since the page needs none of it before.

import type { DeviceId } from './contract';
import type { PadTone } from './haptic-tone';
import type { ToneSide } from './hid/formats';

/** Where finding a pad's output stands: not asked for yet; being asked; found, and playing its
 * tones; or not, since the microphone was refused, no output is named as the pad, several are, or
 * the one found is mixed in fewer than four channels. */
export type HapticAudioState =
  'unasked' | 'asking' | 'found' | 'denied' | 'missing' | 'several' | 'stereo';

/** What the motor test's tones need of the browser, which tests fake. */
export interface AudioPlatform {
  mediaDevices: Pick<MediaDevices, 'getUserMedia' | 'enumerateDevices'>;
  /** Makes a context playing to an output, as `new AudioContext({ sinkId })` does. */
  context(sinkId: string): AudioContext;
}

export class HapticAudio {
  readonly #platform: AudioPlatform | undefined;
  #state = $state<HapticAudioState>('unasked');
  /** The pad whose output was looked for, which a state is for, and what plays there once found. */
  #device = $state<DeviceId | undefined>();
  #tone: PadTone | undefined;

  constructor(platform: AudioPlatform | undefined = browserAudio()) {
    this.#platform = platform;
  }

  /** Whether this browser can play to an output it chooses: Web Audio's `setSinkId`, which
   * Chrome has from version 110, and Firefox and Safari do not. */
  get available(): boolean {
    return this.#platform !== undefined;
  }

  /** Where finding `device`'s output stands. */
  stateOf(device: DeviceId): HapticAudioState {
    return this.#device === device ? this.#state : 'unasked';
  }

  /** Whether `device`'s tones play here. */
  plays(device: DeviceId): boolean {
    return this.stateOf(device) === 'found';
  }

  /**
   * Looks for `device`'s output, the microphone asked for first, which Chrome asks the player
   * about the first time, and closed as soon as it opens; resolves with what was found. The pad
   * is the one plugged in by USB, as the motor test asks only for one, and its output is found by
   * its name; asked for another pad, the one before is let go.
   */
  async find(device: DeviceId): Promise<HapticAudioState> {
    const platform = this.#platform;
    if (!platform) return 'missing';
    this.#tone?.close();
    this.#tone = undefined;
    this.#device = device;
    this.#state = 'asking';
    const wanted = () => this.#device === device;
    const { findTone } = await import('./haptic-tone');
    const found = await findTone(platform, wanted);
    if (!found || !wanted()) {
      found?.tone?.close();
      return 'unasked';
    }
    this.#tone = found.tone;
    this.#state = found.state;
    return found.state;
  }

  /**
   * Plays `hz` on `device`'s `side`, or both, at `amplitude` thousandths of full scale, the other
   * side silent, for `durationMs`, after which it falls silent unless asked again, as the engine
   * stops a tone at its deadline; an amplitude of 0 silences both. False where the pad's output
   * was not found.
   */
  play(
    device: DeviceId,
    side: ToneSide,
    hz: number,
    amplitude: number,
    durationMs: number
  ): boolean {
    const tone = this.#tone;
    if (!this.plays(device) || !tone) return false;
    tone.play(side, hz, amplitude, durationMs);
    return true;
  }

  /** Silences `device`'s tone, if it plays one. */
  silence(device: DeviceId): void {
    if (this.plays(device)) this.#tone?.silence();
  }
}

/** The browser's own, where it can play to an output it chooses. */
function browserAudio(): AudioPlatform | undefined {
  if (typeof AudioContext === 'undefined' || typeof navigator === 'undefined') return undefined;
  if (!('setSinkId' in AudioContext.prototype) || !navigator.mediaDevices?.getUserMedia) {
    return undefined;
  }
  return {
    mediaDevices: navigator.mediaDevices,
    // Chrome takes the output in the options from version 110, as it does setSinkId.
    context: (sinkId) => new AudioContext({ sinkId } as AudioContextOptions)
  };
}
