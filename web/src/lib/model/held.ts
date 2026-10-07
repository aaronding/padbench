// How much a reading wanders while it is held steady (docs/plan.md, The racing test): each stretch
// of at least HOLD_US in which it stays within a band of where the stretch began, and within a
// range, gives its standard deviation, by Welford's method, and the median of the latest of them
// is the reading. A stretch can begin on the way into a hold, and ends on the way out of it, so
// its first SETTLING_US and its last LEAVING_US are left out, and only the hold between counts. A
// trigger eased to a partial pull and held, or the pad's turn held through a corner, shows how
// steadily it reads. Fed every reading, so it allocates nothing.

import type { Micros } from '$lib/input/contract';

/** A stretch counts once it lasts this long. */
export const HOLD_US = 1_000_000;
/** A stretch's readings this soon after it began are left out, as the reading may still be coming
 * to rest from the move into the hold, and so are those this close to its last, as the move out
 * of it may have begun. */
export const SETTLING_US = 250_000;
export const LEAVING_US = 125_000;
/** The latest stretches kept for the median. */
const KEPT = 32;
/** Room for the readings of the latest LEAVING_US, which wait to be counted until the hold goes
 * on past them: an eighth of a second at 8,000 a second, the fastest a pad reports. Past it, the
 * oldest is counted at once. */
const WAITING = 1024;

export class HeldWander {
  readonly #band: number;
  readonly #least: number;
  readonly #most: number;
  /** Each kept stretch's standard deviation, the latest KEPT, oldest first. */
  readonly #holds: number[] = [];
  /** The stretch going on: where it began, when it began and when it was last read, and its
   * counted readings' count, mean and summed squared deviations. */
  #from: number | undefined;
  #since: Micros = 0;
  #last: Micros = 0;
  #n = 0;
  #mean = 0;
  #m2 = 0;
  /** The readings waiting to be counted, a ring of their values and times, the oldest at
   * `#first`. */
  readonly #values = new Float64Array(WAITING);
  readonly #times = new Float64Array(WAITING);
  #first = 0;
  #waiting = 0;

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
    this.#last = t;
    if (t - this.#since < SETTLING_US) return;
    while (this.#waiting > 0 && t - this.#times[this.#first] >= LEAVING_US) this.#count();
    if (this.#waiting === WAITING) this.#count();
    const at = (this.#first + this.#waiting) % WAITING;
    this.#values[at] = value;
    this.#times[at] = t;
    this.#waiting++;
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

  /** Counts the oldest reading waiting. */
  #count(): void {
    const value = this.#values[this.#first];
    this.#first = (this.#first + 1) % WAITING;
    this.#waiting--;
    this.#n++;
    const delta = value - this.#mean;
    this.#mean += delta / this.#n;
    this.#m2 += delta * (value - this.#mean);
  }

  /** The stretch going on's standard deviation, once it is long enough. */
  #spread(): number | undefined {
    if (this.#from === undefined || this.#last - this.#since < HOLD_US || this.#n < 2) {
      return undefined;
    }
    return Math.sqrt(this.#m2 / (this.#n - 1));
  }

  /** Ends the stretch going on, keeping it if it was long enough, and leaving out the readings
   * still waiting, on the way out of it. */
  #end(): void {
    const spread = this.#spread();
    if (spread !== undefined) {
      if (this.#holds.length === KEPT) this.#holds.shift();
      this.#holds.push(spread);
    }
    this.#from = undefined;
    this.#waiting = 0;
  }
}
