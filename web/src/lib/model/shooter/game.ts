// The first-person shooter test's game (docs/plan.md, The first-person shooter test): the player,
// its rifle and the bots in the arena, stepped as one. The first wave comes two seconds after the
// player first moves or looks, and each next one four seconds after the last bot of the one
// before is down, harder each time up to the eighth, which then comes again and again. The
// player's health comes back once it goes four seconds unhit; at none, the player is down, and
// two seconds later the game starts over from the first wave. Nothing here counts as a score:
// the counts it keeps say only that something happened, for the view to show.

import type { Micros } from '$lib/input/contract';
import { seeded } from '../seeded';
import { castRay, clearLine, Grid, slide, SPAWNS, type Block } from './arena';
import { Bot, BOT_EYE, BOT_RADIUS, HEARING, stepBot, wave, WAVES, type Around } from './bots';
import { EYE, Player, RADIUS, type LookSettings, type Moves } from './player';
import { Rifle, scatter, type Asks } from './weapon';

/** The game is never stepped by more than this at once, so nothing passes through anything. */
export const MOST_STEP_US = 1_000_000 / 120;

export const HEALTH = 100;
/** Health comes back once the player goes this long unhit, this much a second. */
export const REGEN_AFTER_US = 4_000_000;
export const REGEN_PER_SECOND = 40;

/** The first wave comes this long after the player first moves or looks; the next, this long
 * after the last bot of a wave is down; its bots one after another, this far apart. */
export const FIRST_WAVE_US = 2_000_000;
export const NEXT_WAVE_US = 4_000_000;
export const COME_US = 600_000;
/** The player down stays down this long before the game starts over; a bot down stays this long
 * before it goes. */
export const DOWN_US = 2_000_000;
export const BOT_GONE_US = 2_500_000;

/** What a shot takes from a bot, in its body and in its head, and how far it reaches. */
export const BODY_DAMAGE = 25;
export const HEAD_DAMAGE = 50;
export const SHOT_REACH = 100;

/** Bots come in at least this far from the player, out of its sight where they can. */
export const COME_AWAY = 12;

/** The player begins with a stick pushed past this, as padbench counts a push as input
 * (INPUT_TRAVEL), so a stick that drifts begins nothing. */
export const BEGIN_PAST = 0.25;

/** Where shots landed, the latest IMPACTS of them. */
export const IMPACTS = 32;

/** Where the game is: waiting for the player to begin, a wave coming, a wave fighting, or the
 * player down. */
export type Phase = 'waiting' | 'coming' | 'fighting' | 'down';

/** What the pad asks of the game, set once a frame. The presses, and the pad's own turn, are
 * taken by the first step after they are set. */
export interface Controls {
  /** The left stick and the right, up negative. */
  moveX: number;
  moveY: number;
  lookX: number;
  lookY: number;
  /** R2 and L2 held. */
  fire: boolean;
  aim: boolean;
  /** Pressed since the last frame. */
  jump: boolean;
  reload: boolean;
  sprint: boolean;
  /** The pad's turn since the last frame, to the left and up, in radians, for gyro aim. */
  turnYaw: number;
  turnPitch: number;
}

export function noControls(): Controls {
  return {
    moveX: 0,
    moveY: 0,
    lookX: 0,
    lookY: 0,
    fire: false,
    aim: false,
    jump: false,
    reload: false,
    sprint: false,
    turnYaw: 0,
    turnPitch: 0
  };
}

/** Where a shot landed: the point, the way the surface faces, how long ago, and whether on a
 * bot. */
export interface Impact {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  age: Micros;
  bot: boolean;
}

/** Reused for each step's moves, asks, kick and shot, so a step allocates nothing. */
const moves: Moves = { x: 0, y: 0, sprint: false, jump: false, aiming: 0, busy: false };
const asks: Asks = { fire: false, aim: false, reload: false };
const kick = { up: 0, left: 0 };
const look = { x: 0, y: 0, z: 0 };
const ray = { x: 0, y: 0, z: 0 };
const struck = { head: Infinity, body: Infinity };
const met: { block: Block | 'floor' | undefined } = { block: undefined };

export class ShooterGame {
  readonly player = new Player();
  readonly rifle = new Rifle();
  readonly grid: Grid;
  bots: Bot[] = [];
  phase: Phase = 'waiting';
  health = HEALTH;
  /** Since the player was last hit. */
  hurt: Micros = Infinity;
  /** The player's shots that struck a bot, whether the latest struck its head, and the bots it
   * downed: counts the view follows to mark a hit, never shown. */
  hits = 0;
  headshot = false;
  downed = 0;
  /** How many times the game started over. */
  starts = 0;
  readonly impacts: Impact[] = Array.from({ length: IMPACTS }, () => ({
    x: 0,
    y: 0,
    z: 0,
    nx: 0,
    ny: 1,
    nz: 0,
    age: Infinity,
    bot: false
  }));
  #impact = 0;
  /** The wave, from 0, never shown. */
  #wave = 0;
  /** Until the next wave comes, or the player down starts over. */
  #timer: Micros = 0;
  /** The wave's bots still to come, and until the next. */
  #toCome = 0;
  #comeIn: Micros = 0;
  #ids = 0;
  readonly #random: () => number;
  readonly #around: Around;

