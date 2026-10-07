// The racing test's readings (docs/plan.md, The racing test): what the pad reports as the car is
// driven, of the pad, never of the player. Steering by the pad's turn: the gyroscope's drift and
// noise at rest, the smallest change in steering angle it reports, and how steadily the angle holds
// while a corner is held. Steering by the stick: its dead zone and how far it reaches. And the
// throttle and the brake, each as a pedal. Fed every row of the pad the test watches, so they
// allocate nothing.

import type { Micros } from '$lib/input/contract';
import { HeldWander } from '../held';
import { SAME, StickReadings } from '../stick-readings';
import { TriggerReadings } from '../trigger-readings';

/** The gyroscope is read at rest once the pad has lain still this long. */
export const REST_US = 1_000_000;
/** The steering angle's hold counts while it stays within this many degrees of where it began, at
 * least STEADY_FROM degrees from straight ahead, in a corner. */
export const STEADY_BAND = 3;
export const STEADY_FROM = 5;

const DEGREES = 180 / Math.PI;

/** What the motion sensors report: the gyroscope at rest, and the accelerometer's smallest step
 * across the pad, which is the smallest change in steering angle gravity can hold. */
export class MotionReadings {
  /** The gyroscope's mean and standard deviation on its worst axis, in degrees a second, over
   * the latest stretch the pad lay still, once one has lasted REST_US. */
  drift: number | undefined;
  noise: number | undefined;
  /** The smallest change between two readings of the accelerometer across the pad, in g. */
  step: number | undefined;
  /** What the accelerometer reads at rest, in g: 1 for a genuine pad. */
  #rest = 1;
  #lastX: number | undefined;
  /** The still stretch going on: when it began, its count, and each gyroscope axis's mean and
   * summed squared deviations, by Welford's method, with the accelerometer's mean size. */
  #since: Micros | undefined;
  #n = 0;
  #mean0 = 0;
  #mean1 = 0;
  #mean2 = 0;
  #m20 = 0;
  #m21 = 0;
  #m22 = 0;
  #g = 0;

  /** The smallest change in steering angle the pad reports, in degrees: the accelerometer's
   * smallest step across it, as a share of gravity, is the sine of the angle it turns the grip. */
  get angleStep(): number | undefined {
    const step = this.step;
    return step === undefined ? undefined : Math.asin(Math.min(1, step / this.#rest)) * DEGREES;
  }

  /** Takes a motion row: the gyroscope in degrees a second and the accelerometer in g, at `t`,
   * and whether the pad lies still, as its turn in space judges it. */
  sample(gyro: readonly number[], accel: readonly number[], t: Micros, still: boolean): void {
    const x = accel[0];
    const last = this.#lastX;
    if (last !== undefined) {
      const change = Math.abs(x - last);
      if (change > SAME && (this.step === undefined || change < this.step - SAME)) {
        this.step = change;
      }
    }
    this.#lastX = x;

    if (!still) {
      this.#since = undefined;
      return;
    }
    if (this.#since === undefined) {
      this.#since = t;
      this.#n = this.#mean0 = this.#mean1 = this.#mean2 = 0;
      this.#m20 = this.#m21 = this.#m22 = this.#g = 0;
    }
    const n = ++this.#n;
    const d0 = gyro[0] - this.#mean0;
    const d1 = gyro[1] - this.#mean1;
    const d2 = gyro[2] - this.#mean2;
    this.#mean0 += d0 / n;
    this.#mean1 += d1 / n;
    this.#mean2 += d2 / n;
    this.#m20 += d0 * (gyro[0] - this.#mean0);
    this.#m21 += d1 * (gyro[1] - this.#mean1);
    this.#m22 += d2 * (gyro[2] - this.#mean2);
    this.#g +=
      (Math.sqrt(accel[0] * accel[0] + accel[1] * accel[1] + accel[2] * accel[2]) - this.#g) / n;
    if (t - this.#since < REST_US || n < 2) return;
    this.drift = Math.max(Math.abs(this.#mean0), Math.abs(this.#mean1), Math.abs(this.#mean2));
    this.noise = Math.sqrt(Math.max(this.#m20, this.#m21, this.#m22) / (n - 1));
    if (this.#g > 0.3) this.#rest = this.#g;
  }
}

/** What the pad reports while the test watches it. Not reactive. */
export class RacingReadings {
  /** The left stick, which steers where the pad's turn is not read. */
  readonly stick = new StickReadings();
  readonly throttle = new TriggerReadings();
  readonly brake = new TriggerReadings();
  readonly motion = new MotionReadings();
  /** How steadily the steering angle holds through a corner, in degrees. */
  readonly steady = new HeldWander(STEADY_BAND, STEADY_FROM);
  /** The time of the motion row the steering angle was last taken from. */
  #steeredAt: Micros | undefined;

  /** Takes a row's left stick and triggers, normalised, where the pad has them: R2 the throttle,
   * L2 the brake. */
  sample(
    lx: number | undefined,
    ly: number | undefined,
    lt: number | undefined,
    rt: number | undefined,
    t: Micros
  ): void {
    if (lx !== undefined && ly !== undefined) this.stick.sample(lx, ly);
    if (rt !== undefined) this.throttle.sample(rt, t);
    if (lt !== undefined) this.brake.sample(lt, t);
  }

  /** Takes a motion row, as MotionReadings does. */
  move(gyro: readonly number[], accel: readonly number[], t: Micros, still: boolean): void {
    this.motion.sample(gyro, accel, t, still);
  }

  /** Takes the steering angle as the game read it, in degrees, from the motion row at `t`: once a
   * row, at the row's time, so a frame that read no new row adds nothing, and the angle holds for
   * as long as the pad held it, however unevenly its rows reach the page. */
  steer(angle: number, t: Micros): void {
    if (t === this.#steeredAt) return;
    this.#steeredAt = t;
    this.steady.sample(angle, t);
  }
}
