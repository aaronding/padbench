// The shoot 'em up test's view (docs/plan.md, The shoot 'em up test): a 2D canvas over the sea,
// kept the size it is shown at, at the pixel ratio every game's view draws at (pixels.ts), into
// which each frame draws what moves, straight from the game's state: the shadows on the water,
// the enemy planes, each turned to face where it flies, the bullets, the player's plane, and the
// ring where it was last hit. It makes nothing as it draws, and puts nothing in the page, so a
// busy stage costs the page no more than a quiet one. Where the browser gives no 2D canvas,
// making it throws, which the field says.

import { BULLET_R, PLANE_HIT, type DodgeGame, type Enemy } from '$lib/model/dodge';
import { FIELD } from '$lib/model/field';
import { pixelRatio } from '../pixels';

/** The player's plane, nose up, about its middle, in field units: its outline, its right half,
 * which the sun in the north-west leaves in shade, its wings and tailplanes, and its canopy. */
const PLANE =
  'M0 -7 L1.4 -3 L1.6 -1 L6.5 2 L6.5 3.4 L1.6 2.2 L1.2 4.6 L3.4 6 L3.4 7 L0 6.2 L-3.4 7 L-3.4 6 L-1.2 4.6 L-1.6 2.2 L-6.5 3.4 L-6.5 2 L-1.6 -1 L-1.4 -3 Z';
const PLANE_SHADE =
  'M0 -7 L1.4 -3 L1.6 -1 L6.5 2 L6.5 3.4 L1.6 2.2 L1.2 4.6 L3.4 6 L3.4 7 L0 6.2 Z';
const WINGS =
  'M1.6 -1 L6.5 2 L6.5 3.4 L1.6 2.2 Z M-1.6 -1 L-6.5 2 L-6.5 3.4 L-1.6 2.2 Z M1.2 4.6 L3.4 6 L3.4 7 L0.9 6.4 Z M-1.2 4.6 L-3.4 6 L-3.4 7 L-0.9 6.4 Z';
const CANOPY = 'M0 -5.6 C0.75 -4.8 0.8 -3.3 0 -2.4 C-0.8 -3.3 -0.75 -4.8 0 -5.6 Z';
/** An enemy plane, smaller, nose down, and the same of it. */
const ENEMY =
  'M0 4.5 L1 1.5 L4 -0.5 L4 -1.6 L1 -0.8 L0.7 -3 L2 -4 L-2 -4 L-0.7 -3 L-1 -0.8 L-4 -1.6 L-4 -0.5 L-1 1.5 Z';
const ENEMY_SHADE = 'M0 4.5 L1 1.5 L4 -0.5 L4 -1.6 L1 -0.8 L0.7 -3 L2 -4 L0 -4 Z';
const ENEMY_CANOPY = 'M0 3.1 C0.5 2.5 0.5 1.4 0 0.9 C-0.5 1.4 -0.5 2.5 0 3.1 Z';

/** How far below each plane its shadow falls on the sea, to the south-east, and how large. */
const PLANE_SHADOW = { x: 2.6, y: 3.4 } as const;
const ENEMY_SHADOW = { x: 1.8, y: 2.4 } as const;
const SHADOW_SIZE = 0.9;
/** The ring where the plane was last hit: its radius, and its dashes. */
const HIT_RING = 6;
const DASHES = [1.5, 1.5];
const NO_DASHES: number[] = [];

/** The planes' and the bullets' own colours, which stand out over the sea in either mode. */
const COLOURS = {
  shadow: '#04182b',
  body: '#f3f6f8',
  wings: '#17a898',
  shade: '#0a2233',
  edge: '#0f2d43',
  canopy: '#173f5d',
  core: '#ffffff',
  enemy: '#e9572f',
  enemyEdge: '#4d1709',
  enemyCanopy: '#2a0d06',
  hit: '#ff5aa0'
} as const;
const SHADOW_ALPHA = 0.3;
const SHADE_ALPHA = 0.16;
/** A bullet: white hot in its middle, pink about it, with a dark rim. */
const BULLET_STOPS = [
  [0, '#ffffff'],
  [0.36, '#ffffff'],
  [0.56, '#ff8cc3'],
  [0.82, '#ff2e88'],
  [1, '#7d0b3e']
] as const;

/** Which way an enemy faces, from nose down, as it flies. */
function facing(enemy: Enemy): number {
  return enemy.vx === 0 && enemy.vy === 0 ? 0 : Math.atan2(enemy.vy, enemy.vx) - Math.PI / 2;
}

export class DodgeView {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  /** The canvas's pixels to each of the field's units. */
  scale = 1;
  /** A bullet, drawn once at the canvas's size, to be copied wherever one is. */
  readonly #bullet: HTMLCanvasElement;
  readonly #paths: Record<
    'plane' | 'planeShade' | 'wings' | 'canopy' | 'core' | 'enemy' | 'enemyShade' | 'enemyCanopy',
    Path2D
  >;
  readonly #observer: ResizeObserver;

