import { describe, expect, it } from 'vitest';
import { STILL_US } from './rest';
import { countsChatter, PadStats, ROUND, SECTORS, SKIPPED_BY, StickTrace } from './stats';

/** A reading at `r` of full travel in the middle of sector `k`, which sector 0 is centred on the x
 * axis. */
function inSector(k: number, r: number): [number, number] {
  const a = (k * 2 * Math.PI) / SECTORS;
  return [Math.cos(a) * r, Math.sin(a) * r];
}

/** Traces every sector at the reach `reach` gives it, as a slow turn round the edge does, from
 * time `t`, a reading every 10 ms. */
function turn(trace: StickTrace, reach: (k: number) => number, t = 0): void {
  for (let k = 0; k < SECTORS; k++) trace.sample(...inSector(k, reach(k)), t + k * 10_000);
}

describe('PadStats, presses and chatter', () => {
  it('counts presses, and counts a control as seen once pressed', () => {
    const stats = new PadStats();
    stats.press('south', 0);
    stats.release('south', 100_000);
    stats.press('south', 200_000);
    expect(stats.presses.get('south')).toBe(2);
    expect(stats.presses.has('east')).toBe(false);
  });

  it('takes a release and a press within 10 ms as a bounce, and not one after', () => {
    const stats = new PadStats();
    stats.press('south', 0);
    stats.release('south', 50_000);
    expect(stats.press('south', 53_000)).toEqual({ control: 'south', gapUs: 3_000, t: 53_000 });
    stats.release('south', 80_000);
    expect(stats.press('south', 90_001)).toBeUndefined();
    expect(stats.bounceCount).toBe(1);
    expect(stats.bounces.get('south')).toBe(1);
    expect(stats.chatter).toHaveLength(1);
  });

  it('keeps each control’s latest three presses, from a press to its release, both seen', () => {
    const stats = new PadStats();
    // Held when the pad connected: its press was not seen, so it is not timed.
    expect(stats.release('south', 10_000, 1)).toBe(false);
    for (const [down, up, now] of [
      [20_000, 60_000, 2],
      [100_000, 200_000, 3],
      [300_000, 312_000, 4],
      [400_000, 401_500, 5]
    ]) {
      stats.press('south', down);
      expect(stats.release('south', up, now)).toBe(true);
    }
    // The newest first, numbered in the order they ended, and the oldest gone.
    expect(stats.timed.get('south')).toEqual([
      { us: 1_500, at: 5, n: 4 },
      { us: 12_000, at: 4, n: 3 },
      { us: 100_000, at: 3, n: 2 }
    ]);
    expect(stats.timed.has('east')).toBe(false);
    stats.press('east', 500_000);
    stats.release('east', 530_000, 6);
    expect(stats.timed.get('east')).toEqual([{ us: 30_000, at: 6, n: 5 }]);
  });

  it('never times a press held across lost input', () => {
    const stats = new PadStats();
    stats.press('south', 0);
    stats.lose();
    expect(stats.release('south', 5_000)).toBe(false);
    expect(stats.timed.has('south')).toBe(false);
    // Lost axis rows lose only the triggers' presses.
    stats.press('south', 6_000);
    stats.press('left_trigger', 6_000);
    stats.lose(['left_trigger']);
    expect(stats.release('left_trigger', 8_000)).toBe(false);
    expect(stats.release('south', 8_000)).toBe(true);
  });

  it('keeps each control’s releases apart', () => {
    const stats = new PadStats();
    stats.release('south', 0);
    expect(stats.press('east', 1_000)).toBeUndefined();
  });
});

