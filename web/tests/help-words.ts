import { readFileSync } from 'node:fs';

// Help's words in English, from its messages (docs/plan.md, Help center), for the tests that go
// through Help: they name what it says, and find its pages, from here rather than repeating them,
// so its articles and their words change without the tests.

/** Every message of Help's, by its key: HELP.help_title is "Help". */
export const HELP: Readonly<Record<string, string>> = JSON.parse(
  readFileSync(new URL('../messages/help/en.json', import.meta.url), 'utf8')
);

/** Each of Help's pages by its address, with its title and description, from the messages its
 * head shows, which are named after the page: help_page_title is Help's home's, help_faq_page_title
 * the questions', and help_polling_rate_page_title the article polling-rate's, as
 * src/lib/help/tree.test.ts checks every article's are. */
export function helpPages(): Record<string, { title: string; description: string }> {
  return Object.fromEntries(
    Object.keys(HELP).flatMap((key) => {
      const page = /^help(?:_(\w+?))?_page_title$/.exec(key);
      if (!page) return [];
      const path = page[1] ? `/help/${page[1].replaceAll('_', '-')}` : '/help';
      const description = HELP[key.replace(/_title$/, '_description')];
      return [[path, { title: HELP[key], description }]];
    })
  );
}
