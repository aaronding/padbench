// The motion test's matcher (docs/plan.md, The motion test): twelve fighting-game motions, found
// as the player performs them, and the input history fighting games draw, one row per input. A
// motion counts when an attack button (a face button, shoulder or trigger) follows it within 5
// frames, so a stick turned to test it never fires one, and its attack names it a punch or a kick,
// as 623P or 236K. Frames are counted from the source's timestamps, at 60 a second, as fighting
// games count them. Directions are in numpad notation (see notation.ts), from the d-pad, or where
// it is at rest from the left stick, and motions are read for a player facing right unless told
// otherwise; the history shows each direction as it was pushed.
//
// A batch's button changes and axis rows reach the matcher in separate passes, so it collects what
// happened in a batch and replays it in time order when the batch ends.

import type { Micros } from '$lib/input/contract';

/** A frame at 60 a second, in microseconds. */
export const FRAME_US = 1_000_000 / 60;

/** The most frames between a motion's last direction and its attack. */
export const ATTACK_WITHIN = 5;

/** How long a charge is held, in frames. */
export const CHARGE_FRAMES = 40;

/** The inputs the history keeps. */
export const HISTORY_KEPT = 20;

/** How far a stick must be pushed before it reads as a direction. */
const STICK_DIRECTION = 0.5;

/** The motions, by their notation, in the order the test lists them. */
export const MOTIONS = [
  '236',
  '214',
  '623',
  '421',
  '41236',
  '63214',
  '236236',
  '214214',
  '360',
  '22',
  '[4]6',
  '[2]8'
] as const;
export type Motion = (typeof MOTIONS)[number];

/** An attack's strength and kind, in fighting-game notation. */
export type Role = 'LP' | 'MP' | 'HP' | 'LK' | 'MK' | 'HK';

/** The attack each control is, by position, in the six-button layout fighting games share by
 * default (Street Fighter 6's classic one): the left face buttons and the right shoulder punch,
 * light to heavy, and the lower face buttons and the right trigger kick. The left shoulder and
 * trigger are two at once, as the game's macros are. The order is the history's. */
export const ROLES: Record<string, readonly Role[]> = {
  west: ['LP'],
  north: ['MP'],
  right_shoulder: ['HP'],
  south: ['LK'],
  east: ['MK'],
  right_trigger: ['HK'],
  left_shoulder: ['HP', 'HK'],
  left_trigger: ['MP', 'MK']
};

/** The controls that count as an attack. */
export const ATTACKS = new Set(Object.keys(ROLES));

/** What an attack was: a punch, a kick, or both at once. */
export type AttackKind = 'P' | 'K' | 'PK';

type Rule =
  | { kind: 'sequence'; sequences: number[][]; within: number }
  | { kind: 'circle'; within: number }
  | { kind: 'charge'; hold: number[]; release: number[] }
  | { kind: 'twice'; within: number };

/** How each motion is matched, tried in this order, longest first, so a 236236 is not taken for
 * its last 236. A sequence's directions come within `within` frames, first to last, in order, with
 * others between them allowed; the dragon punch takes the shortcuts games accept, such as 323. A
 * full circle is every side of the gate, down, back, forward and an up, within its window. A charge
 * is held for CHARGE_FRAMES, then released towards the other side, through neutral or not. Down,
 * down is down, neutral and down, each within `within` frames of the one before. */
const RULES: [Motion, Rule][] = [
  ['360', { kind: 'circle', within: 21 }],
  ['236236', { kind: 'sequence', sequences: [[2, 3, 6, 2, 3, 6]], within: 20 }],
  ['214214', { kind: 'sequence', sequences: [[2, 1, 4, 2, 1, 4]], within: 20 }],
  ['41236', { kind: 'sequence', sequences: [[4, 1, 2, 3, 6]], within: 15 }],
  ['63214', { kind: 'sequence', sequences: [[6, 3, 2, 1, 4]], within: 15 }],
  [
    '623',
    {
      kind: 'sequence',
      sequences: [
        [6, 2, 3],
        [6, 2, 6],
        [6, 3, 6],
        [6, 1, 6],
        [3, 2, 3]
      ],
      within: 11
    }
  ],
  [
    '421',
    {
      kind: 'sequence',
      sequences: [
        [4, 2, 1],
        [4, 2, 4],
        [4, 1, 4],
        [4, 3, 4],
        [1, 2, 1]
      ],
      within: 11
    }
  ],
  ['[4]6', { kind: 'charge', hold: [4, 1, 7], release: [6, 3, 9] }],
  ['[2]8', { kind: 'charge', hold: [2, 1, 3], release: [8, 7, 9] }],
  ['236', { kind: 'sequence', sequences: [[2, 3, 6]], within: 11 }],
  ['214', { kind: 'sequence', sequences: [[2, 1, 4]], within: 11 }],
  ['22', { kind: 'twice', within: 8 }]
];

/** A motion performed: which, the attack that ended it and whether that was a punch or a kick,
 * when, and how many frames the motion took. */
export interface Find {
  motion: Motion;
  attack: AttackKind;
  controls: string[];
  t: Micros;
  frames: number;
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

/** One pad's matcher. It follows the pad's directions always, which costs little, but finds
 * motions and keeps the history only while the test watches the pad. */
export class MotionInput {
  /** Read for a player facing left: left and right swap. */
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

