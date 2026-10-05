// The first-person shooter test's rifle (docs/plan.md, The first-person shooter test): 30 rounds,
// ten a second while the trigger is held, reloaded with a press or by itself once empty. Each shot
// kicks the view, which the right stick pulls back down, and widens the spread, which aiming down
// sights tightens and moving and jumping widen. Where a shot goes within the spread is here; what
// it hits is the game's.

import type { Micros } from '$lib/input/contract';

export const MAGAZINE = 30;
/** The time between shots while the trigger is held: ten a second. */
export const SHOT_US = 100_000;
export const RELOAD_US = 1_800_000;
/** How long the sights take to come up, or go down. */
export const AIM_US = 180_000;

/** The spread, as the half-angle of the cone a shot lands in, in degrees: from the hip and down
 * the sights, more on the move at walking speed and in the air, and the most shots add. */
export const HIP_SPREAD = 2.5;
export const AIMED_SPREAD = 0.5;
export const MOVING_SPREAD = 2;
export const AIRBORNE_SPREAD = 4;
export const MOST_BLOOM = 3;
/** Each shot adds this much spread, which goes again once the rifle rests for BLOOM_REST_US. */
const BLOOM_PER_SHOT = 0.4;
const BLOOM_REST_US = 150_000;
const BLOOM_FADES = 8;

/** Each shot kicks the view up this far from the hip and down the sights, in degrees, and to one
 * side by up to SIDE_KICK. The kick comes over about KICK_US. */
export const HIP_KICK = 0.6;
export const AIMED_KICK = 0.35;
export const SIDE_KICK = 0.25;
const KICK_US = 30_000;

const RADIANS = Math.PI / 180;

/** What the player asks of the rifle in a step. */
export interface Asks {
  /** The trigger held. */
  fire: boolean;
  /** Aiming down sights held. */
  aim: boolean;
  /** Reload pressed since the last step. */
  reload: boolean;
}

export class Rifle {
  rounds = MAGAZINE;
  /** How long the reload has left, or 0 while there is none. */
  reloading: Micros = 0;
  /** How far down the sights, from 0 at the hip to 1. */
  aim = 0;
  /** The spread the shots add, in degrees. */
  bloom = 0;
  /** Shots fired, ever: the muzzle flashes and the rifle kicks back with each. */
  shots = 0;
  /** The kick still to come, up and to the left, in radians. */
  #kickUp = 0;
  #kickLeft = 0;
  /** Until the next shot can go. */
  #wait: Micros = 0;
  /** Since the last shot. */
  #rested: Micros = Infinity;

  /** Full, at the hip, with nothing still to come. */
  reset(): void {
    this.rounds = MAGAZINE;
    this.reloading = 0;
    this.aim = 0;
    this.bloom = 0;
    this.#kickUp = this.#kickLeft = 0;
    this.#wait = 0;
    this.#rested = Infinity;
  }

  /** The spread now, in degrees, for a body moving at `pace` of walking speed, in the air or not. */
  spread(pace: number, airborne: boolean): number {
    const aimed = this.aim;
    return (
      HIP_SPREAD +
      (AIMED_SPREAD - HIP_SPREAD) * aimed +
      MOVING_SPREAD * Math.min(1.5, pace) * (1 - 0.7 * aimed) +
      (airborne ? AIRBORNE_SPREAD : 0) +
      this.bloom
    );
  }

  /** Steps the rifle by `dt`, as `asks` says; returns how many shots it fired, each of which the
   * game sends down the view within the spread, then kicks. `random` gives each kick's side. */
  step(dt: Micros, asks: Asks, random: () => number): number {
    const aimStep = dt / AIM_US;
    this.aim = asks.aim ? Math.min(1, this.aim + aimStep) : Math.max(0, this.aim - aimStep);

    if (this.reloading > 0) {
      this.reloading = Math.max(0, this.reloading - dt);
      if (this.reloading === 0) this.rounds = MAGAZINE;
    } else if (asks.reload && this.rounds < MAGAZINE) {
      this.reloading = RELOAD_US;
    }

    let fired = 0;
    // Shots go at the step's start, the first the moment the trigger is pulled; while it stays
    // held, what is left of the wait carries over, so they come ten a second at any step.
    while (asks.fire && this.reloading === 0 && this.rounds > 0 && this.#wait <= 0.5) {
      this.rounds--;
      this.shots++;
      fired++;
      this.#wait += SHOT_US;
      this.#rested = 0;
      this.bloom = Math.min(MOST_BLOOM, this.bloom + BLOOM_PER_SHOT);
      const kick = HIP_KICK + (AIMED_KICK - HIP_KICK) * this.aim;
      this.#kickUp += kick * RADIANS;
      this.#kickLeft += (random() * 2 - 1) * SIDE_KICK * (1 - 0.4 * this.aim) * RADIANS;
      // Empty: the rifle reloads by itself.
      if (this.rounds === 0) this.reloading = RELOAD_US;
    }
    this.#wait -= dt;
    if (!asks.fire || this.reloading > 0) this.#wait = Math.max(0, this.#wait);
    this.#rested += dt;
    if (this.#rested >= BLOOM_REST_US) {
      this.bloom = Math.max(0, this.bloom - (BLOOM_FADES * dt) / 1_000_000);
    }
    return fired;
  }

  /** The share of the kick still to come that this step brings, up and to the left, in radians,
   * into `out`. */
  kick(dt: Micros, out: { up: number; left: number }): void {
    const share = 1 - Math.exp(-dt / KICK_US);
    out.up = this.#kickUp * share;
    out.left = this.#kickLeft * share;
    this.#kickUp -= out.up;
    this.#kickLeft -= out.left;
  }
}

/** A direction within `spread` degrees of the unit vector `d`, chosen evenly over the cone's
 * disc by two random numbers, into `out`. */
export function scatter(
  d: { x: number; y: number; z: number },
  spread: number,
  u: number,
  v: number,
  out: { x: number; y: number; z: number }
): void {
  const angle = spread * RADIANS * Math.sqrt(u);
  const around = 2 * Math.PI * v;
  // Two directions square to d and to each other: a level one, and one square to both.
  let ax = -d.z;
  let az = d.x;
  let length = Math.sqrt(ax * ax + az * az);
  if (length < 1e-9) {
    // Straight up or down: any level direction is square to it.
    ax = 1;
    az = 0;
    length = 1;
  }
  ax /= length;
  az /= length;
  const bx = d.y * az;
  const by = d.z * ax - d.x * az;
  const bz = -d.y * ax;
  const s = Math.sin(angle);
  const c = Math.cos(angle);
  const ca = Math.cos(around) * s;
  const sa = Math.sin(around) * s;
  out.x = d.x * c + ax * ca + bx * sa;
  out.y = d.y * c + by * sa;
  out.z = d.z * c + az * ca + bz * sa;
}
