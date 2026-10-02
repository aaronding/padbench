// The rhythm test's beat and readings (docs/plan.md, The rhythm test): a bar of four beats at 90 a
// minute, and each tap's distance from the nearest beat, from the source's timestamps. The spread
// of the taps is the player's timing and the pad's together, so it is context, never a score; what
// is of the pad is how finely its presses are timed and how short a tap it passes on, which the
// source and the Controller tab already measure.

import type { Micros } from '$lib/input/contract';
import { ATTACKS } from './motions';

export const BPM = 90;
export const BEAT_US = 60_000_000 / BPM;
export const BEATS_PER_BAR = 4;
export const BAR_US = BEAT_US * BEATS_PER_BAR;

/** Taps' marks kept on the dial, and taps kept for the spread. */
export const MARKS_KEPT = 16;
const TAPS_KEPT = 32;

/** The controls a tap can be: a face button, a shoulder, a trigger or a d-pad direction. */
export const TAP_CONTROLS = new Set([
  ...ATTACKS,
  'dpad_up',
  'dpad_down',
  'dpad_left',
  'dpad_right'
]);

/** How far through its bar `t` is, from 0 to below 1, the bar beginning at `start`. */
export function barPhase(t: Micros, start: Micros): number {
  return ((((t - start) % BAR_US) + BAR_US) % BAR_US) / BAR_US;
}

/** How far `t` is from the nearest beat, in microseconds: negative before it, positive after. */
export function offsetFromBeat(t: Micros, start: Micros): number {
  const phase = (((t - start) % BEAT_US) + BEAT_US) % BEAT_US;
  return phase > BEAT_US / 2 ? phase - BEAT_US : phase;
}

/** The taps on the pad while the test watches it: how many, which controls, each one's distance
 * from the beat, and a mark for each where the dial's hand was. */
export class RhythmReadings {
  /** When the first bar began, in page time. */
  start: Micros;
  taps = 0;
  readonly controls = new Set<string>();
  readonly offsets: number[] = [];
  readonly marks: { phase: number; id: number }[] = [];
  /** Moves on with each tap. */
  version = 0;

  constructor(start: Micros) {
    this.start = start;
  }

  /** A control pressed at `t`; only taps count. */
  press(control: string, t: Micros): void {
    if (!TAP_CONTROLS.has(control)) return;
    this.controls.add(control);
    this.offsets.push(offsetFromBeat(t, this.start));
    if (this.offsets.length > TAPS_KEPT) this.offsets.shift();
    this.marks.push({ phase: barPhase(t, this.start), id: this.taps });
    if (this.marks.length > MARKS_KEPT) this.marks.shift();
    this.taps++;
    this.version++;
  }

  /** The median distance of the latest taps from their nearest beat, in microseconds. */
  get spread(): number | undefined {
    if (this.offsets.length === 0) return undefined;
    const sorted = this.offsets.map(Math.abs).sort((a, b) => a - b);
    const mid = sorted.length >> 1;
    return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }
}
