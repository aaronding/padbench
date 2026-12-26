import { describe, expect, it } from 'vitest';
import { driftHigh, RestTrace, STILL_US, STILL_WITHIN } from './rest';

/** Feeds `trace` a reading every `step` µs from `from` up to `to`, at `at(t)`. */
function feed(
  trace: RestTrace,
  from: number,
  to: number,
  step: number,
  at: (t: number) => [number, number]
): number {
  for (let t = from; t < to; t += step) trace.sample(...at(t), t);
  return to;
}

/** A small wander, the same for every run: ±0.4% on each axis by default, so its standard
 * deviation over both axes together is 0.4%. */
const wobble = (t: number, x: number, y: number, by = 0.004): [number, number] => [
  x + by * Math.sin(t / 7919),
  y + by * Math.cos(t / 6007)
];

/** Feeds `trace` a reading every `step` µs, as `feed` does, and asks it at every 60 Hz frame on
 * the way, as the stick circle does. */
function feedAsked(
  trace: RestTrace,
  from: number,
  to: number,
  step: number,
  at: (t: number) => [number, number]
): number {
  let frame = Math.ceil(from / 16_667) * 16_667;
  for (let t = from; t < to; t += step) {
    for (; frame <= t; frame += 16_667) trace.measure(frame);
    trace.sample(...at(t), t);
  }
  return to;
}

/** Pushes a stick from where it is to full travel right and holds it there, then lets it spring
 * back to (x, y) and rest there for `rest` µs, readings 4 ms apart. */
function release(trace: RestTrace, t: number, x: number, y: number, rest = 1_000_000): number {
  t = feed(trace, t, t + 150_000, 4000, () => [1, 0]);
  return feed(trace, t, t + rest, 4000, (at) => wobble(at, x, y));
}

