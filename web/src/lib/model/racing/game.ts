// The racing test's game (docs/plan.md, The racing test): the car on the circuit, the steering's
// straight ahead for the pad it is played with, which camera shows it, and what the pad feels.
// No lap is timed or counted, and nothing here is a score.

import type { Micros } from '$lib/input/contract';
import { Car } from './car';
import { Feedback } from './feedback';
import { Wheel } from './steering';
import { Track } from './track';

/** What the pad asks of the game, set once a frame: the steering, from -1, full lock right, to 1,
 * full lock left, and the throttle and the brake, from 0 to 1. Back on the road is pressed since
 * the last frame, and taken by the first step after it is set. */
export interface Controls {
  steer: number;
  throttle: number;
  brake: number;
  reset: boolean;
}

export function noControls(): Controls {
  return { steer: 0, throttle: 0, brake: 0, reset: false };
}

/** Which camera shows the car: behind and above it, or low at its nose. */
export type Camera = 'chase' | 'bumper';

/** The circuit, worked out once, the first time a game needs it. */
let circuit: Track | undefined;

export class RacingGame {
  readonly track: Track;
  readonly car: Car;
  /** Straight ahead, as Recentre left it, for the pad the game is played with. */
  readonly wheel = new Wheel();
  readonly feedback = new Feedback();
  camera: Camera = 'chase';
  /** Whether the car has moved yet: until it has, the view says how to drive it. */
  started = false;

  constructor() {
    this.track = circuit ??= new Track();
    this.car = new Car(this.track);
  }

  /** Steps the game `dt` on, as `controls` ask. */
  step(dt: Micros, controls: Controls): void {
    if (controls.reset) {
      controls.reset = false;
      this.car.reset();
    }
    this.car.step(dt / 1_000_000, controls.steer, controls.throttle, controls.brake);
    this.feedback.step(this.car, dt);
    if (this.car.speed > 0.5) this.started = true;
  }

  /** Switches the camera. */
  switchCamera(): void {
    this.camera = this.camera === 'chase' ? 'bumper' : 'chase';
  }
}
