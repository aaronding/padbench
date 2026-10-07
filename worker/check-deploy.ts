// Run after every deploy: fetches the live pages and fails if Cloudflare injected anything into
// them (see docs/plan.md, Privacy). The zone's settings keep these off; this catches one that
// comes back on by default. It also fails if www.padbench.com stops redirecting to padbench.com,
// which is the zone's redirect rule and not the Worker's (see docs/plan.md, Hosting).

const origin = 'https://padbench.com';

// The home page, and one non-English page once the site has other languages.
const pages = ['/'];

// The addresses of the www host, in both schemes, one with a path and a query to see both kept.
const wwwAddresses = ['http://www.padbench.com/', 'https://www.padbench.com/about?ref=www'];

// What Cloudflare's script-injecting features leave in a page: Web Analytics, Email Address
// Obfuscation, Rocket Loader, and bot JavaScript detections.
const injected = [
  'cloudflareinsights',
  'beacon.min.js',
  'email-decode',
  'rocket-loader',
  'challenge-platform'
];

const problems: string[] = [];

for (const page of pages) {
  const url = new URL(page, origin);
  const response = await fetch(url, { headers: { 'cache-control': 'no-cache' } });
  const html = await response.text();

  if (!response.ok) problems.push(`${url}: status ${response.status}`);
  if (response.headers.has('set-cookie')) problems.push(`${url}: sets a cookie`);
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

if (problems.length > 0) {
  console.error(`The deployed site is not clean:\n${problems.map((p) => `  ${p}`).join('\n')}`);
  process.exit(1);
}
console.log(
  `Checked ${pages.length} page(s) on ${origin}: nothing injected. ` +
    `${wwwAddresses.length} www address(es) redirect to it.`
);
