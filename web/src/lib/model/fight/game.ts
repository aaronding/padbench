// The fighting-game test's game (docs/plan.md, The fighting-game test): the fighter and the dummy
// on one stage, walled at both ends, stepped one frame at a time at 60 a second, as fighting games
// count frames. Each step the fighter takes what the pad did, the dummy does as it is set, and the
// two are kept apart by their pushboxes and turned to face each other; then what the fighter
// throws out flies, and its hits, its shots' and its grab's strike. A hit or a block holds both
// still for a few frames, its hit-stop. The game keeps what the drawing needs and nothing more: the
// two bodies, the shots in flight, the effects that show where things happened, and the latest
// special for the view to name. Nothing here counts a hit, a combo or a knockdown, and a step
// allocates nothing.

import type { Press } from '../motions';
import { box, meeting, overlap, place, type Box, type Facing } from './boxes';
import { DEFAULT_DUMMY, Dummy, type DummySettings } from './dummy';
import { Fighter } from './fighter';
import { MOVE_LIST, type MoveList } from './move-list';
import { HELD_AHEAD, isSpecial, THROWS, type Hit, type SpecialId } from './moves';

/** How fast a throw tosses the dummy it lets go of, up and away, ahead or behind. */
const TOSS_AHEAD = { up: 8, away: 5 } as const;
const TOSS_BEHIND = { up: 5, away: 3.5 } as const;

/** Half the stage's width; a body's middle stays WALL from its middle, half a body inside it. */
export const STAGE_HALF = 400;
export const WALL = 370;
/** How far from the middle each starts, the fighter on the left. */
export const START = 120;
/** How long the view names a special once it comes out, in frames. */
export const CALLOUT_FRAMES = 90;

/** What the pad asks of the game since its last step. */
export interface FightControls {
  /** The direction held, as pushed, in numpad notation. */
  direction: number;
  /** The attacks pressed and the dashes, oldest first, each with what it performed. */
  presses: Press[];
  /** Back to the middle. */
  reset: boolean;
}

export function noControls(): FightControls {
  return { direction: 5, presses: [], reset: false };
}

/** Something that shows where it happened: a hit's sparks, a block's ring, dust, a slam, or a shot
 * coming apart. `size` is how hard, 0 to 3. */
export interface Effect {
  kind: 'hit' | 'block' | 'dust' | 'slam' | 'fizzle';
  x: number;
  y: number;
  facing: Facing;
  size: number;
  /** Frames since it began. */
  age: number;
  alive: boolean;
}

/** How long each effect lasts, in frames. */
export const EFFECT_FRAMES: Record<Effect['kind'], number> = {
  hit: 16,
  block: 12,
  dust: 20,
  slam: 24,
  fizzle: 14
};

/** A shot in flight: a Palm Flare or a Quake Fist's shockwave. */
export interface Shot {
  kind: 'flare' | 'wave';
  x: number;
  y: number;
  /** Where it was before the latest step, which the drawing eases from. */
  px: number;
  facing: Facing;
  speed: number;
  /** Frames it has left. */
  left: number;
  /** Frames it has flown. */
  age: number;
  hit: Hit | undefined;
  alive: boolean;
}

/** The latest special and when it came out, for the view to name it. */
export interface Callout {
  move: SpecialId;
  command: string;
  at: number;
}

/** The bodies' pushboxes: standing, crouching and in the air. */
const PUSH_STANDING = box(-28, 28, 0, 150);
const PUSH_CROUCHING = box(-30, 30, 0, 105);
const PUSH_AIR = box(-26, 26, 60, 150);
const MOST_EFFECTS = 24;

/** Reused each step, so a step allocates nothing. */
const hitbox = box(0, 0, 0, 0);
const hurtbox = box(0, 0, 0, 0);
const pushA = box(0, 0, 0, 0);
const pushB = box(0, 0, 0, 0);
const at = { x: 0, y: 0 };
/** A grab's box, as far ahead as its reach. */
const reach = box(20, 20, 0, 170);

function newShot(kind: Shot['kind']): Shot {
  return {
    kind,
    x: 0,
    y: 0,
    px: 0,
    facing: 1,
    speed: 0,
    left: 0,
    age: 0,
    hit: undefined,
    alive: false
  };
}

