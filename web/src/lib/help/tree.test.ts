import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { m } from '$lib/paraglide/messages.js';
import { FIRST, QUESTIONS } from './faq';
import {
  BUTTONS_HELP,
  KNOWN_ISSUES,
  LIGHT_HELP,
  SAFARI_LIMITS,
  MOTION_HELP,
  MOTORS_HELP,
  NOT_DETECTED,
  RATE_HELP,
  SOCD_HELP,
  STICKS_HELP,
  TRIGGERS_HELP,
  WHERE_TOOLS_WORK
} from './entries';
import {
  ARTICLES,
  SECTIONS,
  articleOf,
  componentName,
  sectionOf,
  type ArticleId,
  type Topic
} from './tree';

// Help's tree against its pages (docs/plan.md, Help center): every article in one section, with a
// component of its own in content/articles/ for its page to show, and no component the tree leaves
// out; Help's routes, its articles' one route and the questions frequently asked; and every id a
// link may name, articles', anchors' and questions', fit for an address; each article's messages
// named after it, as tests/help-words.ts reads them; and the parts the tester points to. That each
// anchor is a heading on its article's page, the end-to-end tests check (tests/help.test.ts).

const ROUTES = fileURLToPath(new URL('../../routes/help/', import.meta.url));
const COMPONENTS = fileURLToPath(new URL('./content/articles/', import.meta.url));

/** The ids an address can carry as they are, in every language. */
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

describe("Help's tree", () => {
  it('puts every article in exactly one section, once', () => {
    const listed = SECTIONS.flatMap((section) => section.articles);
    expect(listed.toSorted()).toEqual(Object.keys(ARTICLES).toSorted());
    expect(new Set(listed).size).toBe(listed.length);
    for (const id of listed) expect(sectionOf(id).articles).toContain(id);
  });

  it('has a component for every article, and none the tree leaves out', () => {
    const components = readdirSync(COMPONENTS).filter((file) => file.endsWith('.svelte'));
    const named = (Object.keys(ARTICLES) as ArticleId[]).map((id) => `${componentName(id)}.svelte`);
    expect(components.toSorted()).toEqual(named.toSorted());
    expect(componentName('polling-rate' as ArticleId)).toBe('PollingRate');
  });

  it('has one route for the articles, and one for the questions', () => {
    const folders = readdirSync(ROUTES, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
    expect(folders.toSorted()).toEqual(['[article]', 'faq']);
    for (const folder of folders) {
      expect(readdirSync(`${ROUTES}${folder}`)).toContain('+page.svelte');
    }
  });

  it('names every article, section, anchor and question by an id fit for an address', () => {
    const ids = [
      ...SECTIONS.map((section) => section.id),
      ...Object.keys(ARTICLES),
      ...Object.values(ARTICLES).flatMap((article) => Object.keys(article.anchors)),
      ...QUESTIONS.map((question) => question.id)
    ];
    for (const id of ids) expect(id).toMatch(ID);
    expect(new Set(SECTIONS.map((section) => section.id)).size).toBe(SECTIONS.length);
    expect(new Set(QUESTIONS.map((question) => question.id)).size).toBe(QUESTIONS.length);
  });

  it("names each article's messages after it, as the end-to-end tests find its page by them", () => {
    const messages: Record<string, unknown> = m;
    for (const [id, article] of Object.entries(ARTICLES)) {
      const key = `help_${id.replaceAll('-', '_')}`;
      expect(article.title, id).toBe(messages[`${key}_title`]);
      expect(article.about, id).toBe(messages[`${key}_about`]);
      expect(article.pageTitle, id).toBe(messages[`${key}_page_title`]);
      expect(article.pageDescription, id).toBe(messages[`${key}_page_description`]);
    }
  });

  it('gives every article, section and anchor its words', () => {
    for (const article of Object.values(ARTICLES)) {
      expect(article.title()).not.toBe('');
      expect(article.about()).not.toBe('');
      for (const heading of Object.values(article.anchors)) expect(heading()).not.toBe('');
    }
    for (const section of SECTIONS) {
      expect(section.title()).not.toBe('');
      expect(section.about()).not.toBe('');
    }
  });

  it("sends each question's Read more to an anchor its article has", () => {
    for (const question of QUESTIONS) {
      if (!('more' in question) || question.more === 'privacy') continue;
      const topic: Topic = question.more;
      const [article, anchor] = topic.split('#') as [ArticleId, string | undefined];
      expect(articleOf(topic)).toBe(article);
      if (anchor) expect(Object.keys(ARTICLES[article].anchors)).toContain(anchor);
    }
  });

  it('has the parts the tester points to', () => {
    for (const address of [
      NOT_DETECTED,
      WHERE_TOOLS_WORK,
      BUTTONS_HELP,
      STICKS_HELP,
      RATE_HELP,
      MOTION_HELP,
      SOCD_HELP,
      LIGHT_HELP,
      TRIGGERS_HELP,
      MOTORS_HELP,
      KNOWN_ISSUES,
      SAFARI_LIMITS
    ]) {
      const [, help, topic] = address.split('/');
      const [article, anchor] = topic.split('#') as [ArticleId, string | undefined];
      expect(help, address).toBe('help');
      expect(Object.keys(ARTICLES), address).toContain(article);
      if (anchor) expect(Object.keys(ARTICLES[article].anchors), address).toContain(anchor);
    }
  });

  it("shows on Help's home only questions the page has", () => {
    const ids: readonly string[] = QUESTIONS.map((question) => question.id);
    for (const id of FIRST) expect(ids).toContain(id);
  });
});