  constructor(seed = 1) {
    this.#random = seeded(seed);
    this.grid = new Grid();
    this.#around = {
      player: this.player,
      grid: this.grid,
      random: this.#random,
      hurt: (damage) => this.#hurt(damage)
    };
  }

  /** Whether the player is down. */
  get down(): boolean {
    return this.phase === 'down';
  }

  /** The wave, from 0: the eighth is 7. For the tests; the view never says it. */
  get level(): number {
    return this.#wave;
  }

  /** Steps the game by `dt` with what the pad asks, as the look settings say. */
  step(dt: Micros, controls: Controls, settings: LookSettings): void {
    for (let left = dt; left > 0; left -= MOST_STEP_US) {
      this.#advance(Math.min(left, MOST_STEP_US), controls, settings);
    }
  }

  #advance(dt: Micros, controls: Controls, settings: LookSettings): void {
    const seconds = dt / 1_000_000;
    this.hurt += dt;
    for (const impact of this.impacts) impact.age += dt;
    for (const bot of this.bots) if (!bot.alive) bot.for += dt;
    this.#clearGone();
    if (this.phase === 'down') {
      this.#timer -= dt;
      if (this.#timer <= 0) this.#startOver();
      return;
    }

    const { player, rifle } = this;
    player.look(controls.lookX, controls.lookY, seconds, settings, rifle.aim);
    player.turn(controls.turnYaw, controls.turnPitch);
    controls.turnYaw = controls.turnPitch = 0;
    rifle.kick(dt, kick);
    player.turn(kick.left, kick.up);

    if (this.phase === 'waiting' && this.#begins(controls)) {
      this.phase = 'coming';
      this.#timer = FIRST_WAVE_US;
    }

    moves.x = controls.moveX;
    moves.y = controls.moveY;
    moves.sprint = controls.sprint;
    moves.jump = controls.jump;
    moves.aiming = rifle.aim;
    moves.busy = controls.fire || rifle.reloading > 0;
    player.move(moves, seconds);
    asks.fire = controls.fire;
    asks.aim = controls.aim;
    asks.reload = controls.reload;
    const fired = rifle.step(dt, asks, this.#random);
    controls.jump = controls.reload = controls.sprint = false;
    for (let k = 0; k < fired; k++) this.#shoot();
    if (fired > 0) this.#heard();

    this.#waves(dt);
    for (const bot of this.bots) stepBot(bot, dt, this.#around);
    this.#apart();
    // The bots may have downed the player.
    if (this.down) return;
    if (this.hurt >= REGEN_AFTER_US) {
      this.health = Math.min(HEALTH, this.health + REGEN_PER_SECOND * seconds);
    }
  }

  /** Whether the player begins: a stick pushed past BEGIN_PAST, or the trigger or a jump. */
  #begins(c: Controls): boolean {
    const past = BEGIN_PAST * BEGIN_PAST;
    return (
      c.moveX * c.moveX + c.moveY * c.moveY > past ||
      c.lookX * c.lookX + c.lookY * c.lookY > past ||
      c.fire ||
      c.jump
    );
  }

  /** A shot down the view, within the rifle's spread: it hits the first block or bot on its
   * line, a bot in its head or its body. */
  #shoot(): void {
    const { player, rifle } = this;
    player.facing(look);
    scatter(look, rifle.spread(player.pace, !player.onGround), this.#random(), this.#random(), ray);
    const ex = player.x;
    const ey = player.y + EYE;
    const ez = player.z;
    let nearest = castRay(ex, ey, ez, ray.x, ray.y, ray.z, SHOT_REACH, met);
    let target: Bot | undefined;
    let head = false;
    for (const bot of this.bots) {
      if (!bot.alive) continue;
      bot.struck(ex, ey, ez, ray.x, ray.y, ray.z, struck);
      if (struck.head < nearest) {
        nearest = struck.head;
        target = bot;
        head = true;
      }
      if (struck.body < nearest) {
        nearest = struck.body;
        target = bot;
        head = false;
      }
    }
    if (nearest === Infinity) return;
    const impact = this.impacts[this.#impact];
    this.#impact = (this.#impact + 1) % IMPACTS;
    impact.x = ex + ray.x * nearest;
    impact.y = ey + ray.y * nearest;
    impact.z = ez + ray.z * nearest;
    impact.age = 0;
    impact.bot = target !== undefined;
    if (target) {
      impact.nx = -ray.x;
      impact.ny = -ray.y;
      impact.nz = -ray.z;
      this.hits++;
      this.headshot = head;
      if (target.hit(head ? HEAD_DAMAGE : BODY_DAMAGE)) this.downed++;
    } else {
      faceOf(met.block, impact);
    }
  }

  /** Bots near enough to hear the shot come for the player. */
  #heard(): void {
    const { x, z } = this.player;
    for (const bot of this.bots) {
      const dx = bot.x - x;
      const dz = bot.z - z;
      if (dx * dx + dz * dz <= HEARING * HEARING) bot.alert();
    }
  }

  /** The player is hit: down once its health is gone. */
  #hurt(damage: number): void {
    if (this.phase === 'down') return;
    this.health = Math.max(0, this.health - damage);
    this.hurt = 0;
    if (this.health > 0) return;
    this.phase = 'down';
    this.#timer = DOWN_US;
    this.player.sprinting = false;
  }

  /** The waves: one coming, its bots coming in one after another, and once all of them are down,
   * the next coming, harder up to the last. */
  #waves(dt: Micros): void {
    if (this.phase === 'coming') {
      this.#timer -= dt;
      if (this.#timer > 0) return;
      this.phase = 'fighting';
      this.#toCome = wave(this.#wave).count;
      this.#comeIn = 0;
      return;
    }
    if (this.phase !== 'fighting') return;
    if (this.#toCome > 0) {
      this.#comeIn -= dt;
      if (this.#comeIn > 0) return;
      this.#comeIn += COME_US;
      if (this.#come()) this.#toCome--;
      return;
    }
    for (const bot of this.bots) if (bot.alive) return;
    this.phase = 'coming';
    this.#timer = NEXT_WAVE_US;
    this.#wave = Math.min(WAVES - 1, this.#wave + 1);
  }

  /** A bot comes in where it can: at least COME_AWAY from the player, by no other bot, and out
   * of the player's sight where any such place is. Says whether one came. */
  #come(): boolean {
    const { player } = this;
    let best = -1;
    let bestScore = -Infinity;
    for (let i = 0; i < SPAWNS.length; i++) {
      const { x, z } = SPAWNS[i];
      if (Math.hypot(x - player.x, z - player.z) < COME_AWAY) continue;
      if (this.bots.some((bot) => bot.alive && Math.hypot(bot.x - x, bot.z - z) < 1.5)) continue;
      const hidden = !clearLine(x, BOT_EYE, z, player.x, player.y + EYE, player.z);
      const score = (hidden ? 10 : 0) + this.#random();
      if (score <= bestScore) continue;
      bestScore = score;
      best = i;
    }
    if (best < 0) return false;
    const { x, z } = SPAWNS[best];
    const bot = new Bot(this.#ids++, x, z, wave(this.#wave));
    // Facing into the arena.
    bot.yaw = Math.atan2(x, z);
    this.bots.push(bot);
    return true;
  }

  /** Keeps bodies from standing in one another: two too close move apart, each half the way. */
  #apart(): void {
    const { bots, player } = this;
    for (let i = 0; i < bots.length; i++) {
      const a = bots[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < bots.length; j++) {
        const b = bots[j];
        if (b.alive) part(a, b, BOT_RADIUS * 2);
      }
      part(a, player, BOT_RADIUS + RADIUS);
    }
  }

  /** Bots down long enough go. */
  #clearGone(): void {
    let kept = 0;
    for (const bot of this.bots) {
      if (bot.alive || bot.for < BOT_GONE_US) this.bots[kept++] = bot;
    }
    this.bots.length = kept;
  }

  /** Back to the start: the arena clear, health and the rifle full, the first wave to come once
   * the player begins again. */
  #startOver(): void {
    this.player.reset();
    this.rifle.reset();
    this.health = HEALTH;
    this.hurt = Infinity;
    this.bots = [];
    this.phase = 'waiting';
    this.#wave = 0;
    this.#toCome = 0;
    for (const impact of this.impacts) impact.age = Infinity;
    this.starts++;
  }
}

