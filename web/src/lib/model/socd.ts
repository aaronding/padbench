// The SOCD check (docs/plan.md, Multi-mode boards and Details panel): what a pad does when
// opposite directions are held together, which many boards decide in their firmware. Watching
// alone proves one thing only, that the pad reported both at once, which it counts. Neutral reads
// like an ordinary release and press, and last and first pressed wins give the same reports for
// the same presses, so the rest takes a guided check.
//
// For each order of each pair, the player holds one direction, adds the other, and presses an
// attack button as a marker; the check reads what the pad reported with the marker. It is fed a
// report at a time, never a change at a time: a source hands over a report's changes one by one,
// the attack buttons before the d-pad, so a report that swaps one direction for the other would
// pass through both held, and a marker in the same report as a direction would be read before it.
// A step counts only if the first direction was pressed on its own before the marker, and the
// other not since, since a board that resolves the pair by which came first reads both pressed
// together as neither. The next step lets go of the first and keeps the other, which on
// every board reads the other alone if the player held it, so a direction never added is caught
// rather than read as a mode. One let go too early cannot be caught that way, so the screen says
// that a result other than both reported or neutral is read as the player held them.

export type Direction = 'up' | 'down' | 'left' | 'right';
export type Pair = 'horizontal' | 'vertical';

/** The d-pad's directions held now. */
export type Held = Record<Direction, boolean>;

/** What a pair reported at a moment: one direction, both, or neither. */
export type Reading = Direction | 'both' | 'none';

/** What a pad does with a pair held together. */
export type Outcome =
  | { kind: 'both' | 'neutral' | 'last' | 'first' }
  | { kind: 'wins'; direction: Direction }
  | { kind: 'unexpected'; readings: [Reading, Reading] };

/** One step of the check: hold `first` and add `second`, or let go of `first` and keep
 * `second`. `fresh` starts from nothing held. */
export interface Step {
  kind: 'add' | 'release';
  pair: Pair;
  first: Direction;
  second: Direction;
  fresh?: boolean;
}

export const STEPS: readonly Step[] = [
  { kind: 'add', pair: 'horizontal', first: 'left', second: 'right', fresh: true },
  { kind: 'release', pair: 'horizontal', first: 'left', second: 'right' },
  { kind: 'add', pair: 'horizontal', first: 'right', second: 'left' },
  { kind: 'release', pair: 'horizontal', first: 'right', second: 'left' },
  { kind: 'add', pair: 'vertical', first: 'up', second: 'down', fresh: true },
  { kind: 'release', pair: 'vertical', first: 'up', second: 'down' },
  { kind: 'add', pair: 'vertical', first: 'down', second: 'up' },
  { kind: 'release', pair: 'vertical', first: 'down', second: 'up' }
];

/** Why the latest marker did not count: the first direction was not reported alone first; the
 * first was still held where it should have been let go; or the direction to keep was not held
 * on its own, with what was read. */
export type Retry = { kind: 'alone' } | { kind: 'still' } | { kind: 'held'; reading: Reading };

/** The d-pad's buttons, by direction. */
export const DPAD_IDS: Record<Direction, string> = {
  up: 'dpad_up',
  down: 'dpad_down',
  left: 'dpad_left',
  right: 'dpad_right'
};

/** Whether a pad has all four of a d-pad's directions, which the check reads. */
export function takesSocdCheck(info: DeviceInfo): boolean {
  return Object.values(DPAD_IDS).every((id) => info.buttons.some((button) => button.id === id));
}

const PAIRS: Record<Pair, [Direction, Direction]> = {
  horizontal: ['left', 'right'],
  vertical: ['up', 'down']
};

/** What a pair reads with these directions held. */
export function readingOf(pair: Pair, held: Held): Reading {
  const [a, b] = PAIRS[pair];
  if (held[a] && held[b]) return 'both';
  return held[a] ? a : held[b] ? b : 'none';
}

/** What a pad does with a pair, from what it read with `a` held and `b` added, and with `b` held
 * and `a` added. */
export function outcomeOf(aThenB: Reading, bThenA: Reading, a: Direction, b: Direction): Outcome {
  if (aThenB === 'both' && bThenA === 'both') return { kind: 'both' };
  if (aThenB === 'none' && bThenA === 'none') return { kind: 'neutral' };
  if (aThenB === b && bThenA === a) return { kind: 'last' };
  if (aThenB === a && bThenA === b) return { kind: 'first' };
  if (aThenB === bThenA && (aThenB === a || aThenB === b)) {
    return { kind: 'wins', direction: aThenB };
  }
  return { kind: 'unexpected', readings: [aThenB, bThenA] };
}

/** What is known of each pair: the check's outcome, or both reported while the pad was used,
 * whichever came last, or nothing yet. */
