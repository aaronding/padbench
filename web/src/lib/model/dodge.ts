// The shoot 'em up test's readings and game (docs/plan.md, The shoot 'em up test): a plane flown
// between bullets by the d-pad or either stick, whichever moved last, and what they report as they
// fly it. There is no score: the readings are of the pad. The game is plain state stepped once a
// frame, on a field that never scrolls, so it can be drawn by any component and tested without
// one; only the plane, the enemy planes and their bullets move, all slower than the plane. It grows
// harder, stage by stage, the longer the plane goes unhit.

import type { Micros } from '$lib/input/contract';
import { seeded } from './seeded';
import { FIELD, StickReadings } from './shooter';
import type { Direction } from './socd';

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
  /** Each stick's dead zone and angles, measured as the shooter test measures the right stick's. */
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

  /** Takes a row's sticks, normalised, where the pad has them, at `t`; a stick pushed out past
   * STEER_PAST steers. */
  sample(
    lx: number | undefined,
    ly: number | undefined,
    rx: number | undefined,
    ry: number | undefined,
    t: Micros
  ): void {
    if (lx !== undefined && ly !== undefined) {
      this.lx = lx;
      this.ly = ly;
      this.left.sample(lx, ly, t);
      const out = lx * lx + ly * ly > STEER_PAST * STEER_PAST;
      if (out && !this.#leftOut) this.steering = 'left';
      this.#leftOut = out;
    }
    if (rx !== undefined && ry !== undefined) {
      this.rx = rx;
      this.ry = ry;
      this.right.sample(rx, ry, t);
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
 * system asks for less motion, never more bullets at any stage. */
export const MOST_BULLETS = 24;
export const MOST_ENEMIES = 3;

/** The first enemy comes this long after the plane first moves, or after it was hit; then, at the
 * first stage, one each SPAWN_US, or each CALM_SPAWN_US where the system asks for less motion. */
export const FIRST_US = 1_500_000;
export const SPAWN_US = 2_400_000;
export const CALM_SPAWN_US = 3_600_000;
/** Where the system asks for less motion, enemies and their bullets come at this pace. */
export const CALM_PACE = 2 / 3;

/** The game moves on a stage each STAGE_US the plane goes unhit, up to the last of STAGES, and
 * back to the first when it is hit. */
export const STAGE_US = 20_000_000;
export const STAGES = 6;

/** How hard a stage is. */
export interface Stage {
  /** The time between one enemy and the next. */
  spawn: Micros;
  /** The most enemy planes, and bullets, at once. */
  enemies: number;
  bullets: number;
  /** How fast enemies and their bullets come, against the first stage's, calm where asked. */
  pace: number;
  /** The bullets in a fan, a ring and an aimed volley. */
  fan: number;
  ring: number;
  aimed: number;
}

/** Stage `level`, from 0: each one brings enemies sooner, more of them at once from the third,
 * their bullets a tenth faster, up to half as fast again at the last, which is still slower than
 * the plane, and their volleys fuller, aimed shots in threes from the fourth. */
export function stage(level: number, calm = false): Stage {
  const k = Math.min(STAGES - 1, Math.max(0, level));
  return {
    spawn: (calm ? CALM_SPAWN_US : SPAWN_US) * (1 - 0.1 * k),
    enemies: MOST_ENEMIES + Math.floor(k / 2),
    bullets: calm ? MOST_BULLETS : MOST_BULLETS + 4 * k,
    pace: (calm ? CALM_PACE : 1) * (1 + 0.1 * k),
    fan: 5 + 2 * Math.floor(k / 2),
    ring: 10 + 2 * k,
    aimed: k >= 3 ? 3 : 1
  };
}

/** Speeds, in field units a second: an enemy coming in and leaving, and each kind's bullets. All
 * are slower than the plane, which crosses the field's width in PLANE_CROSS_US. */
const ENTER_SPEED = 20;
const LEAVE_SPEED = 24;

export type EnemyKind = 'aimed' | 'fan' | 'ring';

/** What each kind of enemy does while it hovers: how long it stays, when it fires, how fast its
 * bullets go, and how many it fires each time. */
const KINDS: Record<EnemyKind, { hover: Micros; fires: readonly Micros[]; speed: number }> = {
  aimed: { hover: 3_600_000, fires: [600_000, 1_800_000, 3_000_000], speed: 36 },
  fan: { hover: 3_000_000, fires: [800_000, 2_200_000], speed: 30 },
  ring: { hover: 2_600_000, fires: [800_000, 1_800_000], speed: 26 }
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
  /** Where it stops coming in, and hovers. */
  line: number;
  phase: 'in' | 'hover' | 'out';
  /** How long it has hovered. */
  hovered: Micros;
  /** The shots it has fired. */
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

/** The game: the plane flown by a push, enemy planes coming in from the top, firing as they
 * hover, and the plane starting over when it touches one or a bullet. */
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

  /** Moves everything on by `dt`; says whether the plane touched anything. */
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

    for (const enemy of this.enemies) this.#fly(enemy, dt, seconds);
    this.enemies = this.enemies.filter((enemy) => enemy.y < FIELD.height + 8);
    for (const bullet of this.bullets) {
      bullet.x += bullet.vx * seconds;
      bullet.y += bullet.vy * seconds;
    }
    this.bullets = this.bullets.filter(
      (b) => b.x > -4 && b.x < FIELD.width + 4 && b.y > -4 && b.y < FIELD.height + 4
    );

    const near = (x: number, y: number, reach: number) =>
      (x - plane.x) ** 2 + (y - plane.y) ** 2 < reach * reach;
    return (
      this.bullets.some((b) => near(b.x, b.y, PLANE_HIT + BULLET_R)) ||
      this.enemies.some((e) => near(e.x, e.y, PLANE_HIT + ENEMY_HIT))
    );
  }

  /** An enemy of a kind chosen at random comes in from the top, somewhere along it. */
  #spawn(stage: Stage): void {
    const pick = this.#random();
    const kind: EnemyKind = pick < 0.4 ? 'aimed' : pick < 0.75 ? 'fan' : 'ring';
    this.enemies.push({
      id: this.#ids++,
      kind,
      x: 14 + this.#random() * (FIELD.width - 28),
      y: -6,
      line: 12 + this.#random() * 22,
      phase: 'in',
      hovered: 0,
      fired: 0,
      stage
    });
    this.hit = undefined;
  }

  /** Moves an enemy on by `dt`: in to its line, hovering while it fires, then down and out. */
  #fly(enemy: Enemy, dt: Micros, seconds: number): void {
    if (enemy.phase === 'in') {
      enemy.y = Math.min(enemy.line, enemy.y + ENTER_SPEED * enemy.stage.pace * seconds);
      if (enemy.y >= enemy.line) enemy.phase = 'hover';
      return;
    }
    if (enemy.phase === 'out') {
      enemy.y += LEAVE_SPEED * enemy.stage.pace * seconds;
      return;
    }
    const kind = KINDS[enemy.kind];
    enemy.hovered += dt;
    while (enemy.fired < kind.fires.length && enemy.hovered >= kind.fires[enemy.fired]) {
      enemy.fired++;
      this.#fire(enemy, kind.speed * enemy.stage.pace);
    }
    if (enemy.hovered >= kind.hover) enemy.phase = 'out';
  }

  /** An enemy's volley, as full as its stage makes it: shots aimed at the plane, the middle one
   * straight at it, a fan downwards, or a ring every way, each ring turned half a gap from the
   * last. */
  #fire(enemy: Enemy, speed: number): void {
    const { aimed, fan, ring, bullets } = enemy.stage;
    const angles: number[] = [];
    if (enemy.kind === 'aimed') {
      const at = Math.atan2(this.plane.y - enemy.y, this.plane.x - enemy.x);
      for (let i = 0; i < aimed; i++) angles.push(at + AIMED_GAP * (i - (aimed - 1) / 2));
    } else if (enemy.kind === 'fan') {
      for (let i = 0; i < fan; i++) angles.push(Math.PI / 2 + FAN_SPREAD * (i / (fan - 1) - 0.5));
    } else {
      const turn = (enemy.fired % 2) * (Math.PI / ring);
      for (let i = 0; i < ring; i++) angles.push(turn + (2 * Math.PI * i) / ring);
    }
    for (const angle of angles) {
      if (this.bullets.length >= bullets) return;
      this.bullets.push({
        id: this.#ids++,
        x: enemy.x,
        y: enemy.y,
        vx: speed * Math.cos(angle),
        vy: speed * Math.sin(angle)
      });
    }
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
