// The last few seconds of a pad's motion sensors, for the Motion card's traces (docs/plan.md,
// The cards): each reading's time and its six values in their units, the gyroscope in
// degrees a second and the accelerometer in g, kept in a ring so a pad reporting fast allocates
// nothing as it goes; and each trace's columns of time, kept from frame to frame, so a frame takes
// in only the readings that came since the last, not the seconds the trace shows.

import type { Micros } from '$lib/input/contract';

/** How far back the traces reach, in microseconds. */
export const HISTORY_US = 5_000_000;

/** Readings kept at most: five seconds at 1600 a second. */
const CAPACITY = 8192;

/** One reading's slots: its time, then gyro x, y, z and accel x, y, z. */
const STRIDE = 7;

/**
 * A trace's columns of time, as a trace `count` pixels wide shows the last `span`: each
 * `span / count` long and fixed in time from 0, so they stay put from frame to frame and each
 * frame takes in only the readings that came since the last (see MotionHistory's `update`). For
 * each column and each of the six values, gyro x, y, z then accel x, y, z, the lowest in `low` and
 * the highest in `high`, at `slotOf(column) * 6 + value`, or NaN in a column no reading fell in.
 * The newest column holds the latest reading.
 */
export class TraceColumns {
  readonly count: number;
  readonly width: Micros;
  readonly low: Float64Array;
  readonly high: Float64Array;
  /** The newest column's number, counted from time 0, once there is a reading. */
  newest: number | undefined;
  /** The history it takes readings from, by the era it was in, and how many it has taken. */
  era = -1;
  taken = 0;

  constructor(count: number, span: Micros) {
    this.count = count;
    this.width = span / count;
    this.low = new Float64Array(count * 6).fill(NaN);
    this.high = new Float64Array(count * 6).fill(NaN);
  }

  /** Where a column's values are: its number, modulo the columns there are. */
  slotOf(column: number): number {
    return ((column % this.count) + this.count) % this.count;
  }

  /** Empties every column. */
  clear(): void {
    this.low.fill(NaN);
    this.high.fill(NaN);
    this.newest = undefined;
  }

  /** Moves the newest column on to `newest`, emptying the columns that come into view, or every
   * one where it moves past them all, or back. */
  advance(newest: number): void {
    const previous = this.newest;
    if (previous === undefined || newest < previous || newest - previous >= this.count) {
      this.low.fill(NaN);
      this.high.fill(NaN);
    } else {
      for (let column = previous + 1; column <= newest; column++) {
        const base = this.slotOf(column) * 6;
        this.low.fill(NaN, base, base + 6);
        this.high.fill(NaN, base, base + 6);
      }
    }
    this.newest = newest;
  }
}

export class MotionHistory {
  #values = new Float64Array(CAPACITY * STRIDE);
  #count = 0;
  #next = 0;
  /** Readings added since the history was made or last cleared, against which a trace counts
   * those it has taken. */
  #added = 0;
  /** Moves on each time the history is cleared, so a trace that took readings before starts
   * afresh. */
  #era = 0;

  add(t: Micros, gyro: readonly number[], accel: readonly number[]): void {
    const at = this.#next * STRIDE;
    this.#values[at] = t;
    for (let i = 0; i < 3; i++) {
      this.#values[at + 1 + i] = gyro[i];
      this.#values[at + 4 + i] = accel[i];
    }
    this.#next = (this.#next + 1) % CAPACITY;
    this.#count = Math.min(this.#count + 1, CAPACITY);
    this.#added++;
  }

  clear(): void {
    this.#count = 0;
    this.#next = 0;
    this.#added = 0;
    this.#era++;
  }

  /** The latest reading's time, or nothing yet. */
  get latest(): Micros | undefined {
    if (this.#count === 0) return undefined;
    return this.#values[((this.#next - 1 + CAPACITY) % CAPACITY) * STRIDE];
  }

  /**
   * Brings a trace's columns up to the latest reading: moves them on so the newest holds it, and
   * takes in the readings that came since they last took any, those still kept, leaving out any
   * from before their oldest column. Columns that have taken none, or took them before the history
   * was cleared, take every reading kept. Nothing allocated, and only the new readings read, so a
   * frame costs what the pad sends between two frames, however many seconds the trace shows.
   */
  update(trace: TraceColumns): void {
    if (trace.era !== this.#era) {
      trace.clear();
      trace.era = this.#era;
      trace.taken = 0;
    }
    const latest = this.latest;
    if (latest === undefined) return;
    const width = trace.width;
    const newest = Math.floor(latest / width);
    trace.advance(newest);
    const oldest = newest - trace.count + 1;
    const fresh = Math.min(this.#added - trace.taken, this.#count);
    const values = this.#values;
    const { low, high } = trace;
    const first = (this.#next - this.#count + CAPACITY) % CAPACITY;
    for (let i = this.#count - fresh; i < this.#count; i++) {
      const at = ((first + i) % CAPACITY) * STRIDE;
      const column = Math.floor(values[at] / width);
      if (column < oldest || column > newest) continue;
      const base = trace.slotOf(column) * 6;
      for (let v = 0; v < 6; v++) {
        const value = values[at + 1 + v];
        // A comparison with NaN is false, so the column's first reading sets both.
        if (!(low[base + v] <= value)) low[base + v] = value;
        if (!(high[base + v] >= value)) high[base + v] = value;
      }
    }
    trace.taken = this.#added;
  }
}
