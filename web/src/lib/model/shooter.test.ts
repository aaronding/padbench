import { describe, expect, it } from 'vitest';
import {
  AimGame,
  CROSS_US,
  Crosshair,
  DWELL_US,
  FIELD,
  FRAME_US,
  GYRO_STILL_US,
  GyroReadings,
  LAP_US,
  MARKS_KEPT,
  RapidFireGame,
  StickReadings,
  TRACK_RADIUS,
  TrackingGame,
  TriggerReadings,
  UNITS_PER_DEGREE,
  levels
} from './shooter';

/** A reading of an 8-bit axis, as a pad sends 0 to 255 about 128. */
const byte = (raw: number) => (raw - 128) / 127.5;

describe('the stick readings', () => {
  it('read a dead zone where the stick jumps from 0, and none where it reports any push', () => {
    const gated = new StickReadings();
    let t = 0;
    for (const x of [0, 0, 0.08, 0.1, 0.3, 0.5]) gated.sample(x, 0, (t += FRAME_US));
    expect(gated.deadZone).toBeCloseTo(0.08);

    const fine = new StickReadings();
    for (const raw of [128, 129, 130, 132, 140, 160]) fine.sample(byte(raw), 0, (t += FRAME_US));
    expect(fine.deadZone).toBe(0);
  });

  it('read the smallest step, and the levels it makes across the travel', () => {
    const stick = new StickReadings();
    let t = 0;
    for (const raw of [128, 140, 141, 160, 200]) stick.sample(byte(raw), 0, (t += FRAME_US));
    expect(stick.step).toBeCloseTo(1 / 127.5);
    expect(levels(stick.step, 2)).toBe(256);
  });

  it('read the angles reached, and an axial dead zone where a lean reads 0 until it is far', () => {
    const stick = new StickReadings();
    let t = 0;
    // Straight up, then leaning: the x reads 0 until the lean reaches 0.12, then in fine steps.
    for (const x of [0, 0, 0, 0.12, 0.124, 0.128]) stick.sample(x, -0.5, (t += FRAME_US));
    expect(stick.axialDeadZone).toBeCloseTo(0.12);
    expect(stick.angles).toBeGreaterThan(1);

    // All the way round, past 10%, as an 8-bit stick reads it: every sector, and no axial dead zone.
    const round = new StickReadings();
    for (let k = 0; k < 360; k++) {
      const a = ((k + 0.5) * Math.PI) / 180;
      const q = (v: number) => Math.round(v * 127.5) / 127.5;
      round.sample(q(0.5 * Math.cos(a)), q(-0.5 * Math.sin(a)), (t += FRAME_US));
    }
    expect(round.angles).toBe(72);
    expect(round.axialDeadZone).toBe(0);
  });

  it('read how a stick let go from the edge swings past centre, and when it rests', () => {
    const stick = new StickReadings();
    const at = (frame: number) => frame * FRAME_US;
    stick.sample(1, 0, at(0));
    stick.sample(0.1, 0, at(2));
    stick.sample(-0.12, 0, at(3));
    stick.sample(0.03, 0, at(5));
    stick.sample(0.01, 0, at(6));
    // No row comes while it rests; settling closes the release.
    stick.settle(at(20));
    expect(stick.releases).toBe(1);
    expect(stick.latest?.overshoot).toBeCloseTo(0.12);
    expect(stick.latest?.frames).toBe(5);
    expect(stick.worst).toEqual(stick.latest);
  });

  it('take no release from a stick brought back slowly, or pushed again before it rests', () => {
    const slow = new StickReadings();
    slow.sample(1, 0, 0);
    slow.sample(0.5, 0, 4 * FRAME_US);
    slow.sample(0.1, 0, 10 * FRAME_US);
    slow.settle(60 * FRAME_US);
    expect(slow.releases).toBe(0);

    const again = new StickReadings();
    again.sample(1, 0, 0);
    again.sample(0.1, 0, 2 * FRAME_US);
    again.sample(0.9, 0, 4 * FRAME_US);
    again.settle(60 * FRAME_US);
    expect(again.releases).toBe(0);
  });
});

