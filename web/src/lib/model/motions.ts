// The motion check (docs/plan.md, Hidden things): twelve fighting-game motions, found as someone
// tests their pad. A motion counts only when an attack button (a face button, shoulder or
// trigger) follows it within 5 frames, so rotating a stick to test it never fires one. Frames are
// counted from the source's timestamps, at 60 a second, as fighting games count them. Directions
// are in numpad notation (see notation.ts), from the d-pad, or where it is at rest from the left
// stick, and read for a player facing right unless told otherwise.
//
// A batch's button changes and axis rows reach the check in separate passes, so it collects what
// happened in a batch and replays it in time order when the batch ends.

import type { Micros } from '$lib/input/contract';

/** A frame at 60 a second, in microseconds. */
export const FRAME_US = 1_000_000 / 60;

/** The most frames between an attack and the motion's last direction. */
export const ATTACK_WITHIN = 5;

/** How long a charge is held, in frames. */
export const CHARGE_FRAMES = 40;

/** How far a stick must be pushed before it reads as a direction. */
const STICK_DIRECTION = 0.5;

/** The motions, by their notation, in the order the Motions list shows them. */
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

/** The controls that count as an attack. */
export const ATTACKS = new Set([
  'south',
  'east',
  'west',
  'north',
  'left_shoulder',
  'right_shoulder',
  'left_trigger',
  'right_trigger'
]);

type Rule =
  | { kind: 'sequence'; sequences: number[][]; within: number }
  | { kind: 'circle'; within: number }
  | { kind: 'charge'; hold: number[]; release: number[] }
  | { kind: 'twice' };

/** How each is matched, tried longest first, so a 236236 is not taken for its last 236. Each
 * sequence's directions come within `within` frames, first to last; the dragon punch takes the
 * shortcuts games accept, such as 323. */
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
  ['22', { kind: 'twice' }]
];

/** A motion found: which, the attack that followed it, when, and how many frames it took. */
export interface MotionFind {
  motion: Motion;
  control: string;
  t: Micros;
  frames: number;
}

/** A direction, and when it was entered. */
interface Step {
  d: number;
  t: Micros;
}

type Event =
  | { t: Micros; kind: 'dpad'; direction: 'up' | 'down' | 'left' | 'right'; down: boolean }
  | { t: Micros; kind: 'stick'; d: number }
  | { t: Micros; kind: 'attack'; control: string };

/** Left and right swapped, for a player facing left. */
const MIRROR: Record<number, number> = { 1: 3, 3: 1, 4: 6, 6: 4, 7: 9, 9: 7 };

/** The numpad digit a stick is pushed towards, or 5 within the centre. Up is negative y, as the
 * sources give it. */
export function stickDirection(x: number, y: number): number {
  if (Math.hypot(x, y) <= STICK_DIRECTION) return 5;
  const octant = Math.round(Math.atan2(-y, x) / (Math.PI / 4));
  const dx = Math.round(Math.cos((octant * Math.PI) / 4));
  const up = Math.round(Math.sin((octant * Math.PI) / 4));
  return 5 + dx + 3 * up;
}

