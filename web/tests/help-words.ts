import { readFileSync } from 'node:fs';

// Help's words in English, from its messages (docs/plan.md, Help center), for the tests that go
// through Help: they name what it says, and find its pages, from here rather than repeating them,
// so its articles and their words change without the tests.

/** Every message of Help's, by its key: HELP.help_title is "Help". */
export const HELP: Readonly<Record<string, string>> = JSON.parse(
  readFileSync(new URL('../messages/help/en.json', import.meta.url), 'utf8')
);

/** Each of Help's pages by its address in English, with its title and description in a language,
 * from the messages its head shows, which are named after the page: help_page_title is Help's
 * home's, help_faq_page_title the questions', and help_polling_rate_page_title the article
 * polling-rate's, as src/lib/help/tree.test.ts checks every article's are. */
export function helpPages(language = 'en'): Record<string, { title: string; description: string }> {
  const words: Record<string, string> =
    language === 'en'
      ? HELP
      : JSON.parse(
          readFileSync(new URL(`../messages/help/${language}.json`, import.meta.url), 'utf8')
        );
  return Object.fromEntries(
    Object.keys(HELP).flatMap((key) => {
      const page = /^help(?:_(\w+?))?_page_title$/.exec(key);
      if (!page) return [];
      const path = page[1] ? `/help/${page[1].replaceAll('_', '-')}` : '/help';
      const description = words[key.replace(/_title$/, '_description')];
      return [[path, { title: words[key], description }]];
    })
  );
}
