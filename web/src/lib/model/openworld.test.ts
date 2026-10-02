import { describe, expect, it } from 'vitest';
import {
  CameraGame,
  FULL_SPEED,
  PAN_US,
  SLOW_HOLD_US,
  SlowLevels,
  VIEW,
  WALK_BANDS,
  WALK_HOLD_US,
  WalkGame,
  fullSpeed
} from './openworld';
import { FIELD } from './shooter';
import { SECTORS } from './stats';

const FRAME_US = 1_000_000 / 60;

describe('walk', () => {
  it('asks for each band in turn, walk, jog and run, held a second and a half', () => {
    const game = new WalkGame();
    const hold = (r: number) => {
      for (let t = 0; t < WALK_HOLD_US + FRAME_US; t += FRAME_US) game.step(0, -r, FRAME_US);
    };
    expect(WALK_BANDS[game.band].band).toBe('walk');
    hold(0.3);
    expect(WALK_BANDS[game.band].band).toBe('jog');
    hold(0.6);
    hold(1);
    expect(game.held).toBe(3);
    expect(WALK_BANDS[game.band].band).toBe('walk');
    expect(game.wander.jog.holds).toEqual([0]);
  });

  it('walks the figure the way the stick is pushed, and starts a hold again outside the band', () => {
    const game = new WalkGame();
    const { y } = game.walker;
    game.step(0, -0.3, WALK_HOLD_US / 2);
    expect(game.walker.y).toBeLessThan(y);
    expect(game.heading).toBeCloseTo(-Math.PI / 2);
    expect(game.fill).toBeCloseTo(0.5);
    game.step(0, -0.45, FRAME_US);
    expect(game.fill).toBe(0);
  });
});

describe('full speed each way', () => {
  /** A reach reaching `r` in every sector but those about `skip` degrees, which reach `low`. */
  function reach(r: number, skip?: number, low = 0.8): Float64Array {
    const traced = new Float64Array(SECTORS);
    for (let k = 0; k < SECTORS; k++) {
      const centre = (k + 0.5) * (360 / SECTORS);
      const near = skip !== undefined && Math.abs(((centre - skip + 540) % 360) - 180) < 22.5;
      traced[k] = near ? low : r;
    }
    return traced;
  }

  it('counts the directions past full speed, and names the weakest', () => {
    expect(fullSpeed(reach(1))).toMatchObject({ reached: 8, seen: 8 });
    // Down-left, at 135 degrees with y down, reaches only 80%.
    const weak = fullSpeed(reach(1, 135));
    expect(weak.reached).toBe(7);
    expect(weak.weakest).toEqual({ digit: 1, reach: 0.8 });
    expect(fullSpeed(new Float64Array(SECTORS))).toEqual({ reached: 0, seen: 0 });
    expect(FULL_SPEED).toBe(0.95);
  });
});

describe('camera', () => {
  it('creeps the frame at a light push, and counts a crossing from end to end as a pan', () => {
    const game = new CameraGame();
    const x = game.x;
    game.step(0.2, 0, 1_000_000);
    expect(game.x - x).toBeCloseTo(((FIELD.width - VIEW.width) / PAN_US) * 1_000_000 * 0.2);
    game.step(1, 0, PAN_US);
    game.step(-1, 0, PAN_US);
    expect(game.pans).toBe(1);
  });

  it('keeps a steady hold in the slow band, the same way, a second at a time', () => {
    const game = new CameraGame();
    for (let t = 0; t < SLOW_HOLD_US + FRAME_US; t += FRAME_US) game.step(0.2, 0, FRAME_US);
    expect(game.wander.holds).toEqual([0]);
    // Turning the other way starts again.
    for (let t = 0; t < SLOW_HOLD_US / 2; t += FRAME_US) game.step(0.2, 0, FRAME_US);
    game.step(-0.2, 0, FRAME_US);
    for (let t = 0; t < SLOW_HOLD_US / 2; t += FRAME_US) game.step(-0.2, 0, FRAME_US);
    expect(game.wander.holds).toHaveLength(1);
  });
});

describe('the slow levels', () => {
  it('count the readings between 5% and 30% either way, once each', () => {
    const levels = new SlowLevels();
    // An 8-bit axis swept across.
    for (let raw = 0; raw <= 255; raw++) levels.sample((raw - 128) / 127.5);
    for (let raw = 0; raw <= 255; raw++) levels.sample((raw - 128) / 127.5);
    expect(levels.count).toBeGreaterThan(60);
    expect(levels.count).toBeLessThan(66);
  });
});