export class FightGame {
  readonly fighter: Fighter;
  readonly dummy = new Dummy();
  /** One of each kind at a time: a new one takes the old one's place. */
  readonly shots: readonly [Shot, Shot] = [newShot('flare'), newShot('wave')];
  readonly effects: Effect[] = Array.from({ length: MOST_EFFECTS }, () => ({
    kind: 'dust' as const,
    x: 0,
    y: 0,
    facing: 1 as Facing,
    size: 0,
    age: 0,
    alive: false
  }));
  /** Frames both hold still for, after a hit or a block. */
  hitStop = 0;
  /** Whether the latest step held both still, in a hit-stop, so the drawing holds too. */
  still = false;
  /** Frames played. */
  frame = 0;
  callout: Callout | undefined;
  /** The side the fighter is on, which the pad is read for, as fighting games read it: 1 on the
   * dummy's left, the 1P side, forward to the right, and -1 on its right, the 2P side. It switches
   * the moment the fighter passes the dummy, in the air too, while the fighter turns only once it
   * is down; not while the dummy is held, swung round the fighter. */
  side: Facing = 1;
  /** Whether the latest hit was the fighter's own, rather than a shot's, which a wall pushes the
   * fighter back from. */
  #close = false;

  /** A game with the dummy as set, whose fighter does what `moves` says each command does. */
  constructor(settings: DummySettings = DEFAULT_DUMMY, moves: MoveList = MOVE_LIST) {
    this.fighter = new Fighter(moves);
    this.reset(settings);
  }

  /** Both back to where they started, the stage clear. */
  reset(settings: DummySettings = DEFAULT_DUMMY): void {
    this.fighter.place(-START, 1);
    this.dummy.place(START, -1, settings);
    for (const shot of this.shots) shot.alive = false;
    for (const effect of this.effects) effect.alive = false;
    this.hitStop = 0;
    this.side = 1;
  }

  /** Plays one frame: what the pad asked since the last, with the dummy as set. */
  step(controls: FightControls, settings: DummySettings): void {
    const { fighter, dummy } = this;
    this.frame++;
    fighter.px = fighter.x;
    fighter.py = fighter.y;
    dummy.px = dummy.x;
    dummy.py = dummy.y;
    for (const shot of this.shots) shot.px = shot.x;
    for (const effect of this.effects) {
      if (effect.alive && ++effect.age >= EFFECT_FRAMES[effect.kind]) effect.alive = false;
    }
    if (controls.reset) this.reset(settings);
    for (const press of controls.presses) fighter.queue(press);
    // Held still: presses wait for it to end, as a special cancelling a normal on hit needs.
    this.still = this.hitStop > 0;
    if (this.still) {
      this.hitStop--;
      return;
    }

    fighter.think(controls.direction);
    fighter.advance();
    const move = fighter.move;
    if (fighter.action === 'move' && move && fighter.frame === 1) {
      if (isSpecial(move.id) && fighter.command) {
        this.callout = { move: move.id, command: fighter.command, at: this.frame };
      }
      if (move.kind === 'dash') this.#effect('dust', fighter.x, 0, fighter.facing, 0);
    }
    if (fighter.landed) this.#effect('dust', fighter.x, 0, fighter.facing, 0);
    dummy.advance(settings);
    if (dummy.landed) this.#effect('dust', dummy.x, 0, dummy.facing, dummy.knockedDown ? 2 : 0);
    // A push the wall stops pushes the fighter back instead, from its own hit.
    const wall = clamp(dummy.x);
    if (wall !== dummy.x && dummy.slide > 0 && this.#close) fighter.x -= dummy.x - wall;
    dummy.x = wall;

    this.#throw();
    this.#apart();
    this.#face();
    this.#shots();
    this.#hits(settings);
    this.#grab();
  }

  /** A grab's throw, along its path, until it lets go: the Turnstile Slam's swung round and
   * slammed down ahead; a throw's pulled in, lifted and tossed ahead; a back throw's lifted and
   * swung over the fighter's head, to be tossed behind it. */
  #throw(): void {
    const { fighter, dummy } = this;
    const grab = fighter.move?.grab;
    if (fighter.action !== 'throw' || dummy.action !== 'held' || !grab) return;
    const f = fighter.frame;
    const { release } = THROWS[grab.path];
    const ahead = fighter.facing;
    switch (grab.path) {
      case 'slam': {
        if (f < release) {
          // Lifted for 8 frames, then swung once round, which the drawing shows from its turn.
          const turn = Math.min(1, Math.max(0, (f - 8) / (release - 8)));
          dummy.turn = turn;
          dummy.x = fighter.x + ahead * HELD_AHEAD * Math.cos(2 * Math.PI * turn);
          dummy.y = 30 + 40 * Math.sin(Math.PI * Math.min(1, f / 12));
          return;
        }
        const x = clamp(fighter.x + ahead * 64);
        dummy.slam(x, grab.damage);
        this.hitStop = 12;
        this.#effect('slam', x, 0, ahead, 2);
        return;
      }
      case 'ahead': {
        if (f < release) {
          // Pulled in close and lifted off its feet.
          const k = Math.min(1, f / release);
          dummy.x = fighter.x + ahead * (46 - 10 * k);
          dummy.y = 26 * Math.sin((Math.PI / 2) * k);
          return;
        }
        dummy.toss(grab.damage, TOSS_AHEAD.up, TOSS_AHEAD.away, ahead);
        this.hitStop = 6;
        return;
      }
      case 'behind': {
        if (f < release) {
          // Lifted, then swung up and over the fighter's head, turning over as it goes.
          const k = Math.min(1, Math.max(0, (f - 4) / (release - 4)));
          const over = k * k * (3 - 2 * k);
          dummy.over = over;
          dummy.x = fighter.x + ahead * 46 * Math.cos(Math.PI * over);
          dummy.y = 20 + 96 * Math.sin(Math.PI * over) * Math.min(1, f / 4);
          return;
        }
        dummy.toss(grab.damage, TOSS_BEHIND.up, TOSS_BEHIND.away, -ahead as Facing);
        this.hitStop = 6;
        return;
      }
    }
  }

