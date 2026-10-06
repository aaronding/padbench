// The fighting-game test's fighter as drawn (docs/plan.md, The fighting-game test): padbench's own
// martial artist, in a modern look: a navy baseball cap worn backwards, a sleeveless jacket in
// padbench's teal hanging loose over a dark undershirt, wrapped hands, cuffed trousers and white
// sneakers. It is built from layered shapes on the frame a pose puts where (rig.ts), back to front:
// the far arm and leg, the body, the near leg, the jacket's skirt, the head and its cap, and the
// near arm, each outlined and shaded in two tones. It draws in its own frame: facing right, in the
// stage's units with y up. Nothing here allocates.

import type { Joints, Point, Pose } from './rig';
import { ball, limb, mix, OUTLINE, type Ink } from './shapes';

/** The fighter's colours, which are its own in either mode, as a game's world's are. */
export const FIGHTER_COLOURS = {
  outline: '#1c1a26',
  skin: { fill: '#c98d61', shade: '#9a613b' },
  hair: { fill: '#2d2433', shade: '#18121d' },
  jacket: { fill: '#18aa9b', shade: '#0d7a70' },
  lapel: '#6be3d4',
  shirt: { fill: '#30334a', shade: '#1e2030' },
  pants: { fill: '#303a58', shade: '#1f2740' },
  cuff: { fill: '#3e4a6e', shade: '#2a3352' },
  cap: { fill: '#2e3f78', shade: '#1d2950' },
  capSeam: '#18213f',
  capStripe: '#f4f1ea',
  shoe: { fill: '#f1f2f5', shade: '#c4c9d4' },
  sole: { fill: '#18aa9b', shade: '#0d7a70' },
  laces: '#9aa1b0',
  wraps: { fill: '#efe8d6', shade: '#c4baa2' },
  wrapLine: '#a99d82',
  eye: '#1c1a26'
} as const;

const C = FIGHTER_COLOURS;

// What the shapes below are traced from, set as each fighter is drawn.
let joints: Joints;
let pose: Pose;
const a = { x: 0, y: 0 };
const b = { x: 0, y: 0 };
const c = { x: 0, y: 0 };
/** Where the jacket's skirt hangs from, up the front and the back of the body, high enough to
 * cover the tops of the thighs. */
const waistFront = { x: 0, y: 0 };
const waistBack = { x: 0, y: 0 };
const corner = [
  { x: 0, y: 0 },
  { x: 0, y: 0 },
  { x: 0, y: 0 },
  { x: 0, y: 0 },
  { x: 0, y: 0 },
  { x: 0, y: 0 },
  { x: 0, y: 0 },
  { x: 0, y: 0 },
  { x: 0, y: 0 }
];
let corners = 0;

const RADIANS = Math.PI / 180;
/** Half the side of a square that holds the whole fighter: a shape's shade is the square filled
 * outside the shape's lit copy, kept to the shape. */
const SHADED = 1000;
/** Where the wraps' lines cross the forearm. */
const WRAP_LINES = [0.6, 0.78] as const;
/** How far up the body's sides, from the hips to the waist, the jacket's skirt hangs from. */
const WAIST = 0.65;
/** Where the sneakers' laces cross the instep, forward of the ankle. */
const LACES = [3, 7] as const;

/** Sets corner `i` to `from` moved `up` along `angle` and `ahead` along its forward side. */
function set(i: number, from: Point, angle: number, up: number, ahead: number): void {
  const ux = Math.cos(angle * RADIANS);
  const uy = Math.sin(angle * RADIANS);
  corner[i].x = from.x + ux * up + uy * ahead;
  corner[i].y = from.y + uy * up - ux * ahead;
}

/** Traces the corners set so far as a closed shape, rounded at each, moved by `dx`, `dy`. */
function rounded(ctx: CanvasRenderingContext2D, dx: number, dy: number): void {
  const n = corners;
  const mid = (i: number, axis: 'x' | 'y') => (corner[i][axis] + corner[(i + 1) % n][axis]) / 2;
  ctx.moveTo(mid(n - 1, 'x') + dx, mid(n - 1, 'y') + dy);
  for (let i = 0; i < n; i++) {
    ctx.quadraticCurveTo(corner[i].x + dx, corner[i].y + dy, mid(i, 'x') + dx, mid(i, 'y') + dy);
  }
  ctx.closePath();
}

/** Traces the corners set so far as an open line, rounded at each but the first and the last,
 * leaving out the edge from the last back to the first. */
