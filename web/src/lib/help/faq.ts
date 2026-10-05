// The questions frequently asked (docs/plan.md, Help center): the shape of one, each answered in
// a few sentences, with where to read more, a part of an article, or Privacy. The questions
// themselves are content, in content/faq.ts, with those Help's home shows first. Each question's id
// is its anchor on /help/faq.

import type { Topic } from './tree';
import { FIRST, QUESTIONS } from './content/faq';

export { FIRST, QUESTIONS };

/** A message, as Paraglide compiles one. */
type Message = () => string;

export interface Question {
  readonly id: string;
  readonly question: Message;
  readonly answer: Message;
  /** Where to read more, if anywhere yet. */
  readonly more?: Topic | 'privacy';
}

export type QuestionId = (typeof QUESTIONS)[number]['id'];
