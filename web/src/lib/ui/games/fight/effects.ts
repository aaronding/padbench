// What the fighting-game test draws besides the fighters (docs/plan.md, The fighting-game test):
// the shadows under them, a hit's sparks, a block's ring, dust where feet land and slide, a slam,
// a shot coming apart; the Palm Flare in flight, the Quake Fist's shockwave and the Grand Flare's
// blast; and around the fighter, the smear a fast strike leaves, the circles a spinning kick
// draws, and the glow a super gathers. All of it is drawn from the game's state, in the stage's
// units with y up; where the system asks for less motion there are no smears or dust, and the
// sparks are small. Nothing here allocates.

import { EFFECT_FRAMES, type Effect, type Shot } from '$lib/model/fight/game';
import type { Point } from './rig';

/** The effects' colours, their own in either mode. */
const SPARK = { core: '#fff8dc', ray: '#ffc43f', edge: '#ff7b2c' } as const;
const RING = { light: '#d8f2ff', edge: '#7ec9ff' } as const;
const DUST = '#d9c3a3';
const ENERGY = { glow: '#64f3e0', body: '#28d0c1', core: '#effffd' } as const;
const SUPER = '#8c6cff';
const ROCK = { fill: '#9c8064', edge: '#3b2b20' } as const;
const SMEAR = '#ffffff';

const TAU = 2 * Math.PI;

/** Eased out: quick to start, settling at its end. */
const out = (k: number) => 1 - (1 - k) * (1 - k);

/** A soft shadow on the floor under a body `height` above it. */
export function drawShadow(ctx: CanvasRenderingContext2D, x: number, height: number): void {
  const k = 1 - Math.min(0.6, height / 260);
  ctx.globalAlpha = 0.3 * k;
  ctx.beginPath();
  ctx.ellipse(x, 1, 36 * k, 7 * k, 0, 0, TAU);
  ctx.fillStyle = '#1a0f12';
  ctx.fill();
  ctx.globalAlpha = 1;
}

