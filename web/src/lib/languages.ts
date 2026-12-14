// padbench's languages (docs/plan.md, Translations from day one): English, and those its screen
// is translated into, each built at its own address, such as /zh-Hans/, offered by the language
// picker and named in the alternates and the sitemap; which of them Help's pages are in; and which
// no native speaker has reviewed yet.

import { baseLocale, getLocale, locales, type Locale } from '$lib/paraglide/runtime';
import { FALLBACKS } from './fallbacks';

/** The languages padbench's pages are built in, English first. */
export const LANGUAGES: readonly Locale[] = locales;

/** The languages Help's pages are in. Help follows the screen (docs/plan.md, Help center): in a
 * language its articles have yet to reach, its pages show in the language that one falls back to
 * (fallbacks.ts), or in English, with a line saying so, say noindex, and are left out of the
 * alternates and the sitemap. */
export const HELP_LANGUAGES: readonly Locale[] = [baseLocale, 'zh-Hans'];

/** The language Help's pages show in, on a language's pages: that language, once Help has reached
 * it, and until then the first it falls back to that Help is in, or English; or nothing, when that
 * is the page's own, which says it already. */
export function helpLanguage(locale: Locale = getLocale()): Locale | undefined {
  if (HELP_LANGUAGES.includes(locale)) return undefined;
  for (let next = FALLBACKS[locale]; next; next = FALLBACKS[next]) {
    if (HELP_LANGUAGES.includes(next as Locale)) return next as Locale;
  }
  return baseLocale;
}

/** The languages no native speaker has reviewed yet, whose translation was made by AI. Each says
 * so where the language is chosen and in About, with a link that opens Feedback, until a review
 * takes it off this list. */
export const UNREVIEWED: readonly Locale[] = ['ja'];

/** Whether a language's translation, the page's by default, awaits a native speaker's review. */
export function unreviewed(locale: Locale = getLocale()): boolean {
  return UNREVIEWED.includes(locale);
}

/** Whether a page, by its address in English, such as /help/sticks, is in a language: every page
 * is, but Help's in a language Help has yet to reach. */
export function pageIn(path: string, locale: Locale): boolean {
  return !helpLanguage(locale) || !/^\/help(\/|$)/.test(path);
}

/** Each language's Open Graph locale tag (`language_TERRITORY`). */
const OG_LOCALES: Record<Locale, string> = {
  en: 'en_US',
  'zh-Hans': 'zh_CN',
  'zh-Hant': 'zh_TW',
  ja: 'ja_JP'
};

/** The Open Graph locale tag for a language, the page's by default. */
export function ogLocale(locale: Locale = getLocale()): string {
  return OG_LOCALES[locale];
}
