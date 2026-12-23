import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  INDEXNOW_ENDPOINT,
  INDEXNOW_KEY,
  ORIGIN,
  sitemapUrls,
  submitIndexNow
} from './indexnow.ts';

describe('IndexNow', () => {
  it('keeps the static key file equal to the key', () => {
    assert.match(INDEXNOW_KEY, /^[0-9a-f]{32}$/);
    const text = readFileSync(
      new URL(`../web/static/${INDEXNOW_KEY}.txt`, import.meta.url),
      'utf8'
    );
    assert.equal(text, INDEXNOW_KEY);
  });

  it('reads canonical URLs from sitemap.xml and rejects empty or foreign ones', () => {
    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      '  <url><loc>https://padbench.com/</loc></url>',
      '  <url><loc>https://padbench.com/polling-rate-test</loc></url>',
      '</urlset>'
    ].join('\n');
    assert.deepEqual(sitemapUrls(xml), [
      'https://padbench.com/',
      'https://padbench.com/polling-rate-test'
    ]);
    assert.throws(() => sitemapUrls('<urlset></urlset>'), /lists no pages/);
    assert.throws(
      () => sitemapUrls('<urlset><url><loc>https://example.com/</loc></url></urlset>'),
      /not on https:\/\/padbench\.com/
    );
    assert.throws(
      () => sitemapUrls('<urlset><url><loc>http://padbench.com/</loc></url></urlset>'),
      /not on https:\/\/padbench\.com/
    );
  });

  it('verifies the live key file and posts the sitemap URLs to IndexNow', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const fakeFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      calls.push({ url, init });
      if (url === `${ORIGIN}/${INDEXNOW_KEY}.txt`) return new Response(INDEXNOW_KEY);
      if (url === `${ORIGIN}/sitemap.xml`) {
        return new Response(
          '<urlset><url><loc>https://padbench.com/</loc></url>' +
            '<url><loc>https://padbench.com/about</loc></url></urlset>'
        );
      }
      if (url === INDEXNOW_ENDPOINT) return new Response(null, { status: 202 });
      return new Response('not found', { status: 404 });
    };

    const result = await submitIndexNow(fakeFetch);
    assert.deepEqual(result, { status: 202, count: 2 });
    assert.equal(calls.length, 3);
    assert.equal(calls[2].init?.method, 'POST');
    assert.deepEqual(JSON.parse(String(calls[2].init?.body)), {
      host: 'padbench.com',
      key: INDEXNOW_KEY,
      keyLocation: `${ORIGIN}/${INDEXNOW_KEY}.txt`,
      urlList: ['https://padbench.com/', 'https://padbench.com/about']
    });
  });

  it('stops before calling IndexNow when the key file is not yet deployed', async () => {
    let posted = false;
    const fakeFetch: typeof fetch = async (input) => {
      if (String(input) === INDEXNOW_ENDPOINT) posted = true;
      return new Response('not found', { status: 404 });
    };

    await assert.rejects(() => submitIndexNow(fakeFetch), /returned 404; deploy the site first/);
    assert.equal(posted, false);
  });

  it('fails when IndexNow rejects the submission', async () => {
    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url === `${ORIGIN}/${INDEXNOW_KEY}.txt`) return new Response(INDEXNOW_KEY);
      if (url === `${ORIGIN}/sitemap.xml`) {
        return new Response('<urlset><url><loc>https://padbench.com/</loc></url></urlset>');
      }
      return new Response('Invalid key', { status: 403 });
    };

    await assert.rejects(() => submitIndexNow(fakeFetch), /IndexNow returned 403: Invalid key/);
  });
});
