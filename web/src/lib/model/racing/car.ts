// The racing test's car (docs/plan.md, The racing test): an arcade-but-believable model, with no
// physics engine. A rear-driven sports car as its two axles, a bicycle model: each axle's tyres
// grip by their slip angle, the angle between where they point and where they go, up to a limit
// set by the load on them and what they are on, and the limit is shared between cornering and
// driving or braking, so a car pushed too hard runs wide when its front tyres give up, or swings
// its tail out when its rear do. Braking moves weight onto the front, the throttle onto the rear,
// and cornering onto the outside wheels, which grip a little less for it. As a racing game's
// assists are by default, the ABS keeps the wheels rolling, so the car still steers braked hard;
// traction control gives the rear tyres no more push than cornering leaves them, and the rear
// brakes take only part of it, so the throttle never spins them and braking into a corner too
// fast runs the car wide rather than round. A tilted road pulls the car
// down its slope and, cornering towards its low side, presses it into the road, so a banked
// corner holds a faster car. The barrier bounces it back. Stepped SUBSTEPS times in each of the
// game's steps; a step allocates nothing.
//
// Directions are the circuit's (track.ts): y up, a heading of 0 facing -z and growing to the
// left. The car's own frame is forward and left, its speeds `u` and `v` along them, and its turn
// `r`, left positive.

import { KERB, nowhere, ROAD_HALF, START_AT, type Surface, type Track } from './track';

export const G = 9.81;
const RADIANS = Math.PI / 180;

/** The car: its mass, its inertia for turning about its middle, where its axles are from its
 * middle, the height of its centre of mass, the width between its wheels, and its body's length
 * and width, all in kilograms and metres. */
export const MASS = 1300;
export const INERTIA = 2100;
export const FRONT = 1.25;
export const REAR = 1.35;
export const WHEELBASE = FRONT + REAR;
export const HEIGHT = 0.4;
export const AXLE_WIDTH = 1.62;
export const LENGTH = 4.4;
export const WIDTH = 1.9;
/** The wheels' radius, for drawing them turn. */
export const WHEEL_RADIUS = 0.33;

/** The engine's power and the most it pushes at low speed, and the air's drag, a force for each
 * metre a second, squared: up to about 250 km/h. */
export const POWER = 180_000;
export const MOST_PUSH = 9_000;
export const DRAG = 0.5 * 1.2 * 0.8;
/** In reverse it pushes this hard, easing off to nothing at REVERSE_TOP. */
const REVERSE_PUSH = 8_000;
export const REVERSE_TOP = 8;
/** The engine holds the car back by this much of its weight with the throttle let go, at the
 * rear wheels, fading out below ENGINE_FADES metres a second. */
const ENGINE_BRAKING = 0.08 * MASS * G;
const ENGINE_FADES = 3;
/** The brakes' most force. They share it between the axles by the grip each has, as a car's
 * brake-force distribution does, the front a little more, so under hard braking the front tyres
 * reach their limit first. */
export const BRAKING = 1.3 * MASS * G;
const BRAKE_FRONT_MORE = 0.05;
/** The rear brakes take at most this share of the grip cornering leaves the rear tyres, as a
 * stability system's cornering brake control does, so braking into a corner too fast runs the
 * car wide rather than round. */
const REAR_BRAKE_ROOM = 0.6;
/** The ABS holds each axle's braking under this share of its grip. It keeps the wheels rolling, so
 * they still steer: at the front it shares the grip between braking and ABS_STEER of the cornering
 * their slip angle asks for, by how much of each is asked, as a tyre shares it between its two
 * slips. So braked hard, the car still turns, less sharply than rolling; and since cornering keeps
 * only that share, the front never turns it harder than the rear, light under braking, can
 * follow, and braked into a corner too fast it runs wide rather than swinging its tail out. */
const ABS_AT = 0.95;
const ABS_STEER = 0.7;
/** Traction control gives the rear tyres no more push than this share of the grip cornering
 * leaves them, so the throttle never spins them, as a racing game's does by default. */
const TRACTION = 0.95;

/** The tyres' grip on each surface, as a share of the load on them, and how hard each drags at
 * them as they roll, the same way. Grass drags harder the faster the car goes, by GRASS_DRAG of
 * the load for each metre a second. */
export const GRIP: Readonly<Record<Surface, number>> = { road: 1.2, kerb: 1.1, grass: 0.62 };
const ROLLING: Readonly<Record<Surface, number>> = { road: 0.015, kerb: 0.025, grass: 0.2 };
const GRASS_DRAG = 0.008;
/** The rear tyres grip this much more than the front, as a rear-driven car's wider ones do, so
 * the car runs a little wide at its limit and has grip to spare for the throttle. */
