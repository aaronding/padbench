// Where a language's missing messages come from before English's (docs/plan.md, Translations from
// day one): Traditional Chinese takes Simplified Chinese's, which its readers read, for what it has
// yet to translate, Help's articles among them. Paraglide falls back to English alone, so
// vite.config.ts points its compiled messages here; it reads this file too, so nothing here
// imports Paraglide.

/** Each language with another to fall back to, and that language. */
export const FALLBACKS: Readonly<Record<string, string>> = { 'zh-Hant': 'zh-Hans' };
