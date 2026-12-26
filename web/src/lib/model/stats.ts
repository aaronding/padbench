// What padbench measures of a pad as it is used, beside its live state (docs/plan.md, The stage,
// The cards and Details panel): which controls have been pressed, how often, and how long each of
// their latest presses was held, from a press to a release both seen; chatter, a control released
// and pressed again within 10 ms, faster than a finger can, where the source reads often enough to
// see one; how far each stick reached in each direction, and where it rests once let go, and so its
// drift (rest.ts); and the lowest and highest each axis reached. How the pad is turned in space is
// orientation.ts's. Plain data, fed every press and every row, and the sticks of each state the pad
// is declared with, outside reactivity: the controller says when something the cards show has
// changed.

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

/** How far past its rest radius a reading still counts as at rest. A stick that rests without
 * wandering, as a perfectly still one does, has its drift where it reads, given back by sums whose
 * last bits change as time goes on and leave it a hair either side of the reading; this is far
 * below the smallest step any stick reports. */
const REST_SLACK = 1e-9;

/** How far from centre, of its travel, a stick reads before it counts as moved: enough that one
 * resting slightly off centre, as worn ones do, does not look moved. */
const MOVED_PAST = 0.1;

/** The sectors a stick's reach is traced in, around the circle: 11.25° each, centred on the axes,
 * as other testers trace a gate, so the average error reads as theirs does. */
export const SECTORS = 32;

/** The travel steps an analog trigger's coverage ladder records from 0% (bin 0) through 50%
 * (bin 12) to 100% (bin 24), lighting each bin seen so deadzones, trigger stops and skipped steps
 * show directly alongside the live bar. */
export const TRIGGER_BINS = 25;

/** A stick counts as reaching for its edge past this. */
export const REACHING_PAST = 0.5;

/** Reach traced in this share of the sectors counts as round the whole edge, from when Edge and
 * the average error show. */
export const ROUND = 0.9;

/** A sector that reached less than both its neighbours by more than this, of full travel, is one
 * a quick turn skipped, keeping what a flick or a part push left in it: a worn stick falls short
 * across a run of sectors, never in one alone, and a gate's own shape is lowest where it is
 * flattest, a square gate's 4% under its neighbours at the axes. */
export const SKIPPED_BY = 0.1;

/** Bounces kept, newest first; the count goes on past them. */
const BOUNCES_KEPT = 50;

/** Timed presses kept for each control, newest first: as many as the stage shows by it. */
export const PRESS_TIMES_KEPT = 3;

/** A control released and pressed again too soon: which, how long it was released, and when. */
export interface Bounce {
  control: string;
  gapUs: Micros;
  t: Micros;
}

/** A press timed from its press to its release, both seen: how long it was held, when it was let
 * go by the page's clock, in milliseconds, and its number among the presses timed so far. */
export interface TimedPress {
  us: Micros;
  at: number;
  n: number;
}

/** One stick's trace: its furthest reach in each sector, and where it rests once let go. */
export class StickTrace {
  readonly reach = new Float64Array(SECTORS);
  /** Moves on whenever the reach grows or is forgotten, so a drawing of it is redrawn only then. */
  reachVersion = 0;
  readonly #rest = new RestTrace();

  /** Exposes the underlying RestTrace for per-release history inspection. */
  get restTrace(): RestTrace {
    return this.#rest;
  }