const REAR_GRIP = 1.12;
/** The slip angle at which the tyres grip most, in radians, and their curve's shape past it:
 * sliding, they keep about four fifths of their grip. */
export const PEAK_SLIP = 0.12;
const SHAPE = 1.4;
const STIFFNESS = Math.tan(Math.PI / (2 * SHAPE)) / PEAK_SLIP;
/** A tyre grips less for each further share of its load at rest it carries, by this much. */
const LOAD_SENSITIVITY = 0.15;
/** The front axle's share of the load moved across in a corner, which makes the car run a little
 * wide at its limit rather than swing round. */
const FRONT_ROLL = 0.6;
/** How quickly the load follows the car's accelerations, as a time constant in seconds, as a
 * body settles on its springs. */
const SETTLE_S = 0.08;

/** The front wheels' most turn at a standstill and at speed, in radians, easing from one to the
 * other as the speed rises past LOCK_EASES metres a second. */
export const MOST_LOCK = 30 * RADIANS;
export const LEAST_LOCK = 5 * RADIANS;
const LOCK_EASES = 15;
/** Slip is worked out as though the car went at least this fast, in metres a second, so the
 * tyres hold it still at a standstill rather than shake it. */
const SLOWEST = 3;
/** L2 held this long with the car stopped puts it in reverse, in seconds. */
const REVERSE_AFTER = 0.3;
/** Stopped, as the gears take it, in metres a second. */
const STOPPED = 0.3;

/** The barrier gives back this share of the speed into it, and scrubs speed along it as a
 * share of how hard it is struck. */
const BOUNCE = 0.25;
const SCRUB = 0.35;

/** How far the body pitches and rolls for each metre a second, squared, of acceleration, in
 * radians, as it settles on its springs. */
const PITCH_PER = 0.003;
const ROLL_PER = 0.0035;

/** The car is stepped this many times in each of the game's steps. */
export const SUBSTEPS = 4;

/** The wheels, by where they are from the middle, forward and left: front left, front right,
 * rear left, rear right. */
const WHEELS: readonly (readonly [number, number])[] = [
  [FRONT, AXLE_WIDTH / 2],
  [FRONT, -AXLE_WIDTH / 2],
  [-REAR, AXLE_WIDTH / 2],
  [-REAR, -AXLE_WIDTH / 2]
];
/** The body's corners, which meet the barrier: front left, front right, rear left, rear right. */
const CORNERS: readonly (readonly [number, number])[] = [
  [LENGTH / 2, WIDTH / 2],
  [LENGTH / 2, -WIDTH / 2],
  [-LENGTH / 2, WIDTH / 2],
  [-LENGTH / 2, -WIDTH / 2]
];

/** How far the front wheels turn at most at `speed`, in metres a second. */
export function lockAt(speed: number): number {
  return Math.max(LEAST_LOCK, (MOST_LOCK * LOCK_EASES) / (LOCK_EASES + Math.abs(speed)));
}

/** A tyre's grip across it at slip angle `slip`, as a share of the most it grips, signed against
 * the slip. */
export function cornering(slip: number): number {
  return -Math.sin(SHAPE * Math.atan(STIFFNESS * slip));
}

export class Car {
  readonly track: Track;
  x = 0;
  y = 0;
  z = 0;
  heading = 0;
  /** Its speed forward and to the left, in metres a second, and its turn, left positive, in
   * radians a second. */
  u = 0;
  v = 0;
  r = 0;
  /** The front wheels' turn, left positive, in radians. */
  steer = 0;
  /** Forward, or reverse. */
  gear: 1 | -1 = 1;
  /** Its accelerations forward and to the left, as the load follows them, in metres a second,
   * squared. */
  ax = 0;
  ay = 0;
  /** The body as drawn: its nose's rise and its left side's rise, in radians, and how far round
   * its wheels have turned. */
  pitch = 0;
  roll = 0;
  wheelTurn = 0;
  /** What happened in the latest step: how many wheels were on a kerb and on the grass; the
   * speed the barrier took, in metres a second, none if it was not hit; whether the ABS held the
   * brakes at the grip's limit; and whether traction control held the rear tyres back, which
   * would have spun. */
  kerbs = 0;
  grass = 0;
  hit = 0;
  abs = false;
  spin = false;
  /** Where the car is on the circuit, which each read starts from. */
  readonly where = nowhere();
  readonly #corner = nowhere();
  /** How long L2 has held the car stopped. */
  #held = 0;
  /** The rear tyres' grip across them in the latest substep, which traction control leaves
   * them. */
  #rearSide = 0;