function edges(ctx: CanvasRenderingContext2D): void {
  const n = corners;
  const mid = (i: number, axis: 'x' | 'y') => (corner[i][axis] + corner[i + 1][axis]) / 2;
  ctx.moveTo(corner[0].x, corner[0].y);
  ctx.lineTo(mid(0, 'x'), mid(0, 'y'));
  for (let i = 1; i < n - 1; i++) {
    ctx.quadraticCurveTo(corner[i].x, corner[i].y, mid(i, 'x'), mid(i, 'y'));
  }
  ctx.lineTo(corner[n - 1].x, corner[n - 1].y);
}

/** Fills the corners set as a shaded, outlined shape: lit all over, then shaded where its copy
 * moved toward the light doesn't reach, so an edge left without an outline shows no shade along
 * it. With `open`, it is outlined all round but along the edge from the last corner back to the
 * first, where it joins what it hangs from. */
function fillCorners(
  ctx: CanvasRenderingContext2D,
  count: number,
  ink: Ink,
  light: Point,
  outline: string,
  open = false
): void {
  corners = count;
  ctx.beginPath();
  rounded(ctx, 0, 0);
  ctx.fillStyle = ink.fill;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.beginPath();
  ctx.rect(-SHADED, -SHADED, 2 * SHADED, 2 * SHADED);
  rounded(ctx, light.x, light.y);
  ctx.fillStyle = ink.shade;
  ctx.fill('evenodd');
  ctx.restore();
  ctx.beginPath();
  if (open) edges(ctx);
  else rounded(ctx, 0, 0);
  ctx.strokeStyle = outline;
  ctx.lineWidth = OUTLINE;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

/** Draws the fighter as `pose` and its joints have it, the light coming from `light`. */
export function drawFighter(
  ctx: CanvasRenderingContext2D,
  posed: Pose,
  solved: Joints,
  light: Point
): void {
  pose = posed;
  joints = solved;
  const j = solved;
  arm(ctx, 'far', light);
  leg(ctx, 'far', light);
  limb(ctx, j.chest, j.neck, 6, 6, C.skin, light, C.outline);
  torso(ctx, light);
  leg(ctx, 'near', light);
  skirt(ctx, light);
  head(ctx, light);
  cap(ctx, light);
  arm(ctx, 'near', light);
}

function arm(ctx: CanvasRenderingContext2D, side: 'near' | 'far', light: Point): void {
  const j = joints;
  const shoulder = side === 'near' ? j.nearShoulder : j.farShoulder;
  const elbow = side === 'near' ? j.nearElbow : j.farElbow;
  const wrist = side === 'near' ? j.nearWrist : j.farWrist;
  const fist = side === 'near' ? j.nearFist : j.farFist;
  limb(ctx, shoulder, elbow, 9.4, 7.2, C.skin, light, C.outline);
  limb(ctx, elbow, wrist, 7.2, 6.2, C.skin, light, C.outline);
  // The wraps, from halfway down the forearm over the hand.
  mix(elbow, wrist, 0.42, a);
  limb(ctx, a, wrist, 7, 6.6, C.wraps, light, C.outline);
  ctx.strokeStyle = C.wrapLine;
  ctx.lineWidth = 1.1;
  for (const k of WRAP_LINES) {
    mix(elbow, wrist, k, b);
    const angle = Math.atan2(wrist.y - elbow.y, wrist.x - elbow.x);
    ctx.beginPath();
    ctx.moveTo(b.x + Math.cos(angle + 1.9) * 6.4, b.y + Math.sin(angle + 1.9) * 6.4);
    ctx.lineTo(b.x + Math.cos(angle - 1.3) * 6.4, b.y + Math.sin(angle - 1.3) * 6.4);
    ctx.stroke();
  }
  if (pose.palms > 0.5) {
    // An open hand, palm out: the hand along the forearm, and the thumb.
    const angle = Math.atan2(fist.y - wrist.y, fist.x - wrist.x);
    a.x = wrist.x + Math.cos(angle) * 14;
    a.y = wrist.y + Math.sin(angle) * 14;
    limb(ctx, wrist, a, 6.4, 5, C.wraps, light, C.outline);
    b.x = wrist.x + Math.cos(angle + 0.9) * 8;
    b.y = wrist.y + Math.sin(angle + 0.9) * 8;
    limb(ctx, wrist, b, 3.8, 3, C.wraps, light, C.outline);
  } else {
    ball(ctx, fist, 8.6, C.wraps, light, C.outline);
    // The knuckles' line.
    const angle = Math.atan2(fist.y - wrist.y, fist.x - wrist.x);
    ctx.beginPath();
    ctx.arc(fist.x, fist.y, 5, angle - 0.9, angle + 0.9);
    ctx.strokeStyle = C.wrapLine;
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }
}

function leg(ctx: CanvasRenderingContext2D, side: 'near' | 'far', light: Point): void {
  const j = joints;
  const hip = side === 'near' ? j.nearHip : j.farHip;
  const knee = side === 'near' ? j.nearKnee : j.farKnee;
  const ankle = side === 'near' ? j.nearAnkle : j.farAnkle;
  const toe = side === 'near' ? j.nearToe : j.farToe;
  // The sneaker first, under the trouser's cuff: its upper from the heel to past the toes, its sole
  // along the bottom, and its laces over the instep.
  const angle = Math.atan2(toe.y - ankle.y, toe.x - ankle.x);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  a.x = ankle.x - cos * 7 + sin * 2;
  a.y = ankle.y - sin * 7 - cos * 2;
  b.x = toe.x + cos * 4 + sin * 2;
  b.y = toe.y + sin * 4 - cos * 2;
  limb(ctx, a, b, 7, 5.4, C.shoe, light, C.outline);
  // The sole: the upper's heel and toe moved down to its bottom edge.
  a.x += sin * 4.6;
  a.y -= cos * 4.6;
  b.x += sin * 3.2;
  b.y -= cos * 3.2;
  limb(ctx, a, b, 2.4, 2.2, C.sole, light, C.outline);
  ctx.strokeStyle = C.laces;
  ctx.lineWidth = 1.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const at of LACES) {
    c.x = ankle.x + cos * at - sin * 3.6;
    c.y = ankle.y + sin * at + cos * 3.6;
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(c.x + cos * 2 + sin * 2.6, c.y + sin * 2 - cos * 2.6);
  }
  ctx.stroke();
  limb(ctx, hip, knee, 13, 9.8, C.pants, light, C.outline);
  limb(ctx, knee, ankle, 9.8, 7.8, C.pants, light, C.outline);
  // The cuff, rolled at the ankle.
  mix(knee, ankle, 0.8, c);
  limb(ctx, c, ankle, 8.8, 8.6, C.cuff, light, C.outline);
}

