import { describe, expect, it } from 'vitest';
import { hasNoMotion, motionUnits } from './motion';

describe('motionUnits', () => {
  it('scales raw values by the sensors’ full scale', () => {
    const { gyro, accel } = motionUnits([16384, 0, -16384, 0, 8192, 0], 2000, 4);
    expect(gyro).toEqual([1000, 0, -1000]);
    expect(accel).toEqual([0, 1, 0]);
  });
});

describe('hasNoMotion', () => {
  it('tells an Xbox pad and the keyboard from a pad whose sensors go unread', () => {
    expect(hasNoMotion({ vendor: 0x045e })).toBe(true);
    expect(hasNoMotion({ reported: { xinput: true } })).toBe(true);
    expect(hasNoMotion({ keyboard: true })).toBe(true);
    expect(hasNoMotion({ vendor: 0x054c })).toBe(false);
  });
});
