// padbench.com/sitemap.xml, which robots.txt names: every page, in every language, by the address
// its canonical link gives (docs/plan.md, Search engines and link previews). The pages come from
// their files, so a new page joins it as it is added. A page search engines must not index, as the
// admin page will be, says noindex and has to be left out here too: tests/head.test.ts fails on a
// page listed with noindex.
import { locales, localizeHref } from '$lib/paraglide/runtime';

export const prerender = true;

/** Each page's address, from its file: ../(tester)/about/+page.svelte is /about. */
const pages = Object.keys(import.meta.glob('../**/+page.svelte')).map(
  (file) =>
    file
      .slice('..'.length)
      .replace(/\/\([^/]+\)/g, '')
      .replace(/\/\+page\.svelte$/, '') || '/'
);

export function GET(): Response {
  const urls = locales
    .flatMap((locale) => pages.map((path) => localizeHref(path, { locale })))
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
