// The racing test's readings and exercises (docs/plan.md, The racing test): the left stick's axis
// across as a steering wheel, and the triggers as the throttle and the brake. The readings are of
// the pad, never a score of the player; the exercises are plain state stepped once a frame, so
// they can be drawn by any component and tested without one. Nothing in them moves a view: the
// road never scrolls, and the pedals are gauges.

import type { Micros } from '$lib/input/contract';
import { seeded } from './seeded';

/** Bins the travel of a pedal is followed in, finer than any pad reports. */
const GAP_BINS = 4096;

/** The biggest gap is looked for between these shares of the travel, once the pedal has been
 * eased from below the first to past the second. */
export const GAP_FROM = 0.05;
export const GAP_TO = 0.95;

/** The readings a pedal took across its travel, from every row, and the widest stretch between
 * GAP_FROM and GAP_TO it never reported. */
export class TravelGaps {
  readonly #seen = new Uint8Array(GAP_BINS + 1);
  #low = false;
  #high = false;

  sample(value: number): void {
    const v = Math.min(1, Math.max(0, value));
    this.#seen[Math.round(v * GAP_BINS)] = 1;
    if (v <= GAP_FROM) this.#low = true;
    if (v >= GAP_TO) this.#high = true;
  }

  /** Whether the pedal has been eased through, from below GAP_FROM to past GAP_TO. */
  get eased(): boolean {
    return this.#low && this.#high;
  }

  /** The widest stretch it never reported, as a share of the travel, once eased through. */
  get biggest(): number | undefined {
    if (!this.eased) return undefined;
    const seen = this.#seen;
    let i = Math.round(GAP_FROM * GAP_BINS);
    while (i > 0 && !seen[i]) i--;
    const end = Math.round(GAP_TO * GAP_BINS);
    let previous = i;
    let widest = 0;
    for (i++; i <= GAP_BINS; i++) {
      if (!seen[i]) continue;
      widest = Math.max(widest, i - previous);
      previous = i;
      if (i >= end) break;
    }
    return widest / GAP_BINS;
  }
}

/** How much a reading moved while it was held: its standard deviation over each hold, by
 * Welford's method, and the median over the holds so far. */
export class HeldWander {
  readonly holds: number[] = [];
  #n = 0;
  #mean = 0;
  #m2 = 0;

  add(value: number): void {
    this.#n++;
    const delta = value - this.#mean;
    this.#mean += delta / this.#n;
    this.#m2 += delta * (value - this.#mean);
  }

  /** Forgets the hold going on, as when it was left before it was long enough. */
  drop(): void {
    this.#n = 0;
    this.#mean = 0;
    this.#m2 = 0;
  }

  /** Keeps the hold going on. */
  keep(): void {
    if (this.#n > 1) this.holds.push(Math.sqrt(this.#m2 / (this.#n - 1)));
    if (this.holds.length > 32) this.holds.shift();
    this.drop();
  }

  get median(): number | undefined {
    if (this.holds.length === 0) return undefined;
    const sorted = [...this.holds].sort((a, b) => a - b);
    const mid = sorted.length >> 1;
    return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }
}

/** A strip is this much of the stick's travel either side of its point, held for STRIP_HOLD_US. */
export const STRIP_HALF = 0.08;
export const STRIP_HOLD_US = 2_000_000;

/** Steering: the stick's tilt across is where the car is on the road, from -1 at the left edge to
 * 1 at the right, and strips come one at a time to hold it in. */
export class SteeringGame {
  /** Where the car is, as the stick reads across. */
  x = 0;
  /** The strip to hold the car in, as a point across the road. */
  strip: number;
  /** How far the car has been held in the strip, from 0 to 1. */
  fill = 0;
  held = 0;
  readonly wander = new HeldWander();
  #on = 0;
  #random: () => number;

  constructor(seed = 1) {
    this.#random = seeded(seed);
    this.strip = this.#place(0);
  }

  /** Steps by `dt` microseconds with the stick across at `x`; says whether a strip was held. */
  step(x: number, dt: Micros): boolean {
    this.x = Math.min(1, Math.max(-1, x));
    if (Math.abs(x - this.strip) > STRIP_HALF) {
      this.#on = 0;
      this.fill = 0;
      this.wander.drop();
      return false;
    }
    this.#on += dt;
    this.wander.add(x);
    this.fill = Math.min(1, this.#on / STRIP_HOLD_US);
    if (this.#on < STRIP_HOLD_US) return false;
    this.wander.keep();
    this.held++;
    this.#on = 0;
    this.fill = 0;
    this.strip = this.#place(this.strip);
    return true;
  }

  /** A strip within the road's 90% each way, at least 30% of the travel from `from`. */
  #place(from: number): number {
    for (let tries = 0; tries < 50; tries++) {
      const point = (this.#random() * 2 - 1) * 0.9;
      if (Math.abs(point - from) >= 0.3) return point;
    }
    return from > 0 ? -0.5 : 0.5;
  }
}

export const PEDALS = ['throttle', 'brake'] as const;
export type Pedal = (typeof PEDALS)[number];

/** The bands a pedal is held in, in turn, each BAND_HALF either side, for BAND_HOLD_US. */
export const BANDS = [0.3, 0.6, 0.9] as const;
export const BAND_HALF = 0.05;
export const BAND_HOLD_US = 1_500_000;

/** Pedals: a band at a time to hold a pedal in, each band in turn, the throttle's and then the
 * brake's, of the pedals the pad has. */
export class PedalsGame {
  /** The pedal to hold, and the band, as an index into BANDS. */
  pedal: Pedal;
  band = 0;
  /** How far it has been held in the band, from 0 to 1. */
  fill = 0;
  readonly wander: Record<Pedal, HeldWander> = {
    throttle: new HeldWander(),
    brake: new HeldWander()
  };
  readonly #pedals: readonly Pedal[];
  #on = 0;

  /** The game for the pedals a pad has. */
  constructor(pedals: readonly Pedal[] = PEDALS) {
    this.#pedals = pedals.length > 0 ? pedals : PEDALS;
    this.pedal = this.#pedals[0];
  }

  /** Steps by `dt` microseconds with the pedals at `values`, from 0 to 1; says whether a band was
   * held. */
  step(values: Partial<Record<Pedal, number>>, dt: Micros): boolean {
    const value = values[this.pedal];
    const wander = this.wander[this.pedal];
    if (value === undefined || Math.abs(value - BANDS[this.band]) > BAND_HALF) {
      this.#on = 0;
      this.fill = 0;
      wander.drop();
      return false;
    }
    this.#on += dt;
    wander.add(value);
    this.fill = Math.min(1, this.#on / BAND_HOLD_US);
    if (this.#on < BAND_HOLD_US) return false;
    wander.keep();
    this.#on = 0;
    this.fill = 0;
    this.band++;
    if (this.band === BANDS.length) {
      this.band = 0;
      const k = this.#pedals.indexOf(this.pedal);
      this.pedal = this.#pedals[(k + 1) % this.#pedals.length];
    }
    return true;
  }
}
