import { describe, expect, it } from 'vitest';
import { RacingGame, noControls } from './game';
import { START_AT } from './track';

const STEP_US = 1_000_000 / 120;

describe('the racing game', () => {
  it('starts with the car stopped on the main straight, seen from behind', () => {
    const game = new RacingGame();
    expect(game.car.speed).toBe(0);
    expect(game.car.where.s).toBeCloseTo(START_AT, 0);
    expect(game.camera).toBe('chase');
    expect(game.started).toBe(false);
    expect(game.wheel.recentred).toBe(false);
  });

  it('works the circuit out once, for every game', () => {
    expect(new RacingGame().track).toBe(new RacingGame().track);
  });

  it('starts once the car moves, and puts it back on the road when asked', () => {
    const game = new RacingGame();
    const controls = noControls();
    controls.throttle = 1;
    controls.steer = 0.4;
    for (let k = 0; k < 240; k++) game.step(STEP_US, controls);
    expect(game.started).toBe(true);
    expect(Math.abs(game.car.where.d)).toBeGreaterThan(1);
    controls.throttle = 0;
    controls.reset = true;
    game.step(STEP_US, controls);
    expect(controls.reset).toBe(false);
    expect(Math.abs(game.car.where.d)).toBeLessThan(0.01);
    expect(game.car.speed).toBeLessThan(0.01);
  });

  it('switches between the chase camera and the bumper camera', () => {
    const game = new RacingGame();
    game.switchCamera();
    expect(game.camera).toBe('bumper');
    game.switchCamera();
    expect(game.camera).toBe('chase');
  });

  it('follows the car with what the pad feels', () => {
    const game = new RacingGame();
    const controls = noControls();
    controls.throttle = 1;
    for (let k = 0; k < 360; k++) game.step(STEP_US, controls);
    controls.throttle = 0;
    controls.brake = 1;
    for (let k = 0; k < 60; k++) game.step(STEP_US, controls);
    expect(game.feedback.brake.kind).toBe('vibration');
  });
});
