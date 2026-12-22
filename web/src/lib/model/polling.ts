// Polling-rate round measurement for /polling-rate-test: tracks report timestamps across a
// 10-second active round, snaps the median interval to the nearest standard USB/wireless tier
// (125–8000 Hz), computes jitter (standard deviation) and expected-report packet loss, builds the
// 400-cell chronological arrival matrix, and bins intervals on a dynamic log-scale histogram.

/** Standard controller polling tiers in Hz, from 125 Hz (8 ms) to 8,000 Hz (0.125 ms). */
export const POLLING_TIERS = [125, 250, 500, 1000, 2000, 4000, 8000] as const;
export type PollingTier = (typeof POLLING_TIERS)[number];

/** Active measurement time needed to lock a round, in milliseconds. */
export const ROUND_DURATION_MS = 10_000;

/** An interval longer than this (ms) is treated as a pause or stall, excluded from stats and
 * active round time. */
export const PAUSE_MS = 100;

/** An interval longer than `step * LATE_FACTOR` counts as late (likely missed a report). */
export const LATE_FACTOR = 1.5;

/** Cells in the expected-reports arrival matrix (16 × 16 = 256 packets). */
export const MATRIX_SLOTS = 256;

/** Log-spaced histogram configuration (0.1 ms to 100 ms across 60 bins). */
export const HIST_BINS = 60;
export const HIST_MIN_MS = 0.1;
export const HIST_MAX_MS = 100;

/** Reference ticks on the log-scale interval axis, from 0.125 ms (8000 Hz) to 64 ms (15.6 Hz). */
export const HIST_TICKS = [
  { ms: 0.125, label: '.125', hz: '8000' },
  { ms: 0.25, label: '0.25', hz: '4000' },
  { ms: 0.5, label: '0.5', hz: '2000' },
  { ms: 1, label: '1', hz: '1000' },
  { ms: 2, label: '2', hz: '500' },
  { ms: 4, label: '4', hz: '250' },
  { ms: 8, label: '8', hz: '125' },
  { ms: 16, label: '16', hz: '62.5' },
  { ms: 32, label: '32', hz: '31.25' },
  { ms: 64, label: '64', hz: '15.6' }
] as const;

/** Default visible log-scale window when no measurement is active (~0.088 ms to ~11.3 ms). */
export const DEFAULT_HIST_WINDOW: readonly [lo: number, hi: number] = [2 ** -3.5, 2 ** 3.5];

/** Maximum intervals and timestamps kept in one session. */
const MAX_INTERVALS = 20_000;
const MAX_STAMPS = 10_000;

/** State of one expected-report cell in the arrival matrix. */
export type SlotKind = 'arrived' | 'missed' | 'stalled';

/** One rendered cell in the 16×16 live packet matrix: its arrival status, the 2-char hex byte
 * carried by that report (e.g. `80`, `FF`), whether it carried active user input, and the exact
 * interval in ms since the previous report (for hover inspection). */
export interface MatrixSlot {
  kind: SlotKind;
  hex: string;
  active: boolean;
  dtMs: number | null;
}

/** Formats an integer 0..255 as a two-character uppercase hex byte (`00`..`FF`). */
export function formatByteHex(byte: number): string {
  const clamped = Math.max(0, Math.min(255, Math.round(byte) & 0xff));
  return clamped.toString(16).toUpperCase().padStart(2, '0');
}

/** Summary of a polling measurement session. */
export interface PollingStats {
  /** Number of valid (non-pause) intervals recorded. */
  n: number;
  /** Total reports seen (including pauses). */
  reports: number;
  /** Intervals exceeding PAUSE_MS. */
  pauses: number;
  /** Sum of valid intervals in milliseconds (drives the 10 s round bar). */
  activeMs: number;
  /** Measured rate (1000 / median interval), or null until 2+ intervals arrive. */
  hz: number | null;
  /** Nearest standard tier in log space, or null. */
  tier: PollingTier | null;
  /** Standard interval for `tier` in ms (1000 / tier), or null. */
  step: number | null;
  /** Median interval in ms. */
  med: number;
  /** 1st percentile interval in ms (robust min). */
  p01: number;
  /** 99th percentile interval in ms. */
  p99: number;
  /** Shortest interval in ms. */
  min: number;
  /** Longest valid interval in ms. */
  max: number;
  /** Standard deviation of valid intervals in ms (jitter). */
  sd: number;
  /** Count of intervals exceeding `step * LATE_FACTOR`. */
  lateN: number;
  /** Estimated missing reports across the rolling window. */
  missing: number;
  /** Cumulative estimated missing reports since the session started (matches `reports`). */
  totalMissing: number;
  /** Estimated packet loss fraction (0..1). */
  loss: number;
}

