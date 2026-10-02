// The shooter test's readings and games (docs/plan.md, The shooter test): what the right stick,
// the right trigger and the gyroscope report, read from every row while the test watches the pad,
// and the games played with them, Aim, Tracking, Rapid fire and Gyro aim. The readings are of the pad, never a
// score of the player. The games are plain state stepped once a frame, on a flat field that never
// moves, so they can be drawn by any component and tested without one.

import { TRIGGER_PRESS, TRIGGER_RELEASE, type Micros } from '$lib/input/contract';
import { seeded } from './seeded';

/** A frame at 60 a second, in microseconds. */
export const FRAME_US = 1_000_000 / 60;

/** Smaller differences than this are the same reading, a float's rounding. */
const SAME = 1e-6;

/** A dead zone or an axial dead zone within this many of the stick's smallest steps is none: the
 * stick reports as fine a push as it reads at all. */
const NONE_WITHIN_STEPS = 2;

/** Angles are read, and the axial dead zone measured, with the stick past this. */
export const STICK_PAST = 0.1;

/** The sectors angles are read in: five degrees each. */
export const ANGLE_SECTORS = 72;

/** A release is from past SNAP_FROM to within SNAP_TO in SNAP_WITHIN_US, as a spring brings it;
 * it is watched for SNAP_WATCH_US, and rests once within SNAP_REST of centre. */
export const SNAP_FROM = 0.8;
export const SNAP_TO = 0.2;
export const SNAP_WITHIN_US = 100_000;
export const SNAP_WATCH_US = 250_000;
export const SNAP_REST = 0.05;

/** Peaks and lows kept for the medians, and pulls kept for the rate, which is over RATE_US. */
const PULLS_KEPT = 32;
export const RATE_US = 2_000_000;

/** A release as the stick sprang back: how far past centre it swung the other way, as a share of
 * its travel, and the frames from letting go until it rested, where it did. */
export interface SnapBack {
  overshoot: number;
  frames: number | undefined;
}

