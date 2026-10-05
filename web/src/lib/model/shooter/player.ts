// The first-person shooter test's player (docs/plan.md, The first-person shooter test): a body
// in the arena turned by the right stick, as the look settings say, and moved by the left, which
// walks, sprints and aims down sights at their own speeds, jumps, falls, and slides along whatever
// it runs into. No dead zone of padbench's own: whatever push the stick reports turns and moves.

import { grounded, rise, slide, START, type Body } from './arena';

/** How a push of the right stick becomes a speed of turning, from 0 to 1. */
export type Curve = 'linear' | 'exponential' | 'dynamic';
export const CURVES = ['linear', 'exponential', 'dynamic'] as const satisfies readonly Curve[];

/** When the pad's own turn aims too: never, while aiming down sights, or always. */
export type GyroAim = 'off' | 'aiming' | 'always';
export const GYRO_AIMS = ['off', 'aiming', 'always'] as const satisfies readonly GyroAim[];

/** The look settings: the sensitivity, from 1 to 10, the response curve, and gyro aim. */
export interface LookSettings {
  sensitivity: number;
  curve: Curve;
  gyro: GyroAim;
}

export const SENSITIVITIES = { least: 1, most: 10 } as const;
export const DEFAULT_LOOK: LookSettings = { sensitivity: 5, curve: 'linear', gyro: 'off' };

/** Each step of sensitivity turns the view this many degrees a second at full push. */
export const TURN_PER_STEP = 40;
/** Up and down turn at this share of across. */
export const VERTICAL = 0.75;
/** Aiming down sights turns at this share. */
export const AIMING_LOOK = 0.6;
/** How far the view looks up or down, at most, in degrees. */
export const MOST_PITCH = 85;

/** The body's size, and where its eye is, in metres. */
export const RADIUS = 0.3;
export const HEIGHT = 1.8;
export const EYE = 1.6;

/** Speeds in metres a second: walking, sprinting and aiming down sights. */
export const WALK = 4.5;
export const SPRINT = 6.8;
export const AIMING_WALK = 2.6;
/** How quickly the body reaches the speed the stick asks for, on the ground and in the air, in
 * metres a second each second. */
const GROUND_ACCEL = 40;
const AIR_ACCEL = 8;
/** Gravity, and the speed a jump leaves the ground at: over a metre high. */
export const GRAVITY = 18;
export const JUMP_SPEED = 6.5;

/** A sprint starts with the stick pushed forward past this, and ends once it falls under SPRINT_ENDS. */
export const SPRINT_FROM = 0.5;
const SPRINT_ENDS = 0.3;

const RADIANS = Math.PI / 180;

/** How fast the view turns at a push from 0 to 1, as a share of full speed. */
export function response(push: number, curve: Curve): number {
  switch (curve) {
    case 'linear':
      return push;
    case 'exponential':
      return push * push;
    case 'dynamic':
      // An S-curve: slow near the centre, quick through the middle, level near the edge.
      return push * push * (3 - 2 * push);
  }
}

/** What the player asks of the body in a step. */
export interface Moves {
  /** The left stick, up negative. */
  x: number;
  y: number;
  /** A click of the left stick since the last step. */
  sprint: boolean;
  /** Jump pressed since the last step. */
  jump: boolean;
  /** How far down the sights, from 0 to 1. */
  aiming: number;
  /** Firing or reloading, either of which ends a sprint. */
  busy: boolean;
}

export class Player implements Body {
  x: number = START.x;
  y = 0;
  z: number = START.z;
  readonly radius = RADIUS;
  readonly height = HEIGHT;
  vx = 0;
  vy = 0;
  vz = 0;
  /** Where the view faces: yaw, the turn about up, 0 facing -z and growing to the left; pitch,
   * looking up from level; both in radians. */
  yaw = 0;
  pitch = 0;
  onGround = true;
  sprinting = false;

  /** Back at the start, still, facing -z. */
  reset(): void {
    this.x = START.x;
    this.y = 0;
    this.z = START.z;
    this.vx = this.vy = this.vz = 0;
    this.yaw = this.pitch = 0;
    this.onGround = true;
    this.sprinting = false;
  }

