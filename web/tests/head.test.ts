import { expect, test, type Page } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { helpPages } from './help-words';

// Each prerendered page's head as search engines and link previews read it, before any script
// runs (docs/plan.md, Search engines and link previews): its title and description, its address
// on padbench.com, the preview tags and the image they name; the structured data on the home
// page; and the sitemap, which robots.txt names, listing every page to index. That the structured
// data breaks no security policy, the privacy test checks with every other part of the page. And
// that the head's scripts come after the security policy (docs/plan.md, Mode and skins), so the
// browser fetches the page's stylesheets and scripts beside them rather than after them. Each page
// is built in each language, the Chinese at /zh-Hans, and names the others it is in (docs/plan.md,
// Translations from day one).

const SITE = 'https://padbench.com';

/** Every page's title and description. A new page joins here. */
const PAGES: Record<string, { title: string; description: string }> = {
  '/': {
    title: 'Gamepad Tester – Controller, Drift & Polling Rate · PadBench',
    description:
      'Test your controller for stick drift, button chatter and polling rate, in your browser. Xbox, PlayStation and Switch pads, arcade sticks and leverless boards.'
  },
  '/polling-rate-test': {
    title: 'Controller Polling Rate Test – WebHID Hz & Jitter · PadBench',
    description:
      "Measure your controller's true polling rate (125–1000 Hz), report interval median, jitter, and dropped packet gaps over USB or Bluetooth using WebHID in Chrome or Edge."
  },
  '/stick-drift-test': {
    title: 'Stick Drift & Circularity Test – Dead Zone Checker · PadBench',
    description:
      'Test your controller for stick drift, resting offset, recommended game dead zone, and 32-sector circularity in your browser. Works with PS5, Xbox, and Switch controllers.'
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

/** The languages beside English, each at its own address. */
const TRANSLATED = ['zh-Hans', 'zh-Hant', 'ja'] as const;
type Translated = (typeof TRANSLATED)[number];

/** The languages Help is in, and what Help shows in another: Traditional Chinese's falls back to
 * Simplified (src/lib/fallbacks.ts). */
const HELP_IN: readonly string[] = ['en', 'zh-Hans'];
const HELP_FALLBACK: Record<Translated, string> = {
  'zh-Hans': 'zh-Hans',
  'zh-Hant': 'zh-Hans',
  ja: 'en'
};

/** A language's messages, for its pages' heads. */
const WORDS: Record<Translated, Record<string, string>> = Object.fromEntries(
  TRANSLATED.map((language) => [
    language,
    JSON.parse(readFileSync(new URL(`../messages/${language}.json`, import.meta.url), 'utf8'))
  ])
) as Record<Translated, Record<string, string>>;

/** Each language's Open Graph locale tag. */
const OG_LOCALE: Record<string, string> = {
  en: 'en_US',
  'zh-Hans': 'zh_CN',
  'zh-Hant': 'zh_TW',
  ja: 'ja_JP'
};

/** A page's address in a language: /zh-Hans for the home page, /zh-Hans/about for /about. */
const at = (language: string, path: string) =>
  language === 'en' ? path : `/${language}${path === '/' ? '' : path}`;

/** Whether a page is Help's. */
const isHelp = (path: string) => /^\/help(\/|$)/.test(path);

/** Every page in a language, with its title and description: the tester's in its words, and
 * Help's in the language Help shows in there. */
function pagesIn(language: Translated): Record<string, { title: string; description: string }> {
  const words = WORDS[language];
  return {
    ...Object.fromEntries(
      (
        [
          ['home', '/'],
          ['polling', '/polling-rate-test'],
          ['drift', '/stick-drift-test'],
          ['about', '/about'],
          ['privacy', '/privacy']
        ] as const
      ).map(([name, path]) => [
        at(language, path),
        { title: words[`${name}_page_title`], description: words[`${name}_page_description`] }
      ])
    ),
    ...Object.fromEntries(
      Object.entries(helpPages(HELP_FALLBACK[language])).map(([path, help]) => [
        at(language, path),
        help
      ])
    )
  };
}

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
  expect(builtPages()).toEqual(
    [
      ...Object.keys(PAGES),
      ...TRANSLATED.flatMap((language) => Object.keys(pagesIn(language)))
    ].toSorted()
  );
  for (const [path, { title, description }] of Object.entries(PAGES)) {
    const tags = await head(page, path);
    const address = new URL(path, SITE).href;
    expect(tags.title).toBe(title);
    expect(tags.canonical).toEqual([address]);
    const names = tags.meta.map(([name]) => name).filter((name) => name !== 'og:locale:alternate');
    expect(names, `${path}: each tag once`).toEqual([...new Set(names)]);
    expect(Object.fromEntries(tags.meta)).toMatchObject({
      description,
      'og:title': title,
      'og:description': description,
      'og:url': address,
      'og:type': 'website',
      'og:site_name': 'PadBench',
      'og:locale': OG_LOCALE.en,
      'og:image': `${SITE}/link-preview.png`,
      'og:image:type': 'image/png',
      'og:image:width': '1200',
      'og:image:height': '630',
      'og:image:alt':
        'The PadBench logo and “Test everything in your browser”,' +
        ' beside a drawing of a gamepad with a button, a trigger and a stick in use.',
      'twitter:card': 'summary_large_image'
    });
  }
  // In each other language, with its home page's own image, which shows its headline.
  for (const language of TRANSLATED) {
    const words = WORDS[language];
    for (const [path, { title, description }] of Object.entries(pagesIn(language))) {
      const tags = await head(page, path);
      const address = new URL(path, SITE).href;
      expect(tags.title, path).toBe(title);
      expect(tags.canonical).toEqual([address]);
      expect(Object.fromEntries(tags.meta)).toMatchObject({
        description,
        'og:title': title,
        'og:description': description,
        'og:url': address,
        'og:locale': OG_LOCALE[language],
        'og:image': `${SITE}/link-preview-${language}.png`,
        'og:image:alt': words.link_preview_alt.replace('{headline}', words.landing_title)
      });
    }
  }
});

