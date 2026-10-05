// The first-person shooter test's bots (docs/plan.md, The first-person shooter test): low-poly
// figures that patrol the arena, chase the player once they see it, are shot, hear a shot near
// them or have patrolled long enough, finding their way round the blocks over the grid, and shoot
// back in bursts of three while their line to the player is clear, their aim a few degrees off,
// more while the player moves. Each wave's bots are harder than the last's, up to the eighth.

import type { Micros } from '$lib/input/contract';
import {
  castRay,
  cellX,
  cellZ,
  clearLine,
  PATROL,
  rayBox,
  slide,
  type Body,
  type Grid
} from './arena';
import { EYE, HEIGHT as PLAYER_HEIGHT, RADIUS as PLAYER_RADIUS, type Player } from './player';
import { scatter } from './weapon';

/** A bot's size: half its width, its height, and its body's and head's. */
export const BOT_RADIUS = 0.3;
export const BOT_HEIGHT = 1.77;
export const BODY_HEIGHT = 1.45;
export const HEAD_HALF = 0.16;
/** Where it sees and shoots from. */
export const BOT_EYE = 1.6;
export const BOT_HEALTH = 100;

/** How far a bot sees, and how wide, in degrees, before it is chasing; once it is, it sees the
 * player whichever way it faces. */
export const SIGHT = 35;
const SIGHT_WIDTH = 140;
/** It shoots from this close, and hears the player's shots from this close. */
export const FIRE_RANGE = 30;
export const HEARING = 20;
/** After this long on patrol, it hunts the player all the same. */
export const PATROL_US = 10_000_000;

/** Speeds, in metres a second: patrolling, strafing while it shoots, and how fast it turns, in
 * radians a second. */
const PATROL_SPEED = 1.8;
const STRAFE_SPEED = 1.2;
const TURN_SPEED = 6;
/** How often a chasing bot finds its path again, and how long it strafes one way. */
const REPATH_US = 500_000;
const STRAFE_US = 1_300_000;
/** A burst is three shots this far apart; its muzzle flashes this long with each. */
export const BURST = 3;
const BURST_GAP_US = 100_000;
export const FLASH_US = 60_000;
/** The player moving at walking speed throws a bot's aim off by this much more, in degrees. */
const MOVING_ERROR = 3;
/** A bot's shot reaches this far. */
const SHOT_REACH = 80;

/** The waves, from the first, which the last of then comes again and again. */
export const WAVES = 8;

/** How hard a wave is. */
export interface Wave {
  /** Its bots, one after another. */
  count: number;
  /** How fast they chase, in metres a second. */
  speed: number;
  /** How long one must see the player before it first fires. */
  reaction: Micros;
  /** The time from one burst to the next. */
  interval: Micros;
  /** How far their aim is off, at most, in degrees, while the player stands still. */
  error: number;
  /** What a hit takes from the player's health. */
  damage: number;
}

/** Wave `k`, from 0: from three bots to ten, a little faster each time, quicker to fire and
 * firing more often, harder hitting and aiming better, up to the eighth. */
export function wave(k: number): Wave {
  const level = Math.min(WAVES - 1, Math.max(0, k));
  const share = level / (WAVES - 1);
  return {
    count: 3 + level,
    speed: 3.4 + 0.1 * level,
    reaction: Math.round(800_000 - 400_000 * share),
    interval: Math.round(1_600_000 - 700_000 * share),
    error: 6 - 3.5 * share,
    damage: 6 + Math.round(4 * share)
  };
}

export type BotState = 'patrol' | 'chase' | 'down';

export class Bot implements Body {
  readonly id: number;
  x: number;
  y = 0;
  z: number;
  readonly radius = BOT_RADIUS;
  readonly height = BOT_HEIGHT;
  /** Which way it faces: 0 towards -z, growing to the left, as the player's view. */
  yaw = 0;
  health = BOT_HEALTH;
  state: BotState = 'patrol';
  readonly wave: Wave;
  /** How long it has patrolled, or been down. */
  for: Micros = 0;
  /** The cells it walks through, the next at `step`, `steps` of them. */
  readonly path = new Int32Array(256);
  steps = 0;
  step = 0;
  /** Where it heads, and until it finds its path there again. */
  goalX: number;
  goalZ: number;
  repath: Micros = 0;
  /** How long it has seen the player, without a break, and whether it sees it now. */
  seen: Micros = 0;
  sees = false;
  /** Shots left in its burst, and until its next. */
  burst = 0;
  wait: Micros = 0;
  /** Until its muzzle flash goes out. */
  flash: Micros = 0;
  /** Which way it strafes while it shoots, and for how long more. */
  strafe = 1;
  strafeFor: Micros = 0;
  /** How far it has walked, which swings its legs. */
  walked = 0;