  /** Turns the view by the right stick, up negative, over `seconds`, as `settings` say, slower by
   * `aiming`, how far down the sights, from 0 to 1. A push past the edge, as a square gate's
   * corners give, turns at full speed. */
  look(rx: number, ry: number, seconds: number, settings: LookSettings, aiming: number): void {
    const r = Math.sqrt(rx * rx + ry * ry);
    if (r === 0) return;
    const speed =
      response(Math.min(1, r), settings.curve) *
      settings.sensitivity *
      TURN_PER_STEP *
      RADIANS *
      (1 - (1 - AIMING_LOOK) * aiming);
    this.turn((-rx / r) * speed * seconds, (-ry / r) * speed * VERTICAL * seconds);
  }

  /** Turns the view by `yaw` to the left and `pitch` up, in radians, never past looking straight
   * up or down. */
  turn(yaw: number, pitch: number): void {
    this.yaw = (this.yaw + yaw) % (2 * Math.PI);
    this.pitch = Math.max(
      -MOST_PITCH * RADIANS,
      Math.min(MOST_PITCH * RADIANS, this.pitch + pitch)
    );
  }

  /** Where the view looks, as a unit vector, into `out`. */
  facing(out: { x: number; y: number; z: number }): void {
    const c = Math.cos(this.pitch);
    out.x = -Math.sin(this.yaw) * c;
    out.y = Math.sin(this.pitch);
    out.z = -Math.cos(this.yaw) * c;
  }

  /** How fast the body moves across the floor, as a share of walking speed. */
  get pace(): number {
    return Math.sqrt(this.vx * this.vx + this.vz * this.vz) / WALK;
  }

  /** Moves by `moves` over `seconds`: towards the speed the left stick asks for, quickly on the
   * ground and a little in the air, then by gravity, landing on and sliding along the blocks. */
  move(moves: Moves, seconds: number): void {
    const { x, y } = moves;
    const r = Math.sqrt(x * x + y * y);
    // A square gate's corners reach past 1; the body is never faster all the same.
    const scale = r > 1 ? 1 / r : 1;
    const ahead = -y * scale;
    if (moves.sprint && ahead > SPRINT_FROM) this.sprinting = true;
    if (ahead < SPRINT_ENDS || moves.aiming > 0 || moves.busy) this.sprinting = false;
    const top = this.sprinting
      ? SPRINT
      : WALK - (WALK - AIMING_WALK) * Math.min(1, Math.max(0, moves.aiming));

    // The stick's push turned by the view's yaw: right is +x at yaw 0, ahead is -z.
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const sideways = x * scale;
    const wantX = (cos * sideways - sin * ahead) * top;
    const wantZ = (-sin * sideways - cos * ahead) * top;
    const accel = (this.onGround ? GROUND_ACCEL : AIR_ACCEL) * seconds;
    this.vx = approach(this.vx, wantX, accel);
    this.vz = approach(this.vz, wantZ, accel);

    if (moves.jump && this.onGround) {
      this.vy = JUMP_SPEED;
      this.onGround = false;
    }
    const toX = this.x + this.vx * seconds;
    const toZ = this.z + this.vz * seconds;
    if (slide(this, this.vx * seconds, this.vz * seconds)) {
      // Against a block, the speed into it is lost, so the body slides along it.
      if (Math.abs(this.x - toX) > 1e-9) this.vx = 0;
      if (Math.abs(this.z - toZ) > 1e-9) this.vz = 0;
    }
    this.vy -= GRAVITY * seconds;
    const met = rise(this, this.vy * seconds);
    if (met === 'ground') {
      this.vy = 0;
      this.onGround = true;
    } else if (met === 'head') {
      this.vy = 0;
    } else {
      this.onGround = grounded(this) && this.vy <= 0;
      if (this.onGround) this.vy = 0;
    }
  }
}

/** `value` moved towards `target` by at most `step`. */
function approach(value: number, target: number, step: number): number {
  if (value < target) return Math.min(target, value + step);
  return Math.max(target, value - step);
}
