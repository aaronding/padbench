// Where the stick circles go on a stage wide enough for the details panel beside it: on each side
// of the drawing, or in a row below it, whichever leaves the drawing larger. A wide stage keeps
// them at the sides; one with room above and below the drawing moves them under it. Every size
// here comes from the window alone, never from what the circles say, so a moving stick never
// moves them.

export interface StageSpace {
  /** The stage's inside, without its padding. */
  width: number;
  height: number;
  /** The gaps between its columns and between its rows. */
  columnGap: number;
  rowGap: number;
  /** The row of tiles' height. */
  tiles: number;
  /** One stick circle with its readouts: its width and height at the drawing's side, readouts
   * under it, and its height below the drawing, readouts beside it. */
  circle: { width: number; height: number; below: number };
  /** The drawing's width over its height, and the widest it is ever drawn. */
  aspect: number;
  widest: number;
}

/** How wide the drawing is with the circles at its sides, and with them below it. */
export function drawingWidths(space: StageSpace): { sides: number; below: number } {
  const { width, height, columnGap, rowGap, tiles, circle, aspect, widest } = space;
  const tall = height - tiles - rowGap;
  return {
    sides: Math.max(0, Math.min(width - 2 * (circle.width + columnGap), tall * aspect, widest)),
    below: Math.max(0, Math.min(width, (tall - circle.below - rowGap) * aspect, widest))
  };
}

/** Whether the circles go below the drawing: only where that makes it larger, by more than a
 * pixel, so a stage where both fit the widest drawing keeps them at its sides. */
export function circlesBelow(space: StageSpace): boolean {
  const { sides, below } = drawingWidths(space);
  return below > sides + 1;
}