  constructor(track: Track) {
    this.track = track;
    this.place(START_AT);
  }

  /** The car's speed, in metres a second. */
  get speed(): number {
    return Math.sqrt(this.u * this.u + this.v * this.v);
  }

  /** On the middle of the road `s` metres round, facing the way round, stopped. */
  place(s: number): void {
    const { track } = this;
    const i = track.indexAt(s);
    this.x = track.x[i];
    this.z = track.z[i];
    this.heading = track.heading[i];
    this.u = this.v = this.r = this.steer = 0;
    this.ax = this.ay = this.#rearSide = 0;
    this.gear = 1;
    this.#held = 0;
    this.where.index = i;
    this.#settle();
  }

  /** Back on the road where it is nearest, facing the way round, stopped. */
  reset(): void {
    this.track.place(this.x, this.z, this.where);
    this.place(this.where.index * this.track.spacing);
  }

  /** Steps the car `seconds` on, with the steering from -1, full lock right, to 1, full lock
   * left, and the throttle and the brake each from 0 to 1. */
  step(seconds: number, steering: number, throttle: number, brake: number): void {
    this.#gears(seconds, throttle, brake);
    this.kerbs = this.grass = this.hit = 0;
    this.abs = this.spin = false;
    const dt = seconds / SUBSTEPS;
    for (let k = 0; k < SUBSTEPS; k++) this.#substep(dt, steering, throttle, brake);
    this.#settle();
  }

