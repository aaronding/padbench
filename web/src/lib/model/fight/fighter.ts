// The fighting-game test's fighter (docs/plan.md, The fighting-game test): it walks, crouches,
// jumps straight up, forward and back, dashes and back-dashes, and does its normals and its
// specials as the pad asks, one frame at a time at 60 a second. The pad's direction is read for the
// way the fighter faces, so forward is always towards the dummy, and what the matcher found comes
// with each attack pressed: an attack that ended a motion does that motion's special, whichever
// button it was, the heaviest pressed setting its strength, and one that ended none does a normal.
// A command performed while the fighter cannot act waits for up to BUFFER frames, a special or a
// dash before a plain attack. A special cancels a normal from the normal's first active frame to
// its cancel frame, and a jump's first frames, as a 360 ending upwards needs. The game turns it,
// pushes it and keeps it inside the walls (game.ts); nothing ever hits it.

import { ROLES, type Role } from '../fighting';
import { commandOf, FRAME_US, MIRROR, type Press } from '../motions';
import type { Facing } from './boxes';
import { commandFor, MOVE_LIST, THROW_ROLES, type MoveList } from './move-list';
import {
  GRAVITY,
  moveOf,
  type Button,
  type Move,
  type NormalId,
  type Strength,
  THROWS
} from './moves';

/** Walking speeds, forward and back. */
export const WALK_FORWARD = 3.4;
export const WALK_BACK = 2.6;
/** Frames on the floor before a jump leaves it, in which a special still comes out instead. */
export const PREJUMP = 4;
/** A jump's speeds: up, and forward or back. */
export const JUMP_UP = 18;
export const JUMP_FORWARD = 4.8;
export const JUMP_BACK = 3.9;
/** Frames on the floor after a jump lands before the fighter can act, but for a special. */
export const LANDING = 3;
/** The most frames a command performed while the fighter cannot act waits for. */
export const BUFFER = 8;
/** A throw's two buttons, light punch and light kick, count as pressed together this many frames
 * apart, the first's light normal turning into the throw if it has begun. */
export const THROW_WITHIN = 2;

/** What the fighter is doing: standing, walking, crouching, about to jump, jumping, landing, a
 * move (a normal, a special or a dash), or a grab's throw. */
export type Action = 'stand' | 'walk' | 'crouch' | 'prejump' | 'jump' | 'land' | 'move' | 'throw';

const HEAVIER: Record<Strength, number> = { L: 0, M: 1, H: 2 };

/** The heaviest strength among `controls`, of `button`'s attacks or of any. */
export function strengthOf(controls: readonly string[], button?: Button): Strength {
  let strength: Strength = 'L';
  for (const control of controls) {
    for (const role of ROLES[control] ?? []) {
      if (button && role[1] !== button) continue;
      const s = role[0] as Strength;
      if (HEAVIER[s] > HEAVIER[strength]) strength = s;
    }
  }
  return strength;
}

/** Whether any of `controls` is the attack `role`. */
function presses(controls: readonly string[], role: Role): boolean {
  for (const control of controls) if (ROLES[control]?.includes(role)) return true;
  return false;
}

/** The normal an attack of `controls` does, standing, crouching or in a jump: its punch, the
 * heaviest pressed, where it pressed one, otherwise its kick. */
export function normalOf(controls: readonly string[], where: '5' | '2' | 'j'): NormalId {
  const punch = controls.some((control) => ROLES[control]?.some((role) => role[1] === 'P'));
  const button: Button = punch ? 'P' : 'K';
  return `${where}${strengthOf(controls, button)}${button}`;
}

export class Fighter {
  x = 0;
  y = 0;
  /** Where it was before the latest step, which the drawing eases from. */
  px = 0;
  py = 0;
  vx = 0;
  vy = 0;
  facing: Facing = 1;
  action: Action = 'stand';
  /** Frames into the action: 1 on its first, 0 until it has had one. */
  frame = 0;
  /** The move, while the action is a move, or the grab, while it is a throw. */
  move: Move | undefined;
  /** The command that started the move, as players write it, for a special or a dash. */
  command: string | undefined;
  /** Walking forward, 1, or back, -1. */
  walking: Facing = 1;
  /** Which way it jumped: straight up, 0, forward, 1, or back, -1. */
  jumpWay: -1 | 0 | 1 = 0;
  /** Whether it is off the floor. */
  airborne = false;
  /** The move's frame it landed on, once a move that left the floor has come down. */
  landedAt: number | undefined;
  /** Whether it has done its jump's normal. */
  attacked = false;
  /** Which of the move's hits have struck, each a bit by its index. */
  struck = 0;
  /** Whether it landed in the latest step, for the dust. */
  landed = false;
  #pending: Press | undefined;
  #wait = 0;
  /** Which move each command does. */
  readonly #moves: MoveList;
  /** Whether the move stopped moving where it struck, and whether it bounces off. */
  #stopped = false;
  #bouncing = false;