/** Snaps a measured rate in Hz to the nearest standard tier by log distance. */
export function snapTier(hz: number): PollingTier | null {
  if (!Number.isFinite(hz) || hz <= 0) return null;
  let best: PollingTier = POLLING_TIERS[0];
  let bestDist = Math.abs(Math.log(hz / best));
  for (let i = 1; i < POLLING_TIERS.length; i++) {
    const tier = POLLING_TIERS[i];
    const dist = Math.abs(Math.log(hz / tier));
    if (dist < bestDist) {
      best = tier;
      bestDist = dist;
    }
  }
  return best;
}

/** Linearly interpolated quantile `q` (0..1) of an ascending sorted array. */
export function quantile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/** Formats milliseconds with 2 decimals below 10 ms, 1 decimal at or above 10 ms. */
export function formatMs(ms: number): string {
  return ms >= 10 ? ms.toFixed(1) : ms.toFixed(2);
}

/** Formats a 0..1 packet-loss fraction as `0%`, `<0.1%`, `1.2%`, or `12%`. */
export function formatLoss(loss: number): string {
  if (loss <= 0) return '0%';
  if (loss < 0.001) return '<0.1%';
  return `${(loss * 100).toFixed(loss < 0.1 ? 1 : 0)}%`;
}

/** Formats a count, capping display at `999+` for compact badges. */
export function formatCompactCount(count: number): string {
  return count > 999 ? '999+' : String(count);
}

/** Computes the dynamic log2-aligned visible `[lo, hi]` ms window for the histogram. */
export function histogramWindow(stats: PollingStats | null): readonly [lo: number, hi: number] {
  if (!stats || stats.step === null) return DEFAULT_HIST_WINDOW;
  const minVal = Math.max(HIST_MIN_MS, Math.min(stats.step / 2, Math.max(stats.p01, HIST_MIN_MS)));
  const maxVal = Math.max(stats.step * 4, stats.p99, stats.step);
  const lo = Math.max(HIST_MIN_MS, 2 ** (Math.floor(Math.log2(minVal)) - 0.5));
  const hi = Math.min(90, 2 ** (Math.ceil(Math.log2(maxVal)) + 0.5));
  return hi > lo ? [lo, hi] : DEFAULT_HIST_WINDOW;
}

/** Maps a duration in ms to a percentage along `[lo, hi]` on a logarithmic axis. */
export function logPercent(ms: number, lo: number, hi: number): number {
  if (ms <= 0) return 0;
  return (Math.log(ms / lo) / Math.log(hi / lo)) * 100;
}

/** Center duration in ms of bin `index` in a `bins`-wide log histogram over `[minMs, maxMs]`. */
export function histBinCenterMs(
  index: number,
  bins = HIST_BINS,
  minMs = HIST_MIN_MS,
  maxMs = HIST_MAX_MS
): number {
  return minMs * (maxMs / minMs) ** ((index + 0.5) / bins);
}

/** Lower and upper duration bounds in ms of bin `index` in the log histogram. */
export function histBinRangeMs(
  index: number,
  bins = HIST_BINS,
  minMs = HIST_MIN_MS,
  maxMs = HIST_MAX_MS
): readonly [lo: number, hi: number] {
  const ratio = maxMs / minMs;
  return [minMs * ratio ** (index / bins), minMs * ratio ** ((index + 1) / bins)];
}

/** Accumulates report timestamps for one polling-rate test round. */
export class PollingSession {
  readonly #cap: number;
  readonly #pauseMs: number;
  readonly #lateFactor: number;

  #intervals: number[] = [];
  #stamps: number[] = [];
  #payloads: { hex: string; active: boolean; dtMs: number | null }[] = [];
  #last: number | null = null;
  #reportId: number | null = null;
  #reports = 0;
  #pauses = 0;
  #activeMs = 0;
  #totalMissing = 0;
  #missCredit = 0;
  #settledStep: number | null = null;

