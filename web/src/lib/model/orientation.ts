// The pad's turn in space, for both 3D pads and the angles beside them (docs/plan.md, Details
// panel, Motion). The gyroscope's turns are added up as one rotation in all three axes, each
// motion row's over the time the sensors' own clock gives, so a turn made while the pad is tilted
// is followed, and a pad put back where it was is drawn where it was. While the pad lies still,
// the gyroscope's drift is measured, and taken out of what is added up from then on. Gravity
// pulls the tilt back true while the accelerometer reads what it reads at rest, so a push or a
// shake never tips it. Yaw, the turn about gravity, has nothing to hold it; Recentre turns it
// back to zero.
//
// The pad's axes are the DualSense's, as Linux and SDL read them: x across the pad to the right,
// y up out of its face, z towards the player, a turn about each counted anticlockwise looking
// back along it. The world's are the pad's as it lay level facing away from the player: y up.

import type { Micros } from '$lib/input/contract';

/** A vector in x, y and z. */
export type Vector = readonly [number, number, number];
/** A rotation, as a unit quaternion: w, then x, y and z. */
type Quaternion = readonly [number, number, number, number];

/** The pad's pitch, roll and yaw, in degrees: its nose's rise, its right grip's rise, and its
 * turn about gravity, anticlockwise seen from above, from where Recentre left it. */
export interface Angles {
  pitch: number;
  roll: number;
  yaw: number;
}

/** The sensors' own clock in a motion row: its count, and its ticks a second and the bits it
 * counts in before it wraps. */
export interface SensorClock {
  ticks: number;
  hz: number;
  bits: number;
}

const RADIANS = Math.PI / 180;
const UP: Vector = [0, 1, 0];

/** The time constant of the recent readings the pad's steadiness is judged against, in seconds. */
const RECENT_S = 0.2;
/** How far a reading may stray from the recent ones for the pad to be steady: the gyroscope on
 * any axis, in degrees a second, which a pad held in the hand strays past, and the accelerometer
 * on any axis, in g. */
const STEADY_DPS = 1.2;
const STEADY_G = 0.03;
/** How long the pad must stay steady to lie still, in microseconds. */
const STILL_US = 500_000;
/** The most the gyroscope may read while still, in degrees a second, its drift taken out: a
 * steadier turn than a hand makes, but a turn, never drift. */
const MOST_DRIFT_DPS = 5;
/** How quickly the drift measured follows what the gyroscope reads while still, and the reading
 * at rest follows the accelerometer, as time constants in seconds: the latter slowly, so a pad
 * pushed steadily for a moment is not taken for one at rest. */
const DRIFT_S = 1;
const REST_S = 5;
/** How quickly gravity pulls the tilt back true, as time constants in seconds: while the pad
 * lies still, and while it moves. */
const GRAVITY_STILL_S = 0.25;
const GRAVITY_MOVING_S = 2;
/** How far from its reading at rest the accelerometer may read for gravity to count, as a share:
 * past it, the pad is being pushed. */
const GRAVITY_ROOM = 0.15;
/** The least the accelerometer must read for it to say where down is, in g: a copy whose sensors
 * read zero says nothing. */
const LEAST_G = 0.3;
/** The longest step added up, in microseconds: past it the pad may have turned unseen. Shorter
 * than the DualShock 4's clock, 16 bits at 187.5 kHz, takes to wrap. */
const LONGEST_STEP_US = 250_000;

export class Orientation {
  /** The rotation from the pad's axes to the world's, from the first motion row. */
  #turn: Quaternion | undefined;
  /** The gyroscope's drift, in degrees a second, once the pad has lain still. */
  #drift: [number, number, number] | undefined;
  /** The recent readings, their time constant RECENT_S. */
  #gyro: [number, number, number] = [0, 0, 0];
  #accel: [number, number, number] = [0, 0, 0];
  /** What the accelerometer reads at rest, in g: 1 for a genuine pad, more for a copy whose
   * sensor runs at another scale. */
  #rest = 1;
  /** When the pad was last not steady, and the latest row's time and clock. */
  #unsteadyAt: Micros = 0;
  #t: Micros | undefined;
  #ticks: number | undefined;
  /** Whether the pad lay still at the latest row. */
  still = false;

  /** The gyroscope's drift, in degrees a second on each axis, as measured while the pad lay
   * still, or undefined until it has. */
  get drift(): Vector | undefined {
    return this.#drift;
  }

