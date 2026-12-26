import { describe, expect, it } from 'vitest';
import {
  COMPASS_DIRS,
  StickDiagnostics,
  WAVE_POINTS,
  WAVE_STEP_US,
  compassIndex,
  diagnoseStick,
  sectorArcPath,
  type PairedRelease
} from './drift-diagnostics';
import { RestTrace } from './rest';

function makeRelease(
  pushDir: (typeof COMPASS_DIRS)[number],
  x: number,
  y: number,
  wander = 0.002,
  snapback = 0
): PairedRelease {
  const idx = COMPASS_DIRS.indexOf(pushDir);
  const rad = (idx * Math.PI) / 4;
  return {
    pushDir,
    pushUx: Math.sin(rad),
    pushUy: -Math.cos(rad),
    x,
    y,
    offset: Math.hypot(x, y),
    wander,
    snapback
  };
}

describe('drift diagnostics', () => {
  it('maps normalized stick vectors (up negative) to clockwise 8-way compass indices', () => {
    expect(COMPASS_DIRS[compassIndex(0, -1)]).toBe('n');
    expect(COMPASS_DIRS[compassIndex(1, -1)]).toBe('ne');
    expect(COMPASS_DIRS[compassIndex(1, 0)]).toBe('e');
    expect(COMPASS_DIRS[compassIndex(1, 1)]).toBe('se');
    expect(COMPASS_DIRS[compassIndex(0, 1)]).toBe('s');
    expect(COMPASS_DIRS[compassIndex(-1, 1)]).toBe('sw');
    expect(COMPASS_DIRS[compassIndex(-1, 0)]).toBe('w');
    expect(COMPASS_DIRS[compassIndex(-1, -1)]).toBe('nw');
    expect(sectorArcPath(0)).toMatch(/^M [\d.]+ [\d.]+ A 93 93 0 0 1 [\d.]+ [\d.]+$/);
  });

  it('measures spring-back snapback overshoot on fast release while ignoring deliberate opposite flicks', () => {
    const diag = new StickDiagnostics();
    let t = 0;
    // Push full East for 100 ms.
    for (let i = 0; i < 25; i++, t += 4000) diag.sample(1, 0, t);
    // Snap back across center to 28% West for 16 ms, then settle at 2% East.
    diag.sample(0.15, 0, (t += 4000));
    diag.sample(-0.28, 0, (t += 4000));
    diag.sample(-0.22, 0, (t += 4000));
    diag.sample(-0.08, 0, (t += 4000));
    for (let i = 0; i < 80; i++, t += 4000) diag.sample(0.02, 0, t);

    expect(diag.latestSnapback).toBeCloseTo(0.28, 3);
    expect(diag.maxSnapback).toBeCloseTo(0.28, 3);

    // Deliberate opposite full flick right after a push should NOT inflate snapback.
    const deliberate = new StickDiagnostics();
    t = 0;
    for (let i = 0; i < 25; i++, t += 4000) deliberate.sample(1, 0, t);
    deliberate.sample(0.1, 0, (t += 4000));
    for (let i = 0; i < 30; i++, t += 4000) deliberate.sample(-0.95, 0, t);
    for (let i = 0; i < 80; i++, t += 4000) deliberate.sample(0, 0, t);
    expect(deliberate.maxSnapback).toBe(0);
  });

  it('tracks 8-direction push coverage synced with RestTrace releases', () => {
    const trace = new RestTrace();
    const diag = new StickDiagnostics();
    let t = 0;
    const dirs: [number, number][] = [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0]
    ];
    for (const [px, py] of dirs) {
      for (let i = 0; i < 40; i++, t += 4000) {
        trace.sample(px, py, t);
        diag.sample(px, py, t);
      }
      for (let i = 0; i < 250; i++, t += 4000) {
        const rx = 0.02 + 0.002 * Math.sin(i);
        trace.sample(rx, 0, t);
        diag.sample(rx, 0, t);
      }
      diag.syncReleases(trace.measure(t));
    }
    expect(diag.paired).toHaveLength(4);
    expect(diag.paired.map((p) => p.pushDir)).toEqual(['n', 'e', 's', 'w']);
    expect(diag.sectors.filter((s) => s.count > 0)).toHaveLength(4);
    expect(diag.diagnosis(trace.measure(t)).kind).toBe('healthy');
  });

  it('classifies all root-cause failure modes accurately', () => {
    expect(diagnoseStick([makeRelease('n', 0.08, 0)], undefined).kind).toBe('need_more');
    expect(
      diagnoseStick(
        [
          makeRelease('n', 0.01, 0),
          makeRelease('n', 0.01, 0),
          makeRelease('s', 0.01, 0),
          makeRelease('s', 0.01, 0)
        ],
        undefined
      ).kind
    ).toBe('need_more');

    // Healthy centering.
    expect(
      diagnoseStick(
        [
          makeRelease('n', 0.01, -0.01),
          makeRelease('e', 0.015, 0),
          makeRelease('s', 0, 0.012),
          makeRelease('w', -0.01, 0)
        ],
        undefined
      ).kind
    ).toBe('healthy');

    // Center calibration offset: tight cluster at 9% East regardless of push direction.
    const cal = diagnoseStick(
      [
        makeRelease('n', 0.09, 0.002),
        makeRelease('e', 0.094, -0.001),
        makeRelease('s', 0.088, 0.003),
        makeRelease('w', 0.091, 0)
      ],
      undefined
    );
    expect(cal.kind).toBe('calibration');
    expect(cal.offsetDir).toBe('e');

    // Weak centering spring / hysteresis: stops short toward whichever direction was pushed.
    const spring = diagnoseStick(
      [
        makeRelease('n', 0, -0.075),
        makeRelease('e', 0.08, 0),
        makeRelease('s', 0, 0.078),
        makeRelease('w', -0.072, 0)
      ],
      undefined
    );
    expect(spring.kind).toBe('spring');

    // Carbon track wear / dust: elevated resting jitter.
    const wear = diagnoseStick(
      [
        makeRelease('n', 0.05, 0.01, 0.018),
        makeRelease('e', 0.09, -0.02, 0.015),
        makeRelease('s', 0.06, 0.03, 0.016),
        makeRelease('w', 0.07, -0.01, 0.014)
      ],
      undefined
    );
    expect(wear.kind).toBe('wear');

    // Mechanical snag: clean returns everywhere except one severe outlier from West.
    const snag = diagnoseStick(
      [
        makeRelease('n', 0.01, 0),
        makeRelease('e', 0.012, 0),
        makeRelease('s', 0.008, 0),
        makeRelease('w', -0.14, 0.01)
      ],
      undefined
    );
    expect(snag.kind).toBe('snag');
    expect(snag.worstDir).toBe('w');
  });

  it('builds rolling oscilloscope polyline paths and peak-to-peak noise', () => {
    const diag = new StickDiagnostics();
    // Before the ring buffer fills, waves right-align to x = width so new samples enter from the right.
    for (let i = 0; i < 10; i++) {
      diag.sample(0.5 * Math.sin(i / 2), 0, i * WAVE_STEP_US);
    }
    const partial = diag.wavePaths(240, 68);
    const partialPts = partial.xPath.split(' ');
    expect(partialPts).toHaveLength(10);
    expect(Number(partialPts[partialPts.length - 1].split(',')[0])).toBeCloseTo(240, 1);
    expect(Number(partialPts[0].split(',')[0])).toBeGreaterThan(200);

    for (let i = 10; i < WAVE_POINTS + 10; i++) {
      diag.sample(0.02 * Math.sin(i / 5), -0.01 * Math.cos(i / 5), i * WAVE_STEP_US);
    }
    expect(diag.waveCount).toBe(WAVE_POINTS);
    const wave = diag.wavePaths(240, 68);
    expect(wave.xPath.split(' ')).toHaveLength(WAVE_POINTS);
    expect(wave.yPath.split(' ')).toHaveLength(WAVE_POINTS);
    expect(wave.peakToPeak).toBeCloseTo(0.04, 2);

    diag.reset();
    expect(diag.waveCount).toBe(0);
    expect(diag.paired).toHaveLength(0);
  });
});
