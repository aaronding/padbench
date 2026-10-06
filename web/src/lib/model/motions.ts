// The fighting-game test's matcher (docs/plan.md, The fighting-game test): twelve fighting-game
// motions and the two dashes, found as the player performs them, and the input history fighting
// games draw, one row per input. Motions are read loosely, as Street Fighter V and 6 read them:
// a step may be any of a few directions, a dragon punch's forward forward or a diagonal beside it,
// other directions may come between, and a motion's window runs from the last frame its first
// direction was held, so a walk forward into 23 is a 623. A motion counts when an attack button (a
// face button, shoulder or trigger) follows within 10 frames, the pad free to move on meanwhile,
// so a stick turned to test it never fires one, and its attack names it a punch or a kick, as 623P
// or 236K; a dash, 66 or 44, needs no attack, and is found as its second direction comes. Frames
// are counted from the source's timestamps, at 60 a second, as fighting games count them.
// Directions are in numpad notation (see notation.ts), from the d-pad, or where it is at rest from
// the left stick; each is read, as it comes, for the side the player is on, 1P facing right unless
// told otherwise, while the history shows each as it was pushed. A game reads from it what the pad
// did, the direction held and each attack pressed with the command it performed, so what the test
// finds is what the game plays.
//
// A batch's button changes and axis rows reach the matcher in separate passes, so it collects what
// happened in a batch and replays it in time order when the batch ends.

import type { Micros } from '$lib/input/contract';
import { ATTACKS, ROLES, type Motion } from './fighting';

// The commands and the attacks, which the input layer needs before this file loads with the test's
// dialog, live in fighting.ts.
export { ATTACKS, MOTIONS, ROLES, type Motion, type Role } from './fighting';

/** A frame at 60 a second, in microseconds. */
export const FRAME_US = 1_000_000 / 60;

/** The most frames between a motion's last direction and its attack. */
export const ATTACK_WITHIN = 10;

/** How long a charge is held, in frames. */
export const CHARGE_FRAMES = 40;

/** The inputs the history keeps. */
export const HISTORY_KEPT = 20;

/** How far a stick must be pushed before it reads as a direction. */
const STICK_DIRECTION = 0.5;

/** What an attack was: a punch, a kick, or both at once. */
export type AttackKind = 'P' | 'K' | 'PK';

/** A part of a motion: the directions any of which makes it. */
type Part = readonly number[];

type Rule =
  | { kind: 'sequence'; sequences: Part[][]; within: number }
  | { kind: 'circle'; within: number }
  | { kind: 'charge'; hold: number[]; release: number[] }
  | { kind: 'twice'; d: number; within: number };

/** A dragon punch's parts, as Street Fighter reads them: any forward, forward or a diagonal beside
 * it, any down, and any back. */
const FORWARD: Part = [6, 3, 9];
const DOWN: Part = [2, 1, 3];
const BACK: Part = [4, 1, 7];

/** A sequence of single directions, or any of several. */
function directions(within: number, ...sequences: number[][]): Rule {
  return { kind: 'sequence', sequences: sequences.map((s) => s.map((d) => [d])), within };
}

/** How each motion an attack ends is matched, tried in this order, longest first, so a 236236 is
 * not taken for its last 236, and a dragon punch before a quarter-circle, as the games try them.
 * A sequence's parts come in order, with other directions between them allowed, within `within`
 * frames from the last frame of its first to its last: a dragon punch is any forward, any down and
 * any forward, so 623, 626, 323 and 6236 all are; a half-circle may skip one of its diagonals, but
 * not both. A full circle is every side of the gate, down, back, forward and an up, within its
 * window. A charge is held for CHARGE_FRAMES, then released towards the other side, through
 * neutral or not. Down, down is down, neutral and down, each within `within` frames of the one
 * before. */
const RULES: [Motion, Rule][] = [
  ['360', { kind: 'circle', within: 32 }],
  ['236236', directions(20, [2, 3, 6, 2, 3, 6])],
  ['214214', directions(20, [2, 1, 4, 2, 1, 4])],
  ['41236', directions(12, [4, 1, 2, 6], [4, 2, 3, 6])],
  ['63214', directions(12, [6, 3, 2, 4], [6, 2, 1, 4])],
  ['623', { kind: 'sequence', sequences: [[FORWARD, DOWN, FORWARD]], within: 11 }],
  ['421', { kind: 'sequence', sequences: [[BACK, DOWN, BACK]], within: 11 }],
  ['[4]6', { kind: 'charge', hold: [4, 1, 7], release: [6, 3, 9] }],
  ['[2]8', { kind: 'charge', hold: [2, 1, 3], release: [8, 7, 9] }],
  ['236', directions(11, [2, 3, 6])],
  ['214', directions(11, [2, 1, 4])],
  ['22', { kind: 'twice', d: 2, within: 8 }]
];

