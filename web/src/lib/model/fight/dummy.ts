// The fighting-game test's dummy (docs/plan.md, The fighting-game test): a computer training dummy,
// as in a fighting game's training mode, which never fights back. It stands, crouches or jumps on
// the spot again and again, as set, and blocks nothing, everything, or from the hit after the
// first until it has stood free for half a second, each attack as it must be blocked: standing for
// an overhead, crouching for a low, never a grab, nor in the air. It takes hits, hitstun and
// knockback; a launcher throws it up, to be hit up to JUGGLES more times before it lands, and a
// launcher, a sweep or a slam knocks it down, to get up a moment later. Its health refills once
// it has stood free for a second, so it is never knocked out, and nothing counts its knockdowns.

import { box, place, type Box, type Facing } from './boxes';
import { GRAVITY, type Hit, type ThrowPath } from './moves';

export type DummyStance = 'stand' | 'crouch' | 'jump';
export type DummyBlock = 'none' | 'all' | 'after-first';

/** How the dummy behaves, set beside the game. */
export interface DummySettings {
  stance: DummyStance;
  block: DummyBlock;
}

export const DEFAULT_DUMMY: DummySettings = { stance: 'stand', block: 'none' };

/** What the dummy is doing: standing, crouching, jumping, blocking, held in hitstun, in the air
 * from a hit, knocked down, getting up, or held by a grab. */
export type DummyAction =
  | 'stand'
  | 'crouch'
  | 'prejump'
  | 'jump'
  | 'land'
  | 'block'
  | 'hit'
  | 'air'
  | 'down'
  | 'getup'
  | 'held';

export const MAX_HEALTH = 1000;
/** Frames it lies once knocked down, and takes to get up, struck by nothing in either. */
export const DOWN_FRAMES = 36;
export const GETUP_FRAMES = 24;
/** The most hits it takes in the air before it lands, once thrown up. */
export const JUGGLES = 3;
/** Set to block after the first hit, it guards until it has stood free this long. */
export const GUARD_FRAMES = 30;
/** Its health refills once it has stood free this long, this much a frame. */
export const REFILL_AFTER = 60;
export const REFILL_SPEED = 25;
/** Set to jump, it waits this long on the floor between jumps, then leaves the floor in PREJUMP
 * frames, as the fighter does, at JUMP_UP, and lands in LANDING frames. */
export const JUMP_WAIT = 18;
const PREJUMP = 4;
export const JUMP_UP = 18;
export const LANDING = 4;
/** An air hit that throws it nowhere still lifts it a little, and away. */
const AIR_HIT = { up: 7, away: 2 };
const SWEEP = { up: 5, away: 1.5 };

/** Its hurtboxes: standing, crouching, jumping and thrown up. */
const STANDING = box(-30, 30, 0, 188);
const CROUCHING = box(-34, 34, 0, 118);
const JUMPING = box(-28, 28, 30, 176);
const THROWN = box(-44, 44, 0, 80);

export class Dummy {
  x = 0;
  y = 0;
  /** Where it was before the latest step, which the drawing eases from. */
  px = 0;
  py = 0;
  vx = 0;
  vy = 0;
  facing: Facing = -1;
  action: DummyAction = 'stand';
  /** Frames into the action: 1 on its first, 0 until it has had one. */
  frame = 0;
  /** Whether it is crouching, as it stands, blocks or is hit. */
  low = false;
  /** Frames left of hitstun or blockstun. */
  stun = 0;
  /** Its slide from a push: the speed now, which way, and how much it slows each frame. */
  slide = 0;
  slideWay: Facing = 1;
  #slows = 0;
  health = MAX_HEALTH;
  /** Hits taken in the air since it was thrown up. */
  juggles = 0;
  /** Whether it lands knocked down. */
  knockedDown = false;
  /** Set to block after the first hit: whether it now guards. */
  guarding = false;
  /** Frames it has stood free. */
  free = 0;
  /** How hard the latest hit or block was, 0 light to 3 a super's last, for the drawing. */
  weight = 0;
  /** Whether it is off the floor. */
  airborne = false;
  /** Whether it landed in the latest step, for the dust, and whether that was a knockdown. */
  landed = false;
  /** While held, the throw holding it, and how far round the Turnstile Slam has spun it, from 0
   * to 1. */
  heldBy: ThrowPath = 'slam';
  turn = 0;
  /** While held, how far a back throw has swung it over the fighter's head, from 0, ahead, to 1,
   * behind. */
  over = 0;