describe('the trigger readings', () => {
  /** Pulls to each peak and back to each low, a frame apart. */
  function pull(trigger: TriggerReadings, path: number[], from = 0): number {
    let t = from;
    for (const value of path) trigger.sample(value, (t += FRAME_US));
    return t;
  }

  it('read the range, the steps, and each pull counted as pressed, how far it went and came back', () => {
    const trigger = new TriggerReadings();
    pull(trigger, [0, 0.5, 1, 0.3, 0.05, 0.6, 0.9, 0.04, 0.4, 0.8, 0]);
    expect(trigger.low).toBe(0);
    expect(trigger.high).toBe(1);
    expect(trigger.pulls).toBe(3);
    expect(trigger.peaks).toEqual([1, 0.9, 0.8]);
    expect(trigger.peak).toBe(0.9);
    expect(trigger.lows).toEqual([0.05, 0.04]);
    expect(trigger.comesBackTo).toBeCloseTo(0.045);
  });

  it('count a pull only past the press point, and a release only below the release point', () => {
    const trigger = new TriggerReadings();
    pull(trigger, [0, 0.15, 0.2, 0.1, 0.25, 0.05, 0.3]);
    // 0.2 is a pull; 0.1 is not yet a release, so 0.25 is the same pull; 0.05 releases it.
    expect(trigger.pulls).toBe(2);
  });

  it('show a trigger that reads only on and off as two levels', () => {
    const trigger = new TriggerReadings();
    pull(trigger, [0, 1, 0, 1, 0]);
    expect(levels(trigger.step, 1)).toBe(2);
  });

  it('give the pulls a second over the latest two seconds', () => {
    const trigger = new TriggerReadings();
    let t = 0;
    for (let i = 0; i < 10; i++) {
      trigger.sample(1, (t += 50_000));
      trigger.sample(0, (t += 50_000));
    }
    expect(trigger.rate(t)).toBe(5);
    expect(trigger.rate(t + 5_000_000)).toBe(0);
  });
});

describe('the games', () => {
  it('move the crosshair at the push, never faster than the field in a second and a half', () => {
    const crosshair = new Crosshair();
    crosshair.x = 0;
    crosshair.move(1, 0, CROSS_US / 2);
    expect(crosshair.x).toBeCloseTo(FIELD.width / 2);
    // A square gate's corner reads past 1; the speed stays capped.
    const corner = new Crosshair();
    corner.move(1, 1, CROSS_US / 4);
    expect(Math.hypot(corner.x - FIELD.width / 2, corner.y - FIELD.height / 2)).toBeCloseTo(
      FIELD.width / 4
    );
    // And it stays inside the field.
    crosshair.move(1, 0, CROSS_US * 4);
    expect(crosshair.x).toBe(FIELD.width);
  });

  it('hit an aim target held for a quarter of a second, then place a far one after a near one', () => {
    const game = new AimGame(7);
    expect(game.target.kind).toBe('near');
    game.crosshair.x = game.target.x;
    game.crosshair.y = game.target.y;
    expect(game.step(0, 0, DWELL_US / 2)).toBe(false);
    expect(game.fill).toBeCloseTo(0.5);
    expect(game.step(0, 0, DWELL_US / 2)).toBe(true);
    expect(game.hits).toBe(1);
    expect(game.target.kind).toBe('far');
    const { x, y } = game.crosshair;
    expect(Math.hypot(game.target.x - x, game.target.y - y)).toBeGreaterThanOrEqual(60);
  });

  it('take the tracked target round its circle one way, then back, and count the time on it', () => {
    const game = new TrackingGame();
    const play = (us: number) => {
      for (let t = 0; t < us; t += FRAME_US) game.step(0, 0, FRAME_US);
    };
    play(LAP_US / 4);
    expect(game.target.y).toBeCloseTo(FIELD.height / 2 - TRACK_RADIUS, 0);
    play(LAP_US);
    // A lap and a quarter in, going the other way: below the centre.
    expect(game.target.y).toBeCloseTo(FIELD.height / 2 + TRACK_RADIUS, 0);
    expect(game.onTarget).toBeGreaterThan(0);
    expect(game.onTarget).toBeLessThan(1);
  });

  it('mark each pull on the rapid-fire target, the latest few', () => {
    const game = new RapidFireGame();
    game.follow(3);
    expect(game.marks).toHaveLength(3);
    game.follow(3);
    expect(game.marks).toHaveLength(3);
    game.follow(MARKS_KEPT + 10);
    expect(game.marks).toHaveLength(MARKS_KEPT);
    expect(game.marks.at(-1)?.id).toBe(MARKS_KEPT + 9);
  });
});

