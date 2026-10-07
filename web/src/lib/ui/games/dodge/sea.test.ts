import { describe, expect, it } from 'vitest';
import { FIELD } from '$lib/model/field';
import { backdrop, cloud } from './sea';

/** Every number in a shape's path data. */
const numbers = (d: string) => (d.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number);

describe("the shoot 'em up test's backdrop", () => {
  it('draws every shape from finite numbers, within reach of the field', () => {
    const shapes = backdrop();
    expect(shapes.length).toBeGreaterThan(40);
    for (const { d } of shapes) {
      expect(d).not.toBe('');
      for (const n of numbers(d)) {
        expect(Number.isFinite(n)).toBe(true);
        expect(Math.abs(n)).toBeLessThan(FIELD.width + 60);
      }
    }
  });

  it('makes the same backdrop every time, as its seeds set it', () => {
    expect(backdrop()).toEqual(backdrop());
    expect(cloud(10, 20, 30, 7)).toEqual(cloud(10, 20, 30, 7));
  });

  it('casts a cloud shadow the same size as the cloud, further south-east', () => {
    const { body, shadow } = cloud(40, 30, 20, 3);
    const [bx, by] = numbers(body);
    const [sx, sy] = numbers(shadow);
    expect(sx).toBeGreaterThan(bx);
    expect(sy).toBeGreaterThan(by);
    expect(numbers(shadow).length).toBe(numbers(body).length);
  });
});
