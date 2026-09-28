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

  /** Calls `visit` with each reading from `from` on, oldest first: its time and its six values,
   * gyro x, y, z then accel x, y, z, in a view that is reused, so read it at once. */
  forEach(from: Micros, visit: (t: Micros, values: Float64Array) => void): void {
    const first = (this.#next - this.#count + CAPACITY) % CAPACITY;
    for (let i = 0; i < this.#count; i++) {
      const at = ((first + i) % CAPACITY) * STRIDE;
      const t = this.#values[at];
      if (t < from) continue;
      visit(t, this.#values.subarray(at + 1, at + STRIDE));
    }
  }
}
