// The questions frequently asked (docs/plan.md, Help center), in the order /help/faq lists them,
// each answered in a few sentences, with where to read more: a part of an article, or Privacy.
// Each question's id is its anchor on the page. Help's home shows those in `FIRST`. Part of Help's
// content, as tree.ts beside it is: asking, answering or reordering a question changes this file
// and Help's messages, and none of the code that shows them.

import { m } from '$lib/paraglide/messages.js';
import type { Question, QuestionId } from '../faq';

export const QUESTIONS = [
  {
    id: 'what-it-tests',
    question: m.help_faq_tests_q,
    answer: m.help_faq_tests_a,
    more: 'compatibility#features'
  },
  {
    id: 'not-detected',
    question: m.help_faq_not_detected_q,
    answer: m.help_faq_not_detected_a,
    more: 'not-detected'
  },
  {
    id: 'bluetooth',
    question: m.help_faq_bluetooth_q,
    answer: m.help_faq_bluetooth_a,
    more: 'compatibility#bluetooth'
  },
  {
    id: 'browsers',
    question: m.help_faq_browsers_q,
    answer: m.help_faq_browsers_a,
    more: 'compatibility'
  },
  {
    id: 'drift',
    question: m.help_faq_drift_q,
    answer: m.help_faq_drift_a,
    more: 'sticks#drift'
  },
  { id: 'edge', question: m.help_faq_edge_q, answer: m.help_faq_edge_a, more: 'sticks#edge' },
  {
    id: 'values-differ',
    question: m.help_faq_values_differ_q,
    answer: m.help_faq_values_differ_a,
    more: 'reports#same-pad'
  },
  {
    id: 'not-measurable',
    question: m.help_faq_not_measurable_q,
    answer: m.help_faq_not_measurable_a,
    more: 'polling-rate#not-measurable'
  },
  {
    id: 'latency',
    question: m.help_faq_latency_q,
    answer: m.help_faq_latency_a,
    more: 'polling-rate#latency'
  },
  {
    id: 'vibration',
    question: m.help_faq_vibration_q,
    answer: m.help_faq_vibration_a,
    more: 'compatibility#features'
  },
  {
    id: 'wrong-model',
    question: m.help_faq_wrong_model_q,
    answer: m.help_faq_wrong_model_a,
    more: 'recognition#which-pad'
  },
  {
    id: 'modes',
    question: m.help_faq_modes_q,
    answer: m.help_faq_modes_a,
    more: 'recognition#presents-as'
  },
  { id: 'app', question: m.help_faq_app_q, answer: m.help_faq_app_a, more: 'windows-app' },
  {
    id: 'privacy',
    question: m.help_faq_privacy_q,
    answer: m.help_faq_privacy_a,
    more: 'privacy'
  },
  { id: 'free', question: m.help_faq_free_q, answer: m.help_faq_free_a }
] as const satisfies readonly Question[];

/** The questions Help's home shows, before the link to every question. */
export const FIRST: readonly QuestionId[] = [
  'what-it-tests',
  'not-detected',
  'bluetooth',
  'vibration',
  'drift',
  'not-measurable',
  'browsers',
  'wrong-model',
  'privacy'
];