  constructor(id: number, x: number, z: number, wave: Wave) {
    this.id = id;
    this.x = x;
    this.z = z;
    this.goalX = x;
    this.goalZ = z;
    this.wave = wave;
  }

  get alive(): boolean {
    return this.state !== 'down';
  }

  /** Takes a hit: down once its health is gone, and chasing the player otherwise. Says whether it
   * went down. */
  hit(damage: number): boolean {
    if (!this.alive) return false;
    this.health = Math.max(0, this.health - damage);
    if (this.health > 0) {
      this.alert();
      return false;
    }
    this.state = 'down';
    this.for = 0;
    this.flash = 0;
    return true;
  }

  /** Starts chasing the player, finding its way to it at once. */
  alert(): void {
    if (this.state !== 'patrol') return;
    this.state = 'chase';
    this.repath = 0;
  }

  /** Where a ray from `o` along unit `d` first meets its head and its body, into `out`, each
   * Infinity where it misses. */
  struck(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    out: { head: number; body: number }
  ): void {
    const { x, y, z } = this;
    const r = BOT_RADIUS;
    out.body = rayBox(ox, oy, oz, dx, dy, dz, x - r, y, z - r, x + r, y + BODY_HEIGHT, z + r);
    out.head = rayBox(
      ox,
      oy,
      oz,
      dx,
      dy,
      dz,
      x - HEAD_HALF,
      y + BODY_HEIGHT,
      z - HEAD_HALF,
      x + HEAD_HALF,
      y + BOT_HEIGHT,
      z + HEAD_HALF
    );
  }
}

/** What a bot needs of the game around it as it steps. */
export interface Around {
  player: Player;
  grid: Grid;
  random: () => number;
  /** The player is hit. */
  hurt(damage: number): void;
}

/** Reused for every bot's aim and shot, so stepping them allocates nothing. */
const aim = { x: 0, y: 0, z: 0 };
const shot = { x: 0, y: 0, z: 0 };

/** Steps a bot by `dt`: what it sees, where it walks, and whether it fires. */
export function stepBot(bot: Bot, dt: Micros, around: Around): void {
  bot.flash = Math.max(0, bot.flash - dt);
  if (!bot.alive) {
    bot.for += dt;
    return;
  }
  const { player } = around;
  const seconds = dt / 1_000_000;
  const dx = player.x - bot.x;
  const dz = player.z - bot.z;
  const distance = Math.sqrt(dx * dx + dz * dz);

  bot.sees = sees(bot, player, distance, dx, dz);
  if (bot.sees) bot.alert();
  bot.seen = bot.sees ? bot.seen + dt : 0;
  if (bot.state === 'patrol') {
    bot.for += dt;
    if (bot.for >= PATROL_US) bot.alert();
  }

  if (bot.state === 'chase' && bot.sees && distance <= FIRE_RANGE) {
    // Face the player, strafe a little, and shoot.
    face(bot, Math.atan2(-dx, -dz), seconds);
    bot.strafeFor -= dt;
    if (bot.strafeFor <= 0) {
      bot.strafe = around.random() < 0.5 ? -1 : 1;
      bot.strafeFor = STRAFE_US * (0.6 + 0.8 * around.random());
    }
    const side = (STRAFE_SPEED * seconds * bot.strafe) / Math.max(distance, 1e-6);
    if (slide(bot, -dz * side, dx * side)) bot.strafe = -bot.strafe;
    bot.walked += STRAFE_SPEED * seconds;
    fire(bot, dt, distance, around);
    return;
  }
  bot.burst = 0;

  // Walk: on patrol from point to point, or chasing, to wherever the player is now, finding the
  // way again every so often, and on patrol once it is where it was going.
  bot.repath -= dt;
  if (bot.state === 'chase' && bot.repath <= 0) {
    bot.repath = REPATH_US;
    route(bot, player.x, player.z, around.grid);
  } else if (bot.state === 'patrol' && bot.step >= bot.steps && bot.repath <= 0) {
    bot.repath = REPATH_US;
    const next = PATROL[Math.floor(around.random() * PATROL.length)];
    route(bot, next.x, next.z, around.grid);
  }
  walk(bot, bot.state === 'chase' ? bot.wave.speed : PATROL_SPEED, seconds);
}

