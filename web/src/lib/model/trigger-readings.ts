// What a trigger reports as one of the tests' games is played with it (docs/plan.md, The
// first-person shooter test and The racing test): where it rests, its smallest step, its press and
// release points, where a pull first reads past rest and where a let-go last reads before it, at
// their least; and as a pedal, the most it reads, how many readings its travel has, and how much
// it wanders while held. Fed every row of the pad a game watches, so it allocates nothing.

import type { Micros } from '$lib/input/contract';
import { HeldWander } from './held';
import { NONE_WITHIN_STEPS, SAME } from './stick-readings';

/** A trigger whose smallest step is this much of its travel reads only fully pulled or let go,
 * with nothing between, or next to nothing. */
const CLICKS_FROM = 0.5;

/** Where a trigger reads as it is pulled and let go: where it rests, its smallest step, and its
 * press and release points. */
export class TriggerPoints {
  /** The lowest reading, which is where it rests. */
  rest: number | undefined;
  /** The smallest change between two readings. */
  step: number | undefined;
  /** The least a pull first read past rest, and the least a let-go last read before it. */
  press: number | undefined;
  release: number | undefined;
  #last: number | undefined;
  #lastAtRest = false;

  /** Whether it reads only fully pulled or let go, as a trigger that clicks does. */
  get clicks(): boolean {
    return this.step !== undefined && this.step >= CLICKS_FROM;
  }

  /** Where a pull first reads past rest: undefined before a pull, 0 where that is within a few of
   * its smallest steps of rest, as for a trigger that reads any pull at all. */
  get pressPoint(): number | undefined {
    return this.#beyond(this.press);
  }

  /** Where a let-go last reads before rest, the same way. */
  get releasePoint(): number | undefined {
    return this.#beyond(this.release);
  }

  /** Where it rests, where that is past a few of its smallest steps from no pull at all, or 0. */
  get restsAt(): number {
    const rest = this.rest ?? 0;
    return rest <= this.#room() ? 0 : rest;
  }

  /** Takes a reading, from 0 at rest to 1 fully pulled. */
  sample(value: number): void {
    const last = this.#last;
    if (last !== undefined) {
      const change = Math.abs(value - last);
      if (change > SAME && (this.step === undefined || change < this.step - SAME)) {
        this.step = change;
      }
    }
    if (this.rest === undefined || value < this.rest - SAME) this.rest = value;
    const atRest = value <= this.rest + SAME;
    if (last !== undefined) {
      if (this.#lastAtRest && !atRest && (this.press === undefined || value < this.press)) {
        this.press = value;
      }
      if (!this.#lastAtRest && atRest && (this.release === undefined || last < this.release)) {
        this.release = last;
      }
    }
    this.#last = value;
    this.#lastAtRest = atRest;
  }

  /** A point as it is shown: within a few steps of rest, none; a trigger that clicks reads its
   * points at its far end, whatever its steps. */
  #beyond(point: number | undefined): number | undefined {
    if (point === undefined) return undefined;
    if (this.clicks) return point;
    return point <= (this.rest ?? 0) + this.#room() ? 0 : point;
  }

  /** A few of its smallest steps, within which a reading is as fine as it reads at all. */
  #room(): number {
    return (this.step ?? 0) * NONE_WITHIN_STEPS + SAME;
  }
}

/** A pedal's hold counts while it stays within this much of its travel of where the hold began,
 * between these shares of its travel, off its stops. */
export const HELD_BAND = 0.03;
export const HELD_FROM = 0.05;
export const HELD_TO = 0.95;

/** What a trigger reports as a pedal: what TriggerPoints reads, the most it reads, and how much it
 * wanders while held. */
export class TriggerReadings {
  readonly points = new TriggerPoints();
  /** The highest reading. */
  high: number | undefined;
  readonly held = new HeldWander(HELD_BAND, HELD_FROM, HELD_TO);

  /** Takes a reading, from 0 at rest to 1 fully pulled, at `t`. */
  sample(value: number, t: Micros): void {
    this.points.sample(value);
    if (this.high === undefined || value > this.high) this.high = value;
    this.held.sample(value, t);
  }

  /** How many readings its travel has, by its smallest step, once it has one. */
  get levels(): number | undefined {
    const { step } = this.points;
    return step === undefined ? undefined : Math.round(1 / step) + 1;
  }
}
