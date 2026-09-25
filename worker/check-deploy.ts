// Run after every deploy: fetches the live pages and fails if Cloudflare injected anything into
// them (see docs/plan.md, Privacy). The zone's settings keep these off; this catches one that
// comes back on by default.

const origin = 'https://padbench.com';

// The home page, and one non-English page once the site has other languages.
const pages = ['/'];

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

if (problems.length > 0) {
  console.error(`The deployed site is not clean:\n${problems.map((p) => `  ${p}`).join('\n')}`);
  process.exit(1);
}
console.log(`Checked ${pages.length} page(s) on ${origin}: nothing injected.`);
