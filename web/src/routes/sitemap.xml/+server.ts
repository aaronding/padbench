// padbench.com/sitemap.xml, which robots.txt names: every page, in every language it is in, by the
// address its canonical link gives (docs/plan.md, Search engines and link previews). The pages come
// from their files, so a new page joins it as it is added. A page search engines must not index, as
// the admin page will be, says noindex and has to be left out here too, as Help's pages are in a
// language Help has yet to reach: tests/head.test.ts fails on a page listed with noindex. A route
// with a parameter makes its pages from what it lists, as Help's articles come from its tree.
import { ARTICLES } from '$lib/help/tree';
import { LANGUAGES, pageIn } from '$lib/languages';
import { localizeHref } from '$lib/paraglide/runtime';

export const prerender = true;

/** The pages each route with a parameter makes: one for each article in Help's tree. */
const MADE: Record<string, string[]> = {
  '/help/[article]': Object.keys(ARTICLES).map((article) => `/help/${article}`)
};

/** Each page's address, from its file: ../(tester)/about/+page.svelte is /about, and a route
 * with a parameter is the pages it makes, so a new one fails here until this lists them. */
const pages = Object.keys(import.meta.glob('../**/+page.svelte'))
  .map(
    (file) =>
      file
        .slice('..'.length)
        .replace(/\/\([^/]+\)/g, '')
        .replace(/\/\+page\.svelte$/, '') || '/'
  )
  .flatMap((path) => {
    if (!path.includes('[')) return [path];
    const made = MADE[path];
    if (!made) throw new Error(`The sitemap does not list the pages ${path} makes`);
    return made;
  });

export function GET(): Response {
  const urls = LANGUAGES.flatMap((locale) =>
    pages.filter((path) => pageIn(path, locale)).map((path) => localizeHref(path, { locale }))
  )
    .toSorted()
    .map((path) => `  <url><loc>${new URL(path, 'https://padbench.com').href}</loc></url>`);
  return new Response(
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...urls,
      '</urlset>',
      ''
    ].join('\n'),
    { headers: { 'Content-Type': 'application/xml' } }
  );
}
