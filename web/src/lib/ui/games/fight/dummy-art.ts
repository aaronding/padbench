// The fighting-game test's dummy as drawn (docs/plan.md, The fighting-game test): a padded grey
// training mannequin on the same frame as the fighter (rig.ts), stockier, with seams stitched along
// its pads, mitts for hands, a plain round head with no face, and a target on its chest. Like the
// fighter it draws in its own frame, facing right, in the stage's units with y up, back to front:
// the far arm and leg, the body, the near leg, the head and the near arm. Nothing here allocates.

import type { Joints, Point, Pose } from './rig';
import { ball, limb, OUTLINE } from './shapes';

/** The dummy's colours, its own in either mode. */
export const DUMMY_COLOURS = {
  outline: '#26292f',
  pad: { fill: '#aeb4bd', shade: '#7f858f' },
  joint: { fill: '#8f959e', shade: '#666b74' },
  seam: '#dde1e6',
  red: '#d6463f',
  white: '#f2ede4'
} as const;

const C = DUMMY_COLOURS;
const RADIANS = Math.PI / 180;
/** The stitches along a seam: dashes and gaps, in the stage's units. */
const STITCHES = [3, 2.5];
const SOLID: number[] = [];
/** The target's rings, from the outside in. */
const TARGET = [
  [13, C.red],
  [9, C.white],
  [5, C.red]
] as const;
const at = { x: 0, y: 0 };
const to = { x: 0, y: 0 };

/** `from` moved `up` along `angle` and `ahead` along its forward side, into `out`. */
function offset(from: Point, angle: number, up: number, ahead: number, out: Point): Point {
  const ux = Math.cos(angle * RADIANS);
  const uy = Math.sin(angle * RADIANS);
  out.x = from.x + ux * up + uy * ahead;
  out.y = from.y + uy * up - ux * ahead;
  return out;
}

/** A stitched seam along a part, from `a` to `b`. */
function seam(ctx: CanvasRenderingContext2D, a: Point, b: Point): void {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.setLineDash(STITCHES);
  ctx.strokeStyle = C.seam;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.setLineDash(SOLID);
}

export function drawDummy(
  ctx: CanvasRenderingContext2D,
  pose: Pose,
  j: Joints,
  light: Point
): void {
  arm(ctx, j.farShoulder, j.farElbow, j.farWrist, j.farFist, light);
  leg(ctx, j.farHip, j.farKnee, j.farAnkle, j.farToe, light);
  // The body, a padded barrel from the hips to the shoulders, and the neck over it.
  limb(ctx, j.chest, j.neck, 7.5, 7.5, C.joint, light, C.outline);
  limb(ctx, j.hip, j.waist, 16, 15, C.pad, light, C.outline);
  limb(ctx, j.waist, j.chest, 15, 17, C.pad, light, C.outline);
  seam(ctx, j.hip, j.chest);
  // The target on the chest.
  offset(j.waist, pose.chest, 19, 3, at);
  for (const [r, fill] of TARGET) {
    ctx.beginPath();
    ctx.arc(at.x, at.y, r, 0, 2 * Math.PI);
    ctx.fillStyle = fill;
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(at.x, at.y, 13, 0, 2 * Math.PI);
  ctx.strokeStyle = C.outline;
  ctx.lineWidth = OUTLINE * 0.6;
  ctx.stroke();
  leg(ctx, j.nearHip, j.nearKnee, j.nearAnkle, j.nearToe, light);
  // The head: round, with a seam round it and no face.
  ball(ctx, j.head, 15.5, C.pad, light, C.outline);
  offset(j.head, pose.head, 2, -15, at);
  offset(j.head, pose.head, 2, 15, to);
  seam(ctx, at, to);
  arm(ctx, j.nearShoulder, j.nearElbow, j.nearWrist, j.nearFist, light);
}

function arm(
  ctx: CanvasRenderingContext2D,
  shoulder: Point,
  elbow: Point,
  wrist: Point,
  fist: Point,
  light: Point
): void {
  limb(ctx, shoulder, elbow, 9.5, 8, C.pad, light, C.outline);
  limb(ctx, elbow, wrist, 8, 7.4, C.pad, light, C.outline);
  ball(ctx, elbow, 4.5, C.joint, light, C.outline);
  ball(ctx, fist, 9, C.joint, light, C.outline);
}

function leg(
  ctx: CanvasRenderingContext2D,
  hip: Point,
  knee: Point,
  ankle: Point,
  toe: Point,
  light: Point
): void {
  // A blocky padded boot from the heel to the toe.
  const angle = Math.atan2(toe.y - ankle.y, toe.x - ankle.x);
  at.x = ankle.x - Math.cos(angle) * 6 + Math.sin(angle) * 2;
  at.y = ankle.y - Math.sin(angle) * 6 - Math.cos(angle) * 2;
  to.x = toe.x + Math.sin(angle) * 2;
  to.y = toe.y - Math.cos(angle) * 2;
  limb(ctx, at, to, 7, 6, C.joint, light, C.outline);
  limb(ctx, hip, knee, 13.5, 10.5, C.pad, light, C.outline);
  limb(ctx, knee, ankle, 10.5, 9, C.pad, light, C.outline);
  ball(ctx, knee, 5.5, C.joint, light, C.outline);
  seam(ctx, hip, knee);
}
