import { describe, expect, it } from 'vitest';
import { MotionHistory } from './motion-history';

describe('the motion history', () => {
  it('gives the readings from a time on, oldest first', () => {
    const history = new MotionHistory();
    for (let i = 0; i < 10; i++) history.add(i * 1000, [i, 0, 0], [0, 1, 0]);
    const seen: number[][] = [];
    history.forEach(5000, (t, values) => seen.push([t, values[0], values[4]]));
    expect(seen).toEqual([
      [5000, 5, 1],
      [6000, 6, 1],
      [7000, 7, 1],
      [8000, 8, 1],
      [9000, 9, 1]
    ]);
    expect(history.latest).toBe(9000);
  });

  it('keeps only the latest readings once full', () => {
    const history = new MotionHistory();
    for (let i = 0; i < 10_000; i++) history.add(i, [i, 0, 0], [0, 0, 0]);
    let count = 0;
    let first = -1;
    history.forEach(0, (t) => {
      if (first < 0) first = t;
      count++;
    });
    expect(count).toBe(8192);
    expect(first).toBe(10_000 - 8192);
  });

  it('forgets everything when cleared', () => {
    const history = new MotionHistory();
    history.add(1, [0, 0, 0], [0, 0, 0]);
    history.clear();
    expect(history.latest).toBeUndefined();
  });
});