/** The dashes, matched as down, down is, as each direction comes, with no attack: forward,
 * neutral and forward, or back, neutral and back. A 236 or a 623 never passes forward, neutral and
 * forward, so neither ever dashes. */
const DASHES: [Motion, Rule][] = [
  ['66', { kind: 'twice', d: 6, within: 8 }],
  ['44', { kind: 'twice', d: 4, within: 8 }]
];

/** A command performed: which, the attack that ended it and whether that was a punch or a kick,
 * none for a dash, when, and how many frames the motion took. */
export interface Find {
  motion: Motion;
  attack?: AttackKind;
  controls: string[];
  t: Micros;
  frames: number;
}

/** What the pad did that a game acts on, in the order it happened: an attack pressed, with the
 * command it performed, if any, or a dash, which needs no attack. */
export interface Press {
  t: Micros;
  /** The attack controls pressed together, in the order of ROLES; none for a dash. */
  controls: string[];
  found?: Find;
}

/** A command as players write it: its motion, then P, K or PK for its attack, as 236K, or a dash's
 * motion alone. */
export function commandOf(find: Find): string {
  return find.motion + (find.attack ?? '');
}

/** One input of the history: the direction as it was pushed, the attack controls held, in the
 * order of ROLES, those of them pressed on this input, when it began, and the motion it performed,
 * if any. */
export interface HistoryEntry {
  d: number;
  held: string[];
  pressed: string[];
  t: Micros;
  found?: Find;
}

/** A direction, and when it was entered. */
export interface Step {
  d: number;
  t: Micros;
}

type Event =
  | { t: Micros; kind: 'dpad'; direction: 'up' | 'down' | 'left' | 'right'; down: boolean }
  | { t: Micros; kind: 'stick'; d: number }
  | { t: Micros; kind: 'attack'; control: string; down: boolean };

/** Left and right swapped, for a player facing left. */
export const MIRROR: Record<number, number> = { 1: 3, 3: 1, 4: 6, 6: 4, 7: 9, 9: 7 };

/** The control order of the history's buttons. */
const ORDER = Object.keys(ROLES);

/** The numpad digit a stick is pushed towards, or 5 within the centre. Up is negative y, as the
 * sources give it. */
export function stickDirection(x: number, y: number): number {
  if (Math.hypot(x, y) <= STICK_DIRECTION) return 5;
  const octant = Math.round(Math.atan2(-y, x) / (Math.PI / 4));
  const dx = Math.round(Math.cos((octant * Math.PI) / 4));
  const up = Math.round(Math.sin((octant * Math.PI) / 4));
  return 5 + dx + 3 * up;
}

/** Whether attacks with `controls` were punches, kicks or both. */
export function attackKind(controls: readonly string[]): AttackKind {
  const roles = controls.flatMap((control) => ROLES[control] ?? []);
  const punch = roles.some((role) => role.endsWith('P'));
  const kick = roles.some((role) => role.endsWith('K'));
  return punch && kick ? 'PK' : kick ? 'K' : 'P';
}

/** One pad's matcher. It follows the pad's directions from when the test's code is in, which
 * costs little, but finds motions and keeps the history only while the test watches the pad. */
export class MotionInput {
  /** Read for a player on the 2P side, facing left: left and right swap, for each direction as it
   * comes. */
  facingLeft = false;
  /** Moves on each time the history changes. */
  version = 0;
  #watching = false;
  #pending: Event[] = [];
  #steps: Step[] = [];
  #history: HistoryEntry[] = [];
  #dpad = { up: false, down: false, left: false, right: false };
  #stick = 5;
  /** The stick's direction as last collected, so a row that leaves it is not collected. */
  #stickCollected = 5;
  /** The direction now as pushed, and as read for the way the player faces. */
  #pushed = 5;
  #direction = 5;
  #held = new Set<string>();

  /** Whether the test watches the pad. Starting afresh clears the history. */
  get watching(): boolean {
    return this.#watching;
  }

