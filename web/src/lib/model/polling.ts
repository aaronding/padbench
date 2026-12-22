// Polling-rate round measurement for /polling-rate-test: tracks report timestamps across a
// 10-second active round, snaps the median interval to a matching standard USB/wireless tier
// (125–8000 Hz), computes jitter (p99 − median) and expected-report packet loss, builds the
// 256-cell chronological arrival matrix, and bins intervals on a dynamic log-scale histogram.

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

/** Maximum intervals and timestamps kept in one session's ring buffers (O(1) push, zero GC). */
const MAX_INTERVALS = 8_192;
const MAX_STAMPS = 8_192;
/** Maximum newest intervals sorted per stats() refresh (native TypedArray sort takes ~0.1 ms). */
const SORT_SAMPLE_CAP = 4_096;
/** Sliding window of recent report IDs used to detect a dominant or switched HID stream. */
const RECENT_ID_WINDOW = 32;
/** Median interval (ms) above which a stream is treated as sparse/change-only rather than periodic. */
const SPARSE_MED_MS = 16;
/** Maximum relative distance between the rate basis and a standard tier step to lock onto that
 * tier and estimate expected-slot packet loss. Steady non-tier rates (e.g. 62.5, 65, 100, 3000,
 * 6000 Hz) fall outside this tolerance so they show their measured Hz without false packet loss. */
const TIER_TOLERANCE = 0.12;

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
  /** Longest excluded interruption exceeding PAUSE_MS in ms (0 when none). */
  maxPause: number;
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
  /** Standard deviation of valid intervals in ms. */
  sd: number;
  /** Tail jitter (p99 − median) in ms, matching PadBench's Polling rate card and Help docs. */
  jitter: number;
  /** Count of intervals exceeding `step * LATE_FACTOR`. */
  lateN: number;
  /** Estimated missing reports across the rolling window. */
  missing: number;
  /** Cumulative estimated missing reports since the session started (matches `reports`). */
  totalMissing: number;
  /** Estimated packet loss fraction (0..1). */
  loss: number;
  /** Whether the median interval closely matches a standard polling tier so expected-slot packet
   * loss is meaningful (false for sparse change-only streams and non-tier rates like 65 or 100 Hz). */
  periodic: boolean;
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

