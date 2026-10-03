import { describe, expect, it } from 'vitest';
import { accelArrow, faceUp, onPad, outlineOf, turner, turningArc, GYRO_AXES } from './pad3d';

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
    const turn = turner((v) => v);
    expect(faceUp(turn)).toBe(true);
    expect(turn([0, 1, 0])[1]).toBeGreaterThan(turn([0, -1, 0])[1]);
  });

  it('turns the drawing as the pad turns about its own axes, whatever way up', () => {
    // Its right grip rolled up 30°, about the axis towards the player: the right side rises.
    const [c, s] = [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)];
    const rolled = turner(([x, y, z]) => [x * c - y * s, x * s + y * c, z]);
    expect(rolled([1, 0, 0])[2]).toBeGreaterThan(0);
    // Turned half round about gravity: its right side is on the left.
    const turned = turner(([x, y, z]) => [-x, y, -z]);
    expect(turned([1, 0, 0])[0]).toBeCloseTo(-1);
    // Upside down, rolled half round: its face is away from the viewer.
    expect(faceUp(turner(([x, y, z]) => [-x, -y, z]))).toBe(false);
  });

  it('points the accelerometer arrow down at rest, and stretches it as the pad is pushed', () => {
    // At rest the sensor reads 1 g up out of the face.
    const [x, y, z] = accelArrow([0, 1, 0]);
    expect([x, y].map((v) => Math.abs(v))).toEqual([0, 0]);
    expect(z).toBeCloseTo(-0.45);
    const pushed = accelArrow([0, 2, 0]);
    expect(Math.hypot(...pushed)).toBeCloseTo(0.9);
    expect(Math.hypot(...accelArrow([0, 9, 0]))).toBeCloseTo(0.45 * 2.5);
  });

  it('sweeps a turning arrow round its axis, further the faster, each way by the sign', () => {
    const { axis, radius } = GYRO_AXES[1];
    const slow = turningArc(axis, radius, 50);
    const fast = turningArc(axis, radius, 200);
    // Every point lies on the circle square to the axis.
    for (const p of fast) {
      expect(Math.hypot(...p)).toBeCloseTo(radius);
      expect(p[0] * axis[0] + p[1] * axis[1] + p[2] * axis[2]).toBeCloseTo(0);
    }
    const angle = (points: number[][]) => {
      const [a, b] = [points[0], points.at(-1)!];
      return Math.acos((a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / radius ** 2);
    };
    expect(angle(fast)).toBeGreaterThan(angle(slow));
    const back = turningArc(axis, radius, -50);
    expect(back.at(-1)).not.toEqual(slow.at(-1));
  });
});