describe('the gyroscope readings', () => {
  /** Readings every 4 ms, as a DualSense over USB sends them, for `us`, from `from`. */
  function rest(gyro: GyroReadings, rates: (i: number) => number[], us: number, from = 0): number {
    let t = from;
    for (let i = 0; t < from + us; i++) gyro.sample(rates(i), (t += 4000));
    return t;
  }

  it('read the drift and the noise once the pad lies still for a second', () => {
    const gyro = new GyroReadings();
    // Wandering ±0.1 °/s about a drift of 0.6 °/s in the turn and -0.2 °/s in the tilt.
    const t = rest(gyro, (i) => [-0.2 + (i % 2 ? 0.1 : -0.1), 0.6, 0], GYRO_STILL_US / 2);
    expect(gyro.drift).toBeUndefined();
    rest(gyro, (i) => [-0.2 + (i % 2 ? 0.1 : -0.1), 0.6, 0], GYRO_STILL_US, t);
    expect(gyro.drift?.yaw).toBeCloseTo(0.6);
    expect(gyro.drift?.pitch).toBeCloseTo(-0.2, 2);
    expect(gyro.noise).toBeCloseTo(0.1, 1);
    expect(gyro.step).toBeCloseTo(0.2);
  });

  it('start the still stretch again whenever the pad moves', () => {
    const gyro = new GyroReadings();
    const t = rest(gyro, () => [0, 0.5, 0], GYRO_STILL_US * 0.8);
    gyro.sample([0, 30, 0], t + 4000);
    rest(gyro, () => [0, 0.5, 0], GYRO_STILL_US * 0.8, t + 4000);
    expect(gyro.drift).toBeUndefined();
  });

  it('add up how far the pad turned since asked, with the drift taken off', () => {
    const gyro = new GyroReadings();
    // Still at 1 °/s for a second, so that is the drift.
    const t = rest(gyro, () => [0, 1, 0], GYRO_STILL_US + 8000);
    gyro.take();
    // Turning left at 21 °/s for half a second: 20 °/s past the drift, so 10 degrees.
    rest(gyro, () => [0, 21, 0], 500_000, t);
    const turned = gyro.take();
    expect(turned.yaw).toBeCloseTo(10, 0);
    expect(turned.pitch).toBeCloseTo(0);
    expect(gyro.take().yaw).toBe(0);
  });
});

describe('gyro aim', () => {
  it('moves the crosshair left for a turn left and up for the nose lifted, capped as the stick is', () => {
    const game = new AimGame(3);
    const { x, y } = game.crosshair;
    game.turn(2, 1, 100_000);
    expect(game.crosshair.x).toBeCloseTo(x - 2 * UNITS_PER_DEGREE);
    expect(game.crosshair.y).toBeCloseTo(y - 1 * UNITS_PER_DEGREE);
    // A turn far past the cap in one frame moves only as far as the cap allows.
    const capped = new AimGame(3);
    capped.turn(-90, 0, FRAME_US);
    expect(capped.crosshair.x - FIELD.width / 2).toBeCloseTo((FIELD.width / CROSS_US) * FRAME_US);
  });
});