describe('RestTrace', () => {
  it('measures where a stick rests after springing back, once it has been still a moment', () => {
    const trace = new RestTrace();
    let t = feed(trace, 0, 150_000, 4000, () => [1, 0]);
    t = feed(trace, t, t + STILL_US - 20_000, 4000, (at) => wobble(at, 0.03, 0));
    expect(trace.measure(t)).toBeUndefined();
    t = feed(trace, t, t + 400_000, 4000, (at) => wobble(at, 0.03, 0));
    const rest = trace.measure(t)!;
    expect(rest.releases).toBe(1);
    expect(rest.latest.offset).toBeCloseTo(0.03, 2);
    // The standard deviation of both axes together.
    expect(rest.latest.wander).toBeCloseTo(0.004, 3);
    expect(rest.drift).toBeCloseTo(0.03, 2);
    expect(rest.radius).toBeCloseTo(0.03 + 3 * 0.004, 3);
  });

  it('never counts the way out of a push, however slowly the stick leaves', () => {
    const trace = new RestTrace();
    let t = release(trace, 0, 0.01, 0);
    // Pushed out over half a second, through every point up to the edge.
    t = feed(trace, t, t + 500_000, 4000, (at) => [(at - t) / 500_000, 0]);
    t = release(trace, t, 0.01, 0);
    const rest = trace.measure(t)!;
    expect(rest.releases).toBe(2);
    expect(rest.drift).toBeLessThan(0.015);
  });

  it('never counts a thumb resting on the stick, which it did not spring back to', () => {
    const trace = new RestTrace();
    let t = release(trace, 0, 0.02, 0);
    // Eased from rest to 12% by a thumb over a second, and held there for three.
    t = feed(trace, t, t + 1_000_000, 4000, (at) => [0.02 + (0.1 * (at - t)) / 1_000_000, 0]);
    t = feed(trace, t, t + 3_000_000, 4000, (at) => wobble(at, 0.12, 0));
    expect(trace.measure(t)!.drift).toBeCloseTo(0.02, 2);
  });

  it('takes the furthest release, or the second furthest once there are three', () => {
    const trace = new RestTrace();
    let t = release(trace, 0, 0.02, 0);
    t = release(trace, t, 0, 0.06);
    expect(trace.measure(t)!.drift).toBeCloseTo(0.06, 2);
    expect(trace.measure(t)!.settled).toMatchObject({
      x: expect.closeTo(0, 2),
      y: expect.closeTo(0.06, 2),
      offset: expect.closeTo(0.06, 2)
    });
    t = release(trace, t, 0.03, 0);
    const rest = trace.measure(t)!;
    expect(rest.releases).toBe(3);
    expect(rest.drift).toBeCloseTo(0.03, 2);
    expect(rest.latest.offset).toBeCloseTo(0.03, 2);
    expect(rest.settled.x).toBeCloseTo(0.03, 2);
    // Pushed again, so the third is kept and none is going on: still the second furthest.
    t = feed(trace, t, t + 150_000, 4000, () => [1, 0]);
    expect(trace.measure(t)).toMatchObject({ releases: 3, drift: expect.closeTo(0.03, 2) });

    // Governing release keeps its own direction and wander even when the latest release is elsewhere.
    const mixed = new RestTrace();
    let m = release(mixed, 0, 0.18, 0);
    m = release(mixed, m, -0.06, 0);
    m = release(mixed, m, 0.02, 0);
    const settled = mixed.measure(m)!;
    expect(settled.releases).toBe(3);
    expect(settled.drift).toBeCloseTo(0.06, 2);
    expect(settled.latest.x).toBeCloseTo(0.02, 2);
    expect(settled.settled.x).toBeCloseTo(-0.06, 2);
    expect(settled.settled.y).toBeCloseTo(0, 2);
    expect(settled.settled.offset).toBeCloseTo(0.06, 2);
  });

  it('reads a drift past 10% as high only once two releases agree on it', () => {
    const trace = new RestTrace();
    let t = release(trace, 0, 0.15, 0);
    // One release alone may have been a thumb.
    expect(trace.measure(t)).toMatchObject({ releases: 1, agreed: false });
    expect(driftHigh(trace.measure(t)!)).toBe(false);
    // A second further than 2% from it does not agree...
    t = release(trace, t, 0.12, 0);
    expect(trace.measure(t)).toMatchObject({ releases: 2, agreed: false });
    // ...one within 2% does, and from three the second furthest agrees by itself.
    t = release(trace, t, 0, 0.14);
    expect(trace.measure(t)).toMatchObject({ releases: 3, agreed: true });
    expect(trace.measure(t)!.drift).toBeCloseTo(0.14, 2);
    expect(driftHigh(trace.measure(t)!)).toBe(true);

    // Agreed but within 10% is no fault; nor is an untouched stick, however far off.
    const low = new RestTrace();
    t = release(low, 0, 0.08, 0);
    t = release(low, t, 0.07, 0);
    expect(low.measure(t)).toMatchObject({ agreed: true });
    expect(driftHigh(low.measure(t)!)).toBe(false);
    const untouched = new RestTrace();
    t = feed(untouched, 0, 1_000_000, 4000, (at) => wobble(at, 0.2, 0));
    expect(untouched.measure(t)).toMatchObject({ releases: 0, agreed: false });
    // Judged on the figure shown, to a tenth of a percent: 10.04% shows as 10%, which is not past.
    const measure = trace.measure(t)!;
    expect(driftHigh({ ...measure, drift: 0.1004 })).toBe(false);
    expect(driftHigh({ ...measure, drift: 0.1005 })).toBe(true);
  });

  it('reads as at rest within its drift and three times the median wander of its releases', () => {
    const trace = new RestTrace();
    let t = 0;
    // Five releases to the same place, wandering 0.6%, 0.2%, 2%, 0.8% and 0.4%.
    for (const by of [0.006, 0.002, 0.02, 0.008, 0.004]) {
      t = feed(trace, t, t + 150_000, 4000, () => [1, 0]);
      t = feed(trace, t, t + 1_000_000, 4000, (at) => wobble(at, 0.02, 0, by));
    }
    const rest = trace.measure(t)!;
    expect(rest.releases).toBe(5);
    expect(rest.latest.wander).toBeCloseTo(0.004, 3);
    expect(rest.radius).toBeCloseTo(rest.drift + 3 * 0.006, 3);
  });

  it('gives nothing for a stick that has only read centre, which may not be reading', () => {
    const trace = new RestTrace();
    feed(trace, 0, 2_000_000, 4000, () => [0, 0]);
    expect(trace.measure(2_000_000)).toBeUndefined();
  });

  it('takes an untouched stick as at rest until it makes a release', () => {
    const trace = new RestTrace();
    let t = feed(trace, 0, 1_000_000, 4000, (at) => wobble(at, 0.05, 0));
    expect(trace.measure(t)).toMatchObject({ releases: 0, drift: expect.closeTo(0.05, 2) });
    t = release(trace, t, 0.01, 0);
    expect(trace.measure(t)).toMatchObject({ releases: 1, drift: expect.closeTo(0.01, 2) });
  });

  it('measures a stick that sends nothing while it rests, as the Gamepad API does', () => {
    const trace = new RestTrace();
    trace.sample(1, 0, 0);
    trace.sample(0.04, 0, 16_667);
    expect(trace.measure(100_000)).toBeUndefined();
    expect(trace.measure(16_667 + STILL_US + 100_000)!.drift).toBeCloseTo(0.04, 5);
  });

  it('counts a push held without a row, as the stick was past 30% until it came back', () => {
    const trace = new RestTrace();
    // Held at the edge for half a second, reading exactly the same, so no row came.
    trace.sample(1, 0, 0);
    trace.sample(0.03, 0, 500_000);
    expect(trace.measure(500_000 + STILL_US + 200_000)).toMatchObject({
      releases: 1,
      drift: expect.closeTo(0.03, 5)
    });
  });

  it('gives the same answer whenever it is asked, and counts a long wait whole', () => {
    const often = new RestTrace();
    const once = new RestTrace();
    for (const trace of [often, once]) {
      trace.sample(1, 0, 0);
      trace.sample(0.02, 0, 10_000);
      trace.sample(0.03, 0, 3_490_000);
    }
    for (let t = 0; t < 4_490_000; t += 16_667) often.measure(t);
    // 3.48 s at 2%, then 3% for a second, less the eighth of a second left out.
    for (const trace of [often, once]) {
      expect(trace.measure(4_490_000)).toMatchObject({
        releases: 1,
        latest: { offset: expect.closeTo(0.022, 4) }
      });
    }
  });

  it('shows a release only once it would be kept, so a short rest never shows', () => {
    const trace = new RestTrace();
    let t = feed(trace, 0, 150_000, 4000, () => [1, 0]);
    // At rest for 260 ms, then pushed again, asked each time.
    for (const end = t + 410_000; t < end; t += 4000) {
      const [x, y] = end - t > 150_000 ? wobble(t, 0.05, 0) : [1, 0];
      trace.sample(x, y, t);
      expect(trace.measure(t)).toBeUndefined();
    }
  });

  it('reads as at rest never past the quarter of its travel a still stick keeps within', () => {
    const trace = new RestTrace();
    let t = feed(trace, 0, 150_000, 4000, () => [1, 0]);
    // Settled at 20%, jumping 2.5% either way on each axis.
    const jumpy = (at: number) => Math.sign(Math.sin(at / 7919)) * 0.025;
    t = feed(trace, t, t + 1_000_000, 4000, (at) => [0.2 + jumpy(at), jumpy(at + 3000)]);
    const rest = trace.measure(t)!;
    expect(rest.drift + 3 * rest.latest.wander).toBeGreaterThan(STILL_WITHIN);
    expect(rest.radius).toBe(STILL_WITHIN);
  });

  it('counts one push as one release, even when the stretch after it breaks and opens again', () => {
    const trace = new RestTrace();
    let t = feed(trace, 0, 150_000, 4000, () => [1, 0]);
    // Settling from 5% to centre over 600 ms, too slowly for the window, too far for one stretch.
    t = feed(trace, t, t + 600_000, 4000, (at) => [0.05 - (0.05 * (at - t)) / 600_000, 0]);
    t = feed(trace, t, t + 1_000_000, 4000, () => [0, 0]);
    expect(trace.measure(t)!.releases).toBe(1);
  });

  it('counts a push held across a reset as a release', () => {
    const trace = new RestTrace();
    trace.sample(1, 0, 0);
    trace.measure(100_000);
    trace.reset();
    trace.sample(0.03, 0, 500_000);
    expect(trace.measure(1_000_000)).toMatchObject({ releases: 1 });
  });

  it('keeps to the present rows that come after a later time was asked for', () => {
    const trace = new RestTrace();
    const at = (t: number): [number, number] =>
      t >= 1_000_000 && t < 1_220_000 ? [1, 0] : [0.02, 0.01];
    let row = 0;
    const rows = (to: number) => {
      for (; row < to; row += 4000) trace.sample(...at(row), row);
    };
    for (let frame = 0; frame < 3_000_000; frame += 16_667) {
      // The page stalls from 1.27 s: the frame after it asks before the rows sent meanwhile.
      if (frame < 1_270_000 || frame > 1_490_000) rows(frame);
      const rest = trace.measure(frame);
      if (rest) expect(rest.drift).toBeLessThan(0.03);
    }
    expect(trace.measure(3_000_000)).toMatchObject({
      releases: 1,
      drift: expect.closeTo(Math.hypot(0.02, 0.01), 3)
    });
  });

  it('takes a creeping stick as moving, not still', () => {
    const trace = new RestTrace();
    let t = release(trace, 0, 0.01, 0);
    // Creeping from 1% to 21% over three seconds, never faster than 7% a second.
    t = feed(trace, t, t + 3_000_000, 4000, (at) => [0.01 + (0.2 * (at - t)) / 3_000_000, 0]);
    expect(trace.measure(t)!.drift).toBeCloseTo(0.01, 2);
  });

  it('measures again after a reset, from a stick still now as though untouched', () => {
    const trace = new RestTrace();
    let t = release(trace, 0, 0, 0.08);
    t = release(trace, t, 0.02, 0);
    expect(trace.measure(t)!.drift).toBeCloseTo(0.08, 2);
    trace.reset();
    t = feed(trace, t, t + 500_000, 4000, (at) => wobble(at, 0.02, 0));
    expect(trace.measure(t)).toMatchObject({ releases: 0, drift: expect.closeTo(0.02, 2) });
  });

  it('measures on a clock that runs from below zero, as page times may', () => {
    const trace = new RestTrace();
    const t = release(trace, -3_000_000, 0.02, 0);
    expect(trace.measure(t)!.drift).toBeCloseTo(0.02, 2);
  });

  it('counts a release that rings before it settles, as a stick on its spring does', () => {
    const trace = new RestTrace();
    let t = feed(trace, 0, 150_000, 4000, () => [1, 0]);
    // Through centre and back, dying away over 80 ms, then at rest at 2%.
    const from = t;
    const ring = (at: number) => Math.exp(-(at - from) / 15_000);
    t = feed(trace, t, t + 80_000, 2000, (at) => [
      0.02 + 0.2 * ring(at) * Math.cos((2 * Math.PI * (at - from)) / 25_000),
      0
    ]);
    t = feed(trace, t, t + 1_000_000, 4000, (at) => wobble(at, 0.02, 0));
    expect(trace.measure(t)).toMatchObject({ releases: 1, drift: expect.closeTo(0.02, 2) });
  });

  it('never counts a thumb that catches the stick on its way back and holds it', () => {
    const trace = new RestTrace();
    let t = release(trace, 0, 0.01, 0);
    t = feed(trace, t, t + 150_000, 4000, () => [1, 0]);
    // Back at rest for a fifth of a second, too short to keep, then eased out to 10% and held.
    t = feed(trace, t, t + 200_000, 4000, (at) => wobble(at, 0.01, 0));
    const from = t;
    t = feed(trace, t, t + 100_000, 4000, (at) => [0.01 + (0.09 * (at - from)) / 100_000, 0]);
    t = feed(trace, t, t + 2_000_000, 4000, (at) => wobble(at, 0.1, 0));
    expect(trace.measure(t)).toMatchObject({ releases: 1, drift: expect.closeTo(0.01, 2) });
  });

  it('never counts a stick wiggled inside the ring, or gliding back, as resting there', () => {
    const wiggled = new RestTrace();
    let t = release(wiggled, 0, 0.02, 0);
    t = feed(wiggled, t, t + 150_000, 4000, () => [1, 0]);
    // Wiggled 12% either way eight times a second: each half of the window averages centre.
    const from = t;
    t = feed(wiggled, t, t + 1_000_000, 4000, (at) => [
      0.12 * Math.sin((2 * Math.PI * 8 * (at - from)) / 1e6),
      0
    ]);
    expect(wiggled.measure(t)).toMatchObject({
      releases: 1,
      latest: { offset: expect.closeTo(0.02, 2) }
    });

    const glided = new RestTrace();
    t = release(glided, 0, 0.02, 0);
    t = feed(glided, t, t + 150_000, 4000, () => [1, 0]);
    // Back to 20% at once, then gliding home at 15% a second.
    const glide = t;
    t = feed(glided, t, t + 1_200_000, 4000, (at) => [0.2 - (0.15 * (at - glide)) / 1e6, 0]);
    expect(glided.measure(t)!.drift).toBeCloseTo(0.02, 2);
  });

  it('counts a flick past 30% however short, at every phase against the buckets', () => {
    for (let phase = 0; phase < 10_000; phase += 1000) {
      const trace = new RestTrace();
      let t = release(trace, 0, 0.01, 0);
      t = feedAsked(trace, t, t + 100_000 + phase, 1000, (at) => wobble(at, 0.01, 0));
      // Past 30% for 4 ms, rows 1 ms apart.
      t = feedAsked(trace, t, t + 4000, 1000, () => [1, 0]);
      t = feedAsked(trace, t, t + 1_000_000, 1000, (at) => wobble(at, 0.05, 0));
      expect(trace.measure(t)).toMatchObject({
        releases: 2,
        latest: { offset: expect.closeTo(0.05, 2) }
      });
    }
  });

  it('counts a push whose rows all come late, after a stall', () => {
    const trace = new RestTrace();
    let t = release(trace, 0, 0.02, 0);
    // A frame asks at 1.5 s before the rows sent since 1.15 s have come: a push, then 6%.
    trace.measure(t + 350_000);
    t = feed(trace, t, t + 100_000, 4000, (at) => wobble(at, 0.02, 0));
    t = feed(trace, t, t + 100_000, 4000, () => [1, 0]);
    t = feed(trace, t, t + 1_300_000, 4000, (at) => wobble(at, 0.06, 0));
    expect(trace.measure(t)).toMatchObject({ releases: 2, drift: expect.closeTo(0.06, 2) });
  });

  it('reads an untouched stick as at rest never past the quarter of its travel either', () => {
    const trace = new RestTrace();
    const jumpy = (at: number) => Math.sign(Math.sin(at / 7919)) * 0.025;
    const t = feed(trace, 0, 1_000_000, 4000, (at) => [0.2 + jumpy(at), jumpy(at + 3000)]);
    const rest = trace.measure(t)!;
    expect(rest.releases).toBe(0);
    expect(rest.drift + 3 * rest.latest.wander).toBeGreaterThan(STILL_WITHIN);
    expect(rest.radius).toBe(STILL_WITHIN);
  });

  it('measures a fast pad as it does a slow one', () => {
    const slow = new RestTrace();
    const fast = new RestTrace();
    release(slow, 0, 0.03, 0.01);
    feed(fast, 0, 150_000, 125, () => [1, 0]);
    const t = feed(fast, 150_000, 1_150_000, 125, (at) => wobble(at, 0.03, 0.01));
    expect(fast.measure(t)!.drift).toBeCloseTo(slow.measure(t)!.drift, 3);
  });

  it('keeps the latest 40 completed releases with x/y positions in chronological order', () => {
    const trace = new RestTrace();
    let t = 0;
    for (let i = 1; i <= 45; i++) {
      const x = 0.004 * (i % 10) + 0.01;
      const y = -0.002 * (i % 7);
      t = release(trace, t, x, y);
    }
    // Push once more so the 45th release closes and joins history.
    t = feed(trace, t, t + 200_000, 4000, () => [1, 0]);
    const measured = trace.measure(t)!;
    expect(measured.releases).toBe(45);
    expect(measured.ongoing).toBe(false);
    expect(trace.historyCount).toBe(45);
    // Entry 0 in the 40-slot window corresponds to release #6 (45 - 40 + 1) at slot 45 % 40 = 5.
    const oldest = (45 % 40) * 4;
    expect(trace.historyBuffer[oldest]).toBeCloseTo(0.004 * (6 % 10) + 0.01, 2);
    expect(trace.historyBuffer[oldest + 1]).toBeCloseTo(-0.002 * (6 % 7), 2);
    // Latest entry corresponds to release #45 at slot 44 % 40 = 4.
    const newest = (44 % 40) * 4;
    expect(trace.historyBuffer[newest]).toBeCloseTo(0.004 * (45 % 10) + 0.01, 2);
    expect(trace.historyBuffer[newest + 1]).toBeCloseTo(-0.002 * (45 % 7), 2);

    const beforeReset = trace.historyVersion;
    trace.reset();
    expect(trace.historyVersion).toBeGreaterThan(beforeReset);
    expect(trace.historyCount).toBe(0);
  });
});