/** Whether the bot sees the player: near enough, in front of it unless it is chasing, and with
 * nothing between its eye and the player's. */
function sees(bot: Bot, player: Player, distance: number, dx: number, dz: number): boolean {
  if (distance > SIGHT) return false;
  if (bot.state !== 'chase' && distance > 1e-6) {
    // The angle between where it faces and the player.
    const fx = -Math.sin(bot.yaw);
    const fz = -Math.cos(bot.yaw);
    const cos = (fx * dx + fz * dz) / distance;
    if (cos < Math.cos(((SIGHT_WIDTH / 2) * Math.PI) / 180)) return false;
  }
  return clearLine(bot.x, bot.y + BOT_EYE, bot.z, player.x, player.y + EYE, player.z);
}

/** Finds the bot's path to (`x`, `z`). */
function route(bot: Bot, x: number, z: number, grid: Grid): void {
  bot.goalX = x;
  bot.goalZ = z;
  bot.steps = grid.find(bot.x, bot.z, x, z, bot.path);
  bot.step = 0;
}

/** Walks the bot along its path at `speed`, facing where it goes. */
function walk(bot: Bot, speed: number, seconds: number): void {
  if (bot.step >= bot.steps) return;
  const cell = bot.path[bot.step];
  const tx = cellX(cell);
  const tz = cellZ(cell);
  const dx = tx - bot.x;
  const dz = tz - bot.z;
  const left = Math.sqrt(dx * dx + dz * dz);
  const stride = speed * seconds;
  if (left <= stride) {
    slide(bot, dx, dz);
    bot.step++;
  } else {
    slide(bot, (dx / left) * stride, (dz / left) * stride);
  }
  bot.walked += Math.min(left, stride);
  if (left > 1e-6) face(bot, Math.atan2(-dx, -dz), seconds);
}

/** Turns the bot towards `yaw`, at its speed. */
function face(bot: Bot, yaw: number, seconds: number): void {
  let turn = yaw - bot.yaw;
  turn = Math.atan2(Math.sin(turn), Math.cos(turn));
  const most = TURN_SPEED * seconds;
  bot.yaw += Math.max(-most, Math.min(most, turn));
}

/** Fires the bot's bursts at the player, once it has seen it long enough: three shots, then a
 * wait, each shot's aim off by up to its wave's error, and more while the player moves. */
function fire(bot: Bot, dt: Micros, distance: number, around: Around): void {
  if (bot.seen < bot.wave.reaction) return;
  bot.wait -= dt;
  if (bot.wait > 0) return;
  if (bot.burst === 0) bot.burst = BURST;
  bot.burst--;
  bot.wait += bot.burst > 0 ? BURST_GAP_US : bot.wave.interval;
  bot.flash = FLASH_US;

  const { player } = around;
  const ex = bot.x;
  const ey = bot.y + BOT_EYE;
  const ez = bot.z;
  // At the player's chest.
  aim.x = player.x - ex;
  aim.y = player.y + 1.2 - ey;
  aim.z = player.z - ez;
  const length = Math.sqrt(aim.x * aim.x + aim.y * aim.y + aim.z * aim.z);
  aim.x /= length;
  aim.y /= length;
  aim.z /= length;
  const error = bot.wave.error + MOVING_ERROR * Math.min(1.5, player.pace);
  scatter(aim, error, around.random(), around.random(), shot);
  const wall = castRay(ex, ey, ez, shot.x, shot.y, shot.z, SHOT_REACH);
  const r = PLAYER_RADIUS;
  const body = rayBox(
    ex,
    ey,
    ez,
    shot.x,
    shot.y,
    shot.z,
    player.x - r,
    player.y,
    player.z - r,
    player.x + r,
    player.y + PLAYER_HEIGHT,
    player.z + r
  );
  if (body < wall && body <= distance + 1) around.hurt(bot.wave.damage);
}
