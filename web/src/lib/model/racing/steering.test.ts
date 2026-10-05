import { describe, expect, it } from 'vitest';
import { Orientation } from '../orientation';
import { DEFAULT_STEERING, LOCKS, steerByStick, steerByTurn, Wheel } from './steering';

const RADIANS = Math.PI / 180;

/** Where up is in the pad's own axes, held still: its nose raised `pitch` degrees towards the
 * player, then turned `turn` degrees as a wheel, anticlockwise as the player sees it. */
function held(pitch: number, turn: number): [number, number, number] {
  const p = pitch * RADIANS;
  const r = turn * RADIANS;
  return [Math.sin(r), Math.cos(p) * Math.cos(r), -Math.sin(p) * Math.cos(r)];
}

/** Up as the pad's turn in space has it, from a motion row of the pad held so, lying still: the
 * accelerometer reads up at 1 g. */
function read(pitch: number, turn: number): [number, number, number] {
  const orientation = new Orientation();
  const up: [number, number, number] = [0, 0, 0];
  orientation.update([0, 0, 0], held(pitch, turn), 1_000_000);
  expect(orientation.up(up)).toBe(true);
  return up;
}

describe("the pad's turn as a wheel", () => {
  it('is none before the pad says where up is', () => {
    const up: [number, number, number] = [7, 7, 7];
    expect(new Orientation().up(up)).toBe(false);
    expect(up).toEqual([7, 7, 7]);
  });

  it('is level straight ahead, held flat, tilted towards the player or upright', () => {
    const wheel = new Wheel();
    for (const pitch of [0, 30, 60, 89]) expect(wheel.angle(read(pitch, 0))).toBeCloseTo(0, 6);
  });

  it('is the turn whatever the pitch, anticlockwise to the left, past a quarter turn too', () => {
    const wheel = new Wheel();
    for (const pitch of [0, 40, 85]) {
      for (const turn of [-170, -100, -30, -1, 10, 45, 95, 160]) {
        expect(wheel.angle(read(pitch, turn))).toBeCloseTo(turn, 4);
      }
    }
  });

  it('is from straight ahead as Recentre takes it, however the pitch changes after', () => {
    const wheel = new Wheel();
    expect(wheel.recentred).toBe(false);
    // Held tilted 8° to the left, as straight ahead.
    expect(wheel.recentre(read(35, 8))).toBe(true);
    expect(wheel.recentred).toBe(true);
    expect(wheel.angle(read(35, 8))).toBeCloseTo(0, 6);
    expect(wheel.angle(read(35, 38))).toBeCloseTo(30, 4);
    expect(wheel.angle(read(60, 38))).toBeCloseTo(30, 4);
    expect(wheel.angle(read(10, -22))).toBeCloseTo(-30, 4);
    // Past half a turn either way it comes round.
    expect(wheel.angle(read(35, -178))).toBeCloseTo(174, 4);
  });

  it('never drifts, however long the pad is held turned, gravity holding it', () => {
    // Turned 30° and held a minute, its gyroscope drifting 2° a second about the axis it turns
    // about, read every 4 ms.
    const orientation = new Orientation();
    const up: [number, number, number] = [0, 0, 0];
    const wheel = new Wheel();
    for (let t = 1_000_000; t <= 61_000_000; t += 4000) {
      orientation.update([0, 0, 2], held(20, 30), t);
    }
    orientation.up(up);
    expect(wheel.angle(up)).toBeCloseTo(30, 0);
  });

  it('keeps straight ahead where Recentre finds the pad on its side', () => {
    const wheel = new Wheel();
    expect(wheel.recentre([1, 0, 0])).toBe(false);
    expect(wheel.recentred).toBe(false);
    expect(wheel.angle(read(20, 15))).toBeCloseTo(15, 4);
  });
});

describe('the steering', () => {
  it('turns the pad through full lock, as far as the setting says, by its curve', () => {
    expect(DEFAULT_STEERING).toEqual({ lock: 90, curve: 'linear' });
    expect(LOCKS.least).toBeLessThan(DEFAULT_STEERING.lock);
    expect(LOCKS.most).toBeGreaterThan(DEFAULT_STEERING.lock);
    const settings = { ...DEFAULT_STEERING };
    expect(steerByTurn(0, settings)).toBe(0);
    expect(steerByTurn(45, settings)).toBeCloseTo(0.5);
    expect(steerByTurn(-45, settings)).toBeCloseTo(-0.5);
    expect(steerByTurn(120, settings)).toBe(1);
    expect(steerByTurn(-180, settings)).toBe(-1);
    expect(steerByTurn(30, { lock: 30, curve: 'linear' })).toBe(1);
    expect(steerByTurn(45, { lock: 90, curve: 'exponential' })).toBeCloseTo(0.25);
    expect(steerByTurn(-45, { lock: 90, curve: 'dynamic' })).toBeCloseTo(-0.5);
  });

  it('steers by the stick across, right to the right, its edge full lock', () => {
    expect(steerByStick(0, 'linear')).toBe(0);
    expect(steerByStick(0.5, 'linear')).toBeCloseTo(-0.5);
    expect(steerByStick(-0.5, 'exponential')).toBeCloseTo(0.25);
    expect(steerByStick(1.2, 'linear')).toBe(-1);
    expect(steerByStick(-1, 'dynamic')).toBe(1);
  });
});
