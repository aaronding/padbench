import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HIST_WINDOW,
  PollingSession,
  formatCompactCount,
  formatLoss,
  formatMs,
  histBinRangeMs,
  histogramWindow,
  logPercent,
  quantile,
  snapTier
} from './polling';

describe('polling tier snapping and formatting', () => {
  it('snaps rates to the nearest standard tier in log space', () => {
    expect(snapTier(120)).toBe(125);
    expect(snapTier(250)).toBe(250);
    // 333.3 Hz is closer to 250 Hz than 500 Hz in log space (sqrt(250*500) ≈ 353.6 Hz).
    expect(snapTier(333.3)).toBe(250);
    expect(snapTier(360)).toBe(500);
    expect(snapTier(980)).toBe(1000);
    expect(snapTier(4100)).toBe(4000);
    expect(snapTier(8000)).toBe(8000);
    expect(snapTier(0)).toBeNull();
  });

  it('interpolates quantiles linearly', () => {
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(quantile([1, 2, 3, 4], 0)).toBe(1);
    expect(quantile([1, 2, 3, 4], 1)).toBe(4);
  });

  it('formats durations, packet loss, and compact counts', () => {
    expect(formatMs(0.125)).toBe('0.13');
    expect(formatMs(4)).toBe('4.00');
    expect(formatMs(12.34)).toBe('12.3');
    expect(formatLoss(0)).toBe('0%');
    expect(formatLoss(0.0004)).toBe('<0.1%');
    expect(formatLoss(0.024)).toBe('2.4%');
    expect(formatLoss(0.15)).toBe('15%');
    expect(formatCompactCount(999)).toBe('999');
    expect(formatCompactCount(1000)).toBe('999+');
  });
});

describe('PollingSession', () => {
  it('measures a steady 250 Hz stream with zero loss and zero jitter', () => {
    const s = new PollingSession();
    for (let i = 0; i <= 100; i++) s.push(i * 4);
    const st = s.stats();
    expect(st.n).toBe(100);
    expect(st.activeMs).toBe(400);
    expect(st.hz).toBeCloseTo(250, 2);
    expect(st.tier).toBe(250);
    expect(st.step).toBe(4);
    expect(st.sd).toBeCloseTo(0, 5);
    expect(st.missing).toBe(0);
    expect(st.loss).toBe(0);
    expect(s.perSec(400)).toBe(101);
  });

  it('accurately measures an 8,000 Hz stream quantized to 0.10 ms browser timestamps', () => {
    const s = new PollingSession();
    // Chrome rounds event.timeStamp to 100 µs (0.10 ms), so 0.125 ms intervals quantize to
    // 75% 0.10 ms and 25% 0.20 ms (median = 0.10 ms, mean = 0.125 ms).
    for (let i = 0; i <= 400; i++) {
      const quantized = Math.round(i * 0.125 * 10) / 10;
      s.push(quantized);
    }
    const st = s.stats();
    expect(st.tier).toBe(8000);
    expect(st.hz).toBeCloseTo(8000, 0);
    expect(st.loss).toBe(0);
    const matrix = s.slots(st.step!, 256);
    expect(matrix.filter((c) => c.kind === 'missed')).toHaveLength(0);
  });

  it('keeps a bursty 4,000 Hz stream locked to 4,000 Hz with monotonic totalMissing', () => {
    const s = new PollingSession();
    // Simulate a 4,000 Hz USB High-Speed pad whose reports arrive in slight bursts
    // (60% 0.20 ms, 30% 0.10 ms, 10% 1.00 ms -> mean = 0.25 ms = 4,000 Hz).
    let t = 0;
    s.push(t);
    for (let i = 0; i < 200; i++) {
      const mod = i % 10;
      const dt = mod < 3 ? 0.1 : mod < 9 ? 0.2 : 1.0;
      t += dt;
      s.push(t);
    }
    const st = s.stats();
    expect(st.tier).toBe(4000);
    expect(st.hz).toBeCloseTo(4000, 0);
    expect(st.totalMissing).toBeLessThan(10);
  });

  it('excludes pauses above PAUSE_MS from intervals and active time', () => {
    const s = new PollingSession();
    s.push(0);
    s.push(4);
    s.push(8);
    s.push(500); // 492 ms pause
    s.push(504);
    const st = s.stats();
    expect(st.n).toBe(3);
    expect(st.pauses).toBe(1);
    expect(st.activeMs).toBe(12);
    expect(st.med).toBe(4);
  });

  it('locks onto the first WebHID reportId so secondary reports do not corrupt intervals', () => {
    const s = new PollingSession();
    s.push(0, 0x01);
    s.push(0.2, 0x21); // ignored secondary report
    s.push(4, 0x01);
    s.push(8, 0x01);
    const st = s.stats();
    expect(st.n).toBe(2);
    expect(st.med).toBe(4);
  });

  it('detects missed reports in slots() and preserves live report hex payloads', () => {
    const s = new PollingSession();
    // 0, 4, 12 (missed 8), 16, 24+24 (coalesced 20+24 -> 0ms burst after 8ms)
    s.push(0, undefined, '80', false);
    s.push(4, undefined, 'A4', true);
    s.push(12, undefined, 'FF', true); // genuine missed slot at 8
    s.push(16, undefined, '80', false);
    s.push(24, undefined, '40', true);
    s.push(24, undefined, '42', true); // burst coalesced with previous gap -> no missed slot here
    const slots = s.slots(4, 8);
    expect(slots.map((c) => c.kind)).toEqual([
      'stalled',
      'arrived',
      'arrived',
      'missed',
      'arrived',
      'arrived',
      'arrived',
      'arrived'
    ]);
    expect(slots.map((c) => c.hex)).toEqual(['··', '80', 'A4', '--', 'FF', '80', '40', '42']);
    expect(slots.map((c) => c.active)).toEqual([
      false,
      false,
      true,
      false,
      true,
      false,
      true,
      true
    ]);
    expect(slots.map((c) => c.dtMs)).toEqual([null, null, 4, null, 8, 4, 8, 0]);
  });

  it('bins intervals logarithmically and computes a dynamic histogram window', () => {
    const s = new PollingSession();
    for (let i = 0; i <= 50; i++) s.push(i * 4);
    const hist = s.histogram();
    expect(hist.reduce((a, b) => a + b, 0)).toBe(50);
    expect(histogramWindow(null)).toEqual(DEFAULT_HIST_WINDOW);
    const [lo, hi] = histogramWindow(s.stats());
    expect(lo).toBeLessThan(4);
    expect(hi).toBeGreaterThan(4);
    const pct = logPercent(4, lo, hi);
    expect(pct).toBeGreaterThan(0);
    expect(pct).toBeLessThan(100);
    const [bLo, bHi] = histBinRangeMs(0);
    expect(bLo).toBeCloseTo(0.1, 4);
    expect(bHi).toBeGreaterThan(bLo);
  });
});
