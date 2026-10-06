// The fighting-game test's stage (docs/plan.md, The fighting-game test): a dojo seen from the side at
// dusk, drawn in layers from the back: the sky with the sun low in it, two ranges of mountains
// through the dojo's open back, its walls of paper screens between wooden pillars, the beams
// overhead with lanterns hung from them, and its plank floor, lit where the evening comes in. It
// never moves, as no 2D test's view does, so it is drawn once into a canvas of its own at the
// view's size, and copied under each frame. Its colours are its own in either mode.

import { seeded } from '$lib/model/seeded';

/** The view's size in the backdrop's units, and the floor the fighters stand on, from its top: low
 * enough that an Updraft Fist, a little higher than a jump, keeps its fist in the view. */
export const VIEW = { width: 960, height: 540 } as const;
export const FLOOR_Y = 504;
/** The backdrop's units to each of the game's, which the fighters and all that moves are drawn
 * in: the game's stage, from wall to wall, fills the view's width. */
export const WORLD_SCALE = 1.2;
/** Where the back wall meets the floor, from the top. */
const WALL_FOOT = 380;
/** The open part of the back wall, between its two screened sides. */
const OPEN = { from: 300, to: 660 } as const;

const WOOD = '#3d2a21';
const WOOD_LIGHT = '#5a3d2c';
const PAPER = '#f2dfba';
const PAPER_SHADE = '#d9be92';
const LATTICE = '#6b4934';

/** Draws the stage into `ctx`, `scale` of the canvas's pixels to each of the stage's units. */
export function drawStage(ctx: CanvasRenderingContext2D, scale: number): void {
  ctx.save();
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  sky(ctx);
  mountains(ctx);
  walls(ctx);
  floor(ctx);
  beams(ctx);
  shade(ctx);
  ctx.restore();
}

function sky(ctx: CanvasRenderingContext2D): void {
  const sky = ctx.createLinearGradient(0, 0, 0, WALL_FOOT);
  sky.addColorStop(0, '#2a2453');
  sky.addColorStop(0.45, '#6c4a86');
  sky.addColorStop(0.78, '#d9857a');
  sky.addColorStop(1, '#f5b26d');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW.width, WALL_FOOT);
  // The sun, low, behind the mountains, with its glow.
  for (const [r, alpha] of [
    [120, 0.1],
    [80, 0.16],
    [56, 0.3]
  ] as const) {
    ctx.beginPath();
    ctx.arc(560, 312, r, 0, 2 * Math.PI);
    ctx.fillStyle = `rgba(255, 214, 150, ${alpha})`;
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(560, 312, 38, 0, 2 * Math.PI);
  ctx.fillStyle = '#ffe2a8';
  ctx.fill();
}

function mountains(ctx: CanvasRenderingContext2D): void {
  ridge(ctx, seeded(7), 268, 70, '#7a5a8e');
  ctx.fillStyle = 'rgba(245, 178, 120, 0.22)';
  ctx.fillRect(0, 300, VIEW.width, 40);
  ridge(ctx, seeded(11), 306, 46, '#55406f');
  ctx.fillStyle = 'rgba(245, 178, 120, 0.16)';
  ctx.fillRect(0, 340, VIEW.width, 40);
}

/** A range of mountains along `base`, up to `height` above it, its peaks placed by `random`. */
function ridge(
  ctx: CanvasRenderingContext2D,
  random: () => number,
  base: number,
  height: number,
  colour: string
): void {
  ctx.beginPath();
  ctx.moveTo(0, WALL_FOOT);
  ctx.lineTo(0, base);
  for (let x = 0; x <= VIEW.width; x += 40) {
    const peak = base - height * (0.35 + 0.65 * random());
    ctx.lineTo(x + 20, peak);
    ctx.lineTo(x + 40, base - height * 0.25 * random());
  }
  ctx.lineTo(VIEW.width, WALL_FOOT);
  ctx.closePath();
  ctx.fillStyle = colour;
  ctx.fill();
}

