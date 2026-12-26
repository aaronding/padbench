// Real-time stick drift diagnostics exclusive to /stick-drift-test:
// - 8-direction compass push coverage & per-direction return map
// - Snapback / rebound overshoot detection (high-rate over WebHID, frame-rate fallback on Gamepad API)
// - Live root-cause classification (healthy, center calibration offset, weak centering spring /
//   hysteresis, carbon track wear / dust, or directional mechanical snag)
// - Rolling X/Y micro-jitter oscilloscope ring buffer

import type { Micros } from '$lib/input/contract';
import { directionOf, type DirectionKey } from './drift';
import { RELEASES_KEPT, STILL_WITHIN, type Rest, type RestMeasure } from './rest';

export const COMPASS_DIRS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const;
export type CompassDir = (typeof COMPASS_DIRS)[number];

/** Minimum stick travel to register a directional push launch. */
export const PUSH_START = 0.35;
/** Minimum push peak required to measure spring-back overshoot on release. */
export const SNAPBACK_PUSH_MIN = 0.45;
/** Window after leaving a push during which opposite-axis travel counts as spring snapback. */
export const SNAPBACK_WINDOW_US = 200_000;
/** Opposite travel past this is treated as a deliberate opposite flick rather than snapback. */
export const SNAPBACK_CANCEL_R = 0.72;
/** Holding past 25% on the opposite side longer than this cancels snapback (deliberate input). */
export const SNAPBACK_HOLD_US = 80_000;
/** Snapback thresholds for warning / high badges (15% / 25% of travel). */
export const SNAPBACK_WARN = 0.15;
export const SNAPBACK_HIGH = 0.25;

/** Oscilloscope ring buffer capacity and sampling step (~4 s window at 50 Hz). */
export const WAVE_POINTS = 200;
export const WAVE_STEP_US = 20_000;

export interface SectorStats {
  readonly dir: CompassDir;
  count: number;
  maxOffset: number;
  lastOffset: number;
  maxSnapback: number;
}

export interface PairedRelease {
  readonly pushDir: CompassDir;
  readonly pushUx: number;
  readonly pushUy: number;
  x: number;
  y: number;
  offset: number;
  wander: number;
  snapback: number;
}

export type DiagnosisKind = 'need_more' | 'healthy' | 'calibration' | 'spring' | 'wear' | 'snag';

export interface StickDiagnosis {
  readonly kind: DiagnosisKind;
  readonly testedDirs: number;
  readonly totalDirs: 8;
  readonly releases: number;
  readonly worstDir?: CompassDir;
  readonly offsetDir?: DirectionKey;
  readonly maxSnapback: number;
}

/** Clockwise 8-way compass sector index starting at North = 0 (up is negative y). */
export function compassIndex(x: number, y: number): number {
  const rad = (Math.atan2(x, -y) + 2 * Math.PI) % (2 * Math.PI);
  return Math.round(rad / (Math.PI / 4)) % 8;
}

