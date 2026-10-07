// The shoot 'em up test's readings and game (docs/plan.md, The shoot 'em up test): a plane flown
// between bullets by the d-pad or either stick, whichever moved last, and what they report as they
// fly it. There is no score: the readings are of the pad. The game is plain state stepped once a
// frame, on a field that never scrolls, so it can be drawn by any component and tested without
// one; only the plane, the enemy planes and their bullets move, all slower than the plane, and the
// enemies fire as they fly, never stopping. It grows harder, stage by stage, the longer the plane
// goes unhit.

import type { Micros } from '$lib/input/contract';
import { FIELD } from './field';
import { seeded } from './seeded';
import type { Direction } from './socd';
import { StickReadings } from './stick-readings';

/** Which control steers the plane. */
export type Steering = 'dpad' | 'left' | 'right';

/** A stick steers once pushed past this, as padbench counts a push as input (INPUT_TRAVEL). */
export const STEER_PAST = 0.25;

/** The d-pad's diagonals, as numpad digits. */
export const DIAGONALS = [7, 9, 1, 3] as const;

/** What the d-pad and the sticks report while the test watches the pad: which steers, the
 * d-pad's directions held and the diagonals it gave, and each stick's latest values and readings.
 * Not reactive. */
export class DodgeReadings {
  steering: Steering | undefined;
  readonly held: Record<Direction, boolean> = {
    up: false,
    down: false,
    left: false,
    right: false
  };
  /** The diagonals the d-pad gave, as numpad digits. */
  readonly diagonals = new Set<number>();
  lx = 0;
  ly = 0;
  rx = 0;
  ry = 0;
  /** Each stick's dead zone and angles. */
  readonly left = new StickReadings();
  readonly right = new StickReadings();
  #leftOut = false;
  #rightOut = false;

  /** A d-pad direction pressed or let go: a press steers, and two directions held together, and
   * only those, give a diagonal. */
  dpad(direction: Direction, down: boolean): void {
    this.held[direction] = down;
    if (!down) return;
    this.steering = 'dpad';
    const { up, down: lower, left, right } = this.held;
    if (up === lower || left === right) return;
    this.diagonals.add(up ? (left ? 7 : 9) : left ? 1 : 3);
  }

