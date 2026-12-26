import { describe, expect, it } from 'vitest';
import {
  DRIFT_HISTORY_SLOTS,
  applyRadialDeadZone,
  barPercent,
  bucketReleases,
  combineReleases,
  countFalseMoves,
  directionOf,
  formatDriftSummary,
  projectReticle,
  readReleaseHistory,
  recommendedDeadZonePct
} from './drift';
import { RestTrace, type Rest, type RestMeasure } from './rest';

describe('drift helpers', () => {
  it('classifies compass direction with up as negative y and centers tiny offsets', () => {
    expect(directionOf(0.002, -0.002)).toBe('centered');
    expect(directionOf(0, -0.08)).toBe('n');
    expect(directionOf(0.08, -0.08)).toBe('ne');
    expect(directionOf(0.08, 0)).toBe('e');
    expect(directionOf(0.08, 0.08)).toBe('se');
    expect(directionOf(0, 0.08)).toBe('s');
    expect(directionOf(-0.08, 0.08)).toBe('sw');
    expect(directionOf(-0.08, 0)).toBe('w');
    expect(directionOf(-0.08, -0.08)).toBe('nw');
  });

  it('recommends a whole-percent dead zone covering rest radius with a 1% minimum', () => {
    expect(recommendedDeadZonePct(undefined)).toBeUndefined();
    const make = (radius: number): RestMeasure => ({
      latest: { x: 0, y: 0, offset: 0, wander: 0 },
      settled: { x: 0, y: 0, offset: 0, wander: 0 },
      drift: radius,
      radius,
      agreed: true,
      releases: 3,
      ongoing: false
    });
    expect(recommendedDeadZonePct(make(0))).toBe(1);
    expect(recommendedDeadZonePct(make(0.004))).toBe(1);
    expect(recommendedDeadZonePct(make(0.042))).toBe(5);
    expect(recommendedDeadZonePct(make(0.1))).toBe(10);
    expect(recommendedDeadZonePct(make(0.112))).toBe(12);
    expect(recommendedDeadZonePct(make(0.4))).toBe(30);
  });

  it('applies radial dead zone and smoothly rescales outside values', () => {
    expect(applyRadialDeadZone(0.05, -0.05, 10)).toEqual({ x: 0, y: 0, inside: true });
    const out = applyRadialDeadZone(0.55, 0, 10);
    expect(out.inside).toBe(false);
    expect(out.x).toBeCloseTo(0.5, 5);
    expect(out.y).toBeCloseTo(0, 5);
    expect(applyRadialDeadZone(1, 0, 10)).toEqual({ x: 1, y: 0, inside: false });
  });

  it('projects points onto the 0..0.25 reticle and clamps full pushes to the outer rim', () => {
    expect(projectReticle(0, 0)).toEqual({ cx: 100, cy: 100, clamped: false });
    expect(projectReticle(0.125, 0)).toEqual({ cx: 142, cy: 100, clamped: false });
    const clamped = projectReticle(0, -1);
    expect(clamped.clamped).toBe(true);
    expect(clamped.cx).toBeCloseTo(100, 5);
    expect(clamped.cy).toBeCloseTo(16, 5);
  });

  it('combines completed releases with an ongoing release within the 40-slot cap', () => {
    const completed: Rest[] = Array.from({ length: DRIFT_HISTORY_SLOTS }, (_, i) => ({
      x: i * 0.001,
      y: 0,
      offset: i * 0.001,
      wander: 0
    }));
    const ongoing: RestMeasure = {
      latest: { x: 0.12, y: 0, offset: 0.12, wander: 0.005 },
      settled: { x: 0.12, y: 0, offset: 0.12, wander: 0.005 },
      drift: 0.12,
      radius: 0.135,
      agreed: true,
      releases: DRIFT_HISTORY_SLOTS + 1,
      ongoing: true
    };
    const combined = combineReleases(completed, ongoing);
    expect(combined).toHaveLength(DRIFT_HISTORY_SLOTS);
    expect(combined[0].offset).toBeCloseTo(0.001, 6);
    expect(combined[combined.length - 1].offset).toBeCloseTo(0.12, 6);
    expect(combineReleases(completed, { ...ongoing, ongoing: false })).toBe(completed);
  });

  it('buckets release offsets into 1% bins and clamps outliers to the last bin', () => {
    expect(bucketReleases([])).toEqual([]);
    expect(
      bucketReleases([
        { offset: 0.001 },
        { offset: 0.008 },
        { offset: 0.012 },
        { offset: 0.18 },
        { offset: 0.42 }
      ])
    ).toEqual([
      { bin: 0, count: 2, maxOffset: 0.008 },
      { bin: 1, count: 1, maxOffset: 0.012 },
      { bin: 18, count: 1, maxOffset: 0.18 },
      { bin: 29, count: 1, maxOffset: 0.42 }
    ]);
  });

  it('counts false moves past the chosen dead zone and formats localized summaries', () => {
    const releases = [{ offset: 0.02 }, { offset: 0.08 }, { offset: 0.11 }, { offset: 0.15 }];
    expect(countFalseMoves(releases, 10)).toEqual({ count: 2, total: 4 });
    expect(countFalseMoves(releases, 15)).toEqual({ count: 0, total: 4 });
    expect(barPercent(0.1)).toBeCloseTo(33.333, 2);

    const text = formatDriftSummary(
      {
        controllerName: 'Sony DualSense',
        sourceLabel: 'WebHID',
        recommendedSharedText: '8%',
        left: {
          label: '左スティック',
          present: true,
          driftText: '4.2%',
          directionText: '東',
          wanderText: '±0.003',
          snapbackText: '3.1%',
          releasesText: '6',
          recommendedText: '6%',
          deadZoneText: '10%',
          falseHitsText: '0',
          falseTotalText: '6'
        },
        right: {
          label: '右スティック',
          present: true,
          driftText: '約6.8%',
          directionText: '西',
          wanderText: '±0.004',
          snapbackText: '8.4%',
          releasesText: '6',
          recommendedText: '8%',
          deadZoneText: '10%',
          falseHitsText: '1',
          falseTotalText: '6'
        }
      },
      {
        header: ({ controller, source }) => `PadBench ドリフトテスト — ${controller} (${source})`,
        recommended: ({ pct }) => `推奨デッドゾーン: ${pct}`,
        stick: ({ label, drift, dir, wander, snapback, releases: count, rec, dz, hits, total }) =>
          `${label}: ドリフト ${drift} · 方向 ${dir} · ジッター ${wander} · スナップバック ${snapback} · リリース ${count} · 推奨 ${rec} · 誤入力(${dz}): ${hits}/${total}`
      }
    );
    expect(text).toContain('PadBench ドリフトテスト — Sony DualSense (WebHID)');
    expect(text).toContain('推奨デッドゾーン: 8%');
    expect(text).toContain('左スティック: ドリフト 4.2% · 方向 東');
    expect(text).toContain('スナップバック 3.1%');
    expect(text).toContain('右スティック: ドリフト 約6.8% · 方向 西');
    expect(text).not.toContain('Recommended dead zone');
    expect(text).not.toContain('False moves');
  });

  it('decodes RestTrace ring buffer chronologically after wrapping past 40 releases', () => {
    const trace = new RestTrace();
    let t = 0;
    for (let i = 1; i <= 42; i++) {
      // Push to 1.0 then settle at i * 0.002 on x.
      for (let k = 0; k < 40; k++, t += 4000) trace.sample(1, 0, t);
      const x = i * 0.002;
      for (let k = 0; k < 200; k++, t += 4000) trace.sample(x, 0, t);
    }
    // Close the 42nd release.
    for (let k = 0; k < 40; k++, t += 4000) trace.sample(1, 0, t);
    trace.measure(t);
    const items = readReleaseHistory(trace);
    expect(items).toHaveLength(DRIFT_HISTORY_SLOTS);
    expect(items[0].x).toBeCloseTo(3 * 0.002, 3);
    expect(items[39].x).toBeCloseTo(42 * 0.002, 3);
  });
});
