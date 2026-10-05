// How much a reading wanders while it is held steady (docs/plan.md, The racing test): each stretch
// of at least HOLD_US in which it stays within a band of where the stretch began, and within a
// range, gives its standard deviation, by Welford's method, and the median of the latest of them
// is the reading. A trigger eased to a partial pull and held, or the pad's turn held through a
// corner, shows how steadily it reads. Fed every reading, so it allocates nothing.

import type { Micros } from '$lib/input/contract';

/** A stretch counts once it lasts this long. */
export const HOLD_US = 1_000_000;
/** The latest stretches kept for the median. */
const KEPT = 32;

export class HeldWander {
  readonly #band: number;
  readonly #least: number;
  readonly #most: number;
  /** Each kept stretch's standard deviation, the latest KEPT, oldest first. */
  readonly #holds: number[] = [];
  /** The stretch going on: where it began, when it began and when it was last read, and its
   * readings' count, mean and summed squared deviations. */
  #from: number | undefined;
  #since: Micros = 0;
  #last: Micros = 0;
  #n = 0;
  #mean = 0;
  #m2 = 0;

  /** Stretches stay within `band` of where they began, and at least `least` and at most `most`
   * from nothing, either side of it. */
  constructor(band: number, least: number, most = Infinity) {
    this.#band = band;
    this.#least = least;
    this.#most = most;
  }

  /** Takes a reading at `t`. */
  sample(value: number, t: Micros): void {
    const size = Math.abs(value);
    const within = size >= this.#least && size <= this.#most;
    const from = this.#from;
    if (from !== undefined && (!within || Math.abs(value - from) > this.#band || t < this.#last)) {
      this.#end();
    }
    if (!within) return;
    if (this.#from === undefined) {
      this.#from = value;
      this.#since = t;
      this.#n = this.#mean = this.#m2 = 0;
    }
    this.#n++;
    const delta = value - this.#mean;
    this.#mean += delta / this.#n;
    this.#m2 += delta * (value - this.#mean);
    this.#last = t;
  }

  /** The median standard deviation of the stretches so far, the one going on among them once it
   * is long enough; undefined before the first. */
  get wander(): number | undefined {
    const all = [...this.#holds];
    const going = this.#spread();
    if (going !== undefined) all.push(going);
    if (all.length === 0) return undefined;
    all.sort((a, b) => a - b);
    const mid = all.length >> 1;
    return all.length % 2 === 1 ? all[mid] : (all[mid - 1] + all[mid]) / 2;
  }

  /** The stretch going on's standard deviation, once it is long enough. */
  #spread(): number | undefined {
    if (this.#from === undefined || this.#last - this.#since < HOLD_US || this.#n < 2) {
      return undefined;
    }
    return Math.sqrt(this.#m2 / (this.#n - 1));
  }

  /** Ends the stretch going on, keeping it if it was long enough. */
  #end(): void {
    const spread = this.#spread();
    if (spread !== undefined) {
      if (this.#holds.length === KEPT) this.#holds.shift();
      this.#holds.push(spread);
    }
    this.#from = undefined;
  }
}