/** Linearly interpolated quantile `q` (0..1) of an ascending sorted array or TypedArray. */
export function quantile(sorted: ArrayLike<number>, q: number): number {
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
  const ref = stats?.step ?? (stats && stats.med > 0 ? stats.med : null);
  if (!stats || ref === null) return DEFAULT_HIST_WINDOW;
  const minVal = Math.max(HIST_MIN_MS, Math.min(ref / 2, Math.max(stats.p01, HIST_MIN_MS)));
  const maxVal = Math.max(ref * 4, stats.p99, ref);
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

/** Accumulates report timestamps for one polling-rate test round using O(1) typed ring buffers. */
export class PollingSession {
  readonly #cap: number;
  readonly #pauseMs: number;
  readonly #lateFactor: number;

  readonly #intervals: Float64Array;
  #iHead = 0;
  #iCount = 0;
  #iSum = 0;

  readonly #stamps: Float64Array;
  readonly #hex: string[];
  readonly #active: Uint8Array;
  readonly #dt: Float64Array;
  #sHead = 0;
  #sCount = 0;

  readonly #sortBuf: Float64Array;

  #last: number | null = null;
  #reportId: number | null = null;
  readonly #recentIds = new Int32Array(RECENT_ID_WINDOW);
  #rHead = 0;
  #rCount = 0;
  #idLast = new Map<number, { t: number; hex: string; active: boolean }>();
  #reports = 0;
  #pauses = 0;
  #maxPause = 0;
  #activeMs = 0;
  #totalMissing = 0;
  #missCredit = 0;
  #recentMiss = 0;
  #settledStep: number | null = null;

  constructor({
    cap = MAX_INTERVALS,
    pauseMs = PAUSE_MS,
    lateFactor = LATE_FACTOR
  }: { cap?: number; pauseMs?: number; lateFactor?: number } = {}) {
    this.#cap = cap;
    this.#pauseMs = pauseMs;
    this.#lateFactor = lateFactor;
    this.#intervals = new Float64Array(cap);
    this.#stamps = new Float64Array(MAX_STAMPS);
    this.#hex = new Array<string>(MAX_STAMPS).fill('01');
    this.#active = new Uint8Array(MAX_STAMPS);
    this.#dt = new Float64Array(MAX_STAMPS);
    this.#sortBuf = new Float64Array(Math.min(cap, SORT_SAMPLE_CAP));
  }

  /** Clears only the active interval/stamp series when switching to a dominant report ID. */
  #clearSeries(): void {
    this.#iHead = 0;
    this.#iCount = 0;
    this.#iSum = 0;
    this.#sHead = 0;
    this.#sCount = 0;
    this.#last = null;
    this.#reports = 0;
    this.#pauses = 0;
    this.#maxPause = 0;
    this.#activeMs = 0;
    this.#totalMissing = 0;
    this.#missCredit = 0;
    this.#recentMiss = 0;
    this.#settledStep = null;
  }

  /** Appends an interval into the fixed-size ring buffer in O(1) time. */
  #pushInterval(dt: number): void {
    if (this.#iCount === this.#cap) {
      this.#iSum -= this.#intervals[this.#iHead];
    } else {
      this.#iCount++;
    }
    this.#intervals[this.#iHead] = dt;
    this.#iSum += dt;
    this.#iHead = (this.#iHead + 1) % this.#cap;
  }

  /** Appends one report stamp and payload into the fixed-size ring buffer in O(1) time. */
  #pushStamp(tMs: number, hex: string, active: boolean, dtMs: number): void {
    const idx = this.#sHead;
    this.#stamps[idx] = tMs;
    this.#hex[idx] = hex;
    this.#active[idx] = active ? 1 : 0;
    this.#dt[idx] = dtMs;
    this.#sHead = (idx + 1) % MAX_STAMPS;
    if (this.#sCount < MAX_STAMPS) this.#sCount++;
  }

  /** Maps a logical stamp index `0..#sCount-1` (oldest to newest) to its ring slot. */
  #stampSlot(logicalIndex: number): number {
    const start = (this.#sHead - this.#sCount + MAX_STAMPS) % MAX_STAMPS;
    return (start + logicalIndex) % MAX_STAMPS;
  }

  /** Records `reportId` in the sliding recent-ID window and counts hits for `id`. */
  #pushRecentId(reportId: number): void {
    this.#recentIds[this.#rHead] = reportId;
    this.#rHead = (this.#rHead + 1) % RECENT_ID_WINDOW;
    if (this.#rCount < RECENT_ID_WINDOW) this.#rCount++;
  }

  #recentHits(reportId: number): number {
    let hits = 0;
    for (let i = 0; i < this.#rCount; i++) {
      if (this.#recentIds[i] === reportId) hits++;
    }
    return hits;
  }

  /** Records one report arriving at `tMs` (milliseconds). When `reportId` is given (WebHID),
   * tracks a sliding recent-ID window and silence timeout so a secondary reply (e.g. Switch Pro
   * 0x21) never locks out regular input reports (e.g. 0x30) and a controller switching report IDs
   * mid-session is adopted immediately instead of waiting for lifetime counts to catch up. */
  push(tMs: number, reportId?: number, hex = '01', active = false): boolean {
    if (!Number.isFinite(tMs)) return false;
    if (reportId !== undefined) {
      this.#pushRecentId(reportId);
      if (this.#reportId === null) {
        this.#reportId = reportId;
      } else if (reportId !== this.#reportId) {
        const newHits = this.#recentHits(reportId);
        const curHits = this.#recentHits(this.#reportId);
        const curLast = this.#idLast.get(this.#reportId)?.t;
        const curSilent = curLast !== undefined && tMs - curLast > this.#pauseMs;
        if (newHits > curHits || (curSilent && newHits >= 2)) {
          // A new dominant report ID overtook the previous one (either higher recent frequency or
          // the old ID went silent and the new ID arrived continuously): switch cleanly and seed
          // from its previous report's own timestamp and payload if seen.
          const prev = this.#idLast.get(reportId);
          this.#reportId = reportId;
          this.#clearSeries();
          if (prev !== undefined) {
            this.#reports = 1;
            this.#last = prev.t;
            this.#pushStamp(prev.t, prev.hex, prev.active, Number.NaN);
          }
        } else {
          this.#idLast.set(reportId, { t: tMs, hex, active });
          return false;
        }
      }
      this.#idLast.set(reportId, { t: tMs, hex, active });
    }
    this.#reports++;
    let dtMs = Number.NaN;
    if (this.#last !== null) {
      const dt = tMs - this.#last;
      if (dt > this.#pauseMs) {
        this.#pauses++;
        if (dt > this.#maxPause) this.#maxPause = dt;
      } else if (dt >= 0) {
        dtMs = dt;
        this.#activeMs += dt;
        this.#pushInterval(dt);
        // Incrementally count dropped slots once the tier step has settled, so cumulative
        // `totalMissing` never explodes retroactively if a tier changes or fluctuates.
        if (this.#settledStep !== null) {
          const ratio = dt / this.#settledStep;
          if (ratio < 1) {
            this.#missCredit = Math.min(4, this.#missCredit + (1 - ratio));
            if (ratio <= 0.85) {
              while (this.#recentMiss > 0 && this.#missCredit >= 0.5) {
                if (this.#totalMissing > 0) this.#totalMissing--;
                this.#recentMiss--;
                this.#missCredit = Math.max(0, this.#missCredit - 1);
              }
            } else {
              this.#recentMiss = 0;
            }
          } else {
            const adjusted = ratio - this.#missCredit;
            const steps = Math.max(1, Math.round(adjusted));
            this.#missCredit = Math.max(0, Math.min(4, steps - adjusted));
            this.#recentMiss = steps > 1 ? steps - 1 : 0;
            if (this.#recentMiss > 0) this.#totalMissing += this.#recentMiss;
          }
        }
      }
    }
    this.#pushStamp(tMs, hex, active, dtMs);
    this.#last = tMs;
    return true;
  }

  /** Breaks the current chain without clearing accumulated samples (e.g. after a visibility gap). */
  break(): void {
    this.#last = null;
  }

  /** Clears every sample and starts a fresh round. */
  reset(): void {
    this.#clearSeries();
    this.#reportId = null;
    this.#rHead = 0;
    this.#rCount = 0;
    this.#idLast.clear();
  }

  /** Computes current summary statistics for the round. */
  stats(): PollingStats {
    const n = this.#iCount;
    if (n < 2) {
      return {
        n,
        reports: this.#reports,
        pauses: this.#pauses,
        maxPause: this.#maxPause,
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
        jitter: 0,
        lateN: 0,
        missing: 0,
        totalMissing: 0,
        loss: 0,
        periodic: false
      };
    }
    // Copy the newest up to SORT_SAMPLE_CAP intervals into the reusable TypedArray scratch buffer
    // and sort natively in place so 1–8 kHz sessions stay smooth indefinitely.
    const sampleN = Math.min(n, this.#sortBuf.length);
    const sampleStart = (this.#iHead - sampleN + this.#cap) % this.#cap;
    const sorted = this.#sortBuf.subarray(0, sampleN);
    if (sampleStart + sampleN <= this.#cap) {
      sorted.set(this.#intervals.subarray(sampleStart, sampleStart + sampleN));
    } else {
      const first = this.#cap - sampleStart;
      sorted.set(this.#intervals.subarray(sampleStart, this.#cap), 0);
      sorted.set(this.#intervals.subarray(0, sampleN - first), first);
    }
    sorted.sort();
    const med = quantile(sorted, 0.5);
    const sum = this.#iSum;
    const mean = sum / n;
    if (mean <= 0) {
      const p99 = quantile(sorted, 0.99);
      return {
        n,
        reports: this.#reports,
        pauses: this.#pauses,
        maxPause: this.#maxPause,
        activeMs: this.#activeMs,
        hz: null,
        tier: null,
        step: null,
        med,
        p01: quantile(sorted, 0.01),
        p99,
        min: sorted[0],
        max: sorted[sampleN - 1],
        sd: 0,
        jitter: Math.max(0, p99 - med),
        lateN: 0,
        missing: 0,
        totalMissing: 0,
        loss: 0,
        periodic: false
      };
    }
    // Measured rate uses the average interval (total intervals / active time) so Chrome's 0.10 ms
    // (100 µs) event.timeStamp quantization cancels out instead of rounding an 8,000 Hz (0.125 ms)
    // pad to 0.10 ms = 10,000 Hz. For tier snapping below 0.75 ms, mean preserves USB High-Speed
    // burst cycles without jumping 4,000 Hz up to 8,000 Hz; at >= 0.75 ms, median resists loss.
    const hz = 1000 / mean;
    const p99 = quantile(sorted, 0.99);
    const tierBasis = med < 0.75 ? mean : med;
    // Only snap to a standard tier when the rate basis closely matches that tier's step (±12%),
    // or on sub-ms quantized streams whose median is at/below the tier step while tail gaps
    // (> 1.5x step) pull the mean up. Steady non-tier rates (62.5, 65, 100, 3000, 6000 Hz) keep
    // `tier: null` and `periodic: false`.
    const candidate = med <= SPARSE_MED_MS ? snapTier(1000 / tierBasis) : null;
    const candidateStep = candidate !== null ? 1000 / candidate : null;
    const basisMatch =
      candidateStep !== null &&
      Math.abs(tierBasis - candidateStep) / candidateStep <= TIER_TOLERANCE;
    const subMsLossMatch =
      candidateStep !== null &&
      med < 0.75 &&
      med <= candidateStep * (1 + TIER_TOLERANCE) &&
      p99 > candidateStep * this.#lateFactor;
    const periodic = basisMatch || subMsLossMatch;
    const tier = periodic ? candidate : null;
    const step = periodic ? candidateStep : null;
    if (n >= 20 && step !== null) this.#settledStep = step;
    else if (step === null) this.#settledStep = null;

    // Count missed report slots from discrete multi-step gaps using fractional burst credit (the
    // same model as `totalMissing` and `slots()`), rather than `sum / step - n`, so a steady clock
    // within tier tolerance (e.g. 120 Hz or 240 Hz, where every interval is ~1.04x step with zero
    // dropped slots) reports 0% packet loss instead of accumulating phantom drift loss.
    let lateN = 0;
    let sq = 0;
    let min = Infinity;
    let max = 0;
    let missing = 0;
    let credit = 0;
    let recentMiss = 0;
    const start = (this.#iHead - n + this.#cap) % this.#cap;
    for (let k = 0; k < n; k++) {
      const v = this.#intervals[(start + k) % this.#cap];
      if (v < min) min = v;
      if (v > max) max = v;
      if (step !== null) {
        if (v > step * this.#lateFactor) lateN++;
        const ratio = v / step;
        if (ratio < 1) {
          credit = Math.min(4, credit + (1 - ratio));
          if (ratio <= 0.85) {
            while (recentMiss > 0 && credit >= 0.5) {
              missing--;
              recentMiss--;
              credit = Math.max(0, credit - 1);
            }
          } else {
            recentMiss = 0;
          }
        } else {
          const adjusted = ratio - credit;
          const steps = Math.max(1, Math.round(adjusted));
          credit = Math.max(0, Math.min(4, steps - adjusted));
          recentMiss = steps > 1 ? steps - 1 : 0;
          if (recentMiss > 0) missing += recentMiss;
        }
      }
      sq += (v - mean) ** 2;
    }
    const sd = Math.sqrt(sq / n);
    const jitter = Math.max(0, p99 - med);
    const totalMissing = step !== null ? this.#totalMissing : 0;
    const loss = step !== null && n + missing > 0 ? missing / (n + missing) : 0;
    return {
      n,
      reports: this.#reports,
      pauses: this.#pauses,
      maxPause: this.#maxPause,
      activeMs: this.#activeMs,
      hz,
      tier,
      step,
      med,
      p01: quantile(sorted, 0.01),
      p99,
      min,
      max,
      sd,
      jitter,
      lateN,
      missing,
      totalMissing,
      loss,
      periodic
    };
  }

  /** Reports received in the 1-second window ending at `nowMs` (or the latest stamp). */
  perSec(nowMs?: number): number {
    const len = this.#sCount;
    if (len === 0) return 0;
    const ref = nowMs ?? this.#stamps[this.#stampSlot(len - 1)];
    let count = 0;
    for (let i = len - 1; i >= 0 && this.#stamps[this.#stampSlot(i)] > ref - 1000; i--) count++;
    return count;
  }

  /** Returns the latest `count` expected-report slots in chronological order, each carrying the
   * report's live hex byte and active-input flag, using the same forward burst-credit model as
   * `stats()` and `totalMissing` so forward bursts (e.g. bursty 4k/8k Hz), delayed coalesced pairs
   * (8 ms + 0 ms), and 0.10 ms browser quantization never disagree with reported packet loss. */
  slots(step: number, count = MATRIX_SLOTS): MatrixSlot[] {
    const arrived = (logicalIdx: number): MatrixSlot => {
      const slot = this.#stampSlot(logicalIdx);
      const d = this.#dt[slot];
      return {
        kind: 'arrived',
        hex: this.#hex[slot] ?? '01',
        active: this.#active[slot] === 1,
        dtMs: Number.isNaN(d) ? null : d
      };
    };
    const missed: MatrixSlot = { kind: 'missed', hex: '--', active: false, dtMs: null };
    const stalled: MatrixSlot = { kind: 'stalled', hex: '··', active: false, dtMs: null };
    const out: MatrixSlot[] = [];
    if (this.#sCount > 0 && step > 0) {
      // Find the start of the contiguous unbroken segment ending at the newest stamp across the
      // full retained history so forward burst credit matches `stats()` exactly at any length.
      let startIdx = this.#sCount - 1;
      while (startIdx > 0) {
        const dt = this.#dt[this.#stampSlot(startIdx)];
        if (Number.isNaN(dt) || dt > this.#pauseMs) break;
        startIdx--;
      }
      // Only materialize MatrixSlot objects near the tail (`count + 8`), while warming up `credit`
      // and `recentMiss` over the full retained segment with zero extra allocations.
      const emitStart = Math.max(startIdx, this.#sCount - count - 8);
      let credit = 0;
      let recentMiss = 0;
      for (let i = startIdx + 1; i < emitStart; i++) {
        const dt = this.#dt[this.#stampSlot(i)];
        const ratio = dt / step;
        if (ratio < 1) {
          credit = Math.min(4, credit + (1 - ratio));
          if (ratio <= 0.85) {
            while (recentMiss > 0 && credit >= 0.5) {
              recentMiss--;
              credit = Math.max(0, credit - 1);
            }
          } else {
            recentMiss = 0;
          }
        } else {
          const adjusted = ratio - credit;
          const steps = Math.max(1, Math.round(adjusted));
          credit = Math.max(0, Math.min(4, steps - adjusted));
          recentMiss = steps > 1 ? steps - 1 : 0;
        }
      }
      if (emitStart === startIdx) out.push(arrived(startIdx));
      for (let i = emitStart === startIdx ? startIdx + 1 : emitStart; i < this.#sCount; i++) {
        const dt = this.#dt[this.#stampSlot(i)];
        const ratio = dt / step;
        if (ratio < 1) {
          credit = Math.min(4, credit + (1 - ratio));
          if (ratio <= 0.85) {
            while (recentMiss > 0 && credit >= 0.5) {
              const idx = out.lastIndexOf(missed);
              if (idx !== -1) out.splice(idx, 1);
              recentMiss--;
              credit = Math.max(0, credit - 1);
            }
          } else {
            recentMiss = 0;
          }
        } else {
          const adjusted = ratio - credit;
          const steps = Math.max(1, Math.round(adjusted));
          credit = Math.max(0, Math.min(4, steps - adjusted));
          recentMiss = steps > 1 ? steps - 1 : 0;
          for (let m = 0; m < recentMiss; m++) out.push(missed);
        }
        out.push(arrived(i));
      }
    }
    const tail = out.length > count ? out.slice(out.length - count) : out;
    if (tail.length < count) {
      return [...new Array<MatrixSlot>(count - tail.length).fill(stalled), ...tail];
    }
    return tail;
  }

  /** Log-spaced histogram counts across `[minMs, maxMs]`. */
  histogram(bins = HIST_BINS, minMs = HIST_MIN_MS, maxMs = HIST_MAX_MS): number[] {
    const counts = new Array<number>(bins).fill(0);
    const scale = bins / Math.log(maxMs / minMs);
    const n = this.#iCount;
    const start = (this.#iHead - n + this.#cap) % this.#cap;
    for (let k = 0; k < n; k++) {
      const v = this.#intervals[(start + k) % this.#cap];
      const idx =
        v <= 0 ? 0 : Math.max(0, Math.min(bins - 1, Math.floor(Math.log(v / minMs) * scale)));
      counts[idx]++;
    }
    return counts;
  }
}
