import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { REFERRER_KEY } from './input/seen';
import { HELP_LANGUAGES, LANGUAGES, UNREVIEWED, pageIn, unreviewed } from './languages';
import { baseLocale, locales, localizeHref } from './paraglide/runtime';

// The script in <head> that picks the page's language (static/language.js), run as the browser
// would before the page draws, with the visitor's saved choice and the browser's list of languages.
// It cannot import Paraglide's runtime, so this holds its languages and addresses to Paraglide's.

const script = readFileSync(new URL('../../static/language.js', import.meta.url), 'utf8');

/** The languages the script lists. */
const listed = JSON.parse(
  /const languages = (\[[^\]]*\]);/.exec(script)![1].replaceAll("'", '"')
) as string[];

interface Visit {
  /** The page's language, as <html lang> says. */
  lang?: string;
  /** The language the picker saved, or a storage that refuses to be read. */
  saved?: string | null | 'blocked';
  languages?: string[];
  pathname?: string;
  search?: string;
  hash?: string;
  /** The site whose link led to the page, and what the tab keeps, or a storage that refuses. */
  referrer?: string;
  tab?: Map<string, string> | 'blocked';
}

/** Where the script sends a visit, or nothing, where it stays; by default with padbench's
 * languages, or with others in their place, for the rules it picks one by. */
function visit(
  {
    lang = 'en',
    saved = null,
    languages = ['en-US'],
    pathname = '/',
    search = '',
    hash = '',
    referrer = '',
    tab = new Map()
  }: Visit,
  ours = listed
): string | undefined {
  let sent: string | undefined;
  const source = script.replace(
    /const languages = [^;]*;/,
    `const languages = ${JSON.stringify(ours)};`
  );
  runInNewContext(source, {
    document: { documentElement: { lang }, referrer },
    sessionStorage: {
      setItem: (key: string, value: string) => {
        if (tab === 'blocked') throw new Error('Storage is blocked');
        tab.set(key, value);
      }
    },
    localStorage: {
      getItem: () => {
        if (saved === 'blocked') throw new Error('Storage is blocked');
        return saved;
      }
    },
    navigator: { languages },
    location: { pathname, search, hash, replace: (to: string) => (sent = to) },
    Intl
  });
  return sent;
}

describe('the script that picks the language', () => {
  it("knows padbench's languages, English first", () => {
    expect(listed).toEqual([...LANGUAGES]);
    expect(listed[0]).toBe(baseLocale);
  });

  it("sends each page to its address in Paraglide's", () => {
    for (const language of LANGUAGES.filter((language) => language !== baseLocale)) {
      for (const pathname of ['/', '/about', '/help/sticks']) {
        expect(visit({ languages: [language], pathname })).toBe(
          localizeHref(pathname, { locale: language })
        );
      }
    }
    expect(visit({ languages: ['en'], pathname: '/about' })).toBeUndefined();
  });

  // The rules, with languages padbench may have.
  const ours = ['en', 'zh-Hans', 'zh-Hant', 'ja', 'pt-BR'];

  it('keeps the query and the part of the page', () => {
    expect(
      visit({ languages: ['zh-CN'], pathname: '/about', search: '?a=1', hash: '#x' }, ours)
    ).toBe('/zh-Hans/about?a=1#x');
  });

  it("takes the first language in the browser's list that padbench has", () => {
    expect(visit({ languages: ['en-GB', 'zh-CN'] }, ours)).toBeUndefined();
    expect(visit({ languages: ['fr-FR', 'zh-CN', 'en'] }, ours)).toBe('/zh-Hans');
    expect(visit({ languages: ['fr-FR'] }, ours)).toBeUndefined();
    expect(visit({ languages: [] }, ours)).toBeUndefined();
  });

  it("falls back from a region to its language's, in the same script alone", () => {
    expect(visit({ languages: ['zh'] }, ours)).toBe('/zh-Hans');
    expect(visit({ languages: ['zh-SG'] }, ours)).toBe('/zh-Hans');
    expect(visit({ languages: ['zh-TW'] }, ours)).toBe('/zh-Hant');
    expect(visit({ languages: ['zh-HK', 'en'] }, ours)).toBe('/zh-Hant');
    // Simplified Chinese alone is no Traditional reader's.
    expect(visit({ languages: ['zh-TW', 'en'] }, ['en', 'zh-Hans'])).toBeUndefined();
    expect(visit({ languages: ['ja-JP', 'en'] }, ours)).toBe('/ja');
    expect(visit({ languages: ['ja'] }, ours)).toBe('/ja');
    expect(visit({ languages: ['pt-br'] }, ours)).toBe('/pt-BR');
    expect(visit({ languages: ['pt-PT'] }, ours)).toBe('/pt-BR');
  });

  it("puts the visitor's own choice first, English too", () => {
    expect(visit({ saved: 'zh-Hans', languages: ['en-US'] }, ours)).toBe('/zh-Hans');
    expect(visit({ saved: 'en', languages: ['zh-CN'] }, ours)).toBeUndefined();
    // A choice that is no language of padbench's.
    expect(visit({ saved: 'fr', languages: ['zh-CN'] }, ours)).toBe('/zh-Hans');
    expect(visit({ saved: 'blocked', languages: ['zh-CN'] }, ours)).toBe('/zh-Hans');
  });

  it('keeps the referrer for the page it goes to, which learns none', () => {
    const tab = new Map<string, string>();
    const from = { languages: ['zh-CN'], referrer: 'https://cn.bing.com/' };
    expect(visit({ ...from, tab }, ours)).toBe('/zh-Hans');
    expect([...tab]).toEqual([[REFERRER_KEY, 'https://cn.bing.com/']]);
    expect(visit({ ...from, tab: 'blocked' }, ours)).toBe('/zh-Hans');
    // Nothing where there is none, or where the page stays.
    const empty = new Map<string, string>();
    expect(visit({ languages: ['zh-CN'], tab: empty }, ours)).toBe('/zh-Hans');
    expect(
      visit({ languages: ['en-US'], referrer: 'https://cn.bing.com/', tab: empty }, ours)
    ).toBe(undefined);
    expect([...empty]).toEqual([]);
  });

  it("leaves another language's address as it is", () => {
    expect(visit({ lang: 'zh-Hans', saved: 'en', languages: ['en-US'] }, ours)).toBeUndefined();
  });
});

describe('the pages in each language', () => {
  it('are every page, but Help in a language it has yet to reach', () => {
    for (const locale of locales) {
      const helps = HELP_LANGUAGES.includes(locale);
      expect(pageIn('/about', locale)).toBe(true);
      expect(pageIn('/help', locale)).toBe(helps);
      expect(pageIn('/help/sticks', locale)).toBe(helps);
      expect(pageIn('/helpful', locale)).toBe(true);
    }
    expect(HELP_LANGUAGES).toContain(baseLocale);
  });
});

describe('the languages no native speaker has reviewed', () => {
  it("are padbench's own, never English, and say so; the others say nothing", () => {
    for (const locale of UNREVIEWED) expect(locales).toContain(locale);
    expect(UNREVIEWED).not.toContain(baseLocale);
    for (const locale of locales) expect(unreviewed(locale)).toBe(UNREVIEWED.includes(locale));
    expect(unreviewed('ja')).toBe(true);
    expect(unreviewed('zh-Hans')).toBe(false);
  });
});