export interface PairState {
  outcome: Outcome | undefined;
  /** How often the pad reported both at once while it was used, outside the check. */
  together: number;
  /** Whether that came after the check, so it is what the pad does now. */
  seenSince: boolean;
}

/** One pad's SOCD check, and the pairs it reported together. Feed it every report with `take`,
 * once all of the report's changes are in. Not reactive. */
export class SocdCheck {
  /** The step under way, from 0, while a check runs. */
  step: number | undefined;
  /** Why the latest marker did not count, until the next does. */
  retry: Retry | undefined;
  /** Markers that did not count since one last did, so the same reason given twice is told
   * apart. */
  misses = 0;
  /** Whether a check was ever started for this pad, so its block shows. */
  started = false;
  /** Whether the latest check went through every step, rather than being stopped or running. */
  done = false;
  readonly pairs: Record<Pair, PairState> = {
    horizontal: { outcome: undefined, together: 0, seenSince: false },
    vertical: { outcome: undefined, together: 0, seenSince: false }
  };
  readonly #readings: (Reading | undefined)[] = [];
  /** Whether the step's first direction has been reported alone since the step began, and the
   * other not alone since. */
  #alone = false;
  readonly #before: Held = { up: false, down: false, left: false, right: false };

  /** Starts the check afresh, with these directions held now. */
  start(held: Held): void {
    this.started = true;
    this.done = false;
    this.step = 0;
    this.retry = undefined;
    this.misses = 0;
    this.#readings.length = 0;
    this.#alone = this.#aloneNow(held);
  }

  cancel(): void {
    this.done = false;
    this.step = undefined;
    this.retry = undefined;
    this.misses = 0;
  }

  /** Takes a report: the directions held once all its changes are in, and whether an attack
   * button went down in it, the marker. Returns whether what the check shows changed. */
  take(held: Held, marker: boolean): boolean {
    let changed = false;
    const step = this.step === undefined ? undefined : STEPS[this.step];
    if (step === undefined) {
      for (const pair of ['horizontal', 'vertical'] as const) {
        if (readingOf(pair, held) === 'both' && readingOf(pair, this.#before) !== 'both') {
          const state = this.pairs[pair];
          state.together++;
          state.seenSince = true;
          changed = true;
        }
      }
    }
    // The step's pair as it read before this report.
    const was = step && readingOf(step.pair, this.#before);
    const before = this.#before;
    before.up = held.up;
    before.down = held.down;
    before.left = held.left;
    before.right = held.right;
    if (this.step === undefined || step === undefined) return changed;
    const reading = readingOf(step.pair, held);
    // A direction is pressed alone when it is reported on its own straight after neither or both.
    // Straight after the other it may have been added to it or left behind by it, which says
    // nothing of the order. The other pressed alone means the order slipped.
    if (was === 'none' || was === 'both') {
      if (reading === step.first) this.#alone = true;
      else if (reading === step.second) this.#alone = false;
    }
    if (!marker) return changed;
    if (step.kind === 'add') {
      if (!this.#alone) {
        this.retry = { kind: 'alone' };
        this.misses++;
        return true;
      }
      this.#readings[this.step] = reading;
    } else if (reading === 'both') {
      // Both still held: the other was, so only this step again.
      this.retry = { kind: 'still' };
      this.misses++;
      return true;
    } else if (reading !== step.second) {
      // The other was not held on its own, so the reading before cannot be trusted: that step
      // again.
      this.retry = { kind: 'held', reading };
      this.misses++;
      this.step--;
      this.#alone = this.#aloneNow(held);
      return true;
    }
    this.retry = undefined;
    this.misses = 0;
    this.step++;
    if (this.step < STEPS.length) {
      this.#alone = this.#aloneNow(held);
      return true;
    }
    this.step = undefined;
    this.done = true;
    for (const pair of ['horizontal', 'vertical'] as const) {
      const [a, b] = PAIRS[pair];
      const at = STEPS.findIndex((s) => s.pair === pair && s.kind === 'add' && s.first === a);
      const back = STEPS.findIndex((s) => s.pair === pair && s.kind === 'add' && s.first === b);
      const state = this.pairs[pair];
      state.outcome = outcomeOf(this.#readings[at]!, this.#readings[back]!, a, b);
      state.seenSince = false;
    }
    return true;
  }

  /** What a pair is known to do now: both, where the pad reported both since the check, or the
   * check's outcome, or nothing. */
  shown(pair: Pair): Outcome | undefined {
    const state = this.pairs[pair];
    return state.seenSince ? { kind: 'both' } : state.outcome;
  }

  /** Whether the step under way may begin with its first direction already alone, as a step that
   * follows a release does. */
  #aloneNow(held: Held): boolean {
    const step = this.step === undefined ? undefined : STEPS[this.step];
    return step !== undefined && readingOf(step.pair, held) === step.first;
  }
}

import type { DeviceInfo } from '$lib/input/contract';
