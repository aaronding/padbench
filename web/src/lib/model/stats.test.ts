import { describe, expect, it } from 'vitest';
import { STILL_US } from './rest';
import { countsChatter, PadStats, SECTORS, StickTrace } from './stats';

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

  it('keeps each control’s shortest press, from a press to its release, both seen', () => {
    const stats = new PadStats();
    // Held when the pad connected: its press was not seen, so it is not timed.
    expect(stats.release('south', 10_000)).toBe(false);
    stats.press('south', 20_000);
    expect(stats.release('south', 60_000)).toBe(true);
    expect(stats.shortest.get('south')).toBe(40_000);
    // A longer one changes nothing; a shorter one is the shortest.
    stats.press('south', 100_000);
    expect(stats.release('south', 200_000)).toBe(false);
    stats.press('south', 300_000);
    expect(stats.release('south', 312_000)).toBe(true);
    expect(stats.shortest.get('south')).toBe(12_000);
    expect(stats.shortest.has('east')).toBe(false);
  });

  it('never times a press held across lost input, and forgets them all on a reset', () => {
    const stats = new PadStats();
    stats.press('south', 0);
    stats.lose();
    expect(stats.release('south', 5_000)).toBe(false);
    expect(stats.shortest.has('south')).toBe(false);
    // Lost axis rows lose only the triggers' presses.
    stats.press('south', 6_000);
    stats.press('left_trigger', 6_000);
    stats.lose(['left_trigger']);
    expect(stats.release('left_trigger', 8_000)).toBe(false);
    expect(stats.release('south', 8_000)).toBe(true);
    stats.press('east', 10_000);
    stats.release('east', 30_000);
    stats.press('east', 40_000);
    stats.resetCounts();
    expect(stats.shortest.size).toBe(0);
    // The press held through the reset is not timed either.
    expect(stats.release('east', 41_000)).toBe(false);
  });

  it('keeps each control’s releases apart', () => {
    const stats = new PadStats();
    stats.release('south', 0);
    expect(stats.press('east', 1_000)).toBeUndefined();
  });

  it('forgets the counts on a reset, and not the traces', () => {
    const stats = new PadStats();
    stats.release('south', 0);
    stats.press('south', 1_000);
    stats.left.sample(1, 0, 0);
    stats.resetCounts();
    expect(stats.presses.size).toBe(0);
    expect(stats.bounceCount).toBe(0);
    expect(stats.chatter).toEqual([]);
    expect(stats.left.covered()).toBeGreaterThan(0);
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