  constructor({
    cap = MAX_INTERVALS,
    pauseMs = PAUSE_MS,
    lateFactor = LATE_FACTOR
  }: { cap?: number; pauseMs?: number; lateFactor?: number } = {}) {
    this.#cap = cap;
    this.#pauseMs = pauseMs;
    this.#lateFactor = lateFactor;
  }

  /** Records one report arriving at `tMs` (milliseconds). When `reportId` is given (WebHID),
   * locks onto the first report ID seen so secondary status reports do not pollute intervals.
   * Optional `hex` (2-char byte) and `active` flag are stored for the 16×16 live packet stream. */
  push(tMs: number, reportId?: number, hex = '01', active = false): boolean {
    if (!Number.isFinite(tMs)) return false;
    if (reportId !== undefined) {
      if (this.#reportId === null) this.#reportId = reportId;
      else if (reportId !== this.#reportId) return false;
    }
    this.#reports++;
    let dtMs: number | null = null;
    if (this.#last !== null) {
      const dt = tMs - this.#last;
      if (dt > this.#pauseMs) {
        this.#pauses++;
      } else if (dt >= 0) {
        dtMs = dt;
        this.#activeMs += dt;
        this.#intervals.push(dt);
        if (this.#intervals.length > this.#cap) {
          this.#intervals.splice(0, this.#intervals.length - this.#cap);
        }
        // Incrementally count dropped slots once the tier step has settled, so cumulative
        // `totalMissing` never explodes retroactively if a tier changes or fluctuates.
        if (this.#settledStep !== null) {
          const ratio = dt / this.#settledStep;
          if (ratio < 1) {
            this.#missCredit = Math.min(4, this.#missCredit + (1 - ratio));
          } else {
            const adjusted = ratio - this.#missCredit;
            const steps = Math.max(1, Math.round(adjusted));
            this.#missCredit = Math.max(0, Math.min(4, steps - adjusted));
            if (steps > 1) this.#totalMissing += steps - 1;
          }
        }
      }
    }
    this.#stamps.push(tMs);
    this.#payloads.push({ hex, active, dtMs });
    if (this.#stamps.length > MAX_STAMPS) {
      const trim = this.#stamps.length - MAX_STAMPS;
      this.#stamps.splice(0, trim);
      this.#payloads.splice(0, trim);
    }
    this.#last = tMs;
    return true;
  }

  /** Breaks the current chain without clearing accumulated samples (e.g. after a visibility gap). */
  break(): void {
    this.#last = null;
  }

  /** Clears every sample and starts a fresh round. */
  reset(): void {
    this.#intervals = [];
    this.#stamps = [];
    this.#payloads = [];
    this.#last = null;
    this.#reportId = null;
    this.#reports = 0;
    this.#pauses = 0;
    this.#activeMs = 0;
    this.#totalMissing = 0;
    this.#missCredit = 0;
    this.#settledStep = null;
  }

  /** Computes current summary statistics for the round. */
  stats(): PollingStats {
    const n = this.#intervals.length;
    if (n < 2) {
      return {
        n,
        reports: this.#reports,
        pauses: this.#pauses,
        activeMs: this.#activeMs,
        hz: null,
        tier: null,
        step: null,
        med: 0,
        p01: 0,
        p99: 0,
        min: 0,
        max: 0,
        sd: 0,
        lateN: 0,
        missing: 0,
        totalMissing: 0,
        loss: 0
      };
    }
    const sorted = [...this.#intervals].sort((a, b) => a - b);
    const med = quantile(sorted, 0.5);
    let sum = 0;
    for (const v of sorted) sum += v;
    const mean = sum / n;
    if (mean <= 0) {
      return {
        n,
        reports: this.#reports,
        pauses: this.#pauses,
        activeMs: this.#activeMs,
        hz: null,
        tier: null,
        step: null,
        med,
        p01: quantile(sorted, 0.01),
        p99: quantile(sorted, 0.99),
        min: sorted[0],
        max: sorted[n - 1],
        sd: 0,
        lateN: 0,
        missing: 0,
        totalMissing: 0,
        loss: 0
      };
    }
    // Measured rate uses the average interval (total intervals / active time) so Chrome's 0.10 ms
    // (100 µs) event.timeStamp quantization cancels out instead of rounding an 8,000 Hz (0.125 ms)
    // pad to 0.10 ms = 10,000 Hz. For tier snapping below 1 ms, mean also preserves USB High-Speed
    // burst cycles without jumping 4,000 Hz up to 8,000 Hz; at >= 1 ms, median resists packet loss.
    const hz = 1000 / mean;
    const tierBasis = med < 1 ? mean : med;
    const tier = snapTier(1000 / tierBasis)!;
    const step = 1000 / tier;
    if (n >= 20) this.#settledStep = step;
    let lateN = 0;
    let sq = 0;
    for (const v of this.#intervals) {
      if (v > step * this.#lateFactor) lateN++;
      sq += (v - mean) ** 2;
    }
    const sd = Math.sqrt(sq / n);
    const missing = Math.max(0, Math.round(sum / step) - n);
    const totalMissing = this.#totalMissing;
    const loss = n + missing > 0 ? missing / (n + missing) : 0;
    return {
      n,
      reports: this.#reports,
      pauses: this.#pauses,
      activeMs: this.#activeMs,
      hz,
      tier,
      step,
      med,
      p01: quantile(sorted, 0.01),
      p99: quantile(sorted, 0.99),
      min: sorted[0],
      max: sorted[n - 1],
      sd,
      lateN,
      missing,
      totalMissing,
      loss
    };
  }

  /** Reports received in the 1-second window ending at `nowMs` (or the latest stamp). */
  perSec(nowMs?: number): number {
    const len = this.#stamps.length;
    if (len === 0) return 0;
    const ref = nowMs ?? this.#stamps[len - 1];
    let count = 0;
    for (let i = len - 1; i >= 0 && this.#stamps[i] > ref - 1000; i--) count++;
    return count;
  }

  /** Returns the latest `count` expected-report slots in chronological order, each carrying the
   * report's live hex byte and active-input flag, using continuous fractional burst credit so
   * both coalesced bursts (8 ms + 0 ms) and 0.10 ms browser quantization at 4k/8k Hz
   * (0.10, 0.10, 0.10, 0.20 ms for 0.125 ms step) do not show as false misses. */
  slots(step: number, count = MATRIX_SLOTS): MatrixSlot[] {
    const out: MatrixSlot[] = [];
    const arrived = (idx: number): MatrixSlot => ({
      kind: 'arrived',
      hex: this.#payloads[idx]?.hex ?? '01',
      active: this.#payloads[idx]?.active ?? false,
      dtMs: this.#payloads[idx]?.dtMs ?? null
    });
    const missed: MatrixSlot = { kind: 'missed', hex: '--', active: false, dtMs: null };
    const stalled: MatrixSlot = { kind: 'stalled', hex: '··', active: false, dtMs: null };
    if (this.#stamps.length > 0 && step > 0) {
      out.push(arrived(this.#stamps.length - 1));
      let credit = 0;
      for (let i = this.#stamps.length - 1; i > 0 && out.length < count; i--) {
        const dt = this.#stamps[i] - this.#stamps[i - 1];
        if (dt > this.#pauseMs) break;
        const ratio = dt / step;
        if (ratio < 1) {
          credit = Math.min(4, credit + (1 - ratio));
        } else {
          const adjusted = ratio - credit;
          const steps = Math.max(1, Math.round(adjusted));
          credit = Math.max(0, Math.min(4, steps - adjusted));
          for (let m = steps - 1; m > 0 && out.length < count; m--) {
            out.push(missed);
          }
        }
        if (out.length < count) out.push(arrived(i - 1));
      }
    }
    while (out.length < count) out.push(stalled);
    return out.reverse();
  }

  /** Log-spaced histogram counts across `[minMs, maxMs]`. */
  histogram(bins = HIST_BINS, minMs = HIST_MIN_MS, maxMs = HIST_MAX_MS): number[] {
    const counts = new Array<number>(bins).fill(0);
    const scale = bins / Math.log(maxMs / minMs);
    for (const v of this.#intervals) {
      const idx =
        v <= 0 ? 0 : Math.max(0, Math.min(bins - 1, Math.floor(Math.log(v / minMs) * scale)));
      counts[idx]++;
    }
    return counts;
  }
}
