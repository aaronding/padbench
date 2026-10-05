import { describe, expect, it } from 'vitest';
import { KERB, nowhere, PIECES, ROAD_HALF, START_AT, Track, type Piece } from './track';

const track = new Track();
const DEGREES = 180 / Math.PI;

/** The point `d` metres left of point `i`'s middle. */
function across(i: number, d: number): { x: number; z: number } {
  const out = { x: 0, y: 0, z: 0 };
  track.pointAt(i, d, out);
  return out;
}

describe('the circuit', () => {
  it('closes on itself, turning once round, about 2.4 km long', () => {
    const last = track.count - 1;
    expect(Math.hypot(track.x[0] - track.x[last], track.z[0] - track.z[last])).toBeCloseTo(
      track.spacing,
      2
    );
    expect((track.heading[last] - track.heading[0]) * DEGREES).toBeCloseTo(-360, 0);
    expect(track.length).toBeGreaterThan(2350);
    expect(track.length).toBeLessThan(2550);
    expect(track.spacing).toBeCloseTo(1, 2);
  });

  it('has the corners its plan names: a hairpin, banking at 10°, and camber falling away', () => {
    let tightest = 0;
    let mostBank = 0;
    let fallsAway = false;
    for (let i = 0; i < track.count; i++) {
      const k = track.curvature[i];
      tightest = Math.max(tightest, Math.abs(k));
      // Banked into a corner raises its outside: the left of a right-hander, which turns with
      // negative curvature.
      const into = -Math.sign(k) * track.roll[i] * DEGREES;
      mostBank = Math.max(mostBank, into);
      if (Math.abs(k) > 1 / 60 && into < -1.5) fallsAway = true;
    }
    expect(1 / tightest).toBeCloseTo(16, 0);
    expect(mostBank).toBeCloseTo(10, 1);
    expect(fallsAway).toBe(true);
    const turned = PIECES.reduce((sum, p) => sum + ('turn' in p ? p.turn : 0), 0);
    expect(turned).toBe(-360);
  });

  it('keeps every barrier inside its corner, and every part of the circuit clear of the others', () => {
    for (let i = 0; i < track.count; i++) {
      const k = track.curvature[i];
      if (k > 0) expect(track.barrierLeft[i]).toBeLessThan(1 / k);
      if (k < 0) expect(track.barrierRight[i]).toBeLessThan(-1 / k);
      expect(Math.min(track.barrierLeft[i], track.barrierRight[i])).toBeGreaterThanOrEqual(
        ROAD_HALF + KERB
      );
    }
    // Two points more than a corner apart round the circuit, facing each other, have room between
    // their barriers.
    let least = Infinity;
    for (let i = 0; i < track.count; i += 3) {
      for (let j = i + 3; j < track.count; j += 3) {
        const apart = Math.min(j - i, track.count - (j - i)) * track.spacing;
        if (apart < 150) continue;
        const dx = track.x[j] - track.x[i];
        const dz = track.z[j] - track.z[i];
        const towardsJ = dx * -Math.cos(track.heading[i]) + dz * Math.sin(track.heading[i]);
        const towardsI = -dx * -Math.cos(track.heading[j]) - dz * Math.sin(track.heading[j]);
        const reach =
          (towardsJ > 0 ? track.barrierLeft[i] : track.barrierRight[i]) +
          (towardsI > 0 ? track.barrierLeft[j] : track.barrierRight[j]);
        least = Math.min(least, Math.hypot(dx, dz) - reach);
      }
    }
    expect(least).toBeGreaterThan(5);
  });

  it('finds where a point is across it, from where it was last or from anywhere', () => {
    const where = nowhere();
    for (let i = 0; i < track.count; i += 11) {
      for (const d of [-12, -6.5, 0, 3, 7]) {
        if (d > track.barrierLeft[i] || -d > track.barrierRight[i]) continue;
        const { x, z } = across(i, d);
        where.index = i + 4;
        track.place(x, z, where);
        expect(
          Math.min(Math.abs(where.index - i), track.count - Math.abs(where.index - i))
        ).toBeLessThanOrEqual(1);
        expect(where.d).toBeCloseTo(d, 1);
      }
    }
    // Far from where it was last, it looks everywhere.
    const { x, z } = across(1200, 2);
    where.index = 0;
    track.place(x, z, where);
    expect(where.index).toBeGreaterThanOrEqual(1199);
    expect(where.index).toBeLessThanOrEqual(1201);
  });

  it('is road in its middle, kerbs through its corners, and grass beyond', () => {
    const corner = track.curvature.findIndex((k) => Math.abs(k) > 1 / 20);
    const straight = track.indexAt(START_AT);
    expect(track.surfaceAt(corner, 0)).toBe('road');
    expect(track.surfaceAt(corner, ROAD_HALF - 0.1)).toBe('road');
    expect(track.surfaceAt(corner, ROAD_HALF + KERB / 2)).toBe('kerb');
    expect(track.surfaceAt(corner, -(ROAD_HALF + KERB / 2))).toBe('kerb');
    expect(track.surfaceAt(corner, ROAD_HALF + KERB + 1)).toBe('grass');
    expect(track.surfaceAt(straight, ROAD_HALF + KERB / 2)).toBe('grass');
  });

  it('tilts the road and its kerbs, the low edge at the ground and the grass level beyond', () => {
    let banked = 0;
    for (let i = 0; i < track.count; i++) if (track.roll[i] > track.roll[banked]) banked = i;
    const edge = ROAD_HALF + KERB;
    // The banked right-hander raises its left, outside edge.
    expect(track.heightAt(banked, -edge)).toBeCloseTo(0, 6);
    expect(track.heightAt(banked, edge)).toBeCloseTo(2 * edge * Math.tan(10 / DEGREES), 2);
    expect(track.heightAt(banked, edge + 6)).toBe(track.heightAt(banked, edge));
    expect(track.heightAt(banked, -edge - 6)).toBe(track.heightAt(banked, -edge));
    const flat = track.indexAt(START_AT);
    expect(track.heightAt(flat, 4)).toBeCloseTo(0, 9);
  });

  it('refuses pieces that cannot close', () => {
    const parallel: Piece[] = [
      { straight: 100 },
      { turn: 180, radius: 40, spiral: 10 },
      { straight: 'fit' },
      { turn: 180, radius: 40, spiral: 10 },
      { straight: 'fit' }
    ];
    expect(() => new Track(parallel)).toThrow();
    const short: Piece[] = [
      { straight: 'fit' },
      { turn: -90, radius: 40, spiral: 10 },
      { straight: 'fit' },
      { turn: -90, radius: 40, spiral: 10 }
    ];
    expect(() => new Track(short)).toThrow();
  });
});