function median(values: readonly number[]): number | undefined {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** The levels a reading takes across a span, from its smallest step. */
export function levels(step: number | undefined, span: number): number | undefined {
  return step === undefined ? undefined : Math.round(span / step) + 1;
}

/** What the right stick reports: its dead zone, its smallest step, the angles it reaches, its
 * axial dead zone, and how it springs back when let go. */
export class StickReadings {
  /** The smallest push reported past centre. */
  smallest: number | undefined;
  /** The smallest change between two readings of an axis. */
  step: number | undefined;
  /** The smallest lean off an axis reported, with the other axis past STICK_PAST. */
  lean: number | undefined;
  readonly sectors = new Uint8Array(ANGLE_SECTORS);
  latest: SnapBack | undefined;
  worst: SnapBack | undefined;
  releases = 0;
  /** Moves on whenever a reading changes. */
  version = 0;
  #x: number | undefined;
  #y: number | undefined;
  /** The latest reading past SNAP_FROM: when, and which way. */
  #out: { t: Micros; ux: number; uy: number } | undefined;
  /** A release being watched. */
  #watch:
    | { from: Micros; until: Micros; ux: number; uy: number; overshoot: number; rested?: Micros }
    | undefined;

  /** The dead zone: the smallest push reported, or none where that is within a few steps. */
  get deadZone(): number | undefined {
    return this.#beyondSteps(this.smallest);
  }

  /** The axial dead zone: the smallest lean reported, or none where that is within a few steps. */
  get axialDeadZone(): number | undefined {
    return this.#beyondSteps(this.lean);
  }

  /** The angle sectors reached. */
  get angles(): number {
    let count = 0;
    for (const reached of this.sectors) count += reached;
    return count;
  }

  /** Takes a reading at `t`, up negative, as the axes are normalised. */
  sample(x: number, y: number, t: Micros): void {
    for (const [value, last] of [
      [x, this.#x],
      [y, this.#y]
    ] as const) {
      if (last === undefined) continue;
      const change = Math.abs(value - last);
      if (change > SAME && (this.step === undefined || change < this.step - SAME)) {
        this.step = change;
        this.version++;
      }
    }
    this.#x = x;
    this.#y = y;

    const r = Math.sqrt(x * x + y * y);
    if (r > SAME && (this.smallest === undefined || r < this.smallest - SAME)) {
      this.smallest = r;
      this.version++;
    }
    const major = Math.max(Math.abs(x), Math.abs(y));
    const minor = Math.min(Math.abs(x), Math.abs(y));
    if (major >= STICK_PAST) {
      if (minor > SAME && (this.lean === undefined || minor < this.lean - SAME)) {
        this.lean = minor;
        this.version++;
      }
      const angle = (Math.atan2(-y, x) + 2 * Math.PI) % (2 * Math.PI);
      const k = Math.floor(angle / ((2 * Math.PI) / ANGLE_SECTORS)) % ANGLE_SECTORS;
      if (this.sectors[k] === 0) {
        this.sectors[k] = 1;
        this.version++;
      }
    }
    this.#snap(x, y, r, t);
  }

  /** Closes a release watched until before `now`, as a stick at rest sends no rows. */
  settle(now: Micros): void {
    const watch = this.#watch;
    if (watch && now >= watch.until) this.#close();
  }

  #snap(x: number, y: number, r: number, t: Micros): void {
    const watch = this.#watch;
    if (watch) {
      if (t >= watch.until) {
        this.#close();
      } else if (r >= SNAP_FROM) {
        // Pushed again before it rested: no release.
        this.#watch = undefined;
      } else {
        watch.overshoot = Math.max(watch.overshoot, -(x * watch.ux + y * watch.uy));
        if (r <= SNAP_REST) watch.rested ??= t;
        else watch.rested = undefined;
        return;
      }
    }
    if (r >= SNAP_FROM) {
      this.#out = { t, ux: x / r, uy: y / r };
      return;
    }
    const out = this.#out;
    if (out && r <= SNAP_TO) {
      this.#out = undefined;
      if (t - out.t > SNAP_WITHIN_US) return;
      this.#watch = {
        from: out.t,
        until: out.t + SNAP_WATCH_US,
        ux: out.ux,
        uy: out.uy,
        overshoot: Math.max(0, -(x * out.ux + y * out.uy)),
        rested: r <= SNAP_REST ? t : undefined
      };
    } else if (out && t - out.t > SNAP_WITHIN_US) {
      this.#out = undefined;
    }
  }

  #close(): void {
    const watch = this.#watch!;
    this.#watch = undefined;
    const frames =
      watch.rested === undefined
        ? undefined
        : Math.max(1, Math.round((watch.rested - watch.from) / FRAME_US));
    const snap: SnapBack = { overshoot: watch.overshoot, frames };
    this.latest = snap;
    this.releases++;
    // The worst swing and the slowest rest, which a release that never rested outdoes.
    const worst = this.worst;
    this.worst = worst
      ? {
          overshoot: Math.max(snap.overshoot, worst.overshoot),
          frames:
            snap.frames === undefined || worst.frames === undefined
              ? undefined
              : Math.max(snap.frames, worst.frames)
        }
      : snap;
    this.version++;
  }

  #beyondSteps(value: number | undefined): number | undefined {
    if (value === undefined) return undefined;
    const step = this.step ?? 0;
    return value <= step * NONE_WITHIN_STEPS + SAME ? 0 : value;
  }
}

/** What the right trigger reports: its range, its smallest step, and each pull padbench counts as
 * pressed, how far it went and how far it came back before the next. */
export class TriggerReadings {
  low: number | undefined;
  high: number | undefined;
  step: number | undefined;
  pulls = 0;
  readonly peaks: number[] = [];
  readonly lows: number[] = [];
  /** When the latest pulls began. */
  readonly times: Micros[] = [];
  /** Moves on whenever a reading changes. */
  version = 0;
  #last: number | undefined;
  #pressed = false;
  #peak = 0;
  /** The lowest reading since the latest release, once there was a pull. */
  #trough: number | undefined;

  get peak(): number | undefined {
    return median(this.peaks);
  }

  get comesBackTo(): number | undefined {
    return median(this.lows);
  }