/** Dust, drawn under the bodies. */
export function drawDust(ctx: CanvasRenderingContext2D, effect: Effect, reduced: boolean): void {
  if (reduced || (effect.kind !== 'dust' && effect.kind !== 'slam')) return;
  const k = effect.age / EFFECT_FRAMES[effect.kind];
  const big = effect.kind === 'slam' ? 2 : 1 + effect.size * 0.3;
  ctx.fillStyle = DUST;
  for (let i = 0; i < 5; i++) {
    const side = i - 2;
    ctx.globalAlpha = 0.45 * (1 - k);
    ctx.beginPath();
    ctx.arc(
      effect.x + side * 9 * big * (1 + 2 * out(k)),
      4 + 12 * out(k) + (i % 2) * 4,
      (4 + 9 * out(k)) * big,
      0,
      TAU
    );
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** A hit's sparks, a block's ring, a slam's burst, or a shot coming apart, drawn over the
 * bodies. */
export function drawBurst(ctx: CanvasRenderingContext2D, effect: Effect, reduced: boolean): void {
  const k = effect.age / EFFECT_FRAMES[effect.kind];
  const { x, y } = effect;
  switch (effect.kind) {
    case 'hit': {
      const size = (reduced ? 0.6 : 1) * (1 + effect.size * 0.2);
      const rays = reduced ? 5 : 9;
      const reach = (16 + 5 * effect.size) * size * (0.55 + 0.7 * out(Math.min(1, k * 2.2)));
      const turn = (effect.x * 0.37) % TAU;
      ctx.globalAlpha = 1 - k * k;
      ctx.fillStyle = SPARK.edge;
      star(ctx, x, y, rays, reach * 1.15, 6 * size, turn);
      ctx.fillStyle = SPARK.ray;
      star(ctx, x, y, rays, reach, 4 * size, turn);
      ctx.beginPath();
      ctx.arc(x, y, (7 + 2 * effect.size) * size * (1 - k), 0, TAU);
      ctx.fillStyle = SPARK.core;
      ctx.fill();
      if (!reduced) {
        // Fragments flying out.
        for (let i = 0; i < 5; i++) {
          const angle = turn + (i * TAU) / 5 + 0.3;
          const far = 12 + 46 * out(k) * size;
          ctx.fillRect(x + Math.cos(angle) * far - 1.5, y + Math.sin(angle) * far - 1.5, 3, 3);
        }
      }
      ctx.globalAlpha = 1;
      return;
    }
    case 'block': {
      ctx.globalAlpha = 1 - k;
      ctx.beginPath();
      ctx.arc(x, y, 10 + 22 * out(k), 0, TAU);
      ctx.strokeStyle = RING.edge;
      ctx.lineWidth = 6 * (1 - k) + 1;
      ctx.stroke();
      ctx.strokeStyle = RING.light;
      ctx.lineWidth = 3 * (1 - k) + 0.5;
      ctx.stroke();
      ctx.globalAlpha = 1;
      return;
    }
    case 'slam': {
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = ROCK.fill;
      for (let i = 0; i < 6; i++) {
        const angle = Math.PI * (0.15 + (i * 0.7) / 5);
        const far = 10 + 60 * out(k);
        shard(ctx, x + Math.cos(angle) * far, 2 + Math.sin(angle) * far * 0.8, 6, angle);
      }
      ctx.globalAlpha = 1;
      return;
    }
    case 'fizzle': {
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = ENERGY.glow;
      for (let i = 0; i < 6; i++) {
        const angle = (i * TAU) / 6 + k;
        const far = 6 + 26 * out(k);
        shard(ctx, x + Math.cos(angle) * far, y + Math.sin(angle) * far, 4 * (1 - k) + 1, angle);
      }
      ctx.globalAlpha = 1;
      return;
    }
    case 'dust':
      return;
  }
}

/** A star of `rays` points round `x`, `y`, `reach` long and `width` wide at the middle. */
function star(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rays: number,
  reach: number,
  width: number,
  turn: number
): void {
  ctx.beginPath();
  for (let i = 0; i < rays; i++) {
    const angle = turn + (i * TAU) / rays;
    const long = i % 2 === 0 ? reach : reach * 0.62;
    ctx.moveTo(
      x + Math.cos(angle + Math.PI / 2) * width,
      y + Math.sin(angle + Math.PI / 2) * width
    );
    ctx.lineTo(x + Math.cos(angle) * long, y + Math.sin(angle) * long);
    ctx.lineTo(
      x + Math.cos(angle - Math.PI / 2) * width,
      y + Math.sin(angle - Math.PI / 2) * width
    );
  }
  ctx.fill();
}

/** A small diamond, as a fragment. */
function shard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  angle: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + Math.cos(angle) * r * 1.6, y + Math.sin(angle) * r * 1.6);
  ctx.lineTo(x + Math.cos(angle + 1.57) * r * 0.6, y + Math.sin(angle + 1.57) * r * 0.6);
  ctx.lineTo(x - Math.cos(angle) * r, y - Math.sin(angle) * r);
  ctx.lineTo(x + Math.cos(angle - 1.57) * r * 0.6, y + Math.sin(angle - 1.57) * r * 0.6);
  ctx.closePath();
  ctx.fill();
}

/** A shot in flight at `x`, `t` frames into its flight. */
export function drawShot(
  ctx: CanvasRenderingContext2D,
  shot: Shot,
  x: number,
  t: number,
  reduced: boolean
): void {
  if (shot.kind === 'flare') {
    const r = 15 + (reduced ? 0 : 1.6 * Math.sin(t * 0.9));
    const back = -shot.facing;
    // Wisps trailing behind it.
    for (let i = 3; i >= 1; i--) {
      ctx.globalAlpha = 0.16 * (4 - i);
      ctx.beginPath();
      ctx.ellipse(
        x + back * i * 11,
        shot.y + Math.sin(t * 0.7 + i) * 2,
        r * (1.1 - i * 0.18),
        r * (0.8 - i * 0.12),
        0,
        0,
        TAU
      );
      ctx.fillStyle = ENERGY.body;
      ctx.fill();
    }
    glow(ctx, x, shot.y, r);
    return;
  }
  // The shockwave: shards of floor thrown up along its front, and dust behind it.
  const front = x;
  ctx.fillStyle = ROCK.fill;
  ctx.strokeStyle = ROCK.edge;
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    const at = front - shot.facing * i * 12;
    const high = (28 - i * 8) * (0.85 + (reduced ? 0 : 0.15 * Math.sin(t * 1.3 + i)));
    ctx.beginPath();
    ctx.moveTo(at - 7, 0);
    ctx.lineTo(at + shot.facing * 3, high);
    ctx.lineTo(at + 8, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = ENERGY.glow;
  ctx.fillRect(Math.min(front, front - shot.facing * 46), 0, 46, 4);
  ctx.globalAlpha = 1;
}

/** A ball of energy, glowing from its core out. */
function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.globalAlpha = 0.28;
  ctx.beginPath();
  ctx.arc(x, y, r * 1.7, 0, TAU);
  ctx.fillStyle = ENERGY.glow;
  ctx.fill();
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = ENERGY.body;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.55, 0, TAU);
  ctx.fillStyle = ENERGY.core;
  ctx.fill();
}

