import { expect, test, type Page } from '@playwright/test';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { helpPages } from './help-words';

// Each prerendered page's head as search engines and link previews read it, before any script
// runs (docs/plan.md, Search engines and link previews): its title and description, its address
// on padbench.com, the preview tags and the image they name; the structured data on the home
// page; and the sitemap, which robots.txt names, listing every page to index. That the structured
// data breaks no security policy, the privacy test checks with every other part of the page. And
// that the head's scripts come after the security policy (docs/plan.md, Mode and skins), so the
// browser fetches the page's stylesheets and scripts beside them rather than after them.

const SITE = 'https://padbench.com';

/** Every page's title and description. A new page joins here. */
const PAGES: Record<string, { title: string; description: string }> = {
  '/': {
    title: 'PadBench · Gamepad tester',
    description:
      'Test your controller for stick drift, button chatter and polling rate, in your browser. Xbox, PlayStation and Switch pads, arcade sticks and leverless boards.'
  },
  '/about': {
    title: 'About · PadBench',
    description: 'What PadBench is, its version and how to get in touch.'
  },
  '/privacy': {
    title: 'Privacy · PadBench',
    description:
      'PadBench keeps what it measures on your device, sends nothing unless you ask, and sets no cookies.'
  },
  // Help's, from its messages, so its articles come and go without this list.
  ...helpPages()
};

/** Every page the build prerendered, by its address: about.html is /about. */
function builtPages(): string[] {
  const build = fileURLToPath(new URL('../build/', import.meta.url));
  return readdirSync(build, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.html'))
    .map((file) => file.replaceAll('\\', '/').replace(/\.html$/, ''))
    .map((file) => `/${file.replace(/(^|\/)index$/, '')}`)
    .toSorted();
}

/** A page's head as the server sends it, read without running it. */
async function head(page: Page, path: string) {
  const response = await page.request.get(path);
  expect(response.ok(), path).toBe(true);
  return page.evaluate(
    (html) => {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const all = (selector: string) => [...doc.head.querySelectorAll(selector)];
      return {
        title: doc.title,
        canonical: all('link[rel="canonical"]').map((link) => link.getAttribute('href')),
        // Each tag by its name or property, in order, so a tag written twice shows.
        meta: all('meta[name], meta[property]').map(
          (meta) =>
            [
              meta.getAttribute('name') ?? meta.getAttribute('property')!,
              meta.getAttribute('content') ?? ''
            ] as const
        ),
        data: all('script[type="application/ld+json"]').map((script) => script.textContent ?? '')
      };
    },
    await response.text()
  );
}

test('every page has its own title, description, address and preview tags', async ({ page }) => {
  expect(builtPages()).toEqual(Object.keys(PAGES).toSorted());
  for (const [path, { title, description }] of Object.entries(PAGES)) {
    const tags = await head(page, path);
    const address = new URL(path, SITE).href;
    expect(tags.title).toBe(title);
    expect(tags.canonical).toEqual([address]);
    const names = tags.meta.map(([name]) => name);
    expect(names, `${path}: each tag once`).toEqual([...new Set(names)]);
    expect(Object.fromEntries(tags.meta)).toMatchObject({
      description,
      'og:title': title,
      'og:description': description,
      'og:url': address,
      'og:type': 'website',
      'og:site_name': 'PadBench',
      'og:image': `${SITE}/link-preview.png`,
      'og:image:type': 'image/png',
      'og:image:width': '1200',
      'og:image:height': '630',
      'og:image:alt':
        'The PadBench logo and “A gamepad tester that measures, not just lights up buttons”,' +
        ' beside a drawing of a gamepad with a button, a trigger and a stick in use.',
      'twitter:card': 'summary_large_image'
    });
  }
});

test('the preview image is a 1200 by 630 PNG on the site itself', async ({ page }) => {
  const response = await page.request.get('/link-preview.png');
  expect(response.headers()['content-type']).toBe('image/png');
  const png = await response.body();
  // The PNG signature, then the first chunk, IHDR, which starts with the width and the height.
  expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  expect(png.subarray(12, 16).toString('ascii')).toBe('IHDR');
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
});

test('the home page says what padbench is as structured data, and no other does', async ({
  page
}) => {
  const [data, ...more] = (await head(page, '/')).data;
  expect(more).toEqual([]);
  expect(JSON.parse(data)).toEqual({
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', name: 'PadBench', url: `${SITE}/` },
      {
        '@type': 'WebApplication',
        name: 'PadBench',
        url: `${SITE}/`,
        description: PAGES['/'].description,
        applicationCategory: 'UtilitiesApplication',
        operatingSystem: 'Any',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }
      }
    ]
  });
  for (const path of Object.keys(PAGES).filter((path) => path !== '/')) {
    expect((await head(page, path)).data, path).toEqual([]);
  }
});

test('every script in a page head comes after its security policy', async ({ page }) => {
  for (const path of builtPages()) {
    const response = await page.request.get(path);
    expect(response.ok(), path).toBe(true);
    const head = await page.evaluate(
      (html) => {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        return [...doc.head.children].map((element) =>
          element.matches('meta[http-equiv="content-security-policy"]')
            ? 'policy'
            : element.localName
        );
      },
      await response.text()
    );
    const policy = head.indexOf('policy');
    expect(policy, path).toBeGreaterThan(-1);
    expect(head.slice(0, policy), path).not.toContain('script');
  }
});

test('the sitemap lists every page but those that say noindex, and robots.txt names it', async ({
  page
}) => {
  const indexed: string[] = [];
  for (const path of builtPages()) {
    const robots = Object.fromEntries((await head(page, path)).meta).robots ?? '';
    if (!robots.includes('noindex')) indexed.push(new URL(path, SITE).href);
  }
  const sitemap = await page.request.get('/sitemap.xml');
  expect(sitemap.headers()['content-type']).toContain('xml');
  const listed = [...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, loc]) => loc);
  expect(listed).toEqual(indexed);
  const robots = await (await page.request.get('/robots.txt')).text();
  expect(robots).toContain(`Sitemap: ${SITE}/sitemap.xml`);
});
