// The Worker behind padbench.com (docs/plan.md, Hosting). Only /api/* reaches it, by
// run_worker_first in wrangler.jsonc; every other address is the website's build, served without
// running any code. This file is the thin adapter between Cloudflare and the endpoints' plain
// TypeScript: it turns the bindings wrangler.jsonc declares into what each endpoint needs, and
// runs the daily purge.

import * as checks from './checks.ts';
import * as feedback from './feedback.ts';
import * as seen from './seen.ts';

/**
 * The bindings wrangler.jsonc declares, each typed by the little of it that is used here rather
 * than by Cloudflare's own types, so that the code stays plain TypeScript on standard Request and
 * Response, and moving it means only a new adapter (docs/plan.md, Hosting).
 */
type Env = {
  /** The D1 database, padbench. Its tables are in migrations/. */
  DB: {
    prepare(query: string): { bind(...values: unknown[]): { run(): Promise<unknown> } };
  };
  /** How often one address may send feedback. */
  FEEDBACK_LIMIT: RateLimit;
  /** How often one address may tell of a controller seen. */
  SEEN_LIMIT: RateLimit;
  /** How often one address may send a check result. */
  CHECKS_LIMIT: RateLimit;
};

type RateLimit = { limit(options: { key: string }): Promise<{ success: boolean }> };

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/feedback') {
      return feedback.handleFeedback(request, {
        allow: async (address) => (await env.FEEDBACK_LIMIT.limit({ key: address })).success,
        keep: (message) => keepFeedback(env, message),
        now: () => new Date()
      });
    }
    if (pathname === '/api/seen') {
      return seen.handleSeen(request, {
        allow: async (address) => (await env.SEEN_LIMIT.limit({ key: address })).success,
        keep: (pad) => keepSeen(env, pad),
        now: () => new Date(),
        // Cloudflare's own properties of the request: where it places the sender, among others.
        cf: () => (request as Request & { cf?: seen.Cf }).cf
      });
    }
    if (pathname === '/api/checks') {
      return checks.handleCheck(request, {
        allow: async (address) => (await env.CHECKS_LIMIT.limit({ key: address })).success,
        keep: (check) => keepCheck(env, check),
        now: () => new Date(),
        cf: () => (request as Request & { cf?: seen.Cf }).cf
      });
    }
    return new Response(null, { status: 404 });
  },

  /** Daily, by the Cron Trigger in wrangler.jsonc: purges what has been kept long enough. */
  async scheduled(_controller: unknown, env: Env): Promise<void> {
    const now = new Date();
    await env.DB.prepare('DELETE FROM feedback WHERE received < ?')
      .bind(feedback.purgeBefore(now))
      .run();
    // The controllers seen, but those the page could only number, kept without their senders.
    for (const statement of seen.PURGE)
      await env.DB.prepare(statement).bind(seen.purgeBefore(now)).run();
    // Check results older than 90 days without a map go; those with a map stay without sender info.
    for (const statement of checks.PURGE)
      await env.DB.prepare(statement).bind(checks.purgeBefore(now)).run();
  }
};

async function keepFeedback(
  env: Env,
  { received, message, details }: feedback.Message
): Promise<void> {
  await env.DB.prepare('INSERT INTO feedback (received, message, details) VALUES (?, ?, ?)')
    .bind(received, message, details)
    .run();
}

async function keepSeen(env: Env, kept: seen.Seen): Promise<void> {
  const { received, source, ids, name, xinput, mapping, buttons, axes, named } = kept;
  const { referrer, ip, browser, system, country, city, network } = kept;
  await env.DB.prepare(
    'INSERT INTO seen' +
      ' (received, source, ids, name, xinput, mapping, buttons, axes, named,' +
      ' referrer, ip, browser, system, country, city, network)' +
      ' VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  )
    .bind(
      received,
      source,
      ids,
      name,
      xinput ? 1 : 0,
      mapping,
      buttons,
      axes,
      named,
      referrer,
      ip,
      browser,
      system,
      country,
      city,
      network
    )
    .run();
}

async function keepCheck(env: Env, kept: checks.Check): Promise<void> {
  const { received, source, ids, name, xinput, mapping, buttons, axes, named } = kept;
  const { kind, done, total, skipped, absent, map, numbering, details } = kept;
  const { ip, browser, system, country, city, network } = kept;
  await env.DB.prepare(
    'INSERT INTO checks' +
      ' (received, source, ids, name, xinput, mapping, buttons, axes, named,' +
      ' kind, done, total, skipped, absent, map, numbering, details,' +
      ' ip, browser, system, country, city, network)' +
      ' VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  )
    .bind(
      received,
      source,
      ids,
      name,
      xinput ? 1 : 0,
      mapping,
      buttons,
      axes,
      named,
      kind,
      done,
      total,
      skipped,
      absent,
      map,
      numbering,
      details,
      ip,
      browser,
      system,
      country,
      city,
      network
    )
    .run();
}