/** The Grand Flare's blast, from the palms at `x`, `y` to the wall the fighter faces, `t` frames
 * into it, of the `frames` it lasts. */
export function drawBlast(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: number,
  t: number,
  frames: number,
  reduced: boolean
): void {
  const grow = Math.min(1, t / 4);
  const fade = Math.min(1, (frames - t) / 4);
  const end = x + facing * 1100 * grow;
  const wobble = reduced ? 0 : Math.sin(t * 1.7) * 3;
  const left = Math.min(x, end);
  const width = Math.abs(end - x);
  ctx.globalAlpha = 0.3 * fade;
  ctx.fillStyle = ENERGY.glow;
  ctx.fillRect(left, y - 38 - wobble, width, 76 + wobble * 2);
  ctx.globalAlpha = 0.85 * fade;
  ctx.fillStyle = ENERGY.body;
  ctx.fillRect(left, y - 24 + wobble * 0.5, width, 48 - wobble);
  ctx.globalAlpha = fade;
  ctx.fillStyle = ENERGY.core;
  ctx.fillRect(left, y - 10, width, 20);
  glow(ctx, x, y, 30 * fade + 6);
  ctx.globalAlpha = 1;
}

/** The glow a super gathers round the fighter, in its own frame, `k` of the way to its first
 * strike. */
export function drawAura(ctx: CanvasRenderingContext2D, k: number, t: number): void {
  const pulse = 1 + 0.06 * Math.sin(t * 1.4);
  ctx.globalAlpha = 0.22 * k;
  ctx.beginPath();
  ctx.ellipse(0, 100, 62 * pulse, 112 * pulse, 0, 0, TAU);
  ctx.fillStyle = SUPER;
  ctx.fill();
  ctx.globalAlpha = 0.18 * k;
  ctx.beginPath();
  ctx.ellipse(0, 96, 44 * pulse, 92 * pulse, 0, 0, TAU);
  ctx.fillStyle = ENERGY.glow;
  ctx.fill();
  ctx.globalAlpha = 1;
}

/** The smear a fast strike leaves behind it, in the fighter's frame: a band through `points`,
 * oldest first, as wide as `width` at its newest. */
export function drawSmear(
  ctx: CanvasRenderingContext2D,
  points: readonly Point[],
  width: number
): void {
  const n = points.length;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  // Out along one side, widening, and back along the other.
  for (let k = 1; k < n; k++) edge(ctx, points, k, (width * k) / (n - 1));
  for (let k = n - 1; k >= 1; k--) edge(ctx, points, k, (-width * k) / (n - 1));
  ctx.closePath();
  ctx.globalAlpha = 0.42;
  ctx.fillStyle = SMEAR;
  ctx.fill();
  ctx.globalAlpha = 1;
}

/** A point of a smear's edge: `points[k]`, moved `w` across the way it came. */
function edge(ctx: CanvasRenderingContext2D, points: readonly Point[], k: number, w: number): void {
  const p = points[k];
  const q = points[k - 1];
  const dx = p.x - q.x;
  const dy = p.y - q.y;
  const length = Math.hypot(dx, dy) || 1;
  ctx.lineTo(p.x - (dy / length) * w, p.y + (dx / length) * w);
}

/** The circles a spinning kick draws round the fighter, in its frame, at `y` up. */
export function drawSpin(ctx: CanvasRenderingContext2D, y: number, t: number): void {
  const start = t * 0.55;
  ctx.globalAlpha = 0.45;
  ctx.strokeStyle = SMEAR;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  for (let i = 0; i < 2; i++) {
    ctx.beginPath();
    ctx.ellipse(0, y + i * 10, 66 - i * 10, 13, 0, start + i * Math.PI, start + i * Math.PI + 2.4);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
