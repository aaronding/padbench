import { describe, expect, it } from 'vitest';
import { ShooterReadings, TriggerPoints } from './readings';

/** A byte-wide trigger's reading, as a DualSense's triggers report. */
const byte = (raw: number) => raw / 255;

/** Pulls `trigger` through each reading in turn. */
function pull(trigger: TriggerPoints, readings: readonly number[]): void {
  for (const value of readings) trigger.sample(value);
}

describe('a trigger', () => {
  it('has neither point until it is pulled and let go', () => {
    const trigger = new TriggerPoints();
    pull(trigger, [0, 0, 0]);
    expect(trigger.pressPoint).toBeUndefined();
    expect(trigger.releasePoint).toBeUndefined();
    pull(trigger, [0.4, 0.9]);
    expect(trigger.pressPoint).toBeDefined();
    expect(trigger.releasePoint).toBeUndefined();
  });

  it('reads none for either point where it reads any pull at all', () => {
    const trigger = new TriggerPoints();
    pull(trigger, [0, byte(1), byte(2), byte(40), byte(255), byte(90), byte(2), byte(1), 0]);
    expect(trigger.pressPoint).toBe(0);
    expect(trigger.releasePoint).toBe(0);
    expect(trigger.restsAt).toBe(0);
  });

  it('reads the least of its points, so a slow pull finds where a quick one jumped past', () => {
    const trigger = new TriggerPoints();
    // A quick pull, read once a frame, first reads a third of the way in, and last reads nearly
    // half way out.
    pull(trigger, [0, byte(85), byte(86), byte(255), byte(120), 0]);
    expect(trigger.pressPoint).toBeCloseTo(byte(85));
    expect(trigger.releasePoint).toBeCloseTo(byte(120));
    // Slow ones find where it reads from, and back to.
    pull(trigger, [byte(1), byte(30), byte(60), byte(30), byte(2), byte(1), 0]);
    expect(trigger.pressPoint).toBe(0);
    expect(trigger.releasePoint).toBe(0);
  });

  it('shows where it jumps from rest, and where it drops back to rest from', () => {
    // A dead zone that holds the reading at rest until a fifth of the pull, and lets go at a
    // tenth.
    const trigger = new TriggerPoints();
    for (let k = 0; k < 3; k++) {
      pull(trigger, [0, 0.2, 0.21, 0.5, 1, 0.5, 0.11, 0.1, 0]);
    }
    pull(trigger, [0.2, 0.25, 0.2]);
    expect(trigger.pressPoint).toBeCloseTo(0.2);
    expect(trigger.releasePoint).toBeCloseTo(0.1);
  });

  it('reads only fully pulled or let go, as a trigger that clicks does', () => {
    const trigger = new TriggerPoints();
    pull(trigger, [0, 1, 0, 1, 1, 0]);
    expect(trigger.clicks).toBe(true);
    expect(trigger.pressPoint).toBe(1);
    expect(trigger.releasePoint).toBe(1);
  });

  it('shows where it rests short of no pull, and reads its points from there', () => {
    const trigger = new TriggerPoints();
    // Resting at 3%, jittering a step, as a worn trigger does.
    pull(trigger, [0.03, 0.034, 0.03, 0.4, 1, 0.5, 0.034, 0.03]);
    expect(trigger.restsAt).toBeCloseTo(0.03);
    expect(trigger.pressPoint).toBe(0);
    expect(trigger.releasePoint).toBe(0);
  });
});

describe('the readings', () => {
  it('take the right stick and each trigger, where the pad has them', () => {
    const readings = new ShooterReadings();
    readings.sample(0.5, -0.5, 0, undefined);
    readings.sample(undefined, undefined, 0.1, 0.2);
    readings.sample(undefined, undefined, 0, 0.2);
    expect(readings.right.reach).toBeCloseTo(Math.SQRT1_2);
    expect(readings.leftTrigger.rest).toBe(0);
    expect(readings.leftTrigger.releasePoint).toBeDefined();
    expect(readings.rightTrigger.rest).toBeCloseTo(0.2);
    expect(readings.rightTrigger.releasePoint).toBeUndefined();
  });
});
