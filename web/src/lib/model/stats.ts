// What padbench measures of a pad as it is used, beside its live state (docs/plan.md, The stage,
// Tiles and Details panel): which controls have been pressed, how often, and the shortest press
// each made, from a press to a release both seen; chatter, a control released and pressed again
// within 10 ms, faster than a finger can, where the source reads often enough to see one; how far
// each stick reached in each direction, and where it rests once let go, and so its drift
// (rest.ts); the lowest and highest each axis reached; and the pad's turn about its vertical axis,
// from its gyroscope. Plain data, fed every press and every row, outside reactivity: the
// controller says when something the tiles show has changed.

import type { Capabilities, Micros } from '$lib/input/contract';
import { RestTrace, type RestMeasure } from './rest';

/** A release and a press closer than this are a bounce: no finger is that fast. */
export const BOUNCE_US = 10_000;

/** Readings must come closer together than this for chatter to be counted from them. Through
 * the Gamepad API, read once a frame and never more often than the browser polls, every 4 ms at
 * best, a bounce falls between readings at 60 Hz every time and often at any refresh rate, so a
 * count from it is no result; the engine's XInput, read every millisecond, sees most. */
export const CHATTER_READINGS_US = 4000;

/** Whether chatter is counted from a source's button changes: every one, or readings closer
 * together than `CHATTER_READINGS_US`. */
export function countsChatter(changes: Capabilities['buttonChanges']): boolean {
  return changes.kind === 'complete' || changes.intervalUs < CHATTER_READINGS_US;
}

/** The sectors a stick's reach is traced in, around the circle. */
export const SECTORS = 72;

/** A stick counts as reaching for its edge past this. */
export const REACHING_PAST = 0.5;

/** Bounces kept, newest first; the count goes on past them. */
const BOUNCES_KEPT = 50;

/** A control released and pressed again too soon: which, how long it was released, and when. */
export interface Bounce {
  control: string;
  gapUs: Micros;
  t: Micros;
}

/** One stick's trace: its furthest reach in each sector, and where it rests once let go. */
export class StickTrace {
  readonly reach = new Float64Array(SECTORS);
  /** Moves on whenever the reach grows or is forgotten, so a drawing of it is redrawn only then. */
  reachVersion = 0;
  readonly #rest = new RestTrace();

  /** Takes a reading at `t`, with up negative, as the axes are normalised. */
  sample(x: number, y: number, t: Micros): void {
    this.#rest.sample(x, y, t);
    // Not Math.hypot, which allocates in V8.
    const r = Math.sqrt(x * x + y * y);
    if (r > REACHING_PAST) {
      const angle = (Math.atan2(y, x) + 2 * Math.PI) % (2 * Math.PI);
      const k = Math.floor(angle / ((2 * Math.PI) / SECTORS)) % SECTORS;
      if (r > this.reach[k]) {
        this.reach[k] = r;
        this.reachVersion++;
      }
    }
  }

  /** Where it rests once let go, and its drift, by `now` (see RestTrace). */
  rest(now: Micros): RestMeasure | undefined {
    return this.#rest.measure(now);
  }

  /** How far from centre it reads once let go, by `now`. */
  drift(now: Micros): number | undefined {
    return this.#rest.measure(now)?.drift;
  }

  /** Whether a reading at `now` shows the stick at rest: within its drift and three times its
   * typical wander of centre, once it has been let go. */
  atRest(x: number, y: number, now: Micros): boolean {
    const rest = this.#rest.measure(now);
    return rest !== undefined && Math.sqrt(x * x + y * y) <= rest.radius;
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

  /** Forgets the reach and the releases, which are measured again. */
  reset(): void {
    this.reach.fill(0);
    this.reachVersion++;
    this.#rest.reset();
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
  /** The shortest press each control made, in microseconds, by control id: from a press to its
   * release, both seen, so never a press held when the pad connected or across lost input. */
  readonly shortest = new Map<string, Micros>();
  readonly left = new StickTrace();
  readonly right = new StickTrace();
  /** The lowest and highest each axis reached, normalised, by the axis's index. */
  low: number[] = [];
  high: number[] = [];
  /** The pad's turn about its vertical axis, in degrees, added up from the gyroscope. */
  yaw = 0;

  /** When each control was last released, and when each held now was pressed, where that press
   * was seen. */
  readonly #released = new Map<string, Micros>();
  readonly #pressedAt = new Map<string, Micros>();
  #motionAt: Micros | undefined;

  /** Takes a press, and returns the bounce it makes, if any. */
  press(control: string, t: Micros): Bounce | undefined {
    this.presses.set(control, (this.presses.get(control) ?? 0) + 1);
    this.#pressedAt.set(control, t);
    const released = this.#released.get(control);
    if (released === undefined || t - released > BOUNCE_US || t < released) return undefined;
    const bounce = { control, gapUs: t - released, t };
    this.bounceCount++;
    this.bounces.set(control, (this.bounces.get(control) ?? 0) + 1);
    this.chatter.unshift(bounce);
    if (this.chatter.length > BOUNCES_KEPT) this.chatter.pop();
    return bounce;
  }

  /** Takes a release, and returns whether it made the control's shortest press. */
  release(control: string, t: Micros): boolean {
    this.#released.set(control, t);
    const pressed = this.#pressedAt.get(control);
    this.#pressedAt.delete(control);
    if (pressed === undefined || t < pressed) return false;
    const before = this.shortest.get(control);
    if (before !== undefined && before <= t - pressed) return false;
    this.shortest.set(control, t - pressed);
    return true;
  }

  /** Input went missing: a press held across it is not timed, since its release and another
   * press may be among what was lost. Only `controls`' presses, where only theirs could be. */
  lose(controls?: readonly string[]): void {
    if (!controls) this.#pressedAt.clear();
    else for (const control of controls) this.#pressedAt.delete(control);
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

  /** Forgets the presses, their shortest and chatter, for "Reset counts". */
  resetCounts(): void {
    this.presses.clear();
    this.shortest.clear();
    this.#pressedAt.clear();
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