  /** Replays the batch in time order, one time at a time, and gives the motions performed in it.
   * What changes at one time is taken together: the directions first, so a report that presses
   * down and forward at once enters only 3, and an attack pressed with a motion's last direction
   * follows it; then the attacks pressed then, which are one attack. */
  flush(): Find[] {
    const events = this.#pending.sort((a, b) => a.t - b.t);
    this.#pending = [];
    const finds: Find[] = [];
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
      this.#enter(t);
      let found: Find | undefined;
      if (pressed.length > 0) {
        found = this.#watching ? this.#detect(pressed, t) : undefined;
        if (found) finds.push(found);
        // A motion is used up by its attack; a direction still held stays, as the start of the next.
        const last = this.#steps.at(-1);
        this.#steps = last && last.d !== 5 && last.d === this.#direction ? [last] : [];
      }
      if (this.#watching) this.#record(t, pressed, found);
    }
    return finds;
  }

  /** Enters the direction now, from the d-pad or, where it is at rest, the stick. */
  #enter(t: Micros): void {
    const { up, down, left, right } = this.#dpad;
    const dx = Number(right) - Number(left);
    const dy = Number(up) - Number(down);
    this.#pushed = dx !== 0 || dy !== 0 ? 5 + dx + 3 * dy : this.#stick;
    const d = this.facingLeft ? (MIRROR[this.#pushed] ?? this.#pushed) : this.#pushed;
    if (d === this.#direction) return;
    this.#direction = d;
    this.#steps.push({ d, t });
    if (this.#steps.length > 32) this.#steps.shift();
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

  /** The longest motion the directions so far make, ended by an attack with `controls` at `t`. */
  #detect(controls: string[], t: Micros): Find | undefined {
    // The motion ends at its last direction, even where the pad went back to neutral before the
    // attack.
    const steps = this.#steps.at(-1)?.d === 5 ? this.#steps.slice(0, -1) : this.#steps;
    const end = steps.at(-1);
    if (!end || frames(t - end.t) > ATTACK_WITHIN + 0.5) return undefined;
    for (const [motion, rule] of RULES) {
      const span = match(rule, steps);
      if (span !== undefined) {
        return { motion, attack: attackKind(controls), controls, t, frames: span };
      }
    }
    return undefined;
  }
}

/** The frames `rule` took, ending at the last of `steps`, or undefined where it was not made. */
function match(rule: Rule, steps: readonly Step[]): number | undefined {
  const n = steps.length;
  const last = steps[n - 1];
  switch (rule.kind) {
    case 'sequence': {
      const spans = rule.sequences
        .map((sequence) => sequenceSpan(steps, sequence, rule.within))
        .filter((span) => span !== undefined);
      return spans.length > 0 ? Math.min(...spans) : undefined;
    }
    case 'circle': {
      // Back from the last direction until every side of the gate is in.
      const got = new Set<number>();
      for (let i = n - 1; i >= 0; i--) {
        if (frames(last.t - steps[i].t) > rule.within) return undefined;
        got.add(steps[i].d);
        if ([2, 4, 6].every((d) => got.has(d)) && [7, 8, 9].some((d) => got.has(d))) {
          return spanFrames(steps[i], last);
        }
      }
      return undefined;
    }
    case 'charge': {
      if (!rule.release.includes(last.d)) return undefined;
      let i = n - 2;
      let end = last.t;
      if (steps[i]?.d === 5 && frames(last.t - steps[i].t) <= 10) {
        end = steps[i].t;
        i--;
      }
      let start: Micros | undefined;
      while (i >= 0 && rule.hold.includes(steps[i].d)) {
        start = steps[i].t;
        i--;
      }
      if (start === undefined) return undefined;
      const held = frames(end - start);
      return held >= CHARGE_FRAMES ? Math.round(held) : undefined;
    }
    case 'twice': {
      const [a, b, c] = [steps[n - 3], steps[n - 2], steps[n - 1]];
      if (!a || a.d !== 2 || b.d !== 5 || c.d !== 2) return undefined;
      const wait = Math.max(frames(b.t - a.t), frames(c.t - b.t));
      return wait <= rule.within ? spanFrames(a, c) : undefined;
    }
  }
}

/** The frames `sequence` took, found in order and ending with the last of `steps`, within
 * `within` frames. */
function sequenceSpan(
  steps: readonly Step[],
  sequence: number[],
  within: number
): number | undefined {
  const last = steps[steps.length - 1];
  if (last.d !== sequence[sequence.length - 1]) return undefined;
  let k = sequence.length - 1;
  let first = last;
  for (let i = steps.length - 1; i >= 0 && k >= 0; i--) {
    if (frames(last.t - steps[i].t) > within) break;
    if (steps[i].d === sequence[k]) {
      first = steps[i];
      k--;
    }
  }
  return k < 0 ? spanFrames(first, last) : undefined;
}

function frames(us: number): number {
  return us / FRAME_US;
}

/** The frames from one direction to another, at least one. */
function spanFrames(first: Step, last: Step): number {
  return Math.max(1, Math.round(frames(last.t - first.t)));
}
