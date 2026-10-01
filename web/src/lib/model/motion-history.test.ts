import { describe, expect, it } from 'vitest';
import { MotionHistory } from './motion-history';

/** The history's columns, as arrays of [low, high] for one value, NaN where none. */
function column(history: MotionHistory, from: number, span: number, count: number, value: number) {
  const low = new Float64Array(count * 6);
  const high = new Float64Array(count * 6);
  history.columns(from, span, count, low, high);
  return Array.from({ length: count }, (_, c) => [low[c * 6 + value], high[c * 6 + value]]);
}

describe('the motion history', () => {
  it('gathers the readings from a time on into columns, lowest and highest', () => {
    const history = new MotionHistory();
    for (let i = 0; i < 10; i++) history.add(i * 1000, [i, 0, 0], [0, 1, -i]);
    // From 4000 over 6000 in three columns: 4000 and 5000, 6000 and 7000, 8000 and 9000.
    expect(column(history, 4000, 6000, 3, 0)).toEqual([
      [4, 5],
      [6, 7],
      [8, 9]
    ]);
    expect(column(history, 4000, 6000, 3, 5)).toEqual([
      [-5, -4],
      [-7, -6],
      [-9, -8]
    ]);
    // A column no reading fell in is empty.
    expect(column(history, 4000, 6000, 12, 0)[1]).toEqual([NaN, NaN]);
    expect(history.latest).toBe(9000);
  });

  it('keeps only the latest readings once full', () => {
    const history = new MotionHistory();
    for (let i = 0; i < 10_000; i++) history.add(i, [i, 0, 0], [0, 0, 0]);
    const [[low, high]] = column(history, 0, 10_000, 1, 0);
    expect(low).toBe(10_000 - 8192);
    expect(high).toBe(9999);
  });

  it('forgets everything when cleared', () => {
    const history = new MotionHistory();
    history.add(1, [0, 0, 0], [0, 0, 0]);
    history.clear();
    expect(history.latest).toBeUndefined();
    expect(column(history, 0, 10, 1, 0)).toEqual([[NaN, NaN]]);
  });
});
