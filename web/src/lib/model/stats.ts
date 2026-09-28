// What padbench measures of a pad as it is used, beside its live state (docs/plan.md, The stage,
// Tiles and Details panel): which controls have been pressed and how often; chatter, a control
// released and pressed again within 10 ms, faster than a finger can; how far each stick reached in
// each direction, and where it rests; the lowest and highest each axis reached; and the pad's turn
// about its vertical axis, from its gyroscope. Plain data, fed every press and every row, outside
// reactivity: the controller says when something the tiles show has changed.

import type { Micros } from '$lib/input/contract';

/** A release and a press closer than this are a bounce: no finger is that fast. */
export const BOUNCE_US = 10_000;

/** The sectors a stick's reach is traced in, around the circle. */
export const SECTORS = 72;

/** A stick counts as at rest within this of centre, and as reaching for its edge past this. */
export const REST_WITHIN = 0.2;
export const REACHING_PAST = 0.5;

/** Readings at rest kept for the spread: about three seconds of frames. */
const REST_KEPT = 180;

/** Bounces kept, newest first; the count goes on past them. */
const BOUNCES_KEPT = 50;

/** A control released and pressed again too soon: which, how long it was released, and when. */
export interface Bounce {
  control: string;
  gapUs: Micros;
  t: Micros;
}

/** One stick's trace: its furthest reach in each sector, and its readings at rest. */
export class StickTrace {
  readonly reach = new Float64Array(SECTORS);
  readonly #rest: [number, number][] = [];

  /** Takes a reading, with up negative, as the axes are normalised. */
  sample(x: number, y: number): void {
    const r = Math.hypot(x, y);
    if (r > REACHING_PAST) {
      const angle = (Math.atan2(y, x) + 2 * Math.PI) % (2 * Math.PI);
      const k = Math.floor(angle / ((2 * Math.PI) / SECTORS)) % SECTORS;
      if (r > this.reach[k]) this.reach[k] = r;
    } else if (r < REST_WITHIN) {
      this.#rest.push([x, y]);
      if (this.#rest.length > REST_KEPT) this.#rest.shift();
    }
  }

  /** Where the stick rests, as its distance from centre, and how much it wanders there, as the
   * readings' standard deviation; undefined before any reading at rest. */
  rest(): { offset: number; spread: number } | undefined {
    const n = this.#rest.length;
    if (n === 0) return undefined;
    let mx = 0;
    let my = 0;
    for (const [x, y] of this.#rest) {
      mx += x / n;
      my += y / n;
    }
    let variance = 0;
    for (const [x, y] of this.#rest) variance += ((x - mx) ** 2 + (y - my) ** 2) / n;
    return { offset: Math.hypot(mx, my), spread: Math.sqrt(variance) };
  }

  /** The share of sectors the stick has reached into, from 0 to 1. */
  covered(): number {
    return this.reach.filter((r) => r > 0).length / SECTORS;
  }

  /** The least and most it reached, over the sectors it reached into; and the average distance
   * from full travel, which a round gate and a perfect stick make 0. */
  edge(): { low: number; high: number; error: number } | undefined {
    const reached = [...this.reach].filter((r) => r > 0);
    if (reached.length === 0) return undefined;
    return {
      low: Math.min(...reached),
      high: Math.max(...reached),
      error: reached.reduce((sum, r) => sum + Math.abs(r - 1), 0) / reached.length
    };
  }

  reset(): void {
    this.reach.fill(0);
    this.#rest.length = 0;
  }
}

export class PadStats {
  /** Presses by control id; a control in here has been seen. */
  readonly presses = new Map<string, number>();
  /** Bounces by control id, counted past the ones kept. */
  readonly bounces = new Map<string, number>();
  /** The latest bounces, newest first. */
  chatter: Bounce[] = [];
  /** All bounces so far. */
  bounceCount = 0;
  readonly left = new StickTrace();
  readonly right = new StickTrace();
  /** The lowest and highest each axis reached, normalised, by the axis's index. */
  low: number[] = [];
  high: number[] = [];
  /** The pad's turn about its vertical axis, in degrees, added up from the gyroscope. */
  yaw = 0;

  /** When each control was last released. */
  readonly #released = new Map<string, Micros>();
  #motionAt: Micros | undefined;

  /** Takes a press, and returns the bounce it makes, if any. */
  press(control: string, t: Micros): Bounce | undefined {
    this.presses.set(control, (this.presses.get(control) ?? 0) + 1);
    const released = this.#released.get(control);
    if (released === undefined || t - released > BOUNCE_US || t < released) return undefined;
    const bounce = { control, gapUs: t - released, t };
    this.bounceCount++;
    this.bounces.set(control, (this.bounces.get(control) ?? 0) + 1);
    this.chatter.unshift(bounce);
    if (this.chatter.length > BOUNCES_KEPT) this.chatter.pop();
    return bounce;
  }

  release(control: string, t: Micros): void {
    this.#released.set(control, t);
  }

  /** Takes one reading of every axis, normalised, by the axes' indices. */
  range(values: readonly number[]): void {
    for (let i = 0; i < values.length; i++) {
      const v = values[i];
      if (!(v >= (this.low[i] ?? Infinity))) this.low[i] = v;
      if (!(v <= (this.high[i] ?? -Infinity))) this.high[i] = v;
    }
  }

  /** Takes a gyroscope reading about the vertical axis, in degrees a second, at `t`. A gap of
   * more than a second is not added across, since the pad may have turned unseen. */
  turn(degreesPerSecond: number, t: Micros): void {
    const last = this.#motionAt;
    this.#motionAt = t;
    if (last === undefined || t <= last || t - last > 1_000_000) return;
    this.yaw += (degreesPerSecond * (t - last)) / 1_000_000;
  }

  /** Sets the turn back to 0, facing where the pad faces now. */
  recentre(): void {
    this.yaw = 0;
  }

  /** Forgets the presses and chatter, for "Reset counts". */
  resetCounts(): void {
    this.presses.clear();
    this.bounces.clear();
    this.chatter = [];
    this.bounceCount = 0;
  }

  /** Forgets the sticks' and axes' traces, for "Reset traces". */
  resetTraces(): void {
    this.left.reset();
    this.right.reset();
    this.low = [];
    this.high = [];
  }
}