/** Moves two bodies apart, each half the way, until they are `apart` from each other, sliding
 * along the blocks as they go. */
function part(
  a: { x: number; y: number; z: number; radius: number; height: number },
  b: { x: number; y: number; z: number; radius: number; height: number },
  apart: number
): void {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const d = Math.sqrt(dx * dx + dz * dz);
  if (d >= apart || Math.abs(a.y - b.y) >= 1.5) return;
  // One right on top of the other moves aside along x.
  const ux = d > 1e-6 ? dx / d : 1;
  const uz = d > 1e-6 ? dz / d : 0;
  const push = (apart - d) / 2;
  slide(a, -ux * push, -uz * push);
  slide(b, ux * push, uz * push);
}

/** The way the face a shot struck faces: the floor's up, or a block's face the point is on. */
function faceOf(block: Block | 'floor' | undefined, impact: Impact): void {
  impact.nx = 0;
  impact.ny = 1;
  impact.nz = 0;
  if (!block || block === 'floor') return;
  const near = 1e-4;
  if (Math.abs(impact.y - block.y1) < near) return;
  impact.ny = 0;
  if (Math.abs(impact.x - block.x0) < near) impact.nx = -1;
  else if (Math.abs(impact.x - block.x1) < near) impact.nx = 1;
  else if (Math.abs(impact.z - block.z0) < near) impact.nz = -1;
  else if (Math.abs(impact.z - block.z1) < near) impact.nz = 1;
  else impact.ny = -1;
}
