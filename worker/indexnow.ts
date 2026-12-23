// `just indexnow`: tells IndexNow (Bing and the other search engines sharing it) of every page in
// padbench.com/sitemap.xml (docs/plan.md, Search engines and link previews, Releases). Checks first
// that the key file in web/static/ is live on padbench.com, so a submission never runs ahead of
// its deploy.

import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const ORIGIN = 'https://padbench.com';
export const INDEXNOW_KEY = 'c670b7677e564f999b716b11bff78aa5';
export const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';

export interface IndexNowPayload {
  host: string;
  key: string;
  keyLocation: string;
  urlList: string[];
}

/** Reads every <loc> address from sitemap.xml, refusing an empty list or another host's address. */
export function sitemapUrls(xml: string, origin = ORIGIN): string[] {
  const expectedHost = new URL(origin).hostname;
  const urls = Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g), ([, loc]) => loc.trim());
  if (urls.length === 0) throw new Error('sitemap.xml lists no pages.');
  for (const raw of urls) {
    let parsed: URL;
    try {
      parsed = new URL(raw);
    } catch {
      throw new Error(`sitemap.xml contains an invalid URL: ${raw}`);
    }
    if (parsed.protocol !== 'https:' || parsed.hostname !== expectedHost) {
      throw new Error(`sitemap.xml URL ${raw} is not on https://${expectedHost}`);
    }
  }
  return urls;
}

export function indexNowPayload(
  urlList: string[],
  key = INDEXNOW_KEY,
  origin = ORIGIN
): IndexNowPayload {
  return {
    host: new URL(origin).hostname,
    key,
    keyLocation: new URL(`/${key}.txt`, origin).href,
    urlList
  };
}

export async function submitIndexNow(
  fetchFn: typeof fetch = fetch,
  origin = ORIGIN,
  key = INDEXNOW_KEY,
  endpoint = INDEXNOW_ENDPOINT
): Promise<{ status: number; count: number }> {
  const keyUrl = new URL(`/${key}.txt`, origin);
  const keyResponse = await fetchFn(keyUrl, { headers: { 'cache-control': 'no-cache' } });
  if (!keyResponse.ok) {
    throw new Error(
      `${keyUrl} returned ${keyResponse.status}; deploy the site first with just deploy-web.`
    );
  }
  const liveKey = (await keyResponse.text()).trim();
  if (liveKey !== key) {
    throw new Error(`${keyUrl} returned ${JSON.stringify(liveKey)}, expected ${key}.`);
  }

  const sitemapUrl = new URL('/sitemap.xml', origin);
  const sitemapResponse = await fetchFn(sitemapUrl, { headers: { 'cache-control': 'no-cache' } });
  if (!sitemapResponse.ok) {
    throw new Error(`${sitemapUrl} returned ${sitemapResponse.status}.`);
  }
  const urls = sitemapUrls(await sitemapResponse.text(), origin);
  const payload = indexNowPayload(urls, key, origin);

  const response = await fetchFn(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify(payload)
  });
  if (response.status !== 200 && response.status !== 202) {
    const body = (await response.text()).trim();
    throw new Error(`IndexNow returned ${response.status}${body ? `: ${body}` : ''}.`);
  }
  return { status: response.status, count: urls.length };
}

async function main(): Promise<void> {
  const diskKey = readFileSync(
    new URL(`../web/static/${INDEXNOW_KEY}.txt`, import.meta.url),
    'utf8'
  ).trim();
  if (diskKey !== INDEXNOW_KEY) {
    throw new Error(`web/static/${INDEXNOW_KEY}.txt does not hold ${INDEXNOW_KEY}.`);
  }
  const { status, count } = await submitIndexNow();
  console.log(`Submitted ${count} URL(s) from ${ORIGIN}/sitemap.xml to IndexNow (HTTP ${status}).`);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