  constructor(moves: MoveList = MOVE_LIST) {
    this.#moves = moves;
  }

  /** Whether it can walk, crouch, jump or start anything. */
  get free(): boolean {
    return this.action === 'stand' || this.action === 'walk' || this.action === 'crouch';
  }

  /** Whether it turns to face the dummy: free on the floor, or landing. */
  get canTurn(): boolean {
    return (this.free || this.action === 'land') && !this.airborne;
  }

  /** Puts it at `x` on the floor, facing `facing`, standing with nothing under way. */
  place(x: number, facing: Facing): void {
    this.x = this.px = x;
    this.y = this.py = 0;
    this.vx = this.vy = 0;
    this.facing = facing;
    this.#become('stand');
    this.#pending = undefined;
  }

  /** Takes an attack pressed or a dash: it waits for the fighter, up to BUFFER frames, unless a
   * waiting command outranks it, a special or a dash before a plain attack. Two plain attacks
   * pressed THROW_WITHIN frames apart wait as one, as a throw's two buttons are pressed. */
  queue(press: Press): void {
    const pending = this.#pending;
    if (pending?.found && !press.found) return;
    if (
      pending &&
      !pending.found &&
      !press.found &&
      press.t - pending.t <= THROW_WITHIN * FRAME_US
    ) {
      press = { t: press.t, controls: [...pending.controls, ...press.controls] };
    }
    this.#pending = press;
    this.#wait = BUFFER;
  }

  /** Acts on the pad for this frame: ends what is over, starts the waiting command if it can,
   * and otherwise walks, crouches or jumps by `direction`, as pushed, in numpad notation. */
  think(direction: number): void {
    const d = this.facing === 1 ? direction : (MIRROR[direction] ?? direction);
    if (this.#over()) this.#end(d);
    const pending = this.#pending;
    if (pending) {
      if (this.#try(pending, d)) this.#pending = undefined;
      else if (--this.#wait <= 0) this.#pending = undefined;
    }
    if (this.action === 'prejump' && this.frame >= PREJUMP) this.#takeoff();
    if (this.free) this.#move(d);
  }

  /** Plays one frame of what the fighter is doing. */
  advance(): void {
    this.frame++;
    this.landed = false;
    switch (this.action) {
      case 'walk':
        this.vx = this.facing * (this.walking === 1 ? WALK_FORWARD : -WALK_BACK);
        this.x += this.vx;
        break;
      case 'jump':
        if (this.#fly()) this.#touchDown();
        break;
      case 'move':
        this.#play();
        break;
      default:
        this.vx = 0;
    }
  }

  /** The grab caught the dummy: the throw begins. */
  throw(): void {
    this.action = 'throw';
    this.frame = 0;
    this.vx = 0;
  }

  /** The move struck: one that stops does, and one that bounces leaps back off. */
  struckBy(): void {
    const move = this.move;
    if (!move) return;
    if (move.stops) this.#stopped = true;
    if (move.bounce && !this.#bouncing) {
      this.#stopped = this.#bouncing = true;
      this.airborne = true;
      this.vy = move.bounce.up;
      this.vx = -move.bounce.back * this.facing;
    }
  }

  /** Whether what it is doing has run its course. */
  #over(): boolean {
    const { move, frame } = this;
    switch (this.action) {
      case 'land':
        return frame >= LANDING;
      case 'throw':
        return frame >= THROWS[move?.grab?.path ?? 'slam'].frames;
      case 'move': {
        if (!move) return true;
        if (this.landedAt !== undefined) {
          return frame >= this.landedAt + (move.landing ?? LANDING) - 1;
        }
        if (move.air) return frame >= move.frames;
        return !this.airborne && !(move.leap && frame >= move.leap.at) && frame >= move.frames;
      }
      default:
        return false;
    }
  }

  /** Ends what is over: a jump's normal goes back to the jump; anything else to standing or
   * crouching, by `d`. */
  #end(d: number): void {
    if (this.action === 'move' && this.move?.air && this.airborne) {
      this.action = 'jump';
      this.attacked = true;
      this.move = undefined;
      return;
    }
    this.#become(d <= 3 ? 'crouch' : 'stand');
  }

  /** Starts `press` where the fighter can: the move its command does, by the move list, a dash
   * when free and a special when free, about to jump, landing, or in a normal's cancel window; and
   * a normal when free, or once in a jump. */
  #try(press: Press, d: number): boolean {
    const found = press.found;
    if (found) {
      const { move } = commandFor(found.motion, this.#moves);
      if (move === 'dash' || move === 'backdash') {
        if (!this.free) return false;
        this.#start(moveOf(move), commandOf(found));
        return true;
      }
      if (!this.#cancellable()) return false;
      this.#start(moveOf(move, strengthOf(press.controls)), commandOf(found));
      return true;
    }
    if (this.#throws(press)) {
      this.#start(moveOf(d === 4 || d === 1 || d === 7 ? 'back-throw' : 'throw'));
      return true;
    }
    if (this.action === 'jump' && this.airborne && !this.attacked) {
      this.#start(moveOf(normalOf(press.controls, 'j')));
      return true;
    }
    if (!this.free) return false;
    this.#start(moveOf(normalOf(press.controls, d <= 3 ? '2' : '5')));
    return true;
  }

  /** Whether `press` throws: the throw's two attacks together, light punch and light kick by the
   * move list, free on the floor; or the one the other's normal began with, up to THROW_WITHIN
   * frames into it. */
  #throws(press: Press): boolean {
    const [one, other] = THROW_ROLES;
    const first = presses(press.controls, one);
    const second = presses(press.controls, other);
    if (this.airborne || !(first || second)) return false;
    if (first && second) return this.free;
    const move = this.move;
    if (this.action !== 'move' || move?.kind !== 'normal' || this.frame > THROW_WITHIN)
      return false;
    return move.id.endsWith(first ? other : one);
  }

  /** Whether a special can start now. */
  #cancellable(): boolean {
    if (this.free || this.action === 'prejump' || this.action === 'land') return true;
    const move = this.move;
    return (
      this.action === 'move' &&
      move?.cancel !== undefined &&
      !this.airborne &&
      this.frame >= move.active[0] &&
      this.frame <= move.cancel
    );
  }

  #start(move: Move, command?: string): void {
    const air = move.air === true;
    this.action = 'move';
    this.move = move;
    this.command = command;
    this.frame = 0;
    this.struck = 0;
    this.landedAt = undefined;
    this.#stopped = this.#bouncing = false;
    if (!air) {
      // Out of a jump about to leave the floor, or a landing, a special starts on the floor.
      this.airborne = false;
      this.y = 0;
      this.vx = this.vy = 0;
    }
  }