  /** Takes a row's sticks, normalised, where the pad has them; a stick pushed out past STEER_PAST
   * steers. */
  sample(
    lx: number | undefined,
    ly: number | undefined,
    rx: number | undefined,
    ry: number | undefined
  ): void {
    if (lx !== undefined && ly !== undefined) {
      this.lx = lx;
      this.ly = ly;
      this.left.sample(lx, ly);
      const out = lx * lx + ly * ly > STEER_PAST * STEER_PAST;
      if (out && !this.#leftOut) this.steering = 'left';
      this.#leftOut = out;
    }
    if (rx !== undefined && ry !== undefined) {
      this.rx = rx;
      this.ry = ry;
      this.right.sample(rx, ry);
      const out = rx * rx + ry * ry > STEER_PAST * STEER_PAST;
      if (out && !this.#rightOut) this.steering = 'right';
      this.#rightOut = out;
    }
  }

  /** The push steering the plane, up negative: the d-pad's at full speed, the same diagonally as
   * straight, or the steering stick's as it reads. */
  push(): { x: number; y: number } {
    switch (this.steering) {
      case 'dpad': {
        const { up, down, left, right } = this.held;
        const x = Number(right) - Number(left);
        const y = Number(down) - Number(up);
        const scale = x !== 0 && y !== 0 ? Math.SQRT1_2 : 1;
        return { x: x * scale, y: y * scale };
      }
      case 'left':
        return { x: this.lx, y: this.ly };
      case 'right':
        return { x: this.rx, y: this.ry };
      default:
        return { x: 0, y: 0 };
    }
  }
}

/** The plane at full push crosses the field's width in this long. */
export const PLANE_CROSS_US = 2_000_000;
/** Where the plane starts, at the foot of the field, and how close its middle comes to an edge,
 * which keeps its wings inside. */
export const PLANE_START = { x: FIELD.width / 2, y: FIELD.height - 14 } as const;
export const PLANE_MARGIN = 7;
/** What a bullet must miss: the dot in the plane's middle. */
export const PLANE_HIT = 2;
export const BULLET_R = 1.4;
/** How close to an enemy plane's middle the plane's dot can come. */
export const ENEMY_HIT = 3;

/** At the first stage, never more bullets than this at once, nor more enemy planes; where the
 * system asks for less motion, never more than CALM_BULLETS at any stage. */
export const MOST_BULLETS = 32;
export const MOST_ENEMIES = 4;
export const CALM_BULLETS = 24;

/** The first enemy comes this long after the plane first moves, or after it was hit; then, at the
 * first stage, one each SPAWN_US, or each CALM_SPAWN_US where the system asks for less motion. */
export const FIRST_US = 1_000_000;
export const SPAWN_US = 1_600_000;
export const CALM_SPAWN_US = 2_400_000;
/** At the last stage, an enemy each LAST_SPAWN_US, and as much less often where calm. */
const LAST_SPAWN_US = 600_000;
/** Where the system asks for less motion, enemies and their bullets come at this pace. */
export const CALM_PACE = 2 / 3;

/** The game moves on a stage each STAGE_US the plane goes unhit, up to the last of STAGES, and
 * back to the first when it is hit. */
export const STAGE_US = 10_000_000;
export const STAGES = 8;

/** How hard a stage is. */
export interface Stage {
  /** The time between one enemy and the next. */
  spawn: Micros;
  /** The most enemy planes, and bullets, at once. */
  enemies: number;
  bullets: number;
  /** How fast enemies and their bullets come, against the first stage's, calm where asked. */
  pace: number;
  /** How often enemies fire, against the first stage's. */
  fire: number;
  /** The bullets in a fan, a ring and an aimed volley. */
  fan: number;
  ring: number;
  aimed: number;
  /** Whether divers come, which fire nothing but fly at the plane. */
  divers: boolean;
}

/** Stage `level`, from 0: each one brings enemies sooner, more of them at once every other stage,
 * firing more often, their bullets a tenth faster, up to 70% faster at the last, which is still
 * slower than the plane, and their volleys fuller, aimed shots in threes from the third and fives
 * from the sixth; divers come from the fourth. */
export function stage(level: number, calm = false): Stage {
  const k = Math.min(STAGES - 1, Math.max(0, level));
  const spawn = SPAWN_US - ((SPAWN_US - LAST_SPAWN_US) * k) / (STAGES - 1);
  return {
    spawn: calm ? (spawn * CALM_SPAWN_US) / SPAWN_US : spawn,
    enemies: MOST_ENEMIES + Math.floor(k / 2),
    bullets: calm ? CALM_BULLETS : MOST_BULLETS + 4 * k,
    pace: (calm ? CALM_PACE : 1) * (1 + 0.1 * k),
    fire: 1 + 0.15 * k,
    fan: 5 + 2 * Math.floor(k / 2),
    ring: 12 + 2 * k,
    aimed: k >= 5 ? 5 : k >= 2 ? 3 : 1,
    divers: k >= 3
  };
}

/** How each kind of enemy flies, in field units a second at the first stage's pace, none as fast
 * as the plane even at the last stage's: a gunship straight down, drifting a little towards the
 * field's middle; a sweeper across the field from one side, sloping down; a weaver down, swaying
 * from side to side; and a diver down to its line, then straight at where the plane was then. */
const GUNSHIP_SPEED = 15;
const GUNSHIP_DRIFT = 0.04;
const SWEEP = { x: 20, y: 10 } as const;
const WEAVE = { speed: 13, width: 14, period: 4 } as const;
const DIVER_SPEED = 26;
const DIVE_SPEED = 40;

/** Below this line enemies fire no more, so no shot is ever fired from close by the plane. */
export const FIRE_LINE = FIELD.height / 2;

export type EnemyKind = 'aimed' | 'fan' | 'ring' | 'diver';

/** What each kind of enemy fires as it flies, at the first stage: when it first fires after it
 * comes in, how often after, how many volleys at most, and how fast its bullets go. A diver fires
 * nothing. */
const KINDS: Record<EnemyKind, { first: Micros; every: Micros; volleys: number; speed: number }> = {
  aimed: { first: 900_000, every: 1_000_000, volleys: 4, speed: 44 },
  fan: { first: 600_000, every: 1_200_000, volleys: 3, speed: 34 },
  ring: { first: 600_000, every: 1_000_000, volleys: 3, speed: 30 },
  diver: { first: Infinity, every: 1, volleys: 0, speed: 0 }
};

/** How far a fan spreads, either side of straight down, and the gap between the shots of an
 * aimed volley. */
const FAN_SPREAD = Math.PI / 3;
const AIMED_GAP = Math.PI / 15;

/** One step of the game is never longer than this, so nothing passes through the plane between
 * two looks. */
const SUBSTEP_US = 1_000_000 / 120;

export interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  /** Where it flies, in field units a second, which it faces. */
  vx: number;
  vy: number;
  /** Where it came in, which a gunship drifts from towards the middle. */
  from: number;
  /** Which way a sweeper crosses the field: 1 to the east, -1 to the west. */
  across: 1 | -1;
  /** Where a diver turns at the plane. */
  line: number;
  /** Whether a diver has turned at the plane. */
  diving: boolean;
  /** How long it has flown. */
  flown: Micros;
  /** The volleys it has fired. */
  fired: number;
  /** The stage it came at, which sets its pace and its volleys. */
  stage: Stage;
}

export interface Bullet {
  id: number;
  x: number;
  y: number;
  /** In field units a second. */
  vx: number;
  vy: number;
}

/** The game: the plane flown by a push, enemy planes coming in from the top and firing as they
 * fly across, and the plane starting over when it touches one or a bullet. */
export class DodgeGame {
  readonly plane = { x: PLANE_START.x, y: PLANE_START.y };
  enemies: Enemy[] = [];
  bullets: Bullet[] = [];
  /** Where the plane was last hit, until the next enemy comes. */
  hit: { x: number; y: number } | undefined;
  /** How many times it started over. */
  resets = 0;
  #started = false;
  /** How long the plane has gone unhit since it first moved. */
  #unhit = 0;
  #next = FIRST_US;
  #ids = 0;
  #random: () => number;