/** SVG arc path for one of the 8 compass progress segments around a reticle. */
export function sectorArcPath(index: number, cx = 100, cy = 100, radius = 93, gapDeg = 6): string {
  const centerDeg = index * 45 - 90;
  const half = 22.5 - gapDeg / 2;
  const a0 = ((centerDeg - half) * Math.PI) / 180;
  const a1 = ((centerDeg + half) * Math.PI) / 180;
  const x0 = cx + radius * Math.cos(a0);
  const y0 = cy + radius * Math.sin(a0);
  const x1 = cx + radius * Math.cos(a1);
  const y1 = cy + radius * Math.sin(a1);
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${radius} ${radius} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

function emptySectors(): SectorStats[] {
  return COMPASS_DIRS.map((dir) => ({
    dir,
    count: 0,
    maxOffset: 0,
    lastOffset: 0,
    maxSnapback: 0
  }));
}

function medianOf(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[(sorted.length - 1) >> 1];
}

/** Classifies a stick's centering behavior from paired push→release records. */
export function diagnoseStick(
  paired: readonly PairedRelease[],
  rest: RestMeasure | undefined,
  maxSnapback = 0
): StickDiagnosis {
  const seen = new Set<CompassDir>();
  for (const p of paired) seen.add(p.pushDir);
  const testedDirs = seen.size;

  if (testedDirs < 4 || paired.length < 4) {
    return {
      kind: 'need_more',
      testedDirs,
      totalDirs: 8,
      releases: paired.length,
      maxSnapback
    };
  }

  const n = paired.length;
  const offsets = paired.map((p) => p.offset);
  const wanders = paired.map((p) => p.wander);
  const medianOffset = medianOf(offsets);
  const medianWander = medianOf(wanders);

  let sumOffset = 0;
  let sumX = 0;
  let sumY = 0;
  let sumAlign = 0;
  let worst = paired[0];
  for (const p of paired) {
    sumOffset += p.offset;
    sumX += p.x;
    sumY += p.y;
    sumAlign += p.x * p.pushUx + p.y * p.pushUy;
    if (p.offset > worst.offset) worst = p;
  }

  const meanOffset = sumOffset / n;
  const meanX = sumX / n;
  const meanY = sumY / n;
  const meanVecLen = Math.hypot(meanX, meanY);
  const hysteresis = sumAlign / n;
  const maxOffset = worst.offset;
  const driftVal = rest?.drift ?? medianOffset;

  let spreadSq = 0;
  for (const p of paired) {
    const dx = p.x - meanX;
    const dy = p.y - meanY;
    spreadSq += dx * dx + dy * dy;
  }
  const spread = Math.sqrt(spreadSq / n);

  if (driftVal <= 0.045 && maxOffset <= 0.08 && medianWander < 0.01) {
    return {
      kind: 'healthy',
      testedDirs,
      totalDirs: 8,
      releases: n,
      maxSnapback
    };
  }

  if (medianOffset <= 0.045 && maxOffset >= Math.max(0.08, medianOffset * 2.6)) {
    return {
      kind: 'snag',
      testedDirs,
      totalDirs: 8,
      releases: n,
      worstDir: worst.pushDir,
      maxSnapback
    };
  }

  if (medianWander >= 0.01) {
    return {
      kind: 'wear',
      testedDirs,
      totalDirs: 8,
      releases: n,
      offsetDir: directionOf(meanX, meanY, meanVecLen),
      maxSnapback
    };
  }

  if (testedDirs >= 3 && hysteresis >= 0.02 && meanVecLen < meanOffset * 0.72) {
    return {
      kind: 'spring',
      testedDirs,
      totalDirs: 8,
      releases: n,
      maxSnapback
    };
  }

  if (meanVecLen >= 0.035 && spread <= meanVecLen * 0.55) {
    return {
      kind: 'calibration',
      testedDirs,
      totalDirs: 8,
      releases: n,
      offsetDir: directionOf(meanX, meanY, meanVecLen),
      maxSnapback
    };
  }

  if (hysteresis >= 0.02 && testedDirs >= 2) {
    return {
      kind: 'spring',
      testedDirs,
      totalDirs: 8,
      releases: n,
      maxSnapback
    };
  }

  if (spread <= meanOffset * 0.6 && meanVecLen >= 0.03) {
    return {
      kind: 'calibration',
      testedDirs,
      totalDirs: 8,
      releases: n,
      offsetDir: directionOf(meanX, meanY, meanVecLen),
      maxSnapback
    };
  }

  return {
    kind: 'wear',
    testedDirs,
    totalDirs: 8,
    releases: n,
    offsetDir: directionOf(meanX, meanY, meanVecLen),
    maxSnapback
  };
}

/** Per-stick real-time tracker for 8-direction coverage, snapback overshoot, paired releases,
 * and rolling X/Y oscilloscope traces. Not reactive. */
export class StickDiagnostics {
  sectors: SectorStats[] = emptySectors();
  paired: PairedRelease[] = [];
  latestSnapback = 0;
  maxSnapback = 0;

  // Rolling oscilloscope buffers (clamped visually on read to ±STILL_WITHIN).
  readonly waveX = new Float32Array(WAVE_POINTS);
  readonly waveY = new Float32Array(WAVE_POINTS);
  waveHead = 0;
  waveCount = 0;
  #lastWaveT: Micros | undefined;

  // Push / rebound state machine.
  #pushing = false;
  #pushPeakR = 0;
  #pushUx = 0;
  #pushUy = 0;
  #pushDir = 0;
  #lastPushDir: number | undefined;
  #lastPushUx = 0;
  #lastPushUy = 0;

  #reboundActive = false;
  #reboundStartT: Micros = 0;
  #reboundUx = 0;
  #reboundUy = 0;
  #reboundPeak = 0;
  #reboundCrossT: Micros | undefined;
  #pendingSnapback = 0;
  #syncedReleases = 0;
  #lastSampleT = -Infinity;

  /** Feeds a normalized stick reading `(x, y)` (up negative) at `tMicros`. */
  sample(x: number, y: number, tMicros: Micros): void {
    if (tMicros < this.#lastSampleT) return;
    this.#lastSampleT = tMicros;

    // 1. Oscilloscope downsampling (~40 Hz regardless of 60 Hz Gamepad API vs 1000 Hz WebHID).
    if (this.#lastWaveT === undefined || tMicros - this.#lastWaveT >= WAVE_STEP_US) {
      this.waveX[this.waveHead] = x;
      this.waveY[this.waveHead] = y;
      this.waveHead = (this.waveHead + 1) % WAVE_POINTS;
      if (this.waveCount < WAVE_POINTS) this.waveCount++;
      this.#lastWaveT = tMicros;
    }

    const r = Math.sqrt(x * x + y * y);

    // 2. Push & rebound tracking.
    if (r >= PUSH_START) {
      if (this.#reboundActive) {
        const opp = -(x * this.#reboundUx + y * this.#reboundUy);
        const withinWindow = tMicros - this.#reboundStartT <= SNAPBACK_WINDOW_US;
        if (withinWindow && opp > 0 && opp < SNAPBACK_CANCEL_R) {
          this.#reboundCrossT ??= tMicros;
          if (tMicros - this.#reboundCrossT <= SNAPBACK_HOLD_US) {
            if (opp > this.#reboundPeak) this.#reboundPeak = opp;
            return;
          }
        }
        // Deliberate opposite push or expired rebound window.
        this.#reboundActive = false;
        this.#reboundPeak = 0;
        this.#reboundCrossT = undefined;
      }

      if (!this.#pushing || r >= this.#pushPeakR) {
        this.#pushing = true;
        this.#pushPeakR = r;
        this.#pushUx = x / r;
        this.#pushUy = y / r;
        this.#pushDir = compassIndex(x, y);
        this.#lastPushDir = this.#pushDir;
        this.#lastPushUx = this.#pushUx;
        this.#lastPushUy = this.#pushUy;
      }
      return;
    }

    if (this.#pushing) {
      const peakR = this.#pushPeakR;
      this.#pushing = false;
      this.#pushPeakR = 0;
      if (peakR >= SNAPBACK_PUSH_MIN) {
        this.#reboundActive = true;
        this.#reboundStartT = tMicros;
        this.#reboundUx = this.#pushUx;
        this.#reboundUy = this.#pushUy;
        this.#reboundPeak = 0;
        this.#reboundCrossT = undefined;
        this.#pendingSnapback = 0;
      }
    }

    if (this.#reboundActive) {
      if (tMicros - this.#reboundStartT > SNAPBACK_WINDOW_US) {
        this.#commitRebound();
      } else {
        const opp = -(x * this.#reboundUx + y * this.#reboundUy);
        if (opp > this.#reboundPeak) this.#reboundPeak = opp;
        if (opp > STILL_WITHIN) {
          this.#reboundCrossT ??= tMicros;
          if (tMicros - this.#reboundCrossT > SNAPBACK_HOLD_US) {
            this.#reboundActive = false;
            this.#reboundPeak = 0;
            this.#reboundCrossT = undefined;
          }
        } else {
          this.#reboundCrossT = undefined;
        }
      }
    }
  }

  /** Synchronizes with RestTrace's release count and latest rest measurement. */
  syncReleases(rest: RestMeasure | undefined): void {
    const count = rest?.releases ?? 0;
    if (count < this.#syncedReleases) {
      this.reset();
    }
    if (!rest || count === 0) return;

    if (count > this.#syncedReleases) {
      if (this.#reboundActive) this.#commitRebound();
      const snap = this.#pendingSnapback;
      this.#pendingSnapback = 0;

      const latest: Rest = rest.latest;
      const dirIdx =
        this.#lastPushDir !== undefined
          ? this.#lastPushDir
          : latest.offset > 0
            ? compassIndex(latest.x, latest.y)
            : 0;
      const dir = COMPASS_DIRS[dirIdx];
      const sector = this.sectors[dirIdx];
      sector.count++;
      sector.lastOffset = latest.offset;
      if (latest.offset > sector.maxOffset) sector.maxOffset = latest.offset;
      if (snap > sector.maxSnapback) sector.maxSnapback = snap;

      const entry: PairedRelease = {
        pushDir: dir,
        pushUx: this.#lastPushDir !== undefined ? this.#lastPushUx : 0,
        pushUy: this.#lastPushDir !== undefined ? this.#lastPushUy : 0,
        x: latest.x,
        y: latest.y,
        offset: latest.offset,
        wander: latest.wander,
        snapback: snap
      };
      this.paired.push(entry);
      if (this.paired.length > RELEASES_KEPT) this.paired.shift();
      this.#syncedReleases = count;
    } else if (rest.ongoing && this.paired.length > 0) {
      // Keep the in-progress release's settled average current.
      const last = this.paired[this.paired.length - 1];
      last.x = rest.latest.x;
      last.y = rest.latest.y;
      last.offset = rest.latest.offset;
      last.wander = rest.latest.wander;
      const sector = this.sectors[COMPASS_DIRS.indexOf(last.pushDir)];
      sector.lastOffset = rest.latest.offset;
      if (rest.latest.offset > sector.maxOffset) sector.maxOffset = rest.latest.offset;
    }
  }

  /** Builds chronological SVG polyline points for the X and Y oscilloscope traces in `[0..width] × [0..height]`. */
  wavePaths(
    width = 240,
    height = 68,
    scale = 1
  ): { xPath: string; yPath: string; peakToPeak: number } {
    const count = this.waveCount;
    if (count < 2) return { xPath: '', yPath: '', peakToPeak: 0 };
    const start = count === WAVE_POINTS ? this.waveHead : 0;
    const offset = WAVE_POINTS - count;
    const midY = height / 2;
    const halfH = height / 2 - 4;
    const xPts: string[] = [];
    const yPts: string[] = [];
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (let i = 0; i < count; i++) {
      const slot = (start + i) % WAVE_POINTS;
      const vx = this.waveX[slot];
      const vy = -this.waveY[slot]; // Up positive on waveform
      if (vx < minX) minX = vx;
      if (vx > maxX) maxX = vx;
      if (vy < minY) minY = vy;
      if (vy > maxY) maxY = vy;
      const px = (((offset + i) / (WAVE_POINTS - 1)) * width).toFixed(1);
      const cx = Math.max(-scale, Math.min(scale, vx));
      const cy = Math.max(-scale, Math.min(scale, vy));
      const pyX = (midY - (cx / scale) * halfH).toFixed(1);
      const pyY = (midY - (cy / scale) * halfH).toFixed(1);
      xPts.push(`${px},${pyX}`);
      yPts.push(`${px},${pyY}`);
    }
    const peakToPeak = Math.max(maxX - minX, maxY - minY);
    return { xPath: xPts.join(' '), yPath: yPts.join(' '), peakToPeak };
  }

  diagnosis(rest: RestMeasure | undefined): StickDiagnosis {
    return diagnoseStick(this.paired, rest, this.maxSnapback);
  }

  reset(): void {
    this.sectors = emptySectors();
    this.paired = [];
    this.latestSnapback = 0;
    this.maxSnapback = 0;
    this.waveX.fill(0);
    this.waveY.fill(0);
    this.waveHead = 0;
    this.waveCount = 0;
    this.#lastWaveT = undefined;
    this.#pushing = false;
    this.#pushPeakR = 0;
    this.#pushUx = 0;
    this.#pushUy = 0;
    this.#pushDir = 0;
    this.#lastPushDir = undefined;
    this.#lastPushUx = 0;
    this.#lastPushUy = 0;
    this.#reboundActive = false;
    this.#reboundPeak = 0;
    this.#reboundCrossT = undefined;
    this.#pendingSnapback = 0;
    this.#syncedReleases = 0;
    this.#lastSampleT = -Infinity;
  }

  #commitRebound(): void {
    const peak = this.#reboundPeak;
    this.#reboundActive = false;
    this.#reboundPeak = 0;
    this.#reboundCrossT = undefined;
    this.#pendingSnapback = peak;
    this.latestSnapback = peak;
    if (peak > this.maxSnapback) this.maxSnapback = peak;
  }
}
