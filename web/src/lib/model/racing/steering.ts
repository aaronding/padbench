// The racing test's steering (docs/plan.md, The racing test): the pad turned like a wheel, its
// roll about the axis towards the player, read from where up is in the pad's own axes, which its
// turn in space holds by gravity (orientation.ts), so the angle never drifts. The angle is the
// rise of the pad's right grip, its nose's pitch left out, so the pad steers alike held flat,
// tilted towards the player or upright, and right round, past a quarter turn too. Where the pad's
// turn is not read, the left stick steers. Either becomes the steering by the steering settings:
// how far the pad turns for full lock, and the response curve.
//
// The pad's axes are the DualSense's (orientation.ts): x across it to the right, y up out of its
// face, z towards the player.

import { response, type Curve } from '../response';

/** The steering settings: how far the pad turns for full lock, in degrees, and how a turn, or a
 * push of the stick, becomes the steering. */
export interface SteeringSettings {
  lock: number;
  curve: Curve;
}

export const LOCKS = { least: 30, most: 180, step: 10 } as const;
export const DEFAULT_STEERING: SteeringSettings = { lock: 90, curve: 'linear' };

const DEGREES = 180 / Math.PI;

/** Up must lie at least this far out of the line across the pad for how the pad is held to say
 * which way is level: a pad on its side says nothing of it. */
const LEAST_LEVEL = 0.2;

/** The pad turned as a wheel, from straight ahead, which Recentre sets. */
export class Wheel {
  /** Which way up lies in the pad's own y and z with the pad straight ahead, as a unit pair: until
   * Recentre takes how the pad is held, tilted half way from lying flat to standing upright, so
   * any pitch between steers alike. Past a quarter turn, up lies the other way. */
  #levelY = Math.SQRT1_2;
  #levelZ = -Math.SQRT1_2;
  /** The angle Recentre took as straight ahead, in degrees: none until then, when level, as
   * gravity says, is straight ahead. */
  #ahead = 0;

  /** Whether Recentre set straight ahead. */
  recentred = false;

  /** Takes how the pad is held now, `up` in its own axes, as straight ahead: false where the pad
   * lies on its side, which leaves straight ahead as it was. */
  recentre(up: readonly number[]): boolean {
    const level = Math.sqrt(up[1] * up[1] + up[2] * up[2]);
    if (level < LEAST_LEVEL) return false;
    this.#levelY = up[1] / level;
    this.#levelZ = up[2] / level;
    this.#ahead = 0;
    this.#ahead = this.angle(up);
    this.recentred = true;
    return true;
  }

  /** The pad's turn as a wheel from straight ahead, in degrees from -180 to 180, anticlockwise as
   * the player sees it positive, as a wheel turned left, `up` in the pad's own axes. */
  angle(up: readonly number[]): number {
    // Up across the pad is the right grip's rise; up in its y and z is level's share, counted
    // backwards once the pad is past a quarter turn.
    const level = Math.sqrt(up[1] * up[1] + up[2] * up[2]);
    const past = up[1] * this.#levelY + up[2] * this.#levelZ < 0;
    const turned = Math.atan2(up[0], past ? -level : level) * DEGREES - this.#ahead;
    return ((((turned + 180) % 360) + 360) % 360) - 180;
  }
}

/** The steering, from -1, full lock right, to 1, full lock left, for the pad turned `angle`
 * degrees from straight ahead, as `settings` say. */
export function steerByTurn(angle: number, settings: SteeringSettings): number {
  const share = Math.min(1, Math.abs(angle) / settings.lock);
  return Math.sign(angle) * response(share, settings.curve);
}

/** The steering for the left stick pushed `x` across, right positive as the axes are normalised,
 * by `curve`: a push past the edge, as a square gate's corners give, is full lock. */
export function steerByStick(x: number, curve: Curve): number {
  const steer = response(Math.min(1, Math.abs(x)), curve);
  return x > 0 ? -steer : steer;
}
