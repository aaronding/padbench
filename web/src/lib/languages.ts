// padbench's languages (docs/plan.md, Translations from day one): English, and those its screen
// is translated into, each built at its own address, such as /zh-Hans/, offered by the language
// picker and named in the alternates and the sitemap; and which of them Help's pages are in.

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

/** Whether a page, by its address in English, such as /help/sticks, is in a language: every page
 * is, but Help's in a language Help has yet to reach. */
export function pageIn(path: string, locale: Locale): boolean {
  return !helpLanguage(locale) || !/^\/help(\/|$)/.test(path);
}
