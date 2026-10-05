import { describe, expect, it } from 'vitest';
import { SPEED_UNITS, speedIn, speedUnitFor } from './speed';

describe('the speed shown', () => {
  it('is in kilometres or miles an hour', () => {
    expect(speedIn(10, 'kmh')).toBeCloseTo(36);
    // A mile is 1,609.344 metres, so 100 km/h is about 62 mph.
    expect(speedIn(100 / 3.6, 'mph')).toBeCloseTo(62.137, 3);
    expect(speedIn(0, 'mph')).toBe(0);
    expect(SPEED_UNITS).toEqual(['kmh', 'mph']);
  });

  it('starts in mph for US and UK English, and in km/h for every other language', () => {
    expect(speedUnitFor('en-US')).toBe('mph');
    expect(speedUnitFor('en-GB')).toBe('mph');
    expect(speedUnitFor('en-us')).toBe('mph');
    expect(speedUnitFor('en-CA')).toBe('kmh');
    expect(speedUnitFor('en-AU')).toBe('kmh');
    expect(speedUnitFor('en')).toBe('kmh');
    expect(speedUnitFor('fr-CA')).toBe('kmh');
    expect(speedUnitFor('es-US')).toBe('kmh');
    expect(speedUnitFor(undefined)).toBe('kmh');
    expect(speedUnitFor('not a language')).toBe('kmh');
  });
});
