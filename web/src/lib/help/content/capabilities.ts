// Where Help explains what a source can do (docs/plan.md, Help center): each value of the
// contract's closed lists, the report rate's, button changes', the touch surface's, the motion
// sensors' and the battery's, and the writes', has its part of an article, chosen by the value and
// never by the source, so a new source changes Help only if it brings a new value. A value the
// contract gains is a type error here until it has its part, and ../capabilities.test.ts checks
// each part is one its article has. Part of Help's content: moving or renaming a part moves its
// entry here.

import type {
  BUTTON_CHANGE_KINDS,
  ExtraSupport,
  REPORT_RATES,
  WriteSupport
} from '$lib/input/contract';
import type { Topic } from '../tree';

/** How a pad's report rate is counted, or `none` where its source cannot count it. */
export const RATE_TOPICS: Readonly<Record<(typeof REPORT_RATES)[number], Topic>> = {
  reports: 'polling-rate#every-report',
  state_changes: 'polling-rate#state-changes',
  capped: 'polling-rate#capped',
  none: 'polling-rate#not-measurable'
};

/** Whether every press and release arrives, or readings are taken. */
export const BUTTON_CHANGE_TOPICS: Readonly<Record<(typeof BUTTON_CHANGE_KINDS)[number], Topic>> = {
  complete: 'buttons#readings',
  sampled: 'buttons#readings'
};

/** Whether a source reads a pad's touch surface, motion sensors or battery. */
export const EXTRA_TOPICS: Readonly<Record<ExtraSupport, Topic>> = {
  read: 'sources#extras',
  after_switch: 'sources#extras',
  none: 'sources#extras'
};

/** Whether a source can write to a pad: rumble it, set its lights or its trigger effects. */
export const WRITE_TOPICS: Readonly<Record<WriteSupport, Topic>> = {
  write: 'vibration#where',
  after_switch: 'vibration#where',
  none: 'vibration#where'
};