test("each page names itself in every language it is in, and Help where it isn't says noindex", async ({
  page
}) => {
  for (const path of Object.keys(PAGES)) {
    // Help is in some languages alone; the tester's pages are in every one.
    const languages = ['en', ...TRANSLATED].filter(
      (language) => !isHelp(path) || HELP_IN.includes(language)
    );
    for (const language of ['en', ...TRANSLATED]) {
      const served = at(language, path);
      const response = await page.request.get(served);
      const found = await page.evaluate(
        (html) => {
          const doc = new DOMParser().parseFromString(html, 'text/html');
          return {
            lang: doc.documentElement.lang,
            alternates: [...doc.head.querySelectorAll('link[rel="alternate"][hreflang]')].map(
              (link) => [link.getAttribute('hreflang'), link.getAttribute('href')]
            ),
            robots: doc.head.querySelector('meta[name="robots"]')?.getAttribute('content') ?? ''
          };
        },
        await response.text()
      );
      expect(found.lang, served).toBe(language);
      if (languages.includes(language)) {
        expect(found.alternates, served).toEqual([
          ...languages.map((other) => [other, new URL(at(other, path), SITE).href]),
          ['x-default', new URL(path, SITE).href]
        ]);
        expect(found.robots, served).toBe('');
      } else {
        expect(found.alternates, served).toEqual([]);
        expect(found.robots, served).toBe('noindex');
      }
    }
  }
});

test("each language's preview image is a 1200 by 630 PNG on the site itself", async ({ page }) => {
  for (const image of ['/link-preview.png', ...TRANSLATED.map((l) => `/link-preview-${l}.png`)]) {
    const response = await page.request.get(image);
    expect(response.headers()['content-type'], image).toBe('image/png');
    const png = await response.body();
    // The PNG signature, then the first chunk, IHDR, which starts with the width and the height.
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(png.subarray(12, 16).toString('ascii')).toBe('IHDR');
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
  }
});

