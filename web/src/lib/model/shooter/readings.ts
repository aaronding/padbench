// The first-person shooter test's readings (docs/plan.md, The first-person shooter test): what the
// right stick and the triggers report as the game is played, of the pad, never of the player. The
// right stick's dead zone, how far it reaches and its smallest step; each trigger's press and
// release points, where a pull first reads past rest and where a let-go last reads before it, at
// their least. Fed every row of the pad the test watches, so they allocate nothing.

import { NONE_WITHIN_STEPS, SAME, StickReadings } from '../stick-readings';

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

/** What the right stick and the triggers report while the test watches the pad. Not reactive. */
export class ShooterReadings {
  readonly right = new StickReadings();
  readonly leftTrigger = new TriggerPoints();
  readonly rightTrigger = new TriggerPoints();

  /** Takes a row's right stick and triggers, normalised, where the pad has them. */
  sample(
    rx: number | undefined,
    ry: number | undefined,
    lt: number | undefined,
    rt: number | undefined
  ): void {
    if (rx !== undefined && ry !== undefined) this.right.sample(rx, ry);
    if (lt !== undefined) this.leftTrigger.sample(lt);
    if (rt !== undefined) this.rightTrigger.sample(rt);
  }
}
