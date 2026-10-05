import { describe, expect, it } from 'vitest';
import { ShooterReadings } from './readings';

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