test('the home page and Help pages carry structured data, and About and Privacy carry none', async ({
  page
}) => {
  const [data, ...more] = (await head(page, '/')).data;
  expect(more).toEqual([]);
  const parsed = JSON.parse(data);
  expect(parsed['@context']).toBe('https://schema.org');
  expect(parsed['@graph'].map((item: { '@type': string }) => item['@type'])).toEqual([
    'WebSite',
    'WebApplication',
    'FAQPage'
  ]);
  expect(parsed['@graph'][0]).toEqual({ '@type': 'WebSite', name: 'PadBench', url: `${SITE}/` });
  expect(parsed['@graph'][1]).toMatchObject({
    '@type': 'WebApplication',
    name: 'PadBench',
    url: `${SITE}/`,
    description: PAGES['/'].description,
    inLanguage: 'en',
    image: `${SITE}/link-preview.png`,
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Any',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }
  });
  expect(parsed['@graph'][2].mainEntity.length).toBeGreaterThanOrEqual(6);
  // Dedicated tool pages carry BreadcrumbList, WebApplication and FAQPage.
  for (const path of ['/polling-rate-test', '/stick-drift-test']) {
    const [toolData] = (await head(page, path)).data;
    const graph = JSON.parse(toolData)['@graph'];
    expect(
      graph.map((item: { '@type': string }) => item['@type']),
      path
    ).toEqual(['BreadcrumbList', 'WebApplication', 'FAQPage']);
    expect(graph[1], path).toMatchObject({
      url: `${SITE}${path}`,
      description: PAGES[path].description,
      inLanguage: 'en'
    });
  }
  // In each other language, the tester at its own address, in its words.
  for (const language of TRANSLATED) {
    const [translated] = (await head(page, `/${language}`)).data;
    expect(JSON.parse(translated)['@graph'][1]).toMatchObject({
      url: `${SITE}/${language}`,
      description: WORDS[language].home_page_description,
      inLanguage: language,
      image: `${SITE}/link-preview-${language}.png`
    });
  }
  // Help's home has breadcrumbs; FAQ has breadcrumbs and FAQPage; articles have breadcrumbs and
  // TechArticle.
  const [helpData] = (await head(page, '/help')).data;
  expect(JSON.parse(helpData)).toMatchObject({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList'
  });
  const [faqData] = (await head(page, '/help/faq')).data;
  expect(JSON.parse(faqData)['@graph'].map((item: { '@type': string }) => item['@type'])).toEqual([
    'BreadcrumbList',
    'FAQPage'
  ]);
  const [articleData] = (await head(page, '/help/sticks')).data;
  expect(
    JSON.parse(articleData)['@graph'].map((item: { '@type': string }) => item['@type'])
  ).toEqual(['BreadcrumbList', 'TechArticle']);
  expect(JSON.parse(articleData)['@graph'][1]).toMatchObject({
    url: `${SITE}/help/sticks`,
    inLanguage: 'en'
  });
  for (const path of [
    '/about',
    '/privacy',
    ...TRANSLATED.flatMap((l) => [`/${l}/about`, `/${l}/privacy`])
  ]) {
    expect((await head(page, path)).data, path).toEqual([]);
  }
});

test('the browser-too-old notice keeps its HTML text and carries data-nosnippet', async ({
  page
}) => {
  for (const path of ['/', '/about', '/help', '/help/sticks', '/zh-Hans']) {
    const html = await (await page.request.get(path)).text();
    const notice = await page.evaluate((raw) => {
      const doc = new DOMParser().parseFromString(raw, 'text/html');
      const element = doc.body.querySelector('.too-old');
      if (!element) return null;
      const wrapped = element.querySelector('span[data-nosnippet], div[data-nosnippet]');
      return {
        tag: element.localName,
        nosnippet: wrapped !== null && wrapped.textContent === element.textContent,
        text: element.textContent?.trim() ?? ''
      };
    }, html);
    expect(notice, path).not.toBeNull();
    expect(notice!.tag, path).toBe('p');
    expect(notice!.nosnippet, path).toBe(true);
    expect(notice!.text.length, path).toBeGreaterThan(0);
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
  const indexNowKey = 'c670b7677e564f999b716b11bff78aa5';
  const keyFile = await page.request.get(`/${indexNowKey}.txt`);
  expect(keyFile.status()).toBe(200);
  expect((await keyFile.text()).trim()).toBe(indexNowKey);
});
