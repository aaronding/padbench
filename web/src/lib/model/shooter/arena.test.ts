import { describe, expect, it } from 'vitest';
import {
  BLOCKS,
  BOT_RADIUS,
  castRay,
  cellOf,
  cellX,
  cellZ,
  CELLS,
  clearLine,
  Grid,
  grounded,
  HALF,
  PATROL,
  rayBox,
  rise,
  slide,
  SPAWNS,
  START,
  type Block,
  type Body
} from './arena';

const body = (x: number, z: number, y = 0): Body => ({ x, y, z, radius: 0.3, height: 1.8 });

/** A box standing alone, for tests that need no arena round it. */
const box: Block = { kind: 'crate', x0: 0, y0: 0, z0: 0, x1: 1, y1: 1, z1: 1 };

describe('moving a body', () => {
  it('stops at a block it walks into, and slides along it', () => {
    const b = body(-1, 0.5);
    expect(slide(b, 0.9, 0, [box])).toBe(true);
    expect(b.x).toBeCloseTo(-0.3);
    // Into the block's face and along it at once: only the way along it moves.
    expect(slide(b, 0.2, 0.3, [box])).toBe(true);
    expect(b.x).toBeCloseTo(-0.3);
    expect(b.z).toBeCloseTo(0.8);
  });

  it('passes a block it only grazes, and one it stands on', () => {
    const beside = body(-0.3, -0.3);
    expect(slide(beside, 0, 2, [box])).toBe(false);
    expect(beside.z).toBeCloseTo(1.7);
    const clear = body(-0.31, -1);
    expect(slide(clear, 0, 3, [box])).toBe(false);
    expect(clear.z).toBeCloseTo(2);
    const on = body(0.5, 0.5, 1);
    expect(slide(on, 0.2, 0, [box])).toBe(false);
  });

  it('lands on the floor and on a block, and bumps its head under one', () => {
    const falling = body(-2, -2, 0.5);
    expect(rise(falling, -0.6, [box])).toBe('ground');
    expect(falling.y).toBe(0);
    const above = body(0.5, 0.5, 1.1);
    expect(rise(above, -0.2, [box])).toBe('ground');
    expect(above.y).toBe(1);
    expect(grounded(above, [box])).toBe(true);
    const lid: Block = { ...box, y0: 2, y1: 3 };
    const under = body(0.5, 0.5, 0.1);
    expect(rise(under, 0.2, [lid])).toBe('head');
    expect(under.y).toBeCloseTo(0.2);
    expect(grounded(body(3, 3, 0.4), [box])).toBe(false);
  });

  it('keeps the player inside the arena, whichever way it walks', () => {
    const b = body(START.x, START.z);
    for (let k = 0; k < 100; k++) slide(b, 0, 0.5);
    expect(b.z).toBeCloseTo(HALF - 0.3);
    for (let k = 0; k < 100; k++) slide(b, 0.5, 0);
    expect(b.x).toBeCloseTo(HALF - 0.3);
  });
});

describe('rays', () => {
  it('enter a box where they meet it, from in front, and never behind', () => {
    expect(rayBox(-2, 0.5, 0.5, 1, 0, 0, 0, 0, 0, 1, 1, 1)).toBeCloseTo(2);
    expect(rayBox(-2, 0.5, 0.5, -1, 0, 0, 0, 0, 0, 1, 1, 1)).toBe(Infinity);
    expect(rayBox(-2, 2, 0.5, 1, 0, 0, 0, 0, 0, 1, 1, 1)).toBe(Infinity);
    expect(rayBox(0.5, 0.5, 0.5, 0, 0, 1, 0, 0, 0, 1, 1, 1)).toBe(0);
    const d = Math.SQRT1_2;
    expect(rayBox(-1, 0.5, -1, d, 0, d, 0, 0, 0, 1, 1, 1)).toBeCloseTo(Math.SQRT2);
  });

  it('meet the first block on their line, or the floor', () => {
    const met: { block: Block | 'floor' | undefined } = { block: undefined };
    // From the start, looking straight ahead at eye height, the far wall.
    const far = castRay(START.x, 1.6, START.z, 0, 0, -1, 100, met);
    expect(far).toBeCloseTo(START.z - -HALF);
    expect(met.block).toMatchObject({ kind: 'wall' });
    expect(castRay(0, 1.6, 0, 0, -1, 0, 100, met)).toBeCloseTo(1.6);
    expect(met.block).toBe('floor');
    // Short of its reach, it meets nothing.
    expect(castRay(START.x, 1.6, START.z, 0, 0, -1, 5)).toBe(Infinity);
  });

  it('tell whether anything stands between two points', () => {
    // A pillar stands between these two.
    expect(clearLine(-10, 1.6, -10, -6, 1.6, -6)).toBe(false);
    expect(clearLine(START.x, 1.6, START.z, START.x, 1.6, START.z - 5)).toBe(true);
    // Over a low wall, a head sees what a knee does not.
    expect(clearLine(-3, 1.6, 0, -3, 1.6, 5)).toBe(true);
    expect(clearLine(-3, 0.5, 0, -3, 0.5, 5)).toBe(false);
  });
});

