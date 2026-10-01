// The last few seconds of a pad's motion sensors, for the Motion tab's traces (docs/plan.md,
// Details panel): each reading's time and its six values in their units, the gyroscope in
// degrees a second and the accelerometer in g, kept in a ring so a pad reporting fast allocates
// nothing as it goes.

import type { Micros } from '$lib/input/contract';

/** How far back the traces reach, in microseconds. */
export const HISTORY_US = 5_000_000;

/** Readings kept at most: five seconds at 1600 a second. */
const CAPACITY = 8192;

/** One reading's slots: its time, then gyro x, y, z and accel x, y, z. */
const STRIDE = 7;

export class MotionHistory {
  #values = new Float64Array(CAPACITY * STRIDE);
  #count = 0;
  #next = 0;

  add(t: Micros, gyro: readonly number[], accel: readonly number[]): void {
    const at = this.#next * STRIDE;
    this.#values[at] = t;
    for (let i = 0; i < 3; i++) {
      this.#values[at + 1 + i] = gyro[i];
      this.#values[at + 4 + i] = accel[i];
    }
    this.#next = (this.#next + 1) % CAPACITY;
    this.#count = Math.min(this.#count + 1, CAPACITY);
  }

  clear(): void {
    this.#count = 0;
    this.#next = 0;
  }

  /** The latest reading's time, or nothing yet. */
  get latest(): Micros | undefined {
    if (this.#count === 0) return undefined;
    return this.#values[((this.#next - 1 + CAPACITY) % CAPACITY) * STRIDE];
  }

  /**
   * The readings from `from` on, over `span`, gathered into `count` columns of time, as a trace
   * `count` pixels wide shows them: for each column and each of the six values, gyro x, y, z then
   * accel x, y, z, the lowest into `low` and the highest into `high`, at `column * 6 + value`, or
   * NaN in a column no reading fell in. One pass, and nothing allocated, however fast the pad.
   */
  columns(from: Micros, span: Micros, count: number, low: Float64Array, high: Float64Array): void {
    low.fill(NaN, 0, count * 6);
    high.fill(NaN, 0, count * 6);
    const values = this.#values;
    const first = (this.#next - this.#count + CAPACITY) % CAPACITY;
    for (let i = 0; i < this.#count; i++) {
      const at = ((first + i) % CAPACITY) * STRIDE;
      const t = values[at];
      if (t < from) continue;
      const base = Math.min(count - 1, Math.floor(((t - from) / span) * count)) * 6;
      for (let v = 0; v < 6; v++) {
        const value = values[at + 1 + v];
        // A comparison with NaN is false, so the column's first reading sets both.
        if (!(low[base + v] <= value)) low[base + v] = value;
        if (!(high[base + v] >= value)) high[base + v] = value;
      }
    }
  }
}
