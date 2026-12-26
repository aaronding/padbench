// Pure measurement and formatting helpers for /stick-drift-test: radial dead-zone simulation,
// zoomed center reticle projection, compass drift direction, false-trigger counts, and copyable
// diagnostic summaries. Shares PadBench's RestTrace release model (rest.ts) so the home tester
// and /stick-drift-test always agree on drift and dead-zone recommendations.

import {
  DRIFT_HIGH,
  RELEASES_KEPT,
  STILL_WITHIN,
  type Rest,
  type RestMeasure,
  type RestTrace
} from './rest';

/** Outer radius of the zoomed center reticle (matches RestTrace's STILL_WITHIN = 0.25). */
export const DRIFT_RETICLE_SCALE = STILL_WITHIN;

/** Full width of the horizontal per-release dead-zone strip chart (0 to 0.30). */
export const DRIFT_BAR_SCALE = 0.3;

/** High-drift threshold line (0.10 = 10% of stick travel, matching RestTrace's DRIFT_HIGH). */
export const DRIFT_THRESHOLD = DRIFT_HIGH;

/** Maximum number of releases plotted in the per-release history bar chart. */
export const DRIFT_HISTORY_SLOTS = RELEASES_KEPT;

/** Default interactive dead-zone slider value (%). */
export const DEFAULT_DEADZONE_PCT = 10;

/** Maximum dead-zone slider value (%, matching DRIFT_BAR_SCALE). */
export const MAX_DEADZONE_PCT = 30;

/** Minimum radial offset considered directional rather than centered (0.5%). */
export const CENTERED_WITHIN = 0.005;

export type DirectionKey = 'centered' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';

const COMPASS: readonly DirectionKey[] = ['e', 'ne', 'n', 'nw', 'w', 'sw', 's', 'se'];

/** Compass direction of a resting offset (normalized axes, up negative), or 'centered' inside
 * `CENTERED_WITHIN`. */
export function directionOf(x: number, y: number, offset = Math.hypot(x, y)): DirectionKey {
  if (!Number.isFinite(offset) || offset < CENTERED_WITHIN) return 'centered';
  // Flip y so mathematical angle 0 = east, +90° = north (up).
  const angle = (Math.atan2(-y, x) + 2 * Math.PI) % (2 * Math.PI);
  const sector = Math.round(angle / (Math.PI / 4)) % 8;
  return COMPASS[sector];
}

/** Smallest whole-percent game dead zone covering PadBench's measured rest radius (drift + 3×
 * typical wander), floored at 1% once a stick has been measured. */
export function recommendedDeadZonePct(rest: RestMeasure | undefined): number | undefined {
  if (!rest) return undefined;
  return Math.min(MAX_DEADZONE_PCT, Math.max(1, Math.ceil(rest.radius * 100 - 1e-9)));
}

/** Simulates a radial inner dead zone with linear outer rescaling, matching how modern games map
 * stick axes (returns 0 inside the dead zone, rescaled to 0..1 outside). */
export function applyRadialDeadZone(
  x: number,
  y: number,
  deadZonePct: number
): { x: number; y: number; inside: boolean } {
  const r = Math.hypot(x, y);
  const dz = Math.max(0, Math.min(0.99, deadZonePct / 100));
  if (r <= dz + 1e-9) return { x: 0, y: 0, inside: true };
  const scaled = Math.min(1, (r - dz) / (1 - dz));
  const factor = scaled / r;
  return {
    x: Math.max(-1, Math.min(1, x * factor)),
    y: Math.max(-1, Math.min(1, y * factor)),
    inside: false
  };
}

/** Projects a normalized stick point (up negative) onto a centered SVG reticle of radius
 * `radiusPx` spanning `scale` of stick travel, clamping to the outer rim when pushed past it. */
export function projectReticle(
  x: number,
  y: number,
  center = 100,
  radiusPx = 84,
  scale = DRIFT_RETICLE_SCALE
): { cx: number; cy: number; clamped: boolean } {
  const r = Math.hypot(x, y);
  if (r === 0) return { cx: center, cy: center, clamped: false };
  const clamped = r > scale;
  const ratio = clamped ? radiusPx / r : radiusPx / scale;
  return {
    cx: center + x * ratio,
    cy: center + y * ratio,
    clamped
  };
}

/** Position of an offset (0..1) along the horizontal 0..DRIFT_BAR_SCALE strip chart as a CSS %. */
export function barPercent(value: number, scale = DRIFT_BAR_SCALE): number {
  return Math.max(0, Math.min(100, (value / scale) * 100));
}

