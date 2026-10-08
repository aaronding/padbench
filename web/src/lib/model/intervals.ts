// The time between a pad's reports, for the Polling rate card (docs/plan.md, The cards): from the
// report times a source passes on, where it passes on every one, the latest intervals give the
// median, the jitter (p99 − median), the longest gap and a histogram. A gap in the input breaks
// the chain, so the time across it is not taken for an interval.

import type { Micros } from '$lib/input/contract';

/** How many of the latest intervals are kept: at 1000 Hz, the last two seconds. */
export const INTERVALS_KEPT = 2000;

/** Fewer intervals than this say nothing yet. */
export const INTERVALS_NEEDED = 20;

/** The histogram's bars. */
export const BINS = 24;

/** What the latest intervals say, in microseconds. */
export interface IntervalSummary {
  count: number;
  mean: number;
  median: number;
  p99: number;
  /** p99 − median: how far the slow reports stray from the usual one. */
  jitter: number;
  longest: number;
  /** How many intervals fall in each of `BINS` bars of `binUs`, from 0; `beyond` counts the
   * rest, longer than the last bar reaches. */
  bins: number[];
  binUs: number;
  beyond: number;
}

export class ReportIntervals {
  #values = new Float64Array(INTERVALS_KEPT);
  #count = 0;
  #next = 0;
  #last: Micros | undefined;

  /** A report arrived at `t`. */
  add(t: Micros): void {
    const last = this.#last;
    this.#last = t;
    if (last === undefined || t < last) return;
    this.#values[this.#next] = t - last;
    this.#next = (this.#next + 1) % INTERVALS_KEPT;
    this.#count = Math.min(this.#count + 1, INTERVALS_KEPT);
  }

  /** Input went missing: the next report starts a new chain. */
  break(): void {
    this.#last = undefined;
  }

  /** Forgets every interval, as for another stream. */
  reset(): void {
    this.#count = 0;
    this.#next = 0;
    this.#last = undefined;
  }

  summary(): IntervalSummary | undefined {
    const n = this.#count;
    if (n < INTERVALS_NEEDED) return undefined;
    const sorted = this.#values.slice(0, n).sort();
    const at = (share: number) => sorted[Math.min(n - 1, Math.floor(share * (n - 1)))];
    const median = at(0.5);
    const p99 = at(0.99);
    const longest = sorted[n - 1];
    let sum = 0;
    for (const value of sorted) sum += value;
    // The bars reach past the slow reports, and at least to twice the usual interval, so a
    // steady pad shows as one tall bar in the middle rather than filling the chart.
    const reach = Math.max(2 * median, 1.25 * p99, 1);
    const binUs = reach / BINS;
    const bins = new Array<number>(BINS).fill(0);
    let beyond = 0;
    for (const value of sorted) {
      const bin = Math.floor(value / binUs);
      if (bin < BINS) bins[bin]++;
      else beyond++;
    }
    return {
      count: n,
      mean: sum / n,
      median,
      p99,
      jitter: p99 - median,
      longest,
      bins,
      binUs,
      beyond
    };
  }
}
