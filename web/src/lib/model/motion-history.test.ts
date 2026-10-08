import { describe, expect, it } from 'vitest';
import { MotionHistory, TraceColumns } from './motion-history';

/** A trace's columns, oldest first, as [low, high] for one value, NaN where none. */
function columns(trace: TraceColumns, value: number) {
  const first = trace.newest! - trace.count + 1;
  return Array.from({ length: trace.count }, (_, i) => {
    const at = trace.slotOf(first + i) * 6 + value;
    return [trace.low[at], trace.high[at]];
  });
}

describe('the motion history', () => {
  it('gathers the readings into columns of time, lowest and highest, the newest holding the latest', () => {
    const history = new MotionHistory();
    for (let i = 0; i < 10; i++) history.add(i * 1000, [i, 0, 0], [0, 1, -i]);
    // Three columns of 2000 each, the newest holding 9000: 4000 and 5000, 6000 and 7000, 8000 and
    // 9000.
    const trace = new TraceColumns(3, 6000);
    history.update(trace);
    expect(columns(trace, 0)).toEqual([
      [4, 5],
      [6, 7],
      [8, 9]
    ]);
    expect(columns(trace, 5)).toEqual([
      [-5, -4],
      [-7, -6],
      [-9, -8]
    ]);
    // A column no reading fell in is empty: of twelve, from 3500, the one from 4500.
    const fine = new TraceColumns(12, 6000);
    history.update(fine);
    expect(columns(fine, 0).slice(0, 3)).toEqual([
      [NaN, NaN],
      [4, 4],
      [NaN, NaN]
    ]);
    expect(history.latest).toBe(9000);
  });

  it('takes in only the readings that came since, as its columns move on', () => {
    const history = new MotionHistory();
    for (let i = 0; i < 10; i++) history.add(i * 1000, [i, 0, 0], [0, 0, 0]);
    const trace = new TraceColumns(3, 6000);
    history.update(trace);
    // Two more: the oldest column leaves, and a new one takes them in.
    history.add(10_000, [10, 0, 0], [0, 0, 0]);
    history.add(11_000, [11, 0, 0], [0, 0, 0]);
    history.update(trace);
    expect(columns(trace, 0)).toEqual([
      [6, 7],
      [8, 9],
      [10, 11]
    ]);
    expect(trace.taken).toBe(12);
    // Nothing new, nothing changes.
    history.update(trace);
    expect(columns(trace, 0)[2]).toEqual([10, 11]);
    // A reading long after: every column before its own is emptied.
    history.add(100_000, [100, 0, 0], [0, 0, 0]);
    history.update(trace);
    expect(columns(trace, 0)).toEqual([
      [NaN, NaN],
      [NaN, NaN],
      [100, 100]
    ]);
  });

  it('keeps only the latest readings once full', () => {
    const history = new MotionHistory();
    for (let i = 0; i < 10_000; i++) history.add(i, [i, 0, 0], [0, 0, 0]);
    const trace = new TraceColumns(1, 10_000);
    history.update(trace);
    expect(columns(trace, 0)).toEqual([[10_000 - 8192, 9999]]);
  });

  it('forgets everything when cleared, and so do the columns that took from it', () => {
    const history = new MotionHistory();
    history.add(1, [5, 0, 0], [0, 0, 0]);
    const trace = new TraceColumns(1, 10);
    history.update(trace);
    expect(columns(trace, 0)).toEqual([[5, 5]]);
    history.clear();
    expect(history.latest).toBeUndefined();
    history.update(trace);
    expect(trace.newest).toBeUndefined();
    history.add(2, [7, 0, 0], [0, 0, 0]);
    history.update(trace);
    expect(columns(trace, 0)).toEqual([[7, 7]]);
  });
});