  set watching(watching: boolean) {
    if (watching === this.#watching) return;
    this.#watching = watching;
    this.#history = [];
    this.version++;
  }

  /** The latest inputs, oldest first. */
  get history(): readonly HistoryEntry[] {
    return this.#history;
  }

  /** The direction held now, as pushed, from the d-pad or, where it is at rest, the stick. */
  get direction(): number {
    return this.#pushed;
  }

  /** A d-pad button changed at `t`. */
  dpad(direction: 'up' | 'down' | 'left' | 'right', down: boolean, t: Micros): void {
    this.#pending.push({ t, kind: 'dpad', direction, down });
  }

  /** The left stick read `x`, `y` at `t`, each from -1 to 1. */
  stick(x: number, y: number, t: Micros): void {
    const d = stickDirection(x, y);
    if (d === this.#stickCollected) return;
    this.#stickCollected = d;
    this.#pending.push({ t, kind: 'stick', d });
  }

  /** A control was pressed at `t`; only attacks are kept. */
  press(control: string, t: Micros): void {
    if (ATTACKS.has(control)) this.#pending.push({ t, kind: 'attack', control, down: true });
  }

  /** A control was released at `t`; only attacks are kept. */
  release(control: string, t: Micros): void {
    if (ATTACKS.has(control)) this.#pending.push({ t, kind: 'attack', control, down: false });
  }

  /** Replays the batch in time order, one time at a time, and gives what the pad did in it while
   * the test watches: each attack pressed, with the command it performed, and each dash. What
   * changes at one time is taken together: the directions first, so a report that presses down and
   * forward at once enters only 3, and an attack pressed with a motion's last direction follows
   * it; then the attacks pressed then, which are one attack. */
  flush(): Press[] {
    const events = this.#pending.sort((a, b) => a.t - b.t);
    this.#pending = [];
    const presses: Press[] = [];
    for (let i = 0; i < events.length;) {
      const t = events[i].t;
      const pressed: string[] = [];
      for (; i < events.length && events[i].t === t; i++) {
        const event = events[i];
        if (event.kind === 'dpad') this.#dpad[event.direction] = event.down;
        else if (event.kind === 'stick') this.#stick = event.d;
        else if (event.down) {
          this.#held.add(event.control);
          pressed.push(event.control);
        } else {
          this.#held.delete(event.control);
        }
      }
      let dash: Find | undefined;
      if (this.#enter(t) && this.#watching) {
        dash = this.#dash(t);
        if (dash) {
          presses.push({ t, controls: [], found: dash });
          // A dash uses its directions up, so each one takes two taps of its own.
          this.#steps = [];
        }
      }
      let found: Find | undefined;
      if (pressed.length > 0) {
        if (this.#watching) {
          found = this.#detect(pressed, t);
          const controls = ORDER.filter((c) => pressed.includes(c));
          presses.push(found ? { t, controls, found } : { t, controls });
        }
        // A motion is used up by its attack; a direction still held stays, as the start of the next.
        const last = this.#steps.at(-1);
        this.#steps = last && last.d !== 5 && last.d === this.#direction ? [last] : [];
      }
      if (this.#watching) this.#record(t, pressed, found ?? dash);
    }
    return presses;
  }

  /** Enters the direction now, from the d-pad or, where it is at rest, the stick; gives whether it
   * changed, as read for the way the player faces. */
  #enter(t: Micros): boolean {
    const { up, down, left, right } = this.#dpad;
    const dx = Number(right) - Number(left);
    const dy = Number(up) - Number(down);
    this.#pushed = dx !== 0 || dy !== 0 ? 5 + dx + 3 * dy : this.#stick;
    const d = this.facingLeft ? (MIRROR[this.#pushed] ?? this.#pushed) : this.#pushed;
    if (d === this.#direction) return false;
    this.#direction = d;
    this.#steps.push({ d, t });
    if (this.#steps.length > 32) this.#steps.shift();
    return true;
  }

  /** The dash the direction just entered completes, if any. */
  #dash(t: Micros): Find | undefined {
    for (const [motion, rule] of DASHES) {
      const span = match(rule, this.#steps, this.#steps.length - 1);
      if (span !== undefined) return { motion, controls: [], t, frames: span };
    }
    return undefined;
  }

  /** Adds an input to the history where the direction or the attacks held changed. */
  #record(t: Micros, pressed: string[], found: Find | undefined): void {
    const held = ORDER.filter((control) => this.#held.has(control));
    const last = this.#history.at(-1);
    if (
      last &&
      !found &&
      pressed.length === 0 &&
      last.d === this.#pushed &&
      last.held.length === held.length &&
      last.held.every((control, i) => control === held[i])
    ) {
      return;
    }
    const entry: HistoryEntry = {
      d: this.#pushed,
      held,
      pressed: ORDER.filter((c) => pressed.includes(c)),
      t
    };
    if (found) entry.found = found;
    this.#history.push(entry);
    if (this.#history.length > HISTORY_KEPT) this.#history.shift();
    this.version++;
  }

  /** The motion the directions so far make, ended by an attack with `controls` at `t`: the first
   * in RULES' order to end at a direction that came within ATTACK_WITHIN frames before it, the
   * latest such first, as the pad may have moved on since, even back to neutral. */
  #detect(controls: string[], t: Micros): Find | undefined {
    const steps = this.#steps;
    for (const [motion, rule] of RULES) {
      for (let end = steps.length - 1; end >= 0; end--) {
        if (frames(t - steps[end].t) > ATTACK_WITHIN + 0.5) break;
        const span = match(rule, steps, end);
        if (span !== undefined) {
          return { motion, attack: attackKind(controls), controls, t, frames: span };
        }
      }
    }
    return undefined;
  }
}

/** The frames `rule` took, ending at `steps[end]`, or undefined where it was not made. */
function match(rule: Rule, steps: readonly Step[], end: number): number | undefined {
  const last = steps[end];
  switch (rule.kind) {
    case 'sequence': {
      let fewest: number | undefined;
      for (const sequence of rule.sequences) {
        const span = sequenceSpan(steps, end, sequence, rule.within);
        if (span !== undefined && (fewest === undefined || span < fewest)) fewest = span;
      }
      return fewest;
    }
    case 'circle': {
      // Back from the last direction until every side of the gate is in.
      const got = new Set<number>([last.d]);
      for (let i = end - 1; i >= 0; i--) {
        const span = spanFrames(steps, i, end);
        if (span > rule.within) return undefined;
        got.add(steps[i].d);
        if ([2, 4, 6].every((d) => got.has(d)) && [7, 8, 9].some((d) => got.has(d))) return span;
      }
      return undefined;
    }
    case 'charge': {
      if (!rule.release.includes(last.d)) return undefined;
      let i = end - 1;
      let released = last.t;
      if (steps[i]?.d === 5 && frames(last.t - steps[i].t) <= 10) {
        released = steps[i].t;
        i--;
      }
      let start: Micros | undefined;
      while (i >= 0 && rule.hold.includes(steps[i].d)) {
        start = steps[i].t;
        i--;
      }
      if (start === undefined) return undefined;
      const held = frames(released - start);
      return held >= CHARGE_FRAMES ? Math.round(held) : undefined;
    }
    case 'twice': {
      const [a, b] = [steps[end - 2], steps[end - 1]];
      if (!a || a.d !== rule.d || b.d !== 5 || last.d !== rule.d) return undefined;
      const wait = Math.max(frames(b.t - a.t), frames(last.t - b.t));
      return wait <= rule.within ? spanFrames(steps, end - 2, end) : undefined;
    }
  }
}

/** The frames `sequence` took, its parts in order, its last at `steps[end]`, other directions
 * allowed between them, within `within` frames, or undefined where it was not made. Each part is
 * taken at its latest, so the span is the shortest the directions allow. */
function sequenceSpan(
  steps: readonly Step[],
  end: number,
  sequence: readonly Part[],
  within: number
): number | undefined {
  if (!sequence[sequence.length - 1].includes(steps[end].d)) return undefined;
  let k = sequence.length - 2;
  for (let i = end - 1; i >= 0; i--) {
    const span = spanFrames(steps, i, end);
    if (span > within) return undefined;
    if (sequence[k].includes(steps[i].d) && --k < 0) return span;
  }
  return undefined;
}

function frames(us: number): number {
  return us / FRAME_US;
}

/** The frames a motion took from the last frame of its first direction, `steps[first]`, however
 * long that was held, to the frame its last, `steps[end]`, came: at least one. */
function spanFrames(steps: readonly Step[], first: number, end: number): number {
  return Math.max(1, Math.round(frames(steps[end].t - steps[first + 1].t)) + 1);
}