/** One pad's motion check. */
export class MotionInput {
  /** Read for a player facing left: left and right swap. */
  facingLeft = false;
  #pending: Event[] = [];
  #history: Step[] = [];
  #dpad = { up: false, down: false, left: false, right: false };
  #stick = 5;
  /** The stick's direction as last collected, so a row that leaves it is not collected. */
  #stickCollected = 5;
  #direction = 5;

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
    if (ATTACKS.has(control)) this.#pending.push({ t, kind: 'attack', control });
  }

  /** Replays the batch in time order, and gives the motions found in it. */
  flush(): MotionFind[] {
    const events = this.#pending.sort((a, b) => a.t - b.t);
    this.#pending = [];
    const finds: MotionFind[] = [];
    for (const event of events) {
      if (event.kind === 'attack') {
        const found = this.#detect(event.t);
        if (!found) continue;
        finds.push({ ...found, control: event.control, t: event.t });
        // A motion is used up by its attack.
        this.#history = [];
        continue;
      }
      if (event.kind === 'dpad') this.#dpad[event.direction] = event.down;
      else this.#stick = event.d;
      this.#enter(event.t);
    }
    return finds;
  }

  /** Forgets the directions entered so far, as when the pad is reset. */
  clear(): void {
    this.#pending = [];
    this.#history = [];
  }

  /** Enters the direction now, from the d-pad or, where it is at rest, the stick. */
  #enter(t: Micros): void {
    const { up, down, left, right } = this.#dpad;
    const dx = Number(right) - Number(left);
    const dy = Number(up) - Number(down);
    let d = dx !== 0 || dy !== 0 ? 5 + dx + 3 * dy : this.#stick;
    if (this.facingLeft) d = MIRROR[d] ?? d;
    if (d === this.#direction) return;
    this.#direction = d;
    this.#history.push({ d, t });
    if (this.#history.length > 32) this.#history.shift();
  }

  #detect(t: Micros): Omit<MotionFind, 'control' | 't'> | undefined {
    for (const [motion, rule] of RULES) {
      const frames = this.#match(rule, t);
      if (frames !== undefined) return { motion, frames };
    }
    return undefined;
  }

  #match(rule: Rule, t: Micros): number | undefined {
    const history = this.#history;
    const n = history.length;
    const last = history[n - 1];
    if (!last || frames(t - last.t) > ATTACK_WITHIN + 0.5) return undefined;
    switch (rule.kind) {
      case 'sequence':
        for (const sequence of rule.sequences) {
          const found = this.#sequence(sequence, rule.within);
          if (found !== undefined) return found;
        }
        return undefined;
      case 'circle': {
        // Every side of the gate within the window: down, back, forward and an up.
        const got = new Set<number>();
        let first = last;
        for (let i = n - 1; i >= 0 && frames(last.t - history[i].t) <= rule.within; i--) {
          got.add(history[i].d);
          first = history[i];
        }
        const whole = [2, 4, 6].every((d) => got.has(d)) && [7, 8, 9].some((d) => got.has(d));
        return whole ? spanFrames(first, last) : undefined;
      }
      case 'charge': {
        // Held for the charge, then released towards the other side, through neutral or not.
        if (!rule.release.includes(last.d)) return undefined;
        let i = n - 2;
        let end = last.t;
        if (history[i]?.d === 5 && frames(last.t - history[i].t) <= 10) {
          end = history[i].t;
          i--;
        }
        let start: Micros | undefined;
        while (i >= 0 && rule.hold.includes(history[i].d)) {
          start = history[i].t;
          i--;
        }
        if (start === undefined || frames(end - start) < CHARGE_FRAMES) return undefined;
        return Math.round(frames(end - start));
      }
      case 'twice': {
        const [a, b, c] = [history[n - 3], history[n - 2], history[n - 1]];
        if (!a || a.d !== 2 || b.d !== 5 || c.d !== 2) return undefined;
        if (frames(b.t - a.t) > 8 || frames(c.t - b.t) > 8) return undefined;
        return spanFrames(a, c);
      }
    }
  }

  /** Finds `sequence` in order, ending with the latest direction, within `within` frames. */
  #sequence(sequence: number[], within: number): number | undefined {
    const history = this.#history;
    const last = history[history.length - 1];
    if (last.d !== sequence[sequence.length - 1]) return undefined;
    let k = sequence.length - 1;
    let first = last;
    for (let i = history.length - 1; i >= 0 && k >= 0; i--) {
      if (frames(last.t - history[i].t) > within) break;
      if (history[i].d === sequence[k]) {
        first = history[i];
        k--;
      }
    }
    return k < 0 ? spanFrames(first, last) : undefined;
  }
}

function frames(us: number): number {
  return us / FRAME_US;
}

/** The frames from one direction to another, at least one. */
function spanFrames(first: Step, last: Step): number {
  return Math.max(1, Math.round(frames(last.t - first.t)));
}
