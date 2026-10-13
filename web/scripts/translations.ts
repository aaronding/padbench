// The translations' messages, and the record of the English each was translated from
// (docs/plan.md, Translations from day one). A language's messages are web/messages/<language>.json
// and web/messages/help/<language>.json, beside English's; its record, web/messages/translated/
// <language>.json, keeps, for each message translated, a short hash of the English it was made
// from, so the check in translations.test.ts finds a translation whose English has changed since.
//
// `just translated <language> [key ...]` records a translation as made from the English now: run it
// once a message is translated, or translated again after its English changed. With keys, it
// records those; with none, every translation the record lacks, so a new message needs no key.
// Translations the language no longer has leave the record.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type Messages = Record<string, unknown>;

const folder = fileURLToPath(new URL('../messages/', import.meta.url));

/** A messages file, without its schema; or nothing, for a file not there. */
function read(file: string): Messages {
  if (!existsSync(join(folder, file))) return {};
  const messages = JSON.parse(readFileSync(join(folder, file), 'utf8')) as Messages;
  delete messages.$schema;
  return messages;
}

/** A language's messages: the screen's, and Help's, each file's apart. */
export function messages(language: string): { screen: Messages; help: Messages } {
  return { screen: read(`${language}.json`), help: read(join('help', `${language}.json`)) };
}

/** Where a language's record is. */
export function recordFile(language: string): string {
  return join(folder, 'translated', `${language}.json`);
}

/** A language's record: each message translated, by its key, with its English's hash. */
export function record(language: string): Record<string, string> {
  return read(join('translated', `${language}.json`)) as Record<string, string>;
}

/** The hash a record keeps of a message's English: of its text, or of each variant's. */
export function hash(english: unknown): string {
  return createHash('sha256').update(JSON.stringify(english)).digest('hex').slice(0, 8);
}

/** The variables a message takes or shows: each `{name}` in its text, and the inputs a message
 * with variants declares, though it shows them only to choose a variant. */
export function variables(message: unknown): string[] {
  const found = new Set<string>();
  const visit = (value: unknown, key?: string): void => {
    if (key === 'declarations' && Array.isArray(value)) {
      for (const line of value) {
        const input = /^input (\w+)/.exec(String(line));
        if (input) found.add(input[1]);
      }
    } else if (typeof value === 'string') {
      for (const [, name] of value.matchAll(/\{(\w+)\}/g)) found.add(name);
    } else if (Array.isArray(value)) value.forEach((item) => visit(item));
    else if (value && typeof value === 'object') {
      for (const [k, v] of Object.entries(value)) if (k !== 'selectors') visit(v, k);
    }
  };
  visit(message);
  return [...found].sort();
}

/** Records the translations named, or every one the record lacks, as made from today's English. */
export function recordTranslations(language: string, keys: readonly string[]): readonly string[] {
  const english = { ...messages('en').screen, ...messages('en').help };
  const translated = { ...messages(language).screen, ...messages(language).help };
  const kept = record(language);
  const unknown = keys.filter((key) => !(key in translated) || !(key in english));
  if (unknown.length > 0) {
    throw new Error(`${language} has no translation of ${unknown.join(', ')} to record`);
  }
  const recorded = keys.length > 0 ? keys : Object.keys(translated).filter((key) => !(key in kept));
  const next: Record<string, string> = {};
  for (const key of Object.keys(english)) {
    if (!(key in translated)) continue;
    const entry = recorded.includes(key) ? hash(english[key]) : kept[key];
    if (entry) next[key] = entry;
  }
  writeFileSync(recordFile(language), `${JSON.stringify(next, null, 2)}\n`);
  return recorded;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [language, ...keys] = process.argv.slice(2);
  if (!language) throw new Error('Name the language, as `just translated zh-Hans`');
  const recorded = recordTranslations(language, keys);
  console.log(
    `Recorded ${recorded.length} of ${language}'s translations as made from today's English`
  );
}