describe('StickTrace', () => {
  it('keeps the furthest reach in each sector', () => {
    const trace = new StickTrace();
    trace.sample(0.9, 0, 0);
    trace.sample(1.1, 0, 1_000);
    trace.sample(0.95, 0, 2_000);
    expect(trace.reach[0]).toBeCloseTo(1.1);
    expect(trace.covered()).toBe(1 / SECTORS);
    expect(trace.edge()).toEqual({ low: 1.1, high: 1.1, error: expect.closeTo(0.1) });
  });

  it('traces a full turn into every sector', () => {
    const trace = new StickTrace();
    for (let k = 0; k < 720; k++) {
      const a = (k / 720) * 2 * Math.PI;
      trace.sample(Math.cos(a), Math.sin(a), k * 1_000);
    }
    expect(trace.covered()).toBe(1);
  });

  it('measures where the stick rests once it springs back, and reads it as at rest there', () => {
    const trace = new StickTrace();
    trace.sample(0.9, 0, 0);
    trace.sample(0.04, 0.03, 10_000);
    const now = 10_000 + STILL_US + 100_000;
    expect(trace.drift(now)).toBeCloseTo(0.05);
    expect(trace.rest(now)?.releases).toBe(1);
    expect(trace.atRest(0.04, 0.03, now)).toBe(true);
    expect(trace.atRest(0.06, 0, now)).toBe(false);
    trace.reset();
    expect(trace.covered()).toBe(0);
    expect(trace.rest(now)?.releases).toBe(0);
  });

  it('reads a stick held perfectly still at its drift as at rest, whenever it is asked', () => {
    // The drift of a stick that rests without wandering is where it reads, given back by sums
    // whose last bits change as time goes on; at 690 ms they leave it a hair below the reading.
    const trace = new StickTrace();
    const [x, y] = [4000 / 32767, 3000 / 32768];
    trace.sample(0, 0, 0);
    trace.sample(1, 0, 1_000_000);
    trace.sample(1300 / 32767, -900 / 32768, 1_050_000);
    trace.sample(0, -1, 2_000_000);
    trace.sample(x, y, 2_050_337);
    const counted = 2_050_337 + STILL_US + 100_000;
    expect(trace.drift(counted)).toBeCloseTo(Math.hypot(x, y), 12);
    for (let now = counted; now < counted + 5_000_000; now += 10_000) {
      expect(trace.atRest(x, y, now)).toBe(true);
    }
  });

  it('counts a stick as moved past a tenth of its travel, and past where it rests', () => {
    const trace = new StickTrace();
    // Before any release, only how far it is from centre counts.
    expect(trace.moved(0.08, 0, 0)).toBe(false);
    expect(trace.moved(0.12, 0, 0)).toBe(true);
    // Let go to rest 15% off centre, it counts as moved only past that.
    trace.sample(0.9, 0, 0);
    trace.sample(0.12, 0.09, 10_000);
    const now = 10_000 + STILL_US + 100_000;
    expect(trace.drift(now)).toBeCloseTo(0.15);
    expect(trace.moved(0.12, 0.09, now)).toBe(false);
    expect(trace.moved(0.13, 0, now)).toBe(false);
    expect(trace.moved(0.2, 0, now)).toBe(true);
  });

  it('counts as round once it reached into 90% of its sectors', () => {
    const trace = new StickTrace();
    const needed = Math.ceil(ROUND * SECTORS);
    for (let k = 0; k < needed - 1; k++) trace.sample(...inSector(k, 1), k * 10_000);
    expect(trace.round()).toBe(false);
    trace.sample(...inSector(needed - 1, 1), needed * 10_000);
    expect(trace.round()).toBe(true);
  });

  it('leaves out a sector a quick turn skipped, which keeps what a part push left in it', () => {
    const trace = new StickTrace();
    // A push part of the way, in sector 10, then a turn at full travel that skips it.
    trace.sample(...inSector(10, 0.7), 0);
    trace.sample(0, 0, 200_000);
    turn(trace, (k) => (k === 10 ? 0 : 1), 1_000_000);
    expect(trace.reach[10]).toBeCloseTo(0.7);
    expect(trace.edge()).toEqual({
      low: expect.closeTo(1),
      high: expect.closeTo(1),
      error: expect.closeTo(0)
    });
    // Two such sectors side by side are a run, and stay: no quick turn skips two in a row at
    // that reach.
    const run = new StickTrace();
    turn(run, (k) => (k === 10 || k === 11 ? 0.7 : 1));
    expect(run.edge()?.low).toBeCloseTo(0.7);
  });

  it('keeps a worn stretch, a run of sectors falling short, and a dip no deeper than 3%', () => {
    const worn = new StickTrace();
    turn(worn, (k) => (k >= 8 && k <= 13 ? 0.88 : 1));
    expect(worn.edge()).toEqual({
      low: expect.closeTo(0.88),
      high: expect.closeTo(1),
      error: expect.closeTo(Math.sqrt((6 * 0.12 ** 2) / SECTORS))
    });
    const shallow = new StickTrace();
    turn(shallow, (k) => (k === 20 ? 1 - SKIPPED_BY + 0.005 : 1));
    expect(shallow.edge()?.low).toBeCloseTo(1 - SKIPPED_BY + 0.005);
  });

  it('keeps a gate’s own low points, where it is flattest, as a square gate’s at its edges', () => {
    const trace = new StickTrace();
    // A slow turn, ten readings a sector, round a gate that reaches its corners at √2.
    for (let i = 0; i < SECTORS * 10; i++) {
      const a = ((i + 0.5) / (SECTORS * 10)) * 2 * Math.PI;
      const r = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
      trace.sample(Math.cos(a) * r, Math.sin(a) * r, i * 5_000);
    }
    const every = Math.sqrt([...trace.reach].reduce((sum, r) => sum + (r - 1) ** 2, 0) / SECTORS);
    expect(trace.edge()).toEqual({
      low: expect.closeTo(1, 2),
      high: expect.closeTo(Math.SQRT2, 1),
      error: expect.closeTo(every, 9)
    });
  });

  it('reads a squarish gate’s error as other testers do, from the same readings', () => {
    // A slow turn round a gate that reaches 109% on the diagonals, as an older pad's often does,
    // its readings off the sectors' very edges, where rounding a signed angle and a positive one
    // may part.
    const p = 2.66;
    const readings: [number, number][] = [];
    for (let i = 0; i < 3200; i++) {
      const a = ((i + 0.37) / 3200) * 2 * Math.PI;
      const r = (Math.abs(Math.cos(a)) ** p + Math.abs(Math.sin(a)) ** p) ** (-1 / p);
      readings.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    const trace = new StickTrace();
    readings.forEach(([x, y], i) => trace.sample(x, y, i * 2_000));
    // Their way: the furthest reach past 20% in each of 32 sectors centred on the axes, and the
    // root mean square of each one's distance from full travel.
    const step = (2 * Math.PI) / 32;
    const reach = new Array<number>(32).fill(0);
    for (const [x, y] of readings) {
      const r = Math.hypot(x, y);
      if (r <= 0.2) continue;
      const k = ((Math.round(Math.atan2(y, x) / step) % 32) + 32) % 32;
      reach[k] = Math.max(reach[k], r);
    }
    const theirs = Math.sqrt(reach.reduce((sum, r) => sum + (1 - r) ** 2, 0) / 32);
    expect(trace.edge()?.error).toBeCloseTo(theirs, 9);
    expect(theirs).toBeGreaterThan(0.04);
  });

  it('counts the middle of the travel as no reach', () => {
    const trace = new StickTrace();
    trace.sample(0.3, 0, 0);
    expect(trace.covered()).toBe(0);
  });
});

describe('PadStats, axes and motion', () => {
  it('keeps each axis’s lowest and highest', () => {
    const stats = new PadStats();
    stats.range([0, 0.5]);
    stats.range([-0.8, 0.2]);
    expect(stats.low).toEqual([-0.8, 0.2]);
    expect(stats.high).toEqual([0, 0.5]);
  });

  it('records analog trigger step coverage across bins and clears on resetTriggers', () => {
    const stats = new PadStats();
    stats.range([0, 0.5]);
    stats.leftTrigger.sample(0);
    expect(stats.leftTrigger.pulled).toBe(false);
    expect(stats.leftTrigger.litCount()).toBe(1);
    stats.leftTrigger.sample(0.5);
    stats.leftTrigger.sample(1);
    expect(stats.leftTrigger.pulled).toBe(true);
    expect(stats.leftTrigger.litCount()).toBe(3);
    expect(stats.leftTrigger.bins[0]).toBe(1);
    expect(stats.leftTrigger.bins[12]).toBe(1);
    expect(stats.leftTrigger.bins[24]).toBe(1);

    stats.resetTriggers([1]);
    expect(stats.leftTrigger.pulled).toBe(false);
    expect(stats.leftTrigger.litCount()).toBe(0);
    expect(stats.high[1]).toBeUndefined();
    expect(stats.low[0]).toBe(0);
  });
});

describe('countsChatter', () => {
  it('counts chatter from every change, or readings under 4 ms apart, never once a frame', () => {
    expect(countsChatter({ kind: 'complete' })).toBe(true);
    // The engine's XInput, read every millisecond, or every 2 ms where the timer is coarse.
    expect(countsChatter({ kind: 'sampled', intervalUs: 1000 })).toBe(true);
    expect(countsChatter({ kind: 'sampled', intervalUs: 2000 })).toBe(true);
    // The Gamepad API, read once a frame at 60 Hz, or 144 Hz, or as often as the browser polls.
    expect(countsChatter({ kind: 'sampled', intervalUs: 16_667 })).toBe(false);
    expect(countsChatter({ kind: 'sampled', intervalUs: 6944 })).toBe(false);
    expect(countsChatter({ kind: 'sampled', intervalUs: 4000 })).toBe(false);
  });
});
