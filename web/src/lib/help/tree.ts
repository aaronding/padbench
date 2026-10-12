// Help's tree (docs/plan.md, Help center): its sections, their articles in order, and each
// article's anchors, the parts of it a link may open at, each with the heading the article gives
// it. The tree itself is content, in content/tree.ts; this is its shape, and the ways the code
// reads it. Help's navigation, its home, its pages and every link into Help come from here, the
// tester's by their type alone (entries.ts, explain.ts), so a link to an article or an anchor the
// tree lacks is a type error or a failing test. An article's page is
// src/routes/help/[article]/, prerendered for each article in the tree, which shows its component
// from content/articles/, named after it; tree.test.ts checks they agree.

import { resolve } from '$app/paths';
import type { Pathname, ResolvedPathname } from '$app/types';
import { localizeHref } from '$lib/paraglide/runtime';
import { ARTICLES, SECTIONS } from './content/tree';

export { ARTICLES, SECTIONS };

/** A message, as Paraglide compiles one. */
type Message = () => string;

export interface Article {
  /** Its name, in the navigation and as its heading. */
  readonly title: Message;
  /** What it explains, in a line, under its name on Help's home. */
  readonly about: Message;
  /** Its page's title and description, as search engines and link previews read them. */
  readonly pageTitle: Message;
  readonly pageDescription: Message;
  /** Its parts, by the id each heading carries, in order, with the heading's words. */
  readonly anchors: Readonly<Record<string, Message>>;
}

export type ArticleId = keyof typeof ARTICLES;

export interface Section {
  readonly id: string;
  readonly title: Message;
  readonly about: Message;
  /** The questions frequently asked, at /help/faq, come first among its pages. */
  readonly questions?: true;
  readonly articles: readonly ArticleId[];
}

/** An article, or one of its parts: `sticks`, or `sticks#drift`. */
export type Topic = {
  [A in ArticleId]: A | `${A}#${keyof (typeof ARTICLES)[A]['anchors'] & string}`;
}[ArticleId];

/** The article a topic is in: `sticks#drift` is in `sticks`. */
export function articleOf(topic: Topic): ArticleId {
  return topic.split('#')[0] as ArticleId;
}

/** The name of an article's component in content/articles/, from its id: polling-rate is
 * PollingRate. */
export function componentName(article: ArticleId): string {
  return article.replace(/(^|-)([a-z0-9])/g, (_, __, letter: string) => letter.toUpperCase());
}

/** The section an article is in. */
export function sectionOf(article: ArticleId): Section {
  const section = SECTIONS.find((s) => s.articles.includes(article));
  if (!section) throw new Error(`The article ${article} is in no section`);
  return section;
}

/** Help's own address for a topic, the questions frequently asked, or its home, in the page's
 * language, as in /ja/help/sticks#drift: the article's address and anchors stay English in every
 * language, since links name them. The anchor rides on the address as it is, since resolve()
 * only puts the site's base before it. */
export function helpHref(topic: Topic | 'faq' | `faq#${string}` | ''): ResolvedPathname {
  const path = topic === '' ? '/help' : `/help/${topic}`;
  return resolve(localizeHref(path) as Pathname);
}
