// What the SOCD check says (docs/plan.md, Details panel): a pair's outcome in words, a reading,
// and each step's instruction, for the Controller tab's SOCD block and the line in its place alike.

import {
  STEPS,
  type Direction,
  type Outcome,
  type Pair,
  type Reading,
  type SocdCheck
} from '$lib/model/socd';
import { m } from '$lib/paraglide/messages.js';

const readText: Record<Reading, () => string> = {
  up: m.socd_read_up,
  down: m.socd_read_down,
  left: m.socd_read_left,
  right: m.socd_read_right,
  both: m.socd_read_both,
  none: m.socd_read_none
};

const winsText: Record<Direction, () => string> = {
  up: m.socd_up_wins,
  down: m.socd_down_wins,
  left: m.socd_left_wins,
  right: m.socd_right_wins
};

export const readingText = (reading: Reading): string => readText[reading]();

/** What a pair is known to do, in words: "Not checked" until the check or play says. */
export function outcomeText(check: SocdCheck, pair: Pair): string {
  const state = check.pairs[pair];
  if (state.seenSince) return m.socd_both_seen({ count: String(state.together) });
  return resultText(state.outcome);
}

/** A check's outcome in words. */
export function resultText(outcome: Outcome | undefined): string {
  switch (outcome?.kind) {
    case undefined:
      return m.socd_not_checked();
    case 'both':
      return m.socd_both();
    case 'neutral':
      return m.socd_neutral();
    case 'last':
      return m.socd_last();
    case 'first':
      return m.socd_first();
    case 'wins':
      return winsText[outcome.direction]();
    case 'unexpected':
      return m.socd_unexpected({
        first: readingText(outcome.readings[0]),
        second: readingText(outcome.readings[1])
      });
  }
}

/** What step `index` asks the player to do; the first also says what an attack button is. */
export function stepText(index: number): string {
  const step = STEPS[index];
  const first = readingText(step.first);
  const second = readingText(step.second);
  if (step.kind === 'release') return m.socd_step_release({ first, second });
  if (index === 0) return m.socd_step_hold_add({ first, second });
  if (step.fresh) return m.socd_step_fresh({ first, second });
  return m.socd_step_keep_add({ first, second });
}