  /** Keeps the two bodies apart and inside the walls: each gives way by half, or one the whole
   * where the other is against a wall. One coming down past the other's middle lands beyond it. */
  #apart(): void {
    const { fighter, dummy } = this;
    fighter.x = clamp(fighter.x);
    dummy.x = clamp(dummy.x);
    if (
      dummy.action === 'down' ||
      dummy.action === 'getup' ||
      dummy.action === 'held' ||
      fighter.action === 'throw'
    ) {
      return;
    }
    const crouching = fighter.action === 'crouch';
    const a = place(pushOf(fighter.airborne, crouching), fighter.x, fighter.y, 1, pushA);
    const b = place(pushOf(dummy.airborne, dummy.low), dummy.x, dummy.y, 1, pushB);
    if (!overlap(a, b)) return;
    const dx = dummy.x - fighter.x;
    // The side the dummy is on; level, the side the fighter faces.
    const side: Facing = dx > 0 ? 1 : dx < 0 ? -1 : fighter.facing;
    const keep = (a.x1 - a.x0 + b.x1 - b.x0) / 2;
    const need = keep - Math.abs(dx);
    let to = dummy.x + (side * need) / 2;
    let from = fighter.x - (side * need) / 2;
    // One against a wall gives the other its share.
    from -= side * (Math.abs(to) - Math.min(Math.abs(to), WALL));
    to = clamp(to);
    to += side * (Math.abs(from) - Math.min(Math.abs(from), WALL));
    fighter.x = clamp(from);
    dummy.x = clamp(to);
  }

  /** Each faces the other while it is free to turn, and the side is the one the fighter is on. */
  #face(): void {
    const { fighter, dummy } = this;
    const dx = dummy.x - fighter.x;
    if (dx === 0) return;
    if (dummy.action !== 'held') this.side = dx > 0 ? 1 : -1;
    if (fighter.canTurn) fighter.facing = dx > 0 ? 1 : -1;
    if (dummy.canTurn) dummy.facing = dx > 0 ? -1 : 1;
  }

  /** Moves what flies, and throws out what the move throws on its frame. */
  #shots(): void {
    for (const shot of this.shots) {
      if (!shot.alive) continue;
      shot.x += shot.speed * shot.facing;
      shot.age++;
      if (--shot.left <= 0 || Math.abs(shot.x) > STAGE_HALF + 40) {
        shot.alive = false;
        if (shot.kind === 'wave') this.#effect('fizzle', shot.x, shot.y, shot.facing, 0);
      }
    }
    const { fighter } = this;
    const thrown = fighter.action === 'move' ? fighter.move?.shot : undefined;
    if (!thrown || fighter.frame !== thrown.at) return;
    const shot = this.shots[thrown.kind === 'flare' ? 0 : 1];
    if (shot.alive) this.#effect('fizzle', shot.x, shot.y, shot.facing, 0);
    shot.x = shot.px = fighter.x + fighter.facing * thrown.x;
    shot.y = fighter.y + thrown.y;
    shot.facing = fighter.facing;
    shot.speed = thrown.speed;
    shot.left = thrown.frames;
    shot.age = 0;
    shot.hit = thrown.hit;
    shot.alive = true;
  }

  /** The move's hits and the shots' strike where they meet the dummy: one hit a frame from the
   * move, each hit once. */
  #hits(settings: DummySettings): void {
    const { fighter, dummy } = this;
    const move = fighter.move;
    if (fighter.action === 'move' && move) {
      for (let i = 0; i < move.hits.length; i++) {
        const hit = move.hits[i];
        const bit = 1 << i;
        if (fighter.frame < hit.from || fighter.frame > hit.to || fighter.struck & bit) continue;
        const hurt = dummy.hurtbox(hurtbox);
        if (!hurt) break;
        place(hit.box, fighter.x, fighter.y, fighter.facing, hitbox);
        if (!overlap(hitbox, hurt)) continue;
        const away: Facing = dummy.x > fighter.x ? 1 : dummy.x < fighter.x ? -1 : fighter.facing;
        const result = dummy.take(hit, away, settings);
        if (result === 'miss') break;
        fighter.struck |= bit;
        fighter.struckBy();
        this.#close = true;
        this.#struck(hit, result, hitbox, hurt, fighter.facing);
        break;
      }
    }
    for (const shot of this.shots) {
      if (!shot.alive || !shot.hit) continue;
      const hurt = dummy.hurtbox(hurtbox);
      if (!hurt) continue;
      place(shot.hit.box, shot.x, shot.y, shot.facing, hitbox);
      if (!overlap(hitbox, hurt)) continue;
      const result = dummy.take(shot.hit, shot.facing, settings);
      if (result === 'miss') continue;
      shot.alive = false;
      this.#close = false;
      this.#struck(shot.hit, result, hitbox, hurt, shot.facing);
    }
  }

  /** A hit or a block landed: both hold still, and its sparks or ring show where. */
  #struck(hit: Hit, result: 'hit' | 'block', a: Box, b: Box, facing: Facing): void {
    meeting(a, b, at);
    this.hitStop = result === 'hit' ? hit.stop : Math.max(0, hit.stop - 2);
    this.#effect(result, at.x, at.y, facing, this.dummy.weight);
  }

  /** A grab takes the dummy within its reach, standing or crouching free. */
  #grab(): void {
    const { fighter, dummy } = this;
    const grab = fighter.action === 'move' ? fighter.move?.grab : undefined;
    if (!grab || fighter.frame < grab.from || fighter.frame > grab.to || !dummy.grabbable) return;
    reach.x1 = 20 + grab.reach;
    place(reach, fighter.x, fighter.y, fighter.facing, hitbox);
    const hurt = dummy.hurtbox(hurtbox);
    if (!hurt || !overlap(hitbox, hurt)) return;
    fighter.throw();
    dummy.hold(grab.path);
  }

  #effect(kind: Effect['kind'], x: number, y: number, facing: Facing, size: number): void {
    // The oldest gives way where every one is showing.
    let slot = this.effects[0];
    for (const effect of this.effects) {
      if (!effect.alive) {
        slot = effect;
        break;
      }
      if (effect.age > slot.age) slot = effect;
    }
    slot.kind = kind;
    slot.x = x;
    slot.y = y;
    slot.facing = facing;
    slot.size = size;
    slot.age = 0;
    slot.alive = true;
  }
}

function pushOf(airborne: boolean, low: boolean): Box {
  return airborne ? PUSH_AIR : low ? PUSH_CROUCHING : PUSH_STANDING;
}

function clamp(x: number): number {
  return Math.max(-WALL, Math.min(WALL, x));
}