  /** Takes a reading at `t`, with up negative, as the axes are normalised. */
  sample(x: number, y: number, t: Micros): void {
    this.#rest.sample(x, y, t);
    // Not Math.hypot, which allocates in V8.
    const r = Math.sqrt(x * x + y * y);
    if (r > REACHING_PAST) {
      const angle = (Math.atan2(y, x) + 2 * Math.PI) % (2 * Math.PI);
      const k = Math.round(angle / ((2 * Math.PI) / SECTORS)) % SECTORS;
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
   * typical wander of centre, once it has been let go. The Raw tab asks this, and the stage's
   * drawing and the Sticks card through `moved`, so they agree. */
  atRest(x: number, y: number, now: Micros): boolean {
    const rest = this.#rest.measure(now);
    return rest !== undefined && Math.sqrt(x * x + y * y) <= rest.radius + REST_SLACK;
  }

  /** Whether a reading at `now` shows the stick moved: past a tenth of its travel, and not at
   * rest, so a stick that drifts further counts only past its drift and three times its typical
   * wander. The stage's drawing lights its gate ring then, and the Sticks card shows its values,
   * so the two agree. */
  moved(x: number, y: number, now: Micros): boolean {
    return Math.sqrt(x * x + y * y) > MOVED_PAST && !this.atRest(x, y, now);
  }

  /** The share of sectors the stick has reached into, from 0 to 1. */
  covered(): number {
    return this.reach.filter((r) => r > 0).length / SECTORS;
  }

  /** Whether the stick has gone round its edge, reaching into ROUND of its sectors, from when
   * its edge is shown. */
  round(): boolean {
    return this.covered() >= ROUND;
  }

  /** The least and most it reached, and its average distance from full travel, which a round
   * gate and a perfect stick make 0: the root mean square, as other testers take it, which weighs
   * the sectors furthest off a little more than a plain average. Over the sectors it reached into,
   * leaving out those a quick turn skipped (see SKIPPED_BY). Before the stick has gone round,
   * flicks and part pushes have filled sectors only part of the way, so it is shown once it has
   * (see round). */
  edge(): { low: number; high: number; error: number } | undefined {
    const reach = this.reach;
    let low = Infinity;
    let high = 0;
    let sum = 0;
    let count = 0;
    for (let k = 0; k < SECTORS; k++) {
      const r = reach[k];
      if (r === 0) continue;
      const before = reach[(k + SECTORS - 1) % SECTORS];
      const after = reach[(k + 1) % SECTORS];
      if (r < Math.min(before, after) - SKIPPED_BY) continue;
      low = Math.min(low, r);
      high = Math.max(high, r);
      sum += (r - 1) ** 2;
      count++;
    }
    return count === 0 ? undefined : { low, high, error: Math.sqrt(sum / count) };
  }

  /** Forgets the reach and the releases, which are measured again. */
  reset(): void {
    this.reach.fill(0);
    this.reachVersion++;
    this.#rest.reset();
  }
}

/** One analog trigger's step-coverage trace across `TRIGGER_BINS` buckets from 0% to 100%. */
export class TriggerTrace {
  readonly bins = new Uint8Array(TRIGGER_BINS);
  /** Increments whenever a new bin lights or the trace resets, so the UI updates DOM classes only then. */
  binsVersion = 0;
  /** Whether the trigger has moved off rest (> 0.5%) since connecting or the last reset. */
  pulled = false;

  /** Records a normalised trigger reading (0..1) into its nearest travel bin. */
  sample(value: number): void {
    const clamped = value <= 0 ? 0 : value >= 1 ? 1 : value;
    const k = Math.round(clamped * (TRIGGER_BINS - 1));
    if (this.bins[k] === 0) {
      this.bins[k] = 1;
      this.binsVersion++;
    }
    if (clamped > 0.005) this.pulled = true;
  }

  /** How many travel bins have lit so far (0..TRIGGER_BINS). */
  litCount(): number {
    let count = 0;
    for (let i = 0; i < TRIGGER_BINS; i++) count += this.bins[i];
    return count;
  }

  /** Clears all lit bins and the pulled flag. */
  reset(): void {
    this.bins.fill(0);
    this.pulled = false;
    this.binsVersion++;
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
  /** Each control's latest timed presses, newest first, by control id: from a press to its
   * release, both seen, so never a press held when the pad connected or across lost input. */
  readonly timed = new Map<string, TimedPress[]>();
  readonly left = new StickTrace();
  readonly right = new StickTrace();
  readonly leftTrigger = new TriggerTrace();
  readonly rightTrigger = new TriggerTrace();
  /** The lowest and highest each axis reached, normalised, by the axis's index. */
  low: number[] = [];
  high: number[] = [];

  /** When each control was last released, and when each held now was pressed, where that press
   * was seen. */
  readonly #released = new Map<string, Micros>();
  readonly #pressedAt = new Map<string, Micros>();
  #timedCount = 0;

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

  /** Takes a release, `now` by the page's clock, and returns whether it timed the control's
   * press. */
  release(control: string, t: Micros, now = performance.now()): boolean {
    this.#released.set(control, t);
    const pressed = this.#pressedAt.get(control);
    this.#pressedAt.delete(control);
    if (pressed === undefined || t < pressed) return false;
    const kept = this.timed.get(control) ?? [];
    kept.unshift({ us: t - pressed, at: now, n: ++this.#timedCount });
    if (kept.length > PRESS_TIMES_KEPT) kept.pop();
    this.timed.set(control, kept);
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

  /** Forgets seen presses, chatter, and timed presses, for the Buttons card's Reset. */
  resetButtons(): void {
    this.presses.clear();
    this.bounces.clear();
    this.chatter = [];
    this.bounceCount = 0;
    this.timed.clear();
    this.#released.clear();
    this.#pressedAt.clear();
  }

  /** Forgets the sticks' and axes' traces, for the Sticks card's Reset. */
  resetTraces(): void {
    this.left.reset();
    this.right.reset();
    this.leftTrigger.reset();
    this.rightTrigger.reset();
    this.low = [];
    this.high = [];
  }

  /** Forgets the triggers' recorded range extremes and step ladders, for the Triggers card's Reset. */
  resetTriggers(indices: readonly number[]): void {
    this.leftTrigger.reset();
    this.rightTrigger.reset();
    for (const index of indices) {
      delete this.low[index];
      delete this.high[index];
    }
  }
}
