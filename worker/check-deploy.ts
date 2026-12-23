// Run after every deploy: fetches the live pages and fails if Cloudflare injected anything into
// them (see docs/plan.md, Privacy). The zone's settings keep these off; this catches one that
// comes back on by default. It also fails if www.padbench.com stops redirecting to padbench.com,
// which is the zone's redirect rule and not the Worker's (see docs/plan.md, Hosting).

import { INDEXNOW_KEY } from './indexnow.ts';

const origin = 'https://padbench.com';

// The home page; About, the one of them with an email address, the contact address, which is
// what Email Address Obfuscation rewrites; and one non-English page once the site has other
// languages.
const pages = ['/', '/about'];

// The addresses of the www host, in both schemes, one with a path and a query to see both kept.
const wwwAddresses = ['http://www.padbench.com/', 'https://www.padbench.com/about?ref=www'];

// Each page is asked for as Chrome asks for a page, so it comes as a visitor's browser gets it:
// Cloudflare may inject only into a page it takes a browser to be reading.
const headers = {
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'accept-language': 'en-US,en;q=0.9',
  'cache-control': 'no-cache',
  'user-agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) ' +
    'Chrome/141.0.0.0 Safari/537.36'
};

// What Cloudflare's script-injecting features leave in a page: Web Analytics, from a host of its
// own, and everything else under /cdn-cgi/, which none of padbench's pages refer to: Email Address
// Obfuscation, Rocket Loader, bot JavaScript detections and Zaraz.
const injected = [
  'cloudflareinsights',
  'beacon.min.js',
  'email-decode',
  'rocket-loader',
  'challenge-platform',
  'zaraz',
  '/cdn-cgi/'
];

const problems: string[] = [];

for (const page of pages) {
  const url = new URL(page, origin);
  const response = await fetch(url, { headers });
  const html = await response.text();

  if (!response.ok) problems.push(`${url}: status ${response.status}`);
  if (response.headers.has('set-cookie')) problems.push(`${url}: sets a cookie`);
  // Speed Brain adds no script, but a header that has the browser fetch pages ahead of time.
  if (response.headers.has('speculation-rules')) {
    problems.push(`${url}: has a Speculation-Rules header`);
  }
  for (const marker of injected) {
    if (html.includes(marker)) problems.push(`${url}: contains ${marker}`);
  }
  for (const [, src] of html.matchAll(/<script\b[^>]*\bsrc=["']?([^"'\s>]+)/gi)) {
    if (new URL(src, url).origin !== origin) problems.push(`${url}: loads a script from ${src}`);
  }
}

for (const address of wwwAddresses) {
  const url = new URL(address);
  const expected = `${origin}${url.pathname}${url.search}`;
  try {
    const response = await fetch(url, { redirect: 'manual' });
    const location = response.headers.get('location');
    if (response.status !== 301 || location !== expected) {
      problems.push(
        `${url}: status ${response.status} to ${location ?? 'nowhere'}, not 301 to ${expected}`
      );
    }
  } catch (error) {
    problems.push(`${url}: ${error instanceof Error ? error.message : error}`);
  }
}

const keyUrl = new URL(`/${INDEXNOW_KEY}.txt`, origin);
const keyResponse = await fetch(keyUrl, { headers: { 'cache-control': 'no-cache' } });
const keyBody = (await keyResponse.text()).trim();
if (!keyResponse.ok || keyBody !== INDEXNOW_KEY) {
  problems.push(`${keyUrl}: status ${keyResponse.status}, body ${JSON.stringify(keyBody)}`);
}

if (problems.length > 0) {
  console.error(`The deployed site is not clean:\n${problems.map((p) => `  ${p}`).join('\n')}`);
  process.exit(1);
}
console.log(
  `Checked ${pages.length} page(s) on ${origin}: nothing injected. ` +
    `${wwwAddresses.length} www address(es) redirect to it.`
);
