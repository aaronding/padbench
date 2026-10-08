// The Worker behind padbench.com (docs/plan.md, Hosting). Only /api/* reaches it, by
// run_worker_first in wrangler.jsonc; every other address is the website's build, served without
// running any code. This file is the thin adapter between Cloudflare and the endpoints' plain
// TypeScript: it turns the bindings wrangler.jsonc declares into what each endpoint needs, and
// runs the daily purge.

import { handleFeedback, purgeBefore, type Message } from './feedback.ts';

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
  FEEDBACK_LIMIT: { limit(options: { key: string }): Promise<{ success: boolean }> };
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/feedback') {
      return handleFeedback(request, {
        allow: async (address) => (await env.FEEDBACK_LIMIT.limit({ key: address })).success,
        keep: (message) => keep(env, message),
        now: () => new Date()
      });
    }
    return new Response(null, { status: 404 });
  },

  /** Daily, by the Cron Trigger in wrangler.jsonc: deletes what has been kept long enough. */
  async scheduled(_controller: unknown, env: Env): Promise<void> {
    await env.DB.prepare('DELETE FROM feedback WHERE received < ?')
      .bind(purgeBefore(new Date()))
      .run();
  }
};

async function keep(env: Env, { received, about, message, details }: Message): Promise<void> {
  await env.DB.prepare(
    'INSERT INTO feedback (received, about, message, details) VALUES (?, ?, ?, ?)'
  )
    .bind(received, about.join(','), message, details)
    .run();
}
