import { describe, expect, it } from 'vitest';
import { faceUp, onPad, outlineOf, turner } from './pad3d';

describe('the 3D pad', () => {
  it('has an outline that is its own mirror, for each label set', () => {
    for (const set of ['xbox', 'playstation', 'nintendo'] as const) {
      const outline = outlineOf(set);
      for (const [x, y] of outline) {
        expect(outline.some(([u, v]) => Math.abs(u + x) < 1e-9 && Math.abs(v - y) < 1e-9)).toBe(
          true
        );
      }
    }
  });

  it("puts the drawing's centre at the pad's centre, and its right edge at 1", () => {
    expect(onPad(300, 210)).toEqual([0, 0]);
    expect(onPad(600, 210)[0]).toBe(1);
  });

  it('shows a flat pad face up, and its far edge above its near one', () => {
    const turn = turner(0, 0, 0);
    expect(faceUp(turn)).toBe(true);
    expect(turn([0, 1, 0])[1]).toBeGreaterThan(turn([0, -1, 0])[1]);
  });

  it('lifts the right side with a positive roll, as gravity read along it does, and turns with yaw', () => {
    const rolled = turner(0, 30, 0);
    expect(rolled([1, 0, 0])[2]).toBeGreaterThan(0);
    const turned = turner(0, 0, 180);
    expect(turned([1, 0, 0])[0]).toBeCloseTo(-1);
  });
});
