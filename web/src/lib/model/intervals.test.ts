import { describe, expect, it } from 'vitest';
import { BINS, INTERVALS_KEPT, INTERVALS_NEEDED, ReportIntervals } from './intervals';

/** Reports every `us`, `n` of them, from `from`. */
function steady(intervals: ReportIntervals, us: number, n: number, from = 0): number {
  let t = from;
  for (let i = 0; i < n; i++) intervals.add((t += us));
  return t;
}

describe('the intervals between reports', () => {
  it('say nothing until there are enough of them', () => {
    const intervals = new ReportIntervals();
    steady(intervals, 4000, INTERVALS_NEEDED);
    // One report fewer than intervals needs: the first has nothing before it.
    expect(intervals.summary()).toBeUndefined();
    intervals.add(1e9);
    expect(intervals.summary()).toBeDefined();
  });

  it('give a steady pad its interval, no jitter, and one bar', () => {
    const intervals = new ReportIntervals();
    steady(intervals, 4000, 500);
    const summary = intervals.summary()!;
    expect(summary.median).toBe(4000);
    expect(summary.mean).toBe(4000);
    expect(summary.jitter).toBe(0);
    expect(summary.longest).toBe(4000);
    expect(summary.bins).toHaveLength(BINS);
    expect(summary.bins.filter((count) => count > 0)).toEqual([499]);
    expect(summary.beyond).toBe(0);
  });

  it('measure jitter as p99 − median, and the longest gap', () => {
    const intervals = new ReportIntervals();
    let t = steady(intervals, 1000, 990);
    // Two in a hundred reports late, and one long stall.
    for (let i = 0; i < 19; i++) intervals.add((t += 3000));
    intervals.add(t + 50_000);
    const summary = intervals.summary()!;
    expect(summary.median).toBe(1000);
    expect(summary.p99).toBe(3000);
    expect(summary.jitter).toBe(2000);
    expect(summary.longest).toBe(50_000);
    expect(summary.beyond).toBe(1);
  });

  it('take no interval across a gap in the input', () => {
    const intervals = new ReportIntervals();
    const t = steady(intervals, 4000, 100);
    intervals.break();
    steady(intervals, 4000, 100, t + 5_000_000);
    expect(intervals.summary()!.longest).toBe(4000);
  });

  it('keep only the latest intervals', () => {
    const intervals = new ReportIntervals();
    const t = steady(intervals, 8000, INTERVALS_KEPT);
    steady(intervals, 1000, INTERVALS_KEPT + 1, t);
    const summary = intervals.summary()!;
    expect(summary.count).toBe(INTERVALS_KEPT);
    expect(summary.longest).toBe(1000);
  });
});
