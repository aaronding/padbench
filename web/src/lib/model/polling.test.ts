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

  it('keeps a bursty 4,000 Hz stream locked to 4,000 Hz with zero false misses across 500 reports', () => {
    const s = new PollingSession();
    // Simulate a 4,000 Hz USB High-Speed pad whose reports arrive in slight bursts
    // (60% 0.20 ms, 30% 0.10 ms, 10% 1.00 ms -> mean = 0.25 ms = 4,000 Hz).
    // Test across 500 reports (well beyond the 256-cell matrix tail) so slots() must warm up
    // burst credit over the full retained history rather than starting mid-cycle.
    let t = 0;
    s.push(t);
    for (let i = 0; i < 500; i++) {
      const mod = i % 10;
      const dt = mod < 3 ? 0.1 : mod < 9 ? 0.2 : 1.0;
      t += dt;
      s.push(t);
    }
    const st = s.stats();
    expect(st.tier).toBe(4000);
    expect(st.hz).toBeCloseTo(4000, 0);
    expect(st.loss).toBe(0);
    expect(st.totalMissing).toBe(0);
    const matrix = s.slots(st.step!, 256);
    expect(matrix.filter((c) => c.kind === 'missed')).toHaveLength(0);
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
    expect(st.maxPause).toBe(492);
    expect(st.activeMs).toBe(12);
    expect(st.med).toBe(4);
  });

  it('follows the dominant WebHID reportId even when a secondary reply arrives first', () => {
    const s = new PollingSession();
    // Simulate a Switch Pro 0x21 command reply arriving before the 250 Hz 0x30 input stream.
    s.push(0, 0x21);
    s.push(4, 0x30);
    s.push(8, 0x30);
    s.push(12, 0x30);
    s.push(14, 0x21); // occasional secondary reply ignored
    s.push(16, 0x30);
    const st = s.stats();
    expect(st.n).toBe(3);
    expect(st.med).toBe(4);
    expect(st.tier).toBe(250);
  });

  it('handles ring-buffer wraparound beyond cap in O(1) without losing accuracy', () => {
    const s = new PollingSession({ cap: 128 });
    for (let i = 0; i <= 500; i++) s.push(i * 1);
    const st = s.stats();
    expect(st.n).toBe(128);
    expect(st.hz).toBeCloseTo(1000, 1);
    expect(st.tier).toBe(1000);
    expect(st.loss).toBe(0);
  });

  it('switches promptly when a controller changes report IDs after 1,000 reports', () => {
    const s = new PollingSession();
    // 1,000 reports on ID 0x01 at 250 Hz (0..4000 ms)
    for (let i = 0; i < 1000; i++) s.push(i * 4, 0x01);
    // Stream switches to ID 0x30 at 500 Hz (2 ms intervals) — must adopt within ~20 reports, not 1000!
    for (let i = 0; i < 25; i++) s.push(4004 + i * 2, 0x30);
    const st = s.stats();
    expect(st.tier).toBe(500);
    expect(st.med).toBe(2);
    expect(st.n).toBeGreaterThanOrEqual(5);
  });

  it('does not snap sparse change-only streams (20–60 ms gaps) to 125 Hz or flag packet loss', () => {
    const s = new PollingSession();
    let t = 0;
    s.push(t);
    for (let i = 0; i < 40; i++) {
      t += 20;
      s.push(t);
    }
    const st = s.stats();
    expect(st.periodic).toBe(false);
    expect(st.tier).toBeNull();
    expect(st.step).toBeNull();
    expect(st.hz).toBeCloseTo(50, 1);
    expect(st.loss).toBe(0);
    expect(st.totalMissing).toBe(0);
  });

  it('does not falsely report packet loss for steady non-tier rates (100, 65, 62.5, 3000, 6000 Hz)', () => {
    for (const rate of [100, 65, 62.5, 3000, 6000]) {
      const s = new PollingSession();
      const dt = 1000 / rate;
      for (let i = 0; i <= 80; i++) s.push(i * dt);
      const st = s.stats();
      expect(st.hz).toBeCloseTo(rate, 1);
      expect(st.periodic).toBe(false);
      expect(st.tier).toBeNull();
      expect(st.step).toBeNull();
      expect(st.loss).toBe(0);
      expect(st.totalMissing).toBe(0);
    }
  });

  it('reports 0% packet loss for steady rates within tier tolerance (120 Hz, 240 Hz)', () => {
    for (const [rate, expectedTier] of [
      [120, 125],
      [240, 250]
    ] as const) {
      const s = new PollingSession();
      const dt = 1000 / rate;
      for (let i = 0; i <= 120; i++) s.push(i * dt);
      const st = s.stats();
      expect(st.hz).toBeCloseTo(rate, 1);
      expect(st.tier).toBe(expectedTier);
      expect(st.missing).toBe(0);
      expect(st.loss).toBe(0);
      expect(st.totalMissing).toBe(0);
    }
  });

  it('accurately measures genuine packet loss on a 125 Hz stream with dropped slots', () => {
    const s = new PollingSession();
    let t = 0;
    s.push(t);
    // 80 arrived at 8 ms + 20 double-intervals at 16 ms = 20 missed out of 120 expected slots (16.7%).
    for (let i = 0; i < 100; i++) {
      t += i % 5 === 4 ? 16 : 8;
      s.push(t);
    }
    const st = s.stats();
    expect(st.tier).toBe(125);
    expect(st.periodic).toBe(true);
    expect(st.missing).toBe(20);
    expect(st.loss).toBeCloseTo(20 / 120, 3);
  });

  it('computes jitter as p99 minus median to match PadBench documentation', () => {
    const s = new PollingSession();
    let t = 0;
    s.push(t);
    for (let i = 0; i < 98; i++) {
      t += 4;
      s.push(t);
    }
    t += 10;
    s.push(t);
    t += 10; // top 2% slow outliers -> p99 = 10 ms, median = 4 ms, jitter = 6 ms
    s.push(t);
    const st = s.stats();
    expect(st.med).toBe(4);
    expect(st.p99).toBeCloseTo(10, 5);
    expect(st.jitter).toBeCloseTo(6, 5);
    expect(st.jitter).toBeGreaterThan(st.sd);
  });

  it('preserves the previous report payload when switching to a newly dominant reportId', () => {
    const s = new PollingSession();
    s.push(0, 0x21, '11', false);
    s.push(4, 0x30, 'AA', true); // first 0x30 report (not yet dominant)
    s.push(8, 0x30, 'BB', false); // overtakes 0x21; must seed prevT=4 with 'AA'/true, not 'BB'/false
    const slots = s.slots(4, 4);
    expect(slots.slice(-2).map((c) => ({ hex: c.hex, active: c.active }))).toEqual([
      { hex: 'AA', active: true },
      { hex: 'BB', active: false }
    ]);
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

  it('treats an explicit break() as stalled rather than missed packets in slots()', () => {
    const s = new PollingSession();
    s.push(0, undefined, '80', false);
    s.push(4, undefined, '80', false);
    s.break();
    // 16 ms gap across an explicit break — well below pauseMs, must not turn into 3 missed cells.
    s.push(20, undefined, 'A0', true);
    s.push(24, undefined, '80', false);
    const slots = s.slots(4, 8);
    expect(slots.filter((c) => c.kind === 'missed')).toHaveLength(0);
    expect(slots.map((c) => c.kind)).toEqual([
      'stalled',
      'stalled',
      'stalled',
      'stalled',
      'stalled',
      'stalled',
      'arrived',
      'arrived'
    ]);
    expect(slots.slice(-2).map((c) => c.dtMs)).toEqual([null, 4]);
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
