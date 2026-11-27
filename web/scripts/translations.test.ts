import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HELP_LANGUAGES } from '../src/lib/languages.ts';
import { hash, messages, record, variables } from './translations.ts';

// The check of every translation (docs/plan.md, Translations from day one), which `just test`, and
// so `just verify-web`, runs: no message missing that the screen shows, none English lacks, each
// with English's variables, and none whose English changed since it was translated. Help's pages
// follow the screen, so a language may lack their messages until Help reaches it, as
// HELP_LANGUAGES says; but the "?"s' short answers show on the screen, and Help's frame is in the
// page's language, so those it has.

const { baseLocale, locales } = JSON.parse(
  readFileSync(new URL('../project.inlang/settings.json', import.meta.url), 'utf8')
) as { baseLocale: string; locales: string[] };

/** Help's messages every language has: the "?"s', its name and the frame of its pages. */
const SHOWN = /^help_(explain_\w+|title|untranslated|open_tester|menu)$/;

/** Whether Help's pages are in a language, so it has all of Help's messages. */
const helpIn = (language: string) => (HELP_LANGUAGES as readonly string[]).includes(language);

const english = messages(baseLocale);
const englishAll = { ...english.screen, ...english.help };

describe.each(locales.filter((locale) => locale !== baseLocale))(
  'the translation into %s',
  (language) => {
    const translation = messages(language);
    const translated = { ...translation.screen, ...translation.help };
    const kept = record(language);

    it('has every message its pages show', () => {
      // All of Help's once Help is in the language, and until then those the screen shows.
      const needed = [
        ...Object.keys(english.screen),
        ...Object.keys(english.help).filter((key) => helpIn(language) || SHOWN.test(key))
      ];
      expect(needed.filter((key) => !(key in translated))).toEqual([]);
    });

    it('has no message English lacks, each in the file English has it in', () => {
      expect(Object.keys(translation.screen).filter((key) => !(key in english.screen))).toEqual([]);
      expect(Object.keys(translation.help).filter((key) => !(key in english.help))).toEqual([]);
    });

    it("takes and shows English's variables", () => {
      const mismatched = Object.keys(translated)
        .filter((key) => key in englishAll)
        .filter((key) => `${variables(translated[key])}` !== `${variables(englishAll[key])}`)
        .map((key) => `${key}: ${variables(translated[key])} for ${variables(englishAll[key])}`);
      expect(mismatched).toEqual([]);
    });

    it('was made from the English there is now', () => {
      const unrecorded = Object.keys(translated).filter((key) => !(key in kept));
      expect(unrecorded, `run \`just translated ${language}\` once they are translated`).toEqual(
        []
      );
      const stale = Object.keys(translated).filter(
        (key) => key in kept && key in englishAll && kept[key] !== hash(englishAll[key])
      );
      expect(
        stale,
        `their English changed: translate them again, then \`just translated ${language} <key>\``
      ).toEqual([]);
      expect(Object.keys(kept).filter((key) => !(key in translated))).toEqual([]);
    });
  }
);

// The landing draws its headline as two halves, and the app leaves the browser's out
// (Landing.svelte); the whole headline, which a link preview's alt text reads, says which half
// comes first, so it is the two as drawn, in either order.
describe.each(locales)("%s's headline", (locale) => {
  it('is its two halves, as the landing draws them', () => {
    const { landing_title, landing_title_test, landing_title_browser } = messages(locale)
      .screen as Record<string, string>;
    const whole = landing_title.replaceAll(' ', '');
    const [test, browser] = [landing_title_test, landing_title_browser].map((half) =>
      half.replaceAll(' ', '')
    );
    expect([test + browser, browser + test]).toContain(whole);
    expect(test).not.toBe('');
    expect(browser).not.toBe('');
  });
});

describe('variables', () => {
  it("are a message's {names}, and the inputs one with variants declares", () => {
    expect(variables('Report {id}: {bytes} bytes')).toEqual(['bytes', 'id']);
    expect(
      variables([
        {
          declarations: ['input count', 'local countPlural = count: plural'],
          selectors: ['countPlural'],
          match: { 'countPlural=one': '{items} item', 'countPlural=other': '{items} items' }
        }
      ])
    ).toEqual(['count', 'items']);
  });
});

describe('hash', () => {
  it('changes as the English does', () => {
    expect(hash('Drift')).toMatch(/^[0-9a-f]{8}$/);
    expect(hash('Drift')).toBe(hash('Drift'));
    expect(hash('Drift')).not.toBe(hash('Drift.'));
  });
});