  /** Into reverse once L2 has held the car stopped a moment, and forward again once R2 is
   * pressed with it stopped. */
  #gears(seconds: number, throttle: number, brake: number): void {
    const stopped = Math.abs(this.u) < STOPPED;
    if (this.gear === 1) {
      this.#held = stopped && brake > 0.1 && throttle < 0.05 ? this.#held + seconds : 0;
      if (this.#held >= REVERSE_AFTER) {
        this.gear = -1;
        this.#held = 0;
      }
    } else if (stopped && throttle > 0.1) {
      this.gear = 1;
    }
  }

  #substep(dt: number, steering: number, throttle: number, brake: number): void {
    const { track, where } = this;
    track.place(this.x, this.z, where);
    const { u, v, r } = this;
    const steer = (this.steer = Math.max(-1, Math.min(1, steering)) * lockAt(u));

    // The car's frame against the circuit's: how far its forward and its left point along the
    // circuit's left, by which each wheel's place across the circuit follows from its middle's.
    const sin = Math.sin(this.heading);
    const cos = Math.cos(this.heading);
    const across = where.heading;
    const leftX = -Math.cos(across);
    const leftZ = Math.sin(across);
    const forwardLeft = -sin * leftX - cos * leftZ;
    const leftLeft = -cos * leftX + sin * leftZ;

    // The road's tilt, the grass beyond the kerbs lying level: it pulls the car down the slope,
    // and presses it into the road as the car accelerates towards the low side.
    const tilt = Math.abs(where.d) <= ROAD_HALF + KERB ? where.roll : 0;
    const downhill = G * Math.sin(tilt);
    const towardsLeft = this.ax * forwardLeft + this.ay * leftLeft;
    const pressed = MASS * Math.max(0.2 * G, G * Math.cos(tilt) - towardsLeft * Math.sin(tilt));

    // The load on each axle, moved forward by braking and back by the throttle, and on each
    // wheel, moved across by cornering, with what each wheel is on, and so what it grips.
    const shift = (MASS * this.ax * HEIGHT) / WHEELBASE;
    const frontLoad = Math.max(0.1 * pressed, (pressed * REAR) / WHEELBASE - shift);
    const rearLoad = Math.max(0.1 * pressed, (pressed * FRONT) / WHEELBASE + shift);
    const sideways = (MASS * this.ay * HEIGHT) / AXLE_WIDTH;
    let frontGrip = 0;
    let rearGrip = 0;
    let rolling = 0;
    let kerbs = 0;
    let grass = 0;
    for (let w = 0; w < 4; w++) {
      const [ahead, left] = WHEELS[w];
      const front = w < 2;
      const axle = front ? frontLoad : rearLoad;
      const moved = sideways * (front ? FRONT_ROLL : 1 - FRONT_ROLL);
      // Cornering left loads the right wheels.
      const load = Math.max(0, axle / 2 + (left > 0 ? -moved : moved));
      const surface = track.surfaceAt(where.index, where.d + ahead * forwardLeft + left * leftLeft);
      if (surface === 'kerb') kerbs++;
      if (surface === 'grass') grass++;
      const atRest = (MASS * G) / 4;
      const sensitivity = Math.max(0.5, 1 - (LOAD_SENSITIVITY * (load - atRest)) / atRest);
      const grip = GRIP[surface] * sensitivity * load;
      if (front) frontGrip += grip;
      else rearGrip += grip * REAR_GRIP;
      rolling += (ROLLING[surface] + (surface === 'grass' ? GRASS_DRAG * Math.abs(u) : 0)) * load;
    }
    this.kerbs = Math.max(this.kerbs, kerbs);
    this.grass = Math.max(this.grass, grass);

    // Driving and braking. In reverse, L2 drives the car back and R2 brakes it.
    const drivePedal = this.gear === 1 ? throttle : brake;
    const brakePedal = this.gear === 1 ? brake : throttle;
    // Let go, the engine holds the car back, through the rear wheels too.
    const engine =
      drivePedal < 0.05
        ? -Math.sign(u) * ENGINE_BRAKING * Math.min(1, Math.abs(u) / ENGINE_FADES)
        : 0;
    const drive =
      this.gear === 1
        ? drivePedal * Math.min(MOST_PUSH, POWER / Math.max(1, Math.abs(u))) + engine
        : -drivePedal * REVERSE_PUSH * Math.max(0, 1 + Math.min(0, u) / REVERSE_TOP) + engine;
    // The brakes, against the way the car rolls, never past stopping it.
    const stopping = (MASS * Math.abs(u)) / dt;
    const braking = Math.min(brakePedal * BRAKING, stopping);
    const against = u >= 0 ? -1 : 1;
    // The rear brakes take only what grip cornering leaves the rear tyres, the front the rest.
    const frontShare = Math.min(0.85, frontGrip / (frontGrip + rearGrip) + BRAKE_FRONT_MORE);
    const rearRoom = Math.sqrt(Math.max(0, rearGrip * rearGrip - this.#rearSide ** 2));
    let rearBrake = Math.min((1 - frontShare) * braking, REAR_BRAKE_ROOM * rearRoom);
    let frontPush = braking - rearBrake;
    // The front wheels' slip angle, which their steering and the car's turn and slide make.
    const steerSin = Math.sin(steer);
    const steerCos = Math.cos(steer);
    const frontSideways = v + FRONT * r;
    const frontAlong = u * steerCos + frontSideways * steerSin;
    const frontAcross = -u * steerSin + frontSideways * steerCos;
    const frontSlip = Math.atan(frontAcross / Math.max(SLOWEST, Math.abs(frontAlong)));
    const asked = Math.hypot(frontPush / frontGrip, ABS_STEER * cornering(frontSlip));
    if (asked > ABS_AT) {
      frontPush = (ABS_AT * frontPush) / asked;
      this.abs = true;
    }
    if (rearBrake > ABS_AT * rearGrip) {
      rearBrake = ABS_AT * rearGrip;
      this.abs = true;
    }
    frontPush *= against;
    // Traction control: no more push than the grip cornering leaves the rear tyres.
    const spare = TRACTION * Math.sqrt(Math.max(0, rearGrip * rearGrip - this.#rearSide ** 2));
    let rearPush = drive + against * rearBrake;
    if (Math.abs(rearPush) > spare && Math.abs(drive) > rearBrake) {
      rearPush = Math.sign(rearPush) * spare;
      this.spin = true;
    }

    // Cornering: what grip each axle has left after driving or braking, by its slip angle.
    const frontLeft = Math.sqrt(Math.max(0, frontGrip * frontGrip - frontPush * frontPush));
    const rearLeft = Math.sqrt(Math.max(0, rearGrip * rearGrip - rearPush * rearPush));
    const rearAcross = v - REAR * r;
    const rearSlip = Math.atan(rearAcross / Math.max(SLOWEST, Math.abs(u)));
    const frontSide = frontLeft * cornering(frontSlip);
    const rearSide = rearLeft * cornering(rearSlip);
    this.#rearSide = rearSide;

    // What rolling and the air take, never past stopping the car.
    const resisting = Math.min(rolling + DRAG * u * u, stopping);

    const forward =
      frontPush * steerCos -
      frontSide * steerSin +
      rearPush +
      (u >= 0 ? -resisting : resisting) -
      MASS * downhill * forwardLeft;
    const leftward =
      frontPush * steerSin + frontSide * steerCos + rearSide - MASS * downhill * leftLeft;
    const turning = FRONT * (frontPush * steerSin + frontSide * steerCos) - REAR * rearSide;

    this.u += (forward / MASS + v * r) * dt;
    this.v += (leftward / MASS - u * r) * dt;
    this.r += (turning / INERTIA) * dt;
    const follow = 1 - Math.exp(-dt / SETTLE_S);
    this.ax += (forward / MASS - this.ax) * follow;
    this.ay += (leftward / MASS - this.ay) * follow;

    this.heading += this.r * dt;
    const s = Math.sin(this.heading);
    const c = Math.cos(this.heading);
    this.x += (-this.u * s - this.v * c) * dt;
    this.z += (-this.u * c + this.v * s) * dt;
    this.wheelTurn = (this.wheelTurn + (this.u * dt) / WHEEL_RADIUS) % (2 * Math.PI);
    this.#barrier();
  }

  /** Keeps the body's corners inside the barriers: a corner past one is put back, and the car
   * bounced off it, sliding along it, turned by a blow off its middle. */
  #barrier(): void {
    const { track, where } = this;
    track.place(this.x, this.z, where);
    const sin = Math.sin(this.heading);
    const cos = Math.cos(this.heading);
    for (const [ahead, left] of CORNERS) {
      // The corner from the middle, in the world.
      const rx = -ahead * sin - left * cos;
      const rz = -ahead * cos + left * sin;
      const corner = this.#corner;
      corner.index = where.index;
      track.place(this.x + rx, this.z + rz, corner);
      const past =
        corner.d > corner.left
          ? corner.d - corner.left
          : -corner.d > corner.right
            ? -corner.d - corner.right
            : 0;
      if (past <= 0) continue;
      // Back towards the middle, square to the circuit.
      const towards = corner.d > 0 ? -1 : 1;
      const nx = -Math.cos(corner.heading) * towards;
      const nz = Math.sin(corner.heading) * towards;
      this.x += nx * past;
      this.z += nz * past;

      // The corner's speed, the car's own and its turn's, into the barrier and along it.
      let vx = -this.u * sin - this.v * cos;
      let vz = -this.u * cos + this.v * sin;
      const cx = vx + this.r * rz;
      const cz = vz - this.r * rx;
      const into = cx * nx + cz * nz;
      if (into >= 0) continue;
      const armN = rz * nx - rx * nz;
      const blow = (-(1 + BOUNCE) * into) / (1 / MASS + (armN * armN) / INERTIA);
      vx += (blow * nx) / MASS;
      vz += (blow * nz) / MASS;
      this.r += (blow * armN) / INERTIA;
      // Scrubbed along it, never past stopping the corner there.
      const tx = -nz;
      const tz = nx;
      const along = cx * tx + cz * tz;
      const armT = rz * tx - rx * tz;
      const scrub =
        -Math.sign(along) *
        Math.min(SCRUB * blow, Math.abs(along) / (1 / MASS + (armT * armT) / INERTIA));
      vx += (scrub * tx) / MASS;
      vz += (scrub * tz) / MASS;
      this.r += (scrub * armT) / INERTIA;
      this.u = -vx * sin - vz * cos;
      this.v = -vx * cos + vz * sin;
      this.hit += blow / MASS;
    }
  }

  /** The height under the car, and its body's pitch and roll: as the ground lies under it, and
   * as its load moves. */
  #settle(): void {
    const { track, where } = this;
    track.place(this.x, this.z, where);
    this.y = where.height;
    const i = where.index;
    const n = track.count;
    const tilt = Math.abs(where.d) <= ROAD_HALF + KERB ? Math.tan(where.roll) : 0;
    // The middle's rise along the circuit, as the tilt eases in and out.
    const rise = (track.middle[(i + 1) % n] - track.middle[(i - 1 + n) % n]) / (2 * track.spacing);
    const sin = Math.sin(this.heading);
    const cos = Math.cos(this.heading);
    const across = where.heading;
    const forwardLeft = -sin * -Math.cos(across) - cos * Math.sin(across);
    const leftLeft = -cos * -Math.cos(across) + sin * Math.sin(across);
    const forwardAlong = Math.cos(this.heading - across);
    const leftAlong = Math.sin(this.heading - across);
    this.pitch = Math.atan(tilt * forwardLeft + rise * forwardAlong) + this.ax * PITCH_PER;
    this.roll = Math.atan(tilt * leftLeft - rise * leftAlong) + this.ay * ROLL_PER;
  }
}
