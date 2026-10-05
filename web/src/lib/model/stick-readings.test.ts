import { describe, expect, it } from 'vitest';
import { ANGLE_SECTORS, StickReadings } from './stick-readings';

/** A byte-wide axis's reading, as a DualSense's sticks report, normalised. */
const byte = (raw: number) => (raw - 128) / 127.5;

describe('stick readings', () => {
  it('read a dead zone where the stick jumps from 0, and none where it reports any push', () => {
    const gated = new StickReadings();
    for (const x of [0, 0, 0.08, 0.1, 0.3, 0.5]) gated.sample(x, 0);
    expect(gated.deadZone).toBeCloseTo(0.08);

    const fine = new StickReadings();
    for (const raw of [128, 129, 130, 132, 140, 160]) fine.sample(byte(raw), 0);
    expect(fine.deadZone).toBe(0);
    expect(fine.step).toBeCloseTo(1 / 127.5);
  });

  it('read the five-degree angles reached past 10%, all of them all the way round', () => {
    const stick = new StickReadings();
    stick.sample(0.05, 0);
    expect(stick.angles).toBe(0);
    stick.sample(0.5, 0);
    expect(stick.angles).toBe(1);

    const round = new StickReadings();
    for (let k = 0; k < 360; k++) {
      const a = ((k + 0.5) * Math.PI) / 180;
      round.sample(0.5 * Math.cos(a), -0.5 * Math.sin(a));
    }
    expect(round.angles).toBe(ANGLE_SECTORS);
  });

  it('read how far the stick reaches, its edge within two steps of full travel', () => {
    const stick = new StickReadings();
    expect(stick.reach).toBeUndefined();
    expect(stick.reachesEdge).toBe(false);
    for (const raw of [128, 129, 160, 200, 250]) stick.sample(byte(raw), 0);
    expect(stick.reach).toBeCloseTo(byte(250));
    expect(stick.reachesEdge).toBe(false);
    // A byte-wide stick's last two steps short of the edge still reach it.
    stick.sample(byte(254), 0);
    expect(stick.reachesEdge).toBe(true);

    // A square gate's corners reach past full travel, which is its edge too.
    const square = new StickReadings();
    square.sample(1, -1);
    expect(square.reach).toBeCloseTo(Math.SQRT2);
    expect(square.reachesEdge).toBe(true);

    // One that stops short of its edge, whichever way it is pushed, however finely it reads.
    const short = new StickReadings();
    short.sample(byte(128), 0);
    short.sample(byte(129), 0);
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      short.sample(0.9 * Math.cos(a), 0.9 * Math.sin(a));
    }
    expect(short.reach).toBeCloseTo(0.9);
    expect(short.reachesEdge).toBe(false);
  });

  it('count the levels an axis takes across its travel from its smallest step', () => {
    const stick = new StickReadings();
    expect(stick.levels).toBeUndefined();
    for (const raw of [128, 129, 131]) stick.sample(byte(raw), 0);
    expect(stick.levels).toBe(256);

    // A stick read at 16 bits, as XInput reads one, takes far more.
    const fine = new StickReadings();
    fine.sample(0, 0);
    fine.sample(1 / 32767.5, 0);
    expect(fine.levels).toBe(65536);
  });
});
