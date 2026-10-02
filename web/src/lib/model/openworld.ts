// The open-world test's readings and exercises (docs/plan.md, The open-world test): the left stick
// walking a figure across a map, and the right stick moving a camera's frame across a panorama.
// The readings are of the pad, never a score of the player; the exercises are plain state stepped
// once a frame, so they can be drawn by any component and tested without one. Nothing in them
// moves a view: the map and the panorama are drawn once, and only the walker and the frame move.

import type { Micros } from '$lib/input/contract';
import { HeldWander } from './held-wander';
import { Crosshair, FIELD } from './shooter';
import { SECTORS } from './stats';

/** The walking bands, by how far the stick is pushed: walk, jog and run. */
export const WALK_BANDS = [
  { band: 'walk', from: 0.2, to: 0.4 },
  { band: 'jog', from: 0.5, to: 0.7 },
  { band: 'run', from: 0.9, to: Infinity }
] as const;
export type WalkBand = (typeof WALK_BANDS)[number]['band'];

/** Each band is held this long before the next is asked for. */
export const WALK_HOLD_US = 1_500_000;

/** Walk: the stick walks a figure across the map, its push the speed, capped as the shooter test's
 * crosshair is, and each band in turn is to be held. */
export class WalkGame {
  /** Where the walker is, moved as the crosshair is. */
  readonly walker = new Crosshair();
  /** Which way it last walked, in radians, with y down. */
  heading = -Math.PI / 2;
  /** The band asked for, as an index into WALK_BANDS, and how far it has been held, 0 to 1. */
  band = 0;
  fill = 0;
  held = 0;
  readonly wander: Record<WalkBand, HeldWander> = {
    walk: new HeldWander(),
    jog: new HeldWander(),
    run: new HeldWander()
  };
  #on = 0;

  /** Steps by `dt` microseconds with the stick at `sx`, `sy`; says whether a band was held. */
  step(sx: number, sy: number, dt: Micros): boolean {
    this.walker.move(sx, sy, dt);
    const r = Math.sqrt(sx * sx + sy * sy);
    if (r > 0.1) this.heading = Math.atan2(sy, sx);
    const { band, from, to } = WALK_BANDS[this.band];
    const wander = this.wander[band];
    if (r < from || r > to) {
      this.#on = 0;
      this.fill = 0;
      wander.drop();
      return false;
    }
    this.#on += dt;
    wander.add(r);
    this.fill = Math.min(1, this.#on / WALK_HOLD_US);
    if (this.#on < WALK_HOLD_US) return false;
    wander.keep();
    this.held++;
    this.#on = 0;
    this.fill = 0;
    this.band = (this.band + 1) % WALK_BANDS.length;
    return true;
  }
}

/** The eight directions, as numpad digits, from right going round as the stick's reach is traced:
 * with y down, so right, down-right, down and on. */
export const DIRECTION_DIGITS = [6, 3, 2, 1, 4, 7, 8, 9] as const;

/** A direction counts as reaching full speed past this. */
export const FULL_SPEED = 0.95;

/** How many of the eight directions a stick's traced reach (see stats.ts) gets past FULL_SPEED in,
 * of those it has reached into at all, and the direction it reaches least far in, as a numpad
 * digit. A direction's reach is the furthest of the sectors within 22.5 degrees of it. */
export function fullSpeed(reach: Float64Array): {
  reached: number;
  seen: number;
  weakest?: { digit: number; reach: number };
} {
  const width = 360 / SECTORS;
  let reached = 0;
  let seen = 0;
  let weakest: { digit: number; reach: number } | undefined;
  DIRECTION_DIGITS.forEach((digit, d) => {
    let furthest = 0;
    for (let k = 0; k < SECTORS; k++) {
      const centre = (k + 0.5) * width;
      const off = Math.abs(((centre - d * 45 + 540) % 360) - 180);
      if (off < 22.5) furthest = Math.max(furthest, reach[k]);
    }
    if (furthest === 0) return;
    seen++;
    if (furthest >= FULL_SPEED) reached++;
    if (!weakest || furthest < weakest.reach) weakest = { digit, reach: furthest };
  });
  return { reached, seen, weakest };
}

/** The camera's frame on the panorama, and how long a full push takes it from one end to the
 * other. */
export const VIEW = { width: 40, height: 26 } as const;
export const PAN_US = 4_000_000;

/** The slow band, either way, and how long a steady hold in it is. */
export const SLOW_FROM = 0.1;
export const SLOW_TO = 0.3;
export const SLOW_HOLD_US = 1_000_000;

/** Camera: the stick moves a frame across a panorama that never pans, its push the speed, slow
 * enough that a light push creeps; each second held steady in the slow band, the same way, is a
 * hold whose wobble is kept, and each crossing from one end to the other is a pan. */
export class CameraGame {
  /** The frame's top left corner on the field. */
  x = (FIELD.width - VIEW.width) / 2;
  y = (FIELD.height - VIEW.height) / 2;
  pans = 0;
  readonly wander = new HeldWander();
  #on = 0;
  #sign = 0;
  #end: 'left' | 'right' | undefined;

  /** Steps by `dt` microseconds with the stick at `sx`, `sy`. */
  step(sx: number, sy: number, dt: Micros): void {
    const r = Math.sqrt(sx * sx + sy * sy);
    const scale = r > 1 ? 1 / r : 1;
    const speed = ((FIELD.width - VIEW.width) / PAN_US) * dt * scale;
    this.x = Math.min(FIELD.width - VIEW.width, Math.max(0, this.x + sx * speed));
    this.y = Math.min(FIELD.height - VIEW.height, Math.max(0, this.y + sy * speed));
    const end = this.x <= 0 ? 'left' : this.x >= FIELD.width - VIEW.width ? 'right' : undefined;
    if (end && end !== this.#end) {
      if (this.#end) this.pans++;
      this.#end = end;
    }

    const a = Math.abs(sx);
    const sign = Math.sign(sx);
    if (a < SLOW_FROM || a > SLOW_TO || sign !== this.#sign) {
      this.#on = 0;
      this.wander.drop();
      this.#sign = a >= SLOW_FROM && a <= SLOW_TO ? sign : 0;
      if (this.#sign === 0) return;
    }
    this.#on += dt;
    this.wander.add(sx);
    if (this.#on < SLOW_HOLD_US) return;
    this.wander.keep();
    this.#on = 0;
  }
}

/** The readings a stick's axis across takes in the slow range, from 5% to 30% of its travel either
 * way: a stick that moves a slow pan in steps takes few. */
export class SlowLevels {
  readonly #seen = new Set<number>();

  sample(x: number): void {
    const a = Math.abs(x);
    // To a hundred-thousandth, finer than any stick reports, so floats of one reading are one.
    if (a >= 0.05 && a <= 0.3) this.#seen.add(Math.round(x * 100_000));
  }

  get count(): number {
    return this.#seen.size;
  }
}