  /** Puts it at `x` on the floor, facing `facing`, at full health. */
  place(x: number, facing: Facing, settings: DummySettings): void {
    this.x = this.px = x;
    this.y = this.py = 0;
    this.vx = this.vy = 0;
    this.facing = facing;
    this.health = MAX_HEALTH;
    this.guarding = false;
    this.#settle(settings);
  }

  /** Whether it is free: standing, crouching, or in its own jump, not held by a hit or a grab. */
  get isFree(): boolean {
    return (
      this.action === 'stand' ||
      this.action === 'crouch' ||
      this.action === 'prejump' ||
      this.action === 'jump' ||
      this.action === 'land'
    );
  }

  /** Whether it turns to face the fighter: free on the floor. */
  get canTurn(): boolean {
    return this.isFree && !this.airborne;
  }

  /** Whether a grab can take it: on the floor, standing or crouching free. */
  get grabbable(): boolean {
    return !this.airborne && (this.action === 'stand' || this.action === 'crouch');
  }

  /** Where it can be struck now, into `out`; undefined while nothing can strike it. */
  hurtbox(out: Box): Box | undefined {
    if (this.action === 'down' || this.action === 'getup' || this.action === 'held') return;
    if (this.action === 'air' && this.juggles >= JUGGLES) return;
    const shape =
      this.action === 'air' ? THROWN : this.airborne ? JUMPING : this.low ? CROUCHING : STANDING;
    return place(shape, this.x, this.y, this.facing, out);
  }