/** The body: the undershirt, and the jacket over it, open in a V at the front. */
function torso(ctx: CanvasRenderingContext2D, light: Point): void {
  const { hip, waist, chest } = joints;
  const w = pose.waist;
  const t = pose.chest;
  const middle = (w + t) / 2;
  set(0, hip, w, -2, 15);
  set(1, waist, middle, 0, 13);
  set(2, chest, t, -12, 18);
  set(3, chest, t, 3, 8);
  set(4, chest, t, 5, -3);
  set(5, chest, t, -2, -15);
  set(6, chest, t, -16, -18);
  set(7, waist, middle, 0, -14);
  set(8, hip, w, -2, -16);
  fillCorners(ctx, 9, C.shirt, light, C.outline);
  // The jacket: the same, but its front edge runs from the waist up to the collar, leaving the
  // undershirt showing in a V.
  set(0, hip, w, -2, 15);
  set(1, waist, middle, 0, 13);
  set(2, chest, t, 4, 3.5);
  set(3, chest, t, 5, -3);
  set(4, chest, t, -2, -15);
  set(5, chest, t, -16, -18);
  set(6, waist, middle, 0, -14);
  set(7, hip, w, -2, -16);
  fillCorners(ctx, 8, C.jacket, light, C.outline);
  mix(corner[0], corner[1], WAIST, waistFront);
  mix(corner[7], corner[6], WAIST, waistBack);
  // The lapel's edge, lighter.
  set(0, waist, middle, 1, 11.5);
  set(1, chest, t, 3, 4);
  ctx.beginPath();
  ctx.moveTo(corner[0].x, corner[0].y);
  ctx.lineTo(corner[1].x, corner[1].y);
  ctx.strokeStyle = C.lapel;
  ctx.lineWidth = 2;
  ctx.stroke();
}

/** The jacket's skirt, hanging loose from the waist over the tops of the legs. It starts square
 * on the body's edges, wherever the body bends, a corner just below each keeping the waist's
 * corners sharp, and has no line across the waist, so the jacket reads as one, belted by nothing. */