  /** Walks, crouches, stands or begins a jump by `d`, read for the way the fighter faces. */
  #move(d: number): void {
    if (d >= 7) {
      this.#become('prejump');
      this.jumpWay = d === 9 ? 1 : d === 7 ? -1 : 0;
    } else if (d <= 3) {
      if (this.action !== 'crouch') this.#become('crouch');
    } else if (d === 6 || d === 4) {
      const walking: Facing = d === 6 ? 1 : -1;
      if (this.action !== 'walk' || this.walking !== walking) this.#become('walk');
      this.walking = walking;
    } else if (this.action !== 'stand') {
      this.#become('stand');
    }
  }

  /** A jump lands: the frame it lands on is its landing's first. */
  #touchDown(): void {
    this.#become('land');
    this.frame = 1;
  }

  #takeoff(): void {
    this.#become('jump');
    this.airborne = true;
    this.attacked = false;
    this.vy = JUMP_UP;
    this.vx =
      this.facing * (this.jumpWay === 1 ? JUMP_FORWARD : this.jumpWay === -1 ? -JUMP_BACK : 0);
  }

  #become(action: Action): void {
    this.action = action;
    this.frame = 0;
    if (action !== 'move' && action !== 'throw') {
      this.move = undefined;
      this.command = undefined;
      this.landedAt = undefined;
    }
    if (action !== 'jump') this.vx = 0;
  }

  /** One frame of the move under way: along the floor, through its heights, or in its leap,
   * then on the floor once it lands. */
  #play(): void {
    const move = this.move!;
    const f = this.frame;
    if (this.landedAt !== undefined) {
      this.vx = 0;
      return;
    }
    if (move.air) {
      // A jump's normal: the jump goes on, and landing ends the normal.
      if (this.#fly()) this.#touchDown();
      return;
    }
    if (move.leap && f === move.leap.at && !this.#bouncing) {
      this.airborne = true;
      this.vy = move.leap.up;
      this.vx = move.leap.forward * this.facing;
    }
    if (this.#bouncing || (move.leap && f >= move.leap.at)) {
      if (this.#fly()) this.landedAt = f;
      return;
    }
    const run = this.#stopped ? undefined : move.run?.[f - 1];
    this.vx = run === undefined ? 0 : run * this.facing;
    this.x += this.vx;
    if (move.lift) {
      this.y = move.lift[f - 1] ?? 0;
      this.airborne = this.y > 0;
    }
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