  /** Plays one frame of what it is doing, as `settings` say. */
  advance(settings: DummySettings): void {
    this.frame++;
    this.landed = false;
    switch (this.action) {
      case 'hit':
      case 'block':
        this.#slide();
        if (--this.stun <= 0) this.#settle(settings);
        break;
      case 'air':
        if (this.#fly()) {
          if (this.knockedDown) this.#become('down');
          else this.#become('land');
        }
        break;
      case 'down':
        if (this.frame >= DOWN_FRAMES) this.#become('getup');
        break;
      case 'getup':
        if (this.frame >= GETUP_FRAMES) this.#settle(settings);
        break;
      case 'prejump':
        if (this.frame >= PREJUMP) {
          this.#become('jump');
          this.airborne = true;
          this.vy = JUMP_UP;
        }
        break;
      case 'jump':
        if (this.#fly()) this.#become('land');
        break;
      case 'land':
        if (this.frame >= LANDING) this.#settle(settings);
        break;
      case 'stand':
      case 'crouch':
        if (settings.stance === 'jump' && this.frame >= JUMP_WAIT) this.#become('prejump');
        else if ((settings.stance === 'crouch') !== this.low) this.#settle(settings);
        break;
      case 'held':
        break;
    }
    this.free = this.isFree ? this.free + 1 : 0;
    if (this.free >= GUARD_FRAMES) this.guarding = false;
    if (this.free >= REFILL_AFTER) this.health = Math.min(MAX_HEALTH, this.health + REFILL_SPEED);
  }

  /** Takes `hit`, pushing it towards `way`: blocked where it can and is set to, otherwise struck.
   * Gives what happened, or 'miss' where nothing can strike it now. */
  take(hit: Hit, way: Facing, settings: DummySettings): 'hit' | 'block' | 'miss' {
    if (this.action === 'down' || this.action === 'getup' || this.action === 'held') return 'miss';
    if (this.action === 'air' && this.juggles >= JUGGLES) return 'miss';
    const guards = settings.block === 'all' || (settings.block === 'after-first' && this.guarding);
    const blocks = guards && !this.airborne && (this.isFree || this.action === 'block');
    this.weight = hit.launch && hit.stop >= 14 ? 3 : hit.stop >= 11 ? 2 : hit.stop >= 9 ? 1 : 0;
    if (blocks) {
      this.low =
        hit.level === 'low' ||
        (hit.level === 'mid' && (this.low || settings.stance === 'crouch') && !this.airborne);
      this.#become('block');
      this.stun = hit.blockstun;
      this.#push(hit.push, way, Math.min(hit.blockstun, 12));
      return 'block';
    }
    this.health = Math.max(0, this.health - hit.damage);
    this.guarding = true;
    this.free = 0;
    const thrown = hit.launch ?? (hit.sweep ? SWEEP : this.airborne ? AIR_HIT : undefined);
    if (thrown) {
      // Juggled, it lands knocked down whatever hit it; thrown up or swept, too; struck in its
      // own jump by anything else, it lands on its feet.
      const juggled = this.action === 'air';
      if (juggled) this.juggles++;
      this.knockedDown = juggled || hit.launch !== undefined || hit.sweep === true;
      this.#become('air');
      this.airborne = true;
      this.low = false;
      this.vy = thrown.up;
      this.vx = thrown.away * way;
      this.slide = 0;
      return 'hit';
    }
    this.#become('hit');
    this.stun = hit.hitstun;
    this.#push(hit.push, way, Math.min(hit.hitstun, 12));
    return 'hit';
  }

  /** A grab took it, to throw it along `path`: the fighter holds it until it slams or tosses it. */
  hold(path: ThrowPath): void {
    this.#become('held');
    this.heldBy = path;
    this.airborne = true;
    this.slide = 0;
    this.turn = 0;
    this.over = 0;
  }

  /** Thrown: `damage` taken, and tossed up and away, towards `way`, to be knocked down where it
   * lands, struck by nothing on the way. */
  toss(damage: number, up: number, away: number, way: Facing): void {
    this.health = Math.max(0, this.health - damage);
    this.guarding = true;
    this.free = 0;
    this.knockedDown = true;
    this.weight = 2;
    this.#become('air');
    this.airborne = true;
    this.low = false;
    this.juggles = JUGGLES;
    this.turn = 0;
    this.over = 0;
    this.vy = up;
    this.vx = away * way;
    this.slide = 0;
  }

  /** Slammed down at `x` for `damage`. */
  slam(x: number, damage: number): void {
    this.health = Math.max(0, this.health - damage);
    this.guarding = true;
    this.x = x;
    this.y = 0;
    this.airborne = false;
    this.knockedDown = true;
    this.weight = 2;
    this.landed = true;
    this.#become('down');
  }

  /** Back to standing, crouching or its jumps, as set, with nothing holding it. */
  #settle(settings: DummySettings): void {
    this.#become(settings.stance === 'crouch' ? 'crouch' : 'stand');
    this.low = settings.stance === 'crouch';
    this.stun = 0;
    this.slide = 0;
    this.juggles = 0;
  }

  #become(action: DummyAction): void {
    this.action = action;
    this.frame = 0;
    if (action === 'down' || action === 'getup') this.low = true;
    if (action !== 'air' && action !== 'jump' && action !== 'held') {
      this.airborne = false;
      this.vx = this.vy = 0;
    }
  }

  /** A push of `distance` towards `way`, slowing to a stop over `frames`. */
  #push(distance: number, way: Facing, frames: number): void {
    this.slide = (2 * distance) / (frames + 1);
    this.slideWay = way;
    this.#slows = this.slide / frames;
  }

  #slide(): void {
    if (this.slide <= 0) return;
    this.x += this.slide * this.slideWay;
    this.slide = Math.max(0, this.slide - this.#slows);
  }

  /** One frame in the air; gives whether it landed. */
  #fly(): boolean {
    this.x += this.vx;
    this.y += this.vy;
    this.vy -= GRAVITY;
    if (this.y > 0) return false;
    this.y = 0;
    this.vy = 0;
    this.vx = 0;
    this.airborne = false;
    this.landed = true;
    return true;
  }
}