describe('the bots grid', () => {
  const grid = new Grid();
  const path = new Int32Array(256);

  it('keeps a bot out of every block, the platforms included', () => {
    for (let cell = 0; cell < CELLS * CELLS; cell++) {
      if (!grid.open[cell]) continue;
      const b = { x: cellX(cell), y: 0, z: cellZ(cell), radius: BOT_RADIUS, height: 1.77 };
      expect(slide(b, 1e-3, 0)).toBe(false);
    }
    expect(grid.open[cellOf(14, -14)]).toBe(0);
    expect(grid.open[cellOf(START.x, START.z)]).toBe(1);
  });

  it('has room where the player starts and where the bots come in and patrol', () => {
    for (const { x, z } of [START, ...SPAWNS, ...PATROL]) expect(grid.open[cellOf(x, z)]).toBe(1);
  });

  it('finds a way round a block, through open cells only, pulled straight where it can', () => {
    // From one side of the low wall south of the middle to the other.
    const steps = grid.find(-3.5, 1.5, -3.5, 3.5, path);
    expect(steps).toBeGreaterThan(1);
    let x = -3.5;
    let z = 1.5;
    for (const cell of path.subarray(0, steps)) {
      expect(grid.straight(x, z, cellX(cell), cellZ(cell))).toBe(true);
      x = cellX(cell);
      z = cellZ(cell);
    }
    expect(cellOf(x, z)).toBe(cellOf(-3.5, 3.5));
    // In the open, one straight walk.
    expect(grid.find(-16, 0, -16, 8, path)).toBe(1);
  });

  it('heads for the open cell nearest a place no bot can stand, and nowhere when already there', () => {
    const steps = grid.find(8, -14, 14, -14, path);
    expect(steps).toBeGreaterThan(0);
    const end = path[steps - 1];
    expect(grid.open[end]).toBe(1);
    expect(Math.abs(cellX(end) - 14) + Math.abs(cellZ(end) + 14)).toBeLessThan(5);
    expect(grid.find(0.5, 10.5, 0.4, 10.6, path)).toBe(0);
  });

  it('is open where no block is, so every open cell can be reached from the start', () => {
    // A search out from the start over the open cells reaches every one of them.
    const reached = new Uint8Array(CELLS * CELLS);
    const queue = [cellOf(START.x, START.z)];
    reached[queue[0]] = 1;
    while (queue.length > 0) {
      const cell = queue.pop()!;
      const i = cell % CELLS;
      const j = Math.floor(cell / CELLS);
      for (const [di, dj] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1]
      ]) {
        const next = (j + dj) * CELLS + i + di;
        if (i + di < 0 || i + di >= CELLS || j + dj < 0 || j + dj >= CELLS) continue;
        if (!grid.open[next] || reached[next]) continue;
        reached[next] = 1;
        queue.push(next);
      }
    }
    for (let cell = 0; cell < CELLS * CELLS; cell++) expect(reached[cell]).toBe(grid.open[cell]);
  });

  it('stands every block on the floor or on another', () => {
    for (const b of BLOCKS) {
      if (b.y0 === 0) continue;
      expect(
        BLOCKS.some((under) => under.y1 === b.y0 && under.x0 === b.x0 && under.z0 === b.z0)
      ).toBe(true);
    }
  });
});