function skirt(ctx: CanvasRenderingContext2D, light: Point): void {
  const { hip } = joints;
  const w = pose.waist;
  set(2, hip, w, -12, 16.5);
  set(3, hip, w, -17, 15.5);
  set(4, hip, w, -18, 4);
  set(5, hip, w, -19, -16);
  set(6, hip, w, -14, -18);
  Object.assign(corner[0], waistFront);
  mix(waistFront, corner[2], 0.05, corner[1]);
  mix(waistBack, corner[6], 0.05, corner[7]);
  Object.assign(corner[8], waistBack);
  fillCorners(ctx, 9, C.jacket, light, C.outline, true);
}

/** The baseball cap, worn backwards: its brim out behind the head, a white stripe along its edge,
 * then its crown over the top of the head, with its seams and the button on top. */
function cap(ctx: CanvasRenderingContext2D, light: Point): void {
  const { head } = joints;
  const h = pose.head;
  // The brim, from under the crown at the back, curving down to its tip.
  set(0, head, h, 10, -12);
  set(1, head, h, 9.5, -23);
  set(2, head, h, 7, -30.5);
  set(3, head, h, 4.4, -30.5);
  set(4, head, h, 5, -23);
  set(5, head, h, 6, -12);
  fillCorners(ctx, 6, C.cap, light, C.outline);
  set(0, head, h, 6.4, -16);
  set(1, head, h, 6.4, -24);
  set(2, head, h, 5.2, -28.5);
  ctx.beginPath();
  ctx.moveTo(corner[0].x, corner[0].y);
  ctx.quadraticCurveTo(corner[1].x, corner[1].y, corner[2].x, corner[2].y);
  ctx.strokeStyle = C.capStripe;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  // The crown, its tall panel at the back now, over the top of the head and above the ear.
  set(0, head, h, 6, -17);
  set(1, head, h, 15.5, -15.5);
  set(2, head, h, 21, -5);
  set(3, head, h, 20.5, 7);
  set(4, head, h, 14, 14.5);
  set(5, head, h, 6.5, 15.5);
  set(6, head, h, 5.5, 0);
  fillCorners(ctx, 7, C.cap, light, C.outline);
  // The seams, from the button down to the back and the front.
  ctx.beginPath();
  set(0, head, h, 21, 1);
  set(1, head, h, 17, -9);
  set(2, head, h, 7, -9);
  ctx.moveTo(corner[0].x, corner[0].y);
  ctx.quadraticCurveTo(corner[1].x, corner[1].y, corner[2].x, corner[2].y);
  set(1, head, h, 15, 11);
  set(2, head, h, 6, 10);
  ctx.moveTo(corner[0].x, corner[0].y);
  ctx.quadraticCurveTo(corner[1].x, corner[1].y, corner[2].x, corner[2].y);
  ctx.strokeStyle = C.capSeam;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  set(0, head, h, 21.8, 1);
  ball(ctx, corner[0], 2.2, C.cap, light, C.outline);
}

function head(ctx: CanvasRenderingContext2D, light: Point): void {
  const { head } = joints;
  const h = pose.head;
  // The skull, and the jaw and face forward of it.
  set(0, head, h, 14.8, -2.3);
  set(1, head, h, 13.7, 10.3);
  set(2, head, h, 3.4, 17.1);
  set(3, head, h, -2.3, 18.8);
  set(4, head, h, -6.8, 14.8);
  set(5, head, h, -13.7, 11.4);
  set(6, head, h, -14.8, 0.0);
  set(7, head, h, -9.1, -10.3);
  set(8, head, h, 4.6, -16.0);
  fillCorners(ctx, 9, C.skin, light, C.outline);
  // The ear.
  set(0, head, h, -1.1, -2.3);
  ball(ctx, corner[0], 3.9, C.skin, light, C.outline);
  // The hair, showing at the back under the cap.
  set(0, head, h, 8, -4);
  set(1, head, h, 7, -16.5);
  set(2, head, h, -2, -18.5);
  set(3, head, h, -8.5, -14.5);
  set(4, head, h, -1, -9);
  fillCorners(ctx, 5, C.hair, light, C.outline);
  // The face: a brow and an eye, looking ahead.
  set(0, head, h, 5.1, 6.8);
  set(1, head, h, 6.3, 14.2);
  ctx.beginPath();
  ctx.moveTo(corner[0].x, corner[0].y);
  ctx.lineTo(corner[1].x, corner[1].y);
  ctx.strokeStyle = C.eye;
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.stroke();
  set(2, head, h, 1.8, 11.4);
  ctx.beginPath();
  ctx.ellipse(corner[2].x, corner[2].y, 2.6, 1.5, (h - 90) * RADIANS, 0, 2 * Math.PI);
  ctx.fillStyle = C.eye;
  ctx.fill();
}
