// The shapes the fighting-game test's fighters are drawn from (docs/plan.md, The fighting-game
// test): tapered capsules for limbs, each filled in two tones, its shaded side away from the light,
// and outlined. They draw in a body's own frame, in the stage's units with y up, so the light is
// given in that frame too. Nothing here allocates.

import type { Point } from './rig';

/** A part's colours: its lit tone and its shaded one. */
export interface Ink {
  fill: string;
  shade: string;
}

/** How wide the outlines are, in the stage's units. */
export const OUTLINE = 2.6;

/** Traces a capsule from `a`, `ra` round, to `b`, `rb` round, tapering between. */
export function capsule(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  ra: number,
  rb: number
): void {
  const dx = bx - ax;
  const dy = by - ay;
  const length = Math.hypot(dx, dy);
  if (length < 0.01) {
    const r = Math.max(ra, rb);
    ctx.moveTo(ax + r, ay);
    ctx.arc(ax, ay, r, 0, 2 * Math.PI);
    return;
  }
  const angle = Math.atan2(dy, dx);
  const spread = Math.acos(Math.max(-1, Math.min(1, (ra - rb) / length)));
  ctx.moveTo(ax + ra * Math.cos(angle + spread), ay + ra * Math.sin(angle + spread));
  ctx.arc(ax, ay, ra, angle + spread, angle + 2 * Math.PI - spread);
  ctx.arc(bx, by, rb, angle - spread, angle + spread);
  ctx.closePath();
}

/** A limb's part from `a` to `b`: shaded, lit where the light reaches it, and outlined. */
export function limb(
  ctx: CanvasRenderingContext2D,
  a: Point,
  b: Point,
  ra: number,
  rb: number,
  ink: Ink,
  light: Point,
  outline: string
): void {
  ctx.beginPath();
  capsule(ctx, a.x, a.y, b.x, b.y, ra, rb);
  ctx.fillStyle = ink.shade;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.beginPath();
  capsule(ctx, a.x + light.x, a.y + light.y, b.x + light.x, b.y + light.y, ra, rb);
  ctx.fillStyle = ink.fill;
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  capsule(ctx, a.x, a.y, b.x, b.y, ra, rb);
  ctx.strokeStyle = outline;
  ctx.lineWidth = OUTLINE;
  ctx.stroke();
}

/** A round part, as a fist or a head. */
export function ball(
  ctx: CanvasRenderingContext2D,
  at: Point,
  r: number,
  ink: Ink,
  light: Point,
  outline: string
): void {
  limb(ctx, at, at, r, r, ink, light, outline);
}

/** A point `a` of the way from `p` to `q`, into `out`. */
export function mix(p: Point, q: Point, a: number, out: Point): Point {
  out.x = p.x + (q.x - p.x) * a;
  out.y = p.y + (q.y - p.y) * a;
  return out;
}
