// The tester's "?"s (docs/plan.md, Help center, From the tester): the shape of what each says,
// and the choice of what a source's says by the contract's values. What they say is content, in
// content/explain.ts, and the part of Help a value opens is in content/capabilities.ts. They come
// with the tester's later parts, never its first paint, and lead into Help by address rather than
// through the tree, which would bring every article's words with them: Topic, a type alone, keeps
// each address to a part the tree has.

import type { Capabilities } from '$lib/input/contract';
import { RATE_TOPICS, BUTTON_CHANGE_TOPICS, EXTRA_TOPICS } from './content/capabilities';
import {
  CHANGES_SAYS,
  EXPLAINED,
  RATE_CARD_LEAD,
  RATE_SAYS,
  SOURCE_QUESTIONS,
  UNREAD_SAYS
} from './content/explain';
import type { Topic } from './tree';

export { EXPLAINED };

/** A message, as Paraglide compiles one. */
export type Message = () => string;

export interface Explanation {
  /** What screen readers hear the "?" as, and what heads its explanation: "What is drift?". */
  readonly question: Message;
  /** Its two or three sentences, in order. */
  readonly says: readonly Message[];
  /** The part of Help its Read more opens. */
  readonly more: Topic;
}

export type Explained = keyof typeof EXPLAINED;

type ReportRate = Capabilities['reportRate'];
type ButtonChanges = Capabilities['buttonChanges']['kind'];

/** Where a "?" on the report rate stands: the Polling rate card's own, the Controller tab's report
 * rate, or the Raw tab's line on what the polling rate counts. */
export type RatePlace = 'card' | 'details' | 'raw';

/** The "?" on what a source's report rate counts, by its value, where it stands. The Polling rate
 * card's first says what the polling rate is. */
export function rateExplained(rate: ReportRate, place: RatePlace): Explanation {
  return {
    question: SOURCE_QUESTIONS[place],
    says: place === 'card' ? [RATE_CARD_LEAD, RATE_SAYS[rate]] : [RATE_SAYS[rate]],
    more: RATE_TOPICS[rate]
  };
}

/** The "?" on whether every press and release arrives through a source, by its value. */
export function changesExplained(changes: ButtonChanges): Explanation {
  return {
    question: SOURCE_QUESTIONS.changes,
    says: [CHANGES_SAYS[changes]],
    more: BUTTON_CHANGE_TOPICS[changes]
  };
}

/** The "?" on what a source can measure of a pad, beside its segments: what its report rate
 * counts, then whether every press arrives, each by its value; it reads more by the rate's. */
export function sourceExplained(
  capabilities: Pick<Capabilities, 'reportRate' | 'buttonChanges'>
): Explanation {
  const { reportRate, buttonChanges } = capabilities;
  return {
    question: SOURCE_QUESTIONS.source,
    says: [RATE_SAYS[reportRate], CHANGES_SAYS[buttonChanges.kind]],
    more: RATE_TOPICS[reportRate]
  };
}

/** The "?" on why a source does not read a pad's touchpad, motion sensors or battery, by its
 * value. */
export function unreadExplained(support: keyof typeof UNREAD_SAYS): Explanation {
  const { question, says } = UNREAD_SAYS[support];
  return { question, says: [says], more: EXTRA_TOPICS[support] };
}
