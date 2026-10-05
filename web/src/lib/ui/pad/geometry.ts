// What the tests of the pads drawn as themselves measure their tables with: curves read back as
// shapes.ts draws them, and where points and curves lie. Only the tests import it.

import { expect } from 'vitest';
import { SONY_PADS } from './sony-pads';
import { smooth, whole } from './shapes';

export type Point = readonly [number, number];

/** Points along a curve through these points, as shapes.ts draws it, closed or open, read back
 * from its path: each of its cubic Béziers in fifty steps. */
export function along(points: readonly Point[], closed = true): Point[] {
  const numbers = smooth(points, closed)
    .match(/-?[\d.]+/g)!
    .map(Number);
  let [x0, y0] = numbers;
  const out: Point[] = [];
  for (let i = 2; i + 6 <= numbers.length; i += 6) {
    const [x1, y1, x2, y2, x3, y3] = numbers.slice(i, i + 6);
    for (let step = 0; step < 50; step++) {
      const [t, u] = [step / 50, 1 - step / 50];
      const [a, b, c, d] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
      out.push([a * x0 + b * x1 + c * x2 + d * x3, a * y0 + b * y1 + c * y2 + d * y3]);
    }
    [x0, y0] = [x3, y3];
  }
  if (!closed) out.push([x0, y0]);
  return out;
}

/** Whether a point lies inside a closed curve or a polygon, by the even-odd rule. */
export function inside([x, y]: Point, curve: readonly Point[]): boolean {
  let within = false;
  for (let i = 0, j = curve.length - 1; i < curve.length; j = i++) {
    const [[xi, yi], [xj, yj]] = [curve[i], curve[j]];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) within = !within;
  }
  return within;
}

/** Where a closed curve crosses `x`, top to bottom. */
export function crossings(curve: readonly Point[], x: number): number[] {
  const ys = curve.flatMap(([ax, ay], i) => {
    const [bx, by] = curve[(i + 1) % curve.length];
    return (ax - x) * (bx - x) <= 0 && ax !== bx ? [ay + ((x - ax) * (by - ay)) / (bx - ax)] : [];
  });
  expect(ys.length).toBeGreaterThan(0);
  return ys.sort((a, b) => a - b);
}

/** The top of a closed curve at `x`, and its bottom. */
export const topAt = (curve: readonly Point[], x: number) => crossings(curve, x)[0];
export const bottomAt = (curve: readonly Point[], x: number) => crossings(curve, x).at(-1)!;

/** A curve's width and height. */
export function extent(curve: readonly Point[]): [width: number, height: number] {
  const [xs, ys] = [curve.map(([x]) => x), curve.map(([, y]) => y)];
  return [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
}

/** The drawings' units in a millimetre: the DualSense's drawing is measured from the pad, 160 mm
 * wide, and every pad drawn as itself is drawn at its scale. */
export const PER_MM = extent(along(whole(SONY_PADS.dualsense.outline)))[0] / 160;
