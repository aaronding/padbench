import { describe, expect, it } from 'vitest';
import { circlesBelow, drawingWidths, type StageSpace } from './circles';

// A 600 × 420 pad drawing; circles 150 wide and 260 tall with their readouts under them, 170 with
// them beside; tiles 130 tall.
const space = (width: number, height: number): StageSpace => ({
  width,
  height,
  columnGap: 14,
  rowGap: 10,
  tiles: 130,
  circle: { width: 150, height: 260, below: 170 },
  aspect: 600 / 420,
  widest: 1000
});

describe('circlesBelow', () => {
  it('keeps the circles at the sides of a wide stage', () => {
    expect(circlesBelow(space(1100, 600))).toBe(false);
  });

  it('moves them below the drawing where the stage has room above and below it', () => {
    expect(circlesBelow(space(700, 900))).toBe(true);
  });

  it('keeps them at the sides when both leave the drawing at its widest', () => {
    const roomy = space(2400, 2400);
    expect(drawingWidths(roomy)).toEqual({ sides: 1000, below: 1000 });
    expect(circlesBelow(roomy)).toBe(false);
  });

  it('never gives a width below zero', () => {
    expect(drawingWidths(space(200, 300))).toEqual({ sides: 0, below: 0 });
  });
});