/** The back wall's two screened sides, and its open middle's frame. */
function walls(ctx: CanvasRenderingContext2D): void {
  for (const [from, to] of [
    [0, OPEN.from],
    [OPEN.to, VIEW.width]
  ] as const) {
    // Paper screens, lit warm from within, in a lattice.
    const paper = ctx.createLinearGradient(0, 44, 0, WALL_FOOT);
    paper.addColorStop(0, PAPER_SHADE);
    paper.addColorStop(0.5, PAPER);
    paper.addColorStop(1, PAPER_SHADE);
    ctx.fillStyle = paper;
    ctx.fillRect(from, 44, to - from, WALL_FOOT - 44);
    ctx.strokeStyle = LATTICE;
    ctx.lineWidth = 2;
    for (let x = from + 30; x < to; x += 30) {
      ctx.beginPath();
      ctx.moveTo(x, 44);
      ctx.lineTo(x, WALL_FOOT - 40);
      ctx.stroke();
    }
    for (let y = 84; y < WALL_FOOT - 40; y += 40) {
      ctx.beginPath();
      ctx.moveTo(from, y);
      ctx.lineTo(to, y);
      ctx.stroke();
    }
    // A wooden panel along the foot of the wall.
    ctx.fillStyle = WOOD_LIGHT;
    ctx.fillRect(from, WALL_FOOT - 40, to - from, 40);
    ctx.fillStyle = WOOD;
    ctx.fillRect(from, WALL_FOOT - 42, to - from, 5);
  }
  // A banner hung on the left screen, between its pillars.
  const banner = 64;
  ctx.fillStyle = '#4e3794';
  ctx.fillRect(banner, 70, 46, 190);
  ctx.beginPath();
  ctx.moveTo(banner, 260);
  ctx.lineTo(banner + 23, 276);
  ctx.lineTo(banner + 46, 260);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.arc(banner + 23, 140, 15, 0, 2 * Math.PI);
  ctx.strokeStyle = '#efe8d6';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = '#efe8d6';
  ctx.fillRect(banner + 15, 176, 16, 4);
  ctx.fillRect(banner + 15, 190, 16, 4);
  // The open middle's threshold, and the pillars between the screens.
  ctx.fillStyle = WOOD;
  ctx.fillRect(OPEN.from, WALL_FOOT - 8, OPEN.to - OPEN.from, 12);
  for (const x of [0, 150, OPEN.from - 14, OPEN.to - 10, 810, VIEW.width - 24]) {
    ctx.fillStyle = WOOD;
    ctx.fillRect(x, 30, 24, WALL_FOOT - 30);
    ctx.fillStyle = 'rgba(255, 220, 170, 0.12)';
    ctx.fillRect(x + 3, 30, 4, WALL_FOOT - 30);
  }
}

/** The plank floor, its boards narrowing towards the wall, lit where the evening comes in. */
function floor(ctx: CanvasRenderingContext2D): void {
  const boards = ctx.createLinearGradient(0, WALL_FOOT, 0, VIEW.height);
  boards.addColorStop(0, '#6e4630');
  boards.addColorStop(1, '#9a6a45');
  ctx.fillStyle = boards;
  ctx.fillRect(0, WALL_FOOT, VIEW.width, VIEW.height - WALL_FOOT);
  // The light through the open wall, across the floor.
  ctx.beginPath();
  ctx.moveTo(OPEN.from, WALL_FOOT);
  ctx.lineTo(OPEN.to, WALL_FOOT);
  ctx.lineTo(OPEN.to + 90, VIEW.height);
  ctx.lineTo(OPEN.from - 90, VIEW.height);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 205, 150, 0.16)';
  ctx.fill();
  // The boards' seams, closer together further back, and their joins, staggered.
  const random = seeded(3);
  ctx.strokeStyle = 'rgba(52, 30, 18, 0.55)';
  ctx.lineWidth = 1.5;
  let last = WALL_FOOT;
  for (let i = 1; i <= 9; i++) {
    const y = WALL_FOOT + (VIEW.height - WALL_FOOT) * Math.pow(i / 9, 1.5);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(VIEW.width, y);
    ctx.stroke();
    const across = 120 + 40 * (i / 9);
    for (let x = random() * across; x < VIEW.width; x += across) {
      ctx.beginPath();
      ctx.moveTo(x, last);
      ctx.lineTo(x, y);
      ctx.stroke();
    }
    last = y;
  }
  // A shine along the line the fighters stand on.
  ctx.fillStyle = 'rgba(255, 230, 190, 0.07)';
  ctx.fillRect(0, FLOOR_Y - 6, VIEW.width, 12);
}

/** The beams overhead, and the lanterns hung from them, glowing. */
function beams(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = WOOD;
  ctx.fillRect(0, 0, VIEW.width, 16);
  ctx.fillRect(0, 24, VIEW.width, 22);
  ctx.fillStyle = WOOD_LIGHT;
  ctx.fillRect(0, 24, VIEW.width, 4);
  for (const x of [230, 480, 730]) {
    ctx.strokeStyle = '#1f1612';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, 46);
    ctx.lineTo(x, 66);
    ctx.stroke();
    for (const [r, alpha] of [
      [70, 0.08],
      [46, 0.12]
    ] as const) {
      ctx.beginPath();
      ctx.arc(x, 92, r, 0, 2 * Math.PI);
      ctx.fillStyle = `rgba(255, 180, 110, ${alpha})`;
      ctx.fill();
    }
    ctx.beginPath();
    ctx.ellipse(x, 92, 20, 26, 0, 0, 2 * Math.PI);
    const glow = ctx.createRadialGradient(x - 4, 88, 2, x, 92, 26);
    glow.addColorStop(0, '#ffd38a');
    glow.addColorStop(1, '#d9573f');
    ctx.fillStyle = glow;
    ctx.fill();
    ctx.strokeStyle = '#2a1a14';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#2a1a14';
    ctx.fillRect(x - 11, 64, 22, 5);
    ctx.fillRect(x - 11, 115, 22, 5);
  }
}

/** The view's edges darkened a little, so the eye rests on the fighters. */
function shade(ctx: CanvasRenderingContext2D): void {
  for (const [from, to] of [
    [0, 140],
    [VIEW.width, VIEW.width - 140]
  ] as const) {
    const edge = ctx.createLinearGradient(from, 0, to, 0);
    edge.addColorStop(0, 'rgba(20, 12, 24, 0.35)');
    edge.addColorStop(1, 'rgba(20, 12, 24, 0)');
    ctx.fillStyle = edge;
    ctx.fillRect(Math.min(from, to), 0, 140, VIEW.height);
  }
}