/** Decodes a RestTrace's flat ring buffer into chronological completed releases (oldest first). */
export function readReleaseHistory(trace: RestTrace): Rest[] {
  const total = trace.historyCount;
  const count = Math.min(total, RELEASES_KEPT);
  const start = total > RELEASES_KEPT ? total % RELEASES_KEPT : 0;
  const buf = trace.historyBuffer;
  const out: Rest[] = [];
  for (let i = 0; i < count; i++) {
    const base = ((start + i) % RELEASES_KEPT) * 4;
    out.push({ x: buf[base], y: buf[base + 1], offset: buf[base + 2], wander: buf[base + 3] });
  }
  return out;
}

/** Combines the completed release ring buffer with an in-progress counted release (if any),
 * keeping at most `DRIFT_HISTORY_SLOTS` chronological entries. */
export function combineReleases(
  completed: readonly Rest[],
  rest: RestMeasure | undefined
): readonly Rest[] {
  if (!rest?.ongoing) return completed;
  const live: Rest = {
    x: rest.latest.x,
    y: rest.latest.y,
    offset: rest.latest.offset,
    wander: rest.latest.wander
  };
  const next =
    completed.length >= DRIFT_HISTORY_SLOTS
      ? completed.slice(completed.length - DRIFT_HISTORY_SLOTS + 1)
      : completed.slice();
  next.push(live);
  return next;
}

/** Counts how many recorded releases rest outside the user's chosen dead zone (%). */
export function countFalseMoves(
  releases: readonly Pick<Rest, 'offset'>[],
  deadZonePct: number
): { count: number; total: number } {
  const threshold = deadZonePct / 100 + 1e-9;
  let count = 0;
  for (const r of releases) {
    if (r.offset > threshold) count++;
  }
  return { count, total: releases.length };
}

export interface ReleaseBucket {
  readonly bin: number;
  readonly count: number;
  readonly maxOffset: number;
}

/** Groups release offsets into evenly spaced buckets across `0..scale` (default 30 × 1% bins) so
 * tightly clustered releases stay readable instead of overlapping at a single point. */
export function bucketReleases(
  releases: readonly Pick<Rest, 'offset'>[],
  binCount = MAX_DEADZONE_PCT,
  scale = DRIFT_BAR_SCALE
): ReleaseBucket[] {
  if (releases.length === 0) return [];
  const counts = new Uint16Array(binCount);
  const maxes = new Float64Array(binCount);
  for (const r of releases) {
    const idx = Math.min(binCount - 1, Math.max(0, Math.floor((r.offset / scale) * binCount)));
    counts[idx]++;
    if (r.offset > maxes[idx]) maxes[idx] = r.offset;
  }
  const out: ReleaseBucket[] = [];
  for (let i = 0; i < binCount; i++) {
    if (counts[i] > 0) out.push({ bin: i, count: counts[i], maxOffset: maxes[i] });
  }
  return out;
}

export interface StickSummaryInput {
  readonly label: string;
  readonly present: boolean;
  readonly driftText: string;
  readonly directionText: string;
  readonly wanderText: string;
  readonly snapbackText: string;
  readonly releasesText: string;
  readonly recommendedText: string;
  readonly deadZoneText: string;
  readonly falseHitsText: string;
  readonly falseTotalText: string;
}

export interface DriftSummaryTemplates {
  readonly header: (args: { controller: string; source: string }) => string;
  readonly recommended: (args: { pct: string }) => string;
  readonly stick: (args: {
    label: string;
    drift: string;
    dir: string;
    wander: string;
    snapback: string;
    releases: string;
    rec: string;
    dz: string;
    hits: string;
    total: string;
  }) => string;
}

/** Formats a localized plain-text stick drift report for clipboard sharing / warranty claims. */
export function formatDriftSummary(
  input: {
    controllerName: string;
    sourceLabel: string;
    recommendedSharedText: string | undefined;
    left: StickSummaryInput;
    right: StickSummaryInput;
  },
  templates: DriftSummaryTemplates
): string {
  const lines = [templates.header({ controller: input.controllerName, source: input.sourceLabel })];
  if (input.recommendedSharedText !== undefined) {
    lines.push(templates.recommended({ pct: input.recommendedSharedText }));
  }
  for (const stick of [input.left, input.right]) {
    if (!stick.present) continue;
    lines.push(
      templates.stick({
        label: stick.label,
        drift: stick.driftText,
        dir: stick.directionText,
        wander: stick.wanderText,
        snapback: stick.snapbackText,
        releases: stick.releasesText,
        rec: stick.recommendedText,
        dz: stick.deadZoneText,
        hits: stick.falseHitsText,
        total: stick.falseTotalText
      })
    );
  }
  return lines.join('\n');
}
