// What the tester's "?"s say (docs/plan.md, Help center, From the tester): each one's question,
// which screen readers hear it as and its explanation is headed by, its two or three sentences,
// and the part of Help its Read more opens, where a part the tree lacks is a type error. A
// source's "?" says a sentence for each of the contract's values it explains, chosen by the value
// and never by the source, and opens the part capabilities.ts gives that value. Part of Help's
// content: rewording one changes its messages, and moving the part it opens changes it here.

import type { BUTTON_CHANGE_KINDS, ExtraSupport, REPORT_RATES } from '$lib/input/contract';
import { m } from '$lib/paraglide/messages.js';
import type { Explanation, Message } from '../explain';

/** The "?"s that say the same wherever they stand: each card's own, beside its title, which says
 * what the card shows, and each measurement's or result's. Where terms stand one under another, as
 * the Sticks card's figures do, a "?" keeps 24 pixels clear of the next, so Edge's says what
 * Average error, between it and Drift, is too. */
export const EXPLAINED = {
  buttons: { question: m.help_explain_buttons_q, says: [m.help_explain_buttons], more: 'buttons' },
  sticks: { question: m.help_explain_sticks_q, says: [m.help_explain_sticks], more: 'sticks' },
  drift: { question: m.help_explain_drift_q, says: [m.help_explain_drift], more: 'sticks#drift' },
  edge: { question: m.help_explain_edge_q, says: [m.help_explain_edge], more: 'sticks#edge' },
  estimates: {
    question: m.help_explain_estimates_q,
    says: [m.help_explain_estimates],
    more: 'sticks#estimates'
  },
  calibration: {
    question: m.help_explain_calibration_q,
    says: [m.help_explain_calibration],
    more: 'sticks#estimates'
  },
  socd: { question: m.help_explain_socd_q, says: [m.help_explain_socd], more: 'socd' },
  jitter: {
    question: m.help_explain_jitter_q,
    says: [m.help_explain_jitter],
    more: 'polling-rate#timing'
  },
  motion: { question: m.help_explain_motion_q, says: [m.help_explain_motion], more: 'motion' },
  light: {
    question: m.help_explain_light_q,
    says: [m.help_explain_light],
    more: 'vibration#lights'
  },
  triggers: {
    question: m.help_explain_triggers_q,
    says: [m.help_explain_triggers],
    more: 'trigger-test#effects'
  },
  triggerTravel: {
    question: m.help_explain_trigger_travel_q,
    says: [m.help_explain_trigger_travel],
    more: 'triggers'
  },
  motors: {
    question: m.help_explain_motors_q,
    says: [m.help_explain_motors],
    more: 'trigger-test#motors'
  }
} as const satisfies Record<string, Explanation>;

/** What a source's report rate counts, by its value: a sentence or two, said wherever the rate is
 * explained. */
export const RATE_SAYS: Readonly<Record<(typeof REPORT_RATES)[number], Message>> = {
  reports: m.help_explain_rate_reports,
  state_changes: m.help_explain_rate_state_changes,
  capped: m.help_explain_rate_capped,
  none: m.help_explain_rate_none
};

/** Whether every press and release reaches padbench through a source, or readings are taken. */
export const CHANGES_SAYS: Readonly<Record<(typeof BUTTON_CHANGE_KINDS)[number], Message>> = {
  complete: m.help_explain_changes_complete,
  sampled: m.help_explain_changes_sampled
};

/** Why a source does not read a pad's touchpad, motion sensors or battery, by its value: asked and
 * said where it says so; where it reads one, it shows what it reads instead. */
export const UNREAD_SAYS: Readonly<
  Record<Exclude<ExtraSupport, 'read'>, { question: Message; says: Message }>
> = {
  after_switch: {
    question: m.help_explain_extra_after_switch_q,
    says: m.help_explain_extra_after_switch
  },
  none: { question: m.help_explain_extra_none_q, says: m.help_explain_extra_none }
};

/** The questions of the "?"s that explain the report rate, by where each stands: the Polling rate
 * card's own, which first says what the polling rate is; the Controller tab's report rate; and the
 * Raw tab's line on what the polling rate counts; and of the Raw tab's line on button changes, and
 * of the source's segments, which say both. */
export const SOURCE_QUESTIONS = {
  card: m.help_explain_rate_q,
  details: m.help_explain_report_rate_q,
  raw: m.help_explain_measured_rate_q,
  changes: m.help_explain_changes_q,
  source: m.help_explain_source_q
} as const satisfies Record<string, Message>;

/** What the Polling rate card's "?" says before what the source counts. */
export const RATE_CARD_LEAD: Message = m.help_explain_rate;
