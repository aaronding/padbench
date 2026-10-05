import { describe, expect, it } from 'vitest';
import { CURVES, response } from './response';

describe('the response curves', () => {
  it('turn a push into a share of full speed, all from none to full', () => {
    for (const curve of CURVES) {
      expect(response(0, curve)).toBe(0);
      expect(response(1, curve)).toBe(1);
    }
    expect(response(0.5, 'linear')).toBe(0.5);
    expect(response(0.5, 'exponential')).toBe(0.25);
    // Slow near the centre, quick through the middle, level near the edge.
    expect(response(0.2, 'dynamic')).toBeLessThan(0.2);
    expect(response(0.5, 'dynamic')).toBeCloseTo(0.5);
    expect(response(0.8, 'dynamic')).toBeGreaterThan(0.8);
    expect(response(0.95, 'dynamic') - response(0.9, 'dynamic')).toBeLessThan(0.05);
  });
});