  constructor(seed = 1) {
    this.#random = seeded(seed);
  }

  /** Whether the plane has moved yet, which starts the game. */
  get started(): boolean {
    return this.#started;
  }

  /** The stage the game is at, from 0. */
  get level(): number {
    return Math.min(STAGES - 1, Math.floor(this.#unhit / STAGE_US));
  }

  /** Steps the game by `dt` microseconds with the push at `sx`, `sy`, calm where the system asks
   * for less motion; says whether the plane was hit and the game started over. Nothing comes
   * until the plane first moves. */
  step(sx: number, sy: number, dt: Micros, calm = false): boolean {
    if (!this.#started) {
      if (sx === 0 && sy === 0) return false;
      this.#started = true;
    }
    for (let left = dt; left > 0; left -= SUBSTEP_US) {
      if (!this.#advance(sx, sy, Math.min(left, SUBSTEP_US), calm)) continue;
      this.#reset();
      return true;
    }
    return false;
  }

  /** Moves everything on by `dt`; says whether the plane touched anything. It runs many times a
   * frame, so it makes nothing: what leaves the field is let go of in place. */
  #advance(sx: number, sy: number, dt: Micros, calm: boolean): boolean {
    const seconds = dt / 1_000_000;
    const plane = this.plane;
    const r = Math.sqrt(sx * sx + sy * sy);
    // A square gate reaches past 1 in its corners; the plane is never faster all the same.
    const speed = ((FIELD.width / PLANE_CROSS_US) * dt) / Math.max(1, r);
    plane.x = Math.min(FIELD.width - PLANE_MARGIN, Math.max(PLANE_MARGIN, plane.x + sx * speed));
    plane.y = Math.min(FIELD.height - PLANE_MARGIN, Math.max(PLANE_MARGIN, plane.y + sy * speed));

    this.#unhit += dt;
    this.#next -= dt;
    if (this.#next <= 0) {
      const now = stage(this.level, calm);
      this.#next += now.spawn;
      if (this.enemies.length < now.enemies) this.#spawn(now);
    }

    const { enemies, bullets } = this;
    let kept = 0;
    for (const enemy of enemies) {
      this.#fly(enemy, dt, seconds);
      const { x, y } = enemy;
      if (y < FIELD.height + 8 && y > -10 && x > -8 && x < FIELD.width + 8) enemies[kept++] = enemy;
    }
    enemies.length = kept;
    kept = 0;
    for (const bullet of bullets) {
      bullet.x += bullet.vx * seconds;
      bullet.y += bullet.vy * seconds;
      const { x, y } = bullet;
      if (x > -4 && x < FIELD.width + 4 && y > -4 && y < FIELD.height + 4) bullets[kept++] = bullet;
    }
    bullets.length = kept;

    for (const bullet of bullets) {
      if (near(plane, bullet, PLANE_HIT + BULLET_R)) return true;
    }
    for (const enemy of enemies) {
      if (near(plane, enemy, PLANE_HIT + ENEMY_HIT)) return true;
    }
    return false;
  }

  /** An enemy of a kind chosen at random, divers among them once the stage brings them, comes in
   * from the top: a sweeper near one side, to cross to the other, and the rest anywhere along it,
   * a weaver far enough in to sway. */
  #spawn(stage: Stage): void {
    const random = this.#random;
    const pick = random() * (stage.divers ? 1 : 0.75);
    const kind: EnemyKind =
      pick < 0.3 ? 'aimed' : pick < 0.55 ? 'fan' : pick < 0.75 ? 'ring' : 'diver';
    const across = random() < 0.5 ? 1 : -1;
    const x =
      kind === 'fan'
        ? FIELD.width / 2 - across * (FIELD.width / 2 - 8 - random() * 32)
        : kind === 'ring'
          ? WEAVE.width + 16 + random() * (FIELD.width - 2 * WEAVE.width - 32)
          : 14 + random() * (FIELD.width - 28);
    this.enemies.push({
      id: this.#ids++,
      kind,
      x,
      y: -6,
      vx: 0,
      vy: 0,
      from: x,
      across,
      line: 12 + random() * 22,
      diving: false,
      flown: 0,
      fired: 0,
      stage
    });
    this.hit = undefined;
  }

  /** Moves an enemy on by `dt` along its kind's way, at its stage's pace, firing as it goes, until
   * it has fired all its volleys or flown past the fire line. A diver turns at the plane once it
   * reaches its line, at where the plane was then. */
  #fly(enemy: Enemy, dt: Micros, seconds: number): void {
    const { pace, fire } = enemy.stage;
    enemy.flown += dt;
    switch (enemy.kind) {
      case 'aimed':
        enemy.vx = (FIELD.width / 2 - enemy.from) * GUNSHIP_DRIFT * pace;
        enemy.vy = GUNSHIP_SPEED * pace;
        break;
      case 'fan':
        enemy.vx = enemy.across * SWEEP.x * pace;
        enemy.vy = SWEEP.y * pace;
        break;
      case 'ring': {
        // Its sway, WEAVE.width either side of where it came in, as it goes.
        const rate = (2 * Math.PI) / WEAVE.period;
        const along = (enemy.flown / 1_000_000) * pace;
        enemy.vx = WEAVE.width * rate * Math.cos(rate * along) * pace;
        enemy.vy = WEAVE.speed * pace;
        break;
      }
      case 'diver':
        if (!enemy.diving && enemy.y >= enemy.line) {
          enemy.diving = true;
          const at = Math.atan2(this.plane.y - enemy.y, this.plane.x - enemy.x);
          enemy.vx = DIVE_SPEED * pace * Math.cos(at);
          enemy.vy = DIVE_SPEED * pace * Math.sin(at);
        } else if (!enemy.diving) {
          enemy.vx = 0;
          enemy.vy = DIVER_SPEED * pace;
        }
        break;
    }
    enemy.x += enemy.vx * seconds;
    enemy.y += enemy.vy * seconds;
    const kind = KINDS[enemy.kind];
    for (
      let shot = kind.first + (enemy.fired * kind.every) / fire;
      shot <= enemy.flown && enemy.fired < kind.volleys;
      shot += kind.every / fire
    ) {
      if (enemy.y < 0 || enemy.y > FIRE_LINE) return;
      enemy.fired++;
      this.#fire(enemy, kind.speed * pace);
    }
  }

