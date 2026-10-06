// The boxes the fighting-game test's bodies and attacks are made of, as fighting games make them
// (docs/plan.md, The fighting-game test): a hitbox where an attack strikes, a hurtbox where a body
// can be struck, and a pushbox that keeps two bodies apart. Each is given for a fighter standing at
// the origin and facing right, x forward and y up from the floor, in the stage's units, and placed
// for where a fighter stands and the way it faces. Nothing here allocates once a box is made.

/** A box, from its left edge to its right and its bottom to its top. */
export interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** Which way a fighter faces: 1 to the right, -1 to the left. */
export type Facing = 1 | -1;

export function box(x0: number, x1: number, y0: number, y1: number): Box {
  return { x0, x1, y0, y1 };
}

/** `shape`, given for a fighter at the origin facing right, placed for one at `x`, `y` facing
 * `facing`, into `out`. */
export function place(shape: Box, x: number, y: number, facing: Facing, out: Box): Box {
  if (facing === 1) {
    out.x0 = x + shape.x0;
    out.x1 = x + shape.x1;
  } else {
    out.x0 = x - shape.x1;
    out.x1 = x - shape.x0;
  }
  out.y0 = y + shape.y0;
  out.y1 = y + shape.y1;
  return out;
}

/** Whether two boxes overlap; boxes that only touch do not. */
export function overlap(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

/** The middle of where two overlapping boxes meet, where a hit's spark shows, into `out`. */
export function meeting(a: Box, b: Box, out: { x: number; y: number }): void {
  out.x = (Math.max(a.x0, b.x0) + Math.min(a.x1, b.x1)) / 2;
  out.y = (Math.max(a.y0, b.y0) + Math.min(a.y1, b.y1)) / 2;
}
