// What the racing test plays on the pad as the car is driven (docs/plan.md, The racing test): on a
// DualSense, its adaptive triggers, the brake firming up as it is pressed and buzzing while the ABS
// holds the brakes at the grip's limit, and the throttle's light resistance buzzing while traction
// control holds the rear tyres back; and the rumble, the weak motor buzzing on the kerbs, harder
// with speed, and the strong one rumbling on the grass and thumping for a hit. Worked out once a
// step from the car; the dialog writes what changed through the pad's source.

import type { Micros } from '$lib/input/contract';
import type { TriggerEffect } from '../trigger-effects';
import type { Car } from './car';

/** The brake: a slope of resistance from a tenth of its travel to four fifths, from 1 to 6 of 8;
 * and while the ABS works, a buzz. */
export const BRAKE_FEEL: TriggerEffect = {
  kind: 'slope',
  start: 1,
  end: 8,
  startStrength: 1,
  endStrength: 6
};
export const BRAKE_ABS: TriggerEffect = {
  kind: 'vibration',
  position: 1,
  amplitude: 5,
  frequency: 30
};
/** The throttle: a light resistance from a tenth of its travel; and while traction control holds
 * the rear tyres back, a buzz. */
export const THROTTLE_FEEL: TriggerEffect = { kind: 'feedback', position: 1, strength: 2 };
export const THROTTLE_SPIN: TriggerEffect = {
  kind: 'vibration',
  position: 1,
  amplitude: 3,
  frequency: 25
};

/** A buzz starts once its cause has lasted ON_US, and stops once it has been gone OFF_US, so a
 * moment at the limit does not flicker it. */
const ON_US = 50_000;
const OFF_US = 150_000;
/** A hit thumps for this long. */
const THUMP_US = 200_000;
/** A hit that took less speed than this, in metres a second, is a brush, felt as nothing. */
const LEAST_HIT = 0.5;
/** Below this speed, in metres a second, the kerbs and the grass rumble nothing. */
const LEAST_SPEED = 1;

/** Whether a cause, true or false each step, is on: once it has been on ON_US, until it has been
 * off OFF_US. */
class Settled {
  on = false;
  #for: Micros = 0;

  step(cause: boolean, dt: Micros): boolean {
    this.#for = cause === this.on ? 0 : this.#for + dt;
    if (this.#for >= (this.on ? OFF_US : ON_US)) {
      this.on = cause;
      this.#for = 0;
    }
    return this.on;
  }
}

export class Feedback {
  /** The effects each trigger carries now. */
  brake: TriggerEffect = BRAKE_FEEL;
  throttle: TriggerEffect = THROTTLE_FEEL;
  /** Each motor's strength now, from 0 to 1: the strong, left one, and the weak, right one. */
  strong = 0;
  weak = 0;
  readonly #abs = new Settled();
  readonly #spin = new Settled();
  #thump = 0;
  #thumping: Micros = 0;

  /** Follows the car through a step of `dt`. */
  step(car: Car, dt: Micros): void {
    this.brake = this.#abs.step(car.abs, dt) ? BRAKE_ABS : BRAKE_FEEL;
    this.throttle = this.#spin.step(car.spin, dt) ? THROTTLE_SPIN : THROTTLE_FEEL;
    if (car.hit > LEAST_HIT) {
      this.#thump = Math.max(this.#thump, Math.min(1, 0.3 + car.hit / 8));
      this.#thumping = THUMP_US;
    } else {
      this.#thumping -= dt;
      if (this.#thumping <= 0) this.#thump = 0;
    }
    const speed = car.speed;
    const moving = speed > LEAST_SPEED;
    const grass = moving && car.grass > 0 ? Math.min(0.6, 0.25 + speed / 100) : 0;
    this.strong = Math.max(grass, this.#thump);
    this.weak = moving && car.kerbs > 0 ? Math.min(0.8, 0.25 + speed / 80) : 0;
  }
}