  /** The latest motion row's time, which the pad's turn is as of, or undefined before the
   * first. */
  get t(): Micros | undefined {
    return this.#t;
  }

  /** Takes a motion row: the gyroscope in degrees a second and the accelerometer in g, at page
   * time `t`, with the sensors' own clock where the pad reports one. */
  update(gyro: Vector, accel: Vector, t: Micros, clock?: SensorClock): void {
    const step = this.#step(t, clock);
    this.#t = t;
    this.#ticks = clock?.ticks;
    const g = Math.hypot(...accel);
    if (!this.#turn) {
      // The first row: level as gravity says, facing away from the player.
      this.#turn = g >= LEAST_G ? withoutYaw(between(scale(accel, 1 / g), UP)) : [1, 0, 0, 0];
      this.#settle(gyro, accel, t);
      return;
    }
    if (step === undefined) {
      this.#settle(gyro, accel, t);
      return;
    }
    this.#judge(gyro, accel, t, step);

    // The gyroscope's turn over the step, its drift taken out, turned about the pad's own axes.
    const drift = this.#drift ?? [0, 0, 0];
    const rate: Vector = [
      (gyro[0] - drift[0]) * RADIANS,
      (gyro[1] - drift[1]) * RADIANS,
      (gyro[2] - drift[2]) * RADIANS
    ];
    const speed = Math.hypot(...rate);
    let turn = this.#turn;
    if (speed > 0) turn = multiply(turn, aroundAxis(scale(rate, 1 / speed), speed * step));

    // Gravity's pull: the up the accelerometer reads, turned into the world, back towards up by a
    // share of the way, about a level axis, so yaw is untouched.
    if (g >= LEAST_G && Math.abs(g - this.#rest) <= GRAVITY_ROOM * this.#rest) {
      const read = rotate(turn, scale(accel, 1 / g));
      const axis = cross(read, UP);
      const sine = Math.hypot(...axis);
      if (sine > 1e-9) {
        const angle = Math.atan2(sine, dot(read, UP));
        const share = 1 - Math.exp(-step / (this.still ? GRAVITY_STILL_S : GRAVITY_MOVING_S));
        turn = multiply(aroundAxis(scale(axis, 1 / sine), angle * share), turn);
      }
    }
    this.#turn = normalise(turn);
  }

  /** Turns a vector from the pad's axes into the world's. */
  rotate(vector: Vector): Vector {
    return this.#turn ? rotate(this.#turn, vector) : vector;
  }

  /** Where up is, in the pad's own axes, as a unit vector into `out`, gravity holding it as it
   * holds the tilt: false, with `out` left as it was, before the first motion row. Allocates
   * nothing, for a game to read once a step. */
  up(out: [number, number, number]): boolean {
    const turn = this.#turn;
    if (!turn) return false;
    // The world's up turned back into the pad's axes: the turn's second row.
    const [w, x, y, z] = turn;
    out[0] = 2 * (x * y + w * z);
    out[1] = 1 - 2 * (x * x + z * z);
    out[2] = 2 * (y * z - w * x);
    return true;
  }

  /** The pad's pitch, roll and yaw, in degrees. */
  angles(): Angles {
    const nose = this.rotate([0, 0, -1]);
    const right = this.rotate([1, 0, 0]);
    const face = this.rotate(UP);
    return {
      pitch: Math.asin(Math.max(-1, Math.min(1, nose[1]))) / RADIANS,
      roll: Math.atan2(right[1], face[1]) / RADIANS,
      yaw: yawOf(nose, face) / RADIANS
    };
  }

  /** Turns yaw back to zero, facing where the pad faces now; the tilt stays as gravity has it. */
  recentre(): void {
    if (this.#turn) this.#turn = withoutYaw(this.#turn);
  }

  /** The step since the row before, in seconds: by the sensors' clock where both rows carry it,
   * otherwise by the rows' times; none after a gap, across which the pad may have turned unseen. */
  #step(t: Micros, clock: SensorClock | undefined): number | undefined {
    if (this.#t === undefined || t - this.#t > LONGEST_STEP_US || t < this.#t) return undefined;
    if (clock && this.#ticks !== undefined) {
      const span = 2 ** clock.bits;
      const ticks = (((clock.ticks - this.#ticks) % span) + span) % span;
      const seconds = ticks / clock.hz;
      if (seconds * 1_000_000 <= LONGEST_STEP_US) return seconds;
    }
    return (t - this.#t) / 1_000_000;
  }

  /** Starts the recent readings afresh, as after a gap. */
  #settle(gyro: Vector, accel: Vector, t: Micros): void {
    this.#gyro = [...gyro];
    this.#accel = [...accel];
    this.#unsteadyAt = t;
    this.still = false;
  }

  /** Judges whether the pad lies still, and while it does, measures the gyroscope's drift and
   * what the accelerometer reads at rest. */
  #judge(gyro: Vector, accel: Vector, t: Micros, step: number): void {
    const steady =
      [0, 1, 2].every((i) => Math.abs(gyro[i] - this.#gyro[i]) <= STEADY_DPS) &&
      [0, 1, 2].every((i) => Math.abs(accel[i] - this.#accel[i]) <= STEADY_G);
    const recent = 1 - Math.exp(-step / RECENT_S);
    for (let i = 0; i < 3; i++) {
      this.#gyro[i] += (gyro[i] - this.#gyro[i]) * recent;
      this.#accel[i] += (accel[i] - this.#accel[i]) * recent;
    }
    if (!steady) this.#unsteadyAt = t;
    const drift = this.#drift ?? [0, 0, 0];
    const turning = Math.hypot(...[0, 1, 2].map((i) => this.#gyro[i] - drift[i]));
    this.still = t - this.#unsteadyAt >= STILL_US && turning <= MOST_DRIFT_DPS;
    if (!this.still) return;
    if (!this.#drift) {
      this.#drift = [...this.#gyro];
    } else {
      const follow = 1 - Math.exp(-step / DRIFT_S);
      for (let i = 0; i < 3; i++) this.#drift[i] += (this.#gyro[i] - this.#drift[i]) * follow;
    }
    const g = Math.hypot(...this.#accel);
    if (g >= LEAST_G) this.#rest += (g - this.#rest) * (1 - Math.exp(-step / REST_S));
  }
}

/** The pad's yaw, in radians, from where its nose points, or where its face does while the nose
 * points straight up or down. */
function yawOf(nose: Vector, face: Vector): number {
  if (Math.hypot(nose[0], nose[2]) > 1e-3) return Math.atan2(-nose[0], -nose[2]);
  const up = Math.sign(nose[1]);
  return Math.atan2(up * face[0], up * face[2]);
}

/** A rotation turned back about up by its yaw, so it faces away from the player. */
function withoutYaw(turn: Quaternion): Quaternion {
  const yaw = yawOf(rotate(turn, [0, 0, -1]), rotate(turn, UP));
  return normalise(multiply(aroundAxis(UP, -yaw), turn));
}

/** The shortest rotation taking unit vector `from` to unit vector `to`. */
function between(from: Vector, to: Vector): Quaternion {
  const axis = cross(from, to);
  const sine = Math.hypot(...axis);
  const angle = Math.atan2(sine, dot(from, to));
  if (sine > 1e-9) return aroundAxis(scale(axis, 1 / sine), angle);
  // Already there, or turned right round: half a turn about any axis square to it.
  return angle < 1
    ? [1, 0, 0, 0]
    : aroundAxis(Math.abs(from[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1], angle);
}

function aroundAxis([x, y, z]: Vector, angle: number): Quaternion {
  const s = Math.sin(angle / 2);
  return [Math.cos(angle / 2), x * s, y * s, z * s];
}

function multiply(a: Quaternion, b: Quaternion): Quaternion {
  const [aw, ax, ay, az] = a;
  const [bw, bx, by, bz] = b;
  return [
    aw * bw - ax * bx - ay * by - az * bz,
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw
  ];
}

function normalise(q: Quaternion): Quaternion {
  const length = Math.hypot(...q);
  return [q[0] / length, q[1] / length, q[2] / length, q[3] / length];
}

/** Turns a vector by a unit quaternion. */
function rotate([w, x, y, z]: Quaternion, v: Vector): Vector {
  // v + 2w(q × v) + 2q × (q × v), with q the quaternion's vector part.
  const q: Vector = [x, y, z];
  const c = cross(q, v);
  const cc = cross(q, c);
  return [
    v[0] + 2 * (w * c[0] + cc[0]),
    v[1] + 2 * (w * c[1] + cc[1]),
    v[2] + 2 * (w * c[2] + cc[2])
  ];
}

function cross(a: Vector, b: Vector): Vector {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function dot(a: Vector, b: Vector): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function scale(v: Vector, k: number): Vector {
  return [v[0] * k, v[1] * k, v[2] * k];
}