  /** Pulls a second over the latest RATE_US before `now`. */
  rate(now: Micros): number {
    return this.times.filter((t) => t > now - RATE_US).length / (RATE_US / 1_000_000);
  }

  /** Takes a reading at `t`, from 0 at rest to 1 fully pulled. */
  sample(value: number, t: Micros): void {
    const last = this.#last;
    if (last !== undefined) {
      const change = Math.abs(value - last);
      if (change > SAME && (this.step === undefined || change < this.step - SAME)) {
        this.step = change;
        this.version++;
      }
    }
    this.#last = value;
    if (this.low === undefined || value < this.low) {
      this.low = value;
      this.version++;
    }
    if (this.high === undefined || value > this.high) {
      this.high = value;
      this.version++;
    }
    if (this.#pressed) {
      this.#peak = Math.max(this.#peak, value);
      if (value < TRIGGER_RELEASE) {
        this.#pressed = false;
        keep(this.peaks, this.#peak);
        this.#trough = value;
        this.version++;
      }
    } else {
      if (this.#trough !== undefined) this.#trough = Math.min(this.#trough, value);
      if (value >= TRIGGER_PRESS) {
        this.#pressed = true;
        this.#peak = value;
        if (this.#trough !== undefined) keep(this.lows, this.#trough);
        this.#trough = undefined;
        this.pulls++;
        keep(this.times, t);
        this.version++;
      }
    }
  }
}

function keep(list: number[], value: number): void {
  list.push(value);
  if (list.length > PULLS_KEPT) list.shift();
}

/** The gyroscope lies still while every axis reads under this, in °/s, and its drift and noise
 * are measured over a stretch of GYRO_STILL_US of that. */
export const GYRO_STILL = 5;
export const GYRO_STILL_US = 1_000_000;

/** A gap between motion rows longer than this is input lost, not a turn to add up. */
const LONGEST_ROW_US = 50_000;

/** The gyroscope's drift at rest: what it reads for the turn and the tilt while the pad lies
 * still, in °/s. */
export interface GyroDrift {
  yaw: number;
  pitch: number;
}

/** What the gyroscope reports: its drift and noise at rest, its smallest step, and how far the pad
 * turned since the game last asked, with the drift taken off. The axes are the DualSense's (see
 * motion.ts): the turn is about y, up out of the pad's face, the tilt about x, across it, each
 * positive anticlockwise as the right hand turns, so turning left and lifting the nose read
 * positive. */
export class GyroReadings {
  step: number | undefined;
  drift: GyroDrift | undefined;
  noise: number | undefined;
  /** Moves on whenever a reading changes. */
  version = 0;
  #last: readonly number[] | undefined;
  #lastT: Micros | undefined;
  /** The still stretch going on: since when, and the running means and squared deviations of each
   * axis, by Welford's method. */
  #still: { from: Micros; n: number; mean: number[]; m2: number[] } | undefined;
  #yaw = 0;
  #pitch = 0;

  /** Takes a reading at `t`, in °/s about x, y and z. */
  sample(gyro: readonly number[], t: Micros): void {
    const last = this.#last;
    if (last) {
      for (let i = 0; i < 3; i++) {
        const change = Math.abs(gyro[i] - last[i]);
        if (change > SAME && (this.step === undefined || change < this.step - SAME)) {
          this.step = change;
          this.version++;
        }
      }
    }
    this.#last = [gyro[0], gyro[1], gyro[2]];
    this.#rest(gyro, t);
    const lastT = this.#lastT;
    this.#lastT = t;
    if (lastT === undefined || t <= lastT || t - lastT > LONGEST_ROW_US) return;
    const seconds = (t - lastT) / 1_000_000;
    this.#yaw += (gyro[1] - (this.drift?.yaw ?? 0)) * seconds;
    this.#pitch += (gyro[0] - (this.drift?.pitch ?? 0)) * seconds;
  }

  /** How far the pad turned left and lifted its nose, in degrees, since this was last asked. */
  take(): { yaw: number; pitch: number } {
    const turned = { yaw: this.#yaw, pitch: this.#pitch };
    this.#yaw = 0;
    this.#pitch = 0;
    return turned;
  }

  /** Follows a still stretch, and once it has lasted GYRO_STILL_US, takes its drift and noise. */
  #rest(gyro: readonly number[], t: Micros): void {
    if (gyro.some((rate, i) => i < 3 && Math.abs(rate) >= GYRO_STILL)) {
      this.#still = undefined;
      return;
    }
    const still = (this.#still ??= { from: t, n: 0, mean: [0, 0, 0], m2: [0, 0, 0] });
    still.n++;
    for (let i = 0; i < 3; i++) {
      const delta = gyro[i] - still.mean[i];
      still.mean[i] += delta / still.n;
      still.m2[i] += delta * (gyro[i] - still.mean[i]);
    }
    if (t - still.from < GYRO_STILL_US || still.n < 2) return;
    this.drift = { yaw: still.mean[1], pitch: still.mean[0] };
    this.noise = Math.max(...still.m2.map((m2) => Math.sqrt(m2 / (still.n - 1))));
    this.version++;
  }
}

/** The field the games are played on, in its own units, with y down, as the stick's up is
 * negative. */
export const FIELD = { width: 160, height: 100 } as const;

/** The crosshair at full push crosses the field's width in this long, and never faster. */
export const CROSS_US = 1_500_000;

/** A target is hit once the crosshair has stayed on it this long. */
export const DWELL_US = 250_000;

/** The crosshair, moved by the stick as games move a view: the push is the speed, up to the
 * field's width in CROSS_US, with no dead zone of padbench's own. */
export class Crosshair {
  x = FIELD.width / 2;
  y = FIELD.height / 2;

  /** Moves by the push `sx`, `sy` over `dt` microseconds, kept inside the field. */
  move(sx: number, sy: number, dt: Micros): void {
    const speed = (FIELD.width / CROSS_US) * dt;
    this.shift(sx * speed, sy * speed, dt);
  }

  /** Moves by `dx`, `dy` field units over `dt` microseconds, never faster than the cap, kept
   * inside the field. A square gate reaches past 1 in its corners; the speed is capped all the
   * same. */
  shift(dx: number, dy: number, dt: Micros): void {
    const most = (FIELD.width / CROSS_US) * dt;
    const d = Math.sqrt(dx * dx + dy * dy);
    const scale = d > most ? most / d : 1;
    this.x = Math.min(FIELD.width, Math.max(0, this.x + dx * scale));
    this.y = Math.min(FIELD.height, Math.max(0, this.y + dy * scale));
  }
}

/** Gyro aim turns the pad 40 degrees for the field's width. */
export const UNITS_PER_DEGREE = FIELD.width / 40;

/** A target: where it is, its radius, and whether it is near, for a nudge, or far, for a flick. */
export interface Target {
  x: number;
  y: number;
  r: number;
  kind: 'near' | 'far';
}

/** Aim: targets one at a time, a small one a short way off, then a larger one across the field,
 * each hit by holding the crosshair on it for DWELL_US. */
export class AimGame {
  readonly crosshair = new Crosshair();
  target: Target;
  hits = 0;
  /** How far the crosshair has stayed on the target, from 0 to 1, which fills its ring. */
  fill = 0;
  #on = 0;
  #random: () => number;

  constructor(seed = 1) {
    this.#random = seeded(seed);
    this.target = this.#place('near');
  }

  /** Steps the game by `dt` microseconds with the stick at `sx`, `sy`; says whether it hit. */
  step(sx: number, sy: number, dt: Micros): boolean {
    this.crosshair.move(sx, sy, dt);
    return this.#judge(dt);
  }

  /** Steps the game by `dt` microseconds with the pad turned `yaw` degrees left and its nose
   * tilted `pitch` degrees up since the last step, as the gyroscope gives them; says whether it
   * hit. */
  turn(yaw: number, pitch: number, dt: Micros): boolean {
    this.crosshair.shift(-yaw * UNITS_PER_DEGREE, -pitch * UNITS_PER_DEGREE, dt);
    return this.#judge(dt);
  }

  /** Counts the time on the target, and hits it once that is long enough. */
  #judge(dt: Micros): boolean {
    const { x, y } = this.crosshair;
    const target = this.target;
    const on = Math.hypot(x - target.x, y - target.y) <= target.r;
    this.#on = on ? this.#on + dt : 0;
    this.fill = Math.min(1, this.#on / DWELL_US);
    if (this.#on < DWELL_US) return false;
    this.hits++;
    this.#on = 0;
    this.fill = 0;
    this.target = this.#place(target.kind === 'near' ? 'far' : 'near');
    return true;
  }

  /** A target of `kind`, placed from the crosshair: near, 8 to 18 units off; far, at least 60. */
  #place(kind: Target['kind']): Target {
    const r = kind === 'near' ? 3 : 6;
    const margin = r + 4;
    const { x, y } = this.crosshair;
    for (let tries = 0; tries < 50; tries++) {
      const tx = margin + this.#random() * (FIELD.width - 2 * margin);
      const ty = margin + this.#random() * (FIELD.height - 2 * margin);
      const d = Math.hypot(tx - x, ty - y);
      if (kind === 'near' ? d >= 8 && d <= 18 : d >= 60) return { x: tx, y: ty, r, kind };
    }
    // The field always has room; this only keeps the loop bounded.
    return { x: FIELD.width / 2, y: FIELD.height / 2, r, kind };
  }
}

/** The tracked target laps in this long, or in REDUCED_LAP_US where the system asks for less
 * motion, on a circle of TRACK_RADIUS about the field's centre. */
export const LAP_US = 10_000_000;
export const REDUCED_LAP_US = 16_000_000;
export const TRACK_RADIUS = 32;
export const TRACK_TARGET = 7;

/** Tracking: a target going round a circle at an even pace, one lap each way in turn, for the
 * crosshair to follow, and the share of the time it was on it. */
export class TrackingGame {
  readonly crosshair = new Crosshair();
  target = { x: FIELD.width / 2 + TRACK_RADIUS, y: FIELD.height / 2 };
  #elapsed = 0;
  #on = 0;

  constructor() {
    this.crosshair.x = this.target.x;
  }

  /** The share of the time played that the crosshair was on the target. */
  get onTarget(): number | undefined {
    return this.#elapsed > 0 ? this.#on / this.#elapsed : undefined;
  }

  /** Steps the game by `dt` microseconds with the stick at `sx`, `sy`, lapping in `lap`. */
  step(sx: number, sy: number, dt: Micros, lap: Micros = LAP_US): void {
    this.crosshair.move(sx, sy, dt);
    this.#elapsed += dt;
    const k = Math.floor(this.#elapsed / lap);
    const phase = (this.#elapsed % lap) / lap;
    // Anticlockwise on the screen, then back the other way.
    const angle = (k % 2 === 0 ? 1 : -1) * phase * 2 * Math.PI;
    this.target = {
      x: FIELD.width / 2 + TRACK_RADIUS * Math.cos(angle),
      y: FIELD.height / 2 - TRACK_RADIUS * Math.sin(angle)
    };
    const { x, y } = this.crosshair;
    if (Math.hypot(x - this.target.x, y - this.target.y) <= TRACK_TARGET) this.#on += dt;
  }
}

/** Marks Rapid fire's target keeps, one for each pull, the latest few. */
export const MARKS_KEPT = 24;

/** Rapid fire: each pull counted as pressed leaves a mark on the target, at a seeded spot within
 * it, the latest MARKS_KEPT kept. */
export class RapidFireGame {
  readonly marks: { x: number; y: number; id: number }[] = [];
  #pulls = 0;
  #random: () => number;

  constructor(seed = 1) {
    this.#random = seeded(seed);
  }

  /** Leaves a mark for each pull past the ones already marked. */
  follow(pulls: number): void {
    while (this.#pulls < pulls) {
      const angle = this.#random() * 2 * Math.PI;
      const d = Math.sqrt(this.#random()) * 24;
      this.marks.push({
        x: FIELD.width / 2 + d * Math.cos(angle),
        y: FIELD.height / 2 + d * Math.sin(angle),
        id: this.#pulls++
      });
      if (this.marks.length > MARKS_KEPT) this.marks.shift();
    }
  }
}
