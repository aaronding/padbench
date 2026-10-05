// A chase camera for the 3D games (docs/plan.md, The first-person shooter test and The racing
// test): behind and above what it follows, looking a little ahead of it, and swinging round after
// it a little late, as a racing game's camera does. Moving, it looks along the way the thing
// goes rather than the way it faces, so a car sliding shows sideways; slow, or going backwards,
// along the way it faces. Nothing is allocated as it follows.

import type { PerspectiveCamera } from 'three';

/** What the camera follows: where it is, in metres, the way it faces, a heading of 0 facing -z
 * and growing to the left, and its velocity across the ground. */
export interface Followed {
  x: number;
  y: number;
  z: number;
  heading: number;
  vx: number;
  vz: number;
}

export interface ChaseOptions {
  /** How far behind and above the camera sits, and how far ahead of and above what it follows
   * it looks, in metres. */
  behind?: number;
  above?: number;
  ahead?: number;
  lookAbove?: number;
  /** How late the camera swings round after what it follows, as a time constant in seconds. */
  lag?: number;
}

/** Below this speed, in metres a second, the camera looks the way the followed thing faces. */
const MOVING = 3;

export class ChaseCamera {
  readonly behind: number;
  readonly above: number;
  readonly ahead: number;
  readonly lookAbove: number;
  readonly lag: number;
  /** The heading the camera looks along, swinging round after the followed thing's, and its
   * height, which follows bumps a little late too. */
  #heading: number | undefined;
  #y = 0;

  constructor({
    behind = 6.5,
    above = 2.3,
    ahead = 3,
    lookAbove = 1,
    lag = 0.25
  }: ChaseOptions = {}) {
    this.behind = behind;
    this.above = above;
    this.ahead = ahead;
    this.lookAbove = lookAbove;
    this.lag = lag;
  }

  /** The heading the camera looks along now, once it has followed something. */
  get heading(): number | undefined {
    return this.#heading;
  }

  /** Moves `camera` after `followed`, `seconds` since it last did. */
  follow(camera: PerspectiveCamera, followed: Followed, seconds: number): void {
    const { vx, vz } = followed;
    const speed = Math.sqrt(vx * vx + vz * vz);
    // Moving forwards, the way it goes; otherwise the way it faces.
    const forwards = -Math.sin(followed.heading) * vx - Math.cos(followed.heading) * vz > 0;
    const course = speed > MOVING && forwards ? Math.atan2(-vx, -vz) : followed.heading;
    if (this.#heading === undefined) {
      this.#heading = course;
      this.#y = followed.y;
    } else {
      const share = 1 - Math.exp(-Math.max(0, seconds) / this.lag);
      this.#heading += wrap(course - this.#heading) * share;
      this.#y += (followed.y - this.#y) * share;
    }
    this.#place(camera, followed);
  }

  /** Puts `camera` straight behind `followed` at once, as a game starts or what it follows jumps. */
  snap(camera: PerspectiveCamera, followed: Followed): void {
    this.#heading = followed.heading;
    this.#y = followed.y;
    this.#place(camera, followed);
  }

  #place(camera: PerspectiveCamera, followed: Followed): void {
    const heading = this.#heading!;
    const fx = -Math.sin(heading);
    const fz = -Math.cos(heading);
    camera.position.set(
      followed.x - fx * this.behind,
      this.#y + this.above,
      followed.z - fz * this.behind
    );
    camera.up.set(0, 1, 0);
    camera.lookAt(
      followed.x + fx * this.ahead,
      this.#y + this.lookAbove,
      followed.z + fz * this.ahead
    );
    camera.updateMatrixWorld();
  }
}

/** An angle the shorter way round, from -π to π. */
function wrap(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}