  constructor(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    const bullet = document.createElement('canvas');
    if (!ctx || !bullet.getContext('2d')) throw new Error('This browser gives no 2D canvas.');
    this.canvas = canvas;
    this.ctx = ctx;
    this.#bullet = bullet;
    const core = new Path2D();
    core.arc(0, 0, PLANE_HIT, 0, 2 * Math.PI);
    this.#paths = {
      plane: new Path2D(PLANE),
      planeShade: new Path2D(PLANE_SHADE),
      wings: new Path2D(WINGS),
      canopy: new Path2D(CANOPY),
      core,
      enemy: new Path2D(ENEMY),
      enemyShade: new Path2D(ENEMY_SHADE),
      enemyCanopy: new Path2D(ENEMY_CANOPY)
    };
    this.#observer = new ResizeObserver(() => this.fit());
    this.#observer.observe(canvas);
    this.fit();
  }

  /** Fits the drawing to the canvas's size now, drawing the bullet again at it. */
  fit(): void {
    const { canvas } = this;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) return;
    const ratio = pixelRatio(devicePixelRatio, width, height);
    const pixels = Math.round(width * ratio);
    if (pixels === canvas.width && Math.round(height * ratio) === canvas.height) return;
    canvas.width = pixels;
    canvas.height = Math.round(height * ratio);
    this.scale = canvas.width / FIELD.width;
    const r = BULLET_R * this.scale;
    const bullet = this.#bullet;
    bullet.width = bullet.height = Math.ceil(2 * r) + 2;
    const ctx = bullet.getContext('2d')!;
    const middle = bullet.width / 2;
    const glow = ctx.createRadialGradient(middle, middle, 0, middle, middle, r);
    for (const [at, colour] of BULLET_STOPS) glow.addColorStop(at, colour);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(middle, middle, r, 0, 2 * Math.PI);
    ctx.fill();
  }

  /** Draws the game as it is now. */
  draw(game: DodgeGame): void {
    const { ctx, scale } = this;
    const paths = this.#paths;
    const { plane, enemies, bullets, hit } = game;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.lineJoin = 'round';

    if (hit) {
      this.#place(0, 0, 0, 1);
      ctx.setLineDash(DASHES);
      ctx.lineWidth = 0.6;
      ctx.strokeStyle = COLOURS.hit;
      ctx.beginPath();
      ctx.arc(hit.x, hit.y, HIT_RING, 0, 2 * Math.PI);
      ctx.stroke();
      ctx.setLineDash(NO_DASHES);
    }

    // Every shadow on the sea first, under all that flies.
    ctx.fillStyle = COLOURS.shadow;
    ctx.globalAlpha = SHADOW_ALPHA;
    for (const enemy of enemies) {
      this.#place(enemy.x + ENEMY_SHADOW.x, enemy.y + ENEMY_SHADOW.y, facing(enemy), SHADOW_SIZE);
      ctx.fill(paths.enemy);
    }
    this.#place(plane.x + PLANE_SHADOW.x, plane.y + PLANE_SHADOW.y, 0, SHADOW_SIZE);
    ctx.fill(paths.plane);
    ctx.globalAlpha = 1;

    ctx.lineWidth = 0.35;
    ctx.strokeStyle = COLOURS.enemyEdge;
    for (const enemy of enemies) {
      this.#place(enemy.x, enemy.y, facing(enemy), 1);
      ctx.fillStyle = COLOURS.enemy;
      ctx.fill(paths.enemy);
      ctx.stroke(paths.enemy);
      ctx.fillStyle = COLOURS.shade;
      ctx.globalAlpha = SHADE_ALPHA;
      ctx.fill(paths.enemyShade);
      ctx.globalAlpha = 1;
      ctx.fillStyle = COLOURS.enemyCanopy;
      ctx.fill(paths.enemyCanopy);
    }

    // Each bullet copied in at the canvas's own pixels.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const middle = this.#bullet.width / 2;
    for (const bullet of bullets) {
      ctx.drawImage(this.#bullet, bullet.x * scale - middle, bullet.y * scale - middle);
    }

    this.#place(plane.x, plane.y, 0, 1);
    ctx.fillStyle = COLOURS.body;
    ctx.fill(paths.plane);
    ctx.fillStyle = COLOURS.wings;
    ctx.fill(paths.wings);
    ctx.fillStyle = COLOURS.shade;
    ctx.globalAlpha = SHADE_ALPHA;
    ctx.fill(paths.planeShade);
    ctx.globalAlpha = 1;
    ctx.lineWidth = 0.4;
    ctx.strokeStyle = COLOURS.edge;
    ctx.stroke(paths.plane);
    ctx.fillStyle = COLOURS.canopy;
    ctx.fill(paths.canopy);
    // What a bullet must miss, a dot in the plane's middle.
    ctx.fillStyle = COLOURS.core;
    ctx.fill(paths.core);
    ctx.lineWidth = 0.55;
    ctx.stroke(paths.core);
  }

  /** Draws from now on in field units about `x`, `y`, turned by `turn` and sized by `size`. */
  #place(x: number, y: number, turn: number, size: number): void {
    const k = this.scale * size;
    const cos = Math.cos(turn) * k;
    const sin = Math.sin(turn) * k;
    this.ctx.setTransform(cos, sin, -sin, cos, x * this.scale, y * this.scale);
  }

  dispose(): void {
    this.#observer.disconnect();
  }
}