  /** An enemy's volley, as full as its stage makes it: shots aimed at the plane, the middle one
   * straight at it, a fan downwards, or a ring every way, each ring turned half a gap from the
   * last. */
  #fire(enemy: Enemy, speed: number): void {
    const { aimed, fan, ring } = enemy.stage;
    if (enemy.kind === 'aimed') {
      const at = Math.atan2(this.plane.y - enemy.y, this.plane.x - enemy.x);
      for (let i = 0; i < aimed; i++)
        this.#shoot(enemy, speed, at + AIMED_GAP * (i - (aimed - 1) / 2));
    } else if (enemy.kind === 'fan') {
      for (let i = 0; i < fan; i++) {
        this.#shoot(enemy, speed, Math.PI / 2 + FAN_SPREAD * (i / (fan - 1) - 0.5));
      }
    } else {
      const turn = (enemy.fired % 2) * (Math.PI / ring);
      for (let i = 0; i < ring; i++) this.#shoot(enemy, speed, turn + (2 * Math.PI * i) / ring);
    }
  }

  /** A bullet from an enemy at `speed` towards `angle`, unless its stage holds as many already. */
  #shoot(enemy: Enemy, speed: number, angle: number): void {
    if (this.bullets.length >= enemy.stage.bullets) return;
    this.bullets.push({
      id: this.#ids++,
      x: enemy.x,
      y: enemy.y,
      vx: speed * Math.cos(angle),
      vy: speed * Math.sin(angle)
    });
  }

  /** Starts over at the first stage: the field clears, the plane goes back to its start, and the
   * enemies begin again after FIRST_US. */
  #reset(): void {
    this.hit = { x: this.plane.x, y: this.plane.y };
    this.plane.x = PLANE_START.x;
    this.plane.y = PLANE_START.y;
    this.enemies = [];
    this.bullets = [];
    this.#unhit = 0;
    this.#next = FIRST_US;
    this.resets++;
  }
}

/** Whether `thing` is within `reach` of the plane's middle. */
function near(plane: { x: number; y: number }, thing: { x: number; y: number }, reach: number) {
  const dx = thing.x - plane.x;
  const dy = thing.y - plane.y;
  return dx * dx + dy * dy < reach * reach;
}
