// POST /api/feedback (docs/plan.md, Feedback): what someone wrote in the Feedback dialog, kept for
// the developer to read. Plain TypeScript on the standard Request and Response: what it needs from
// the platform comes in as `Services`, which src/index.ts makes from Cloudflare's bindings.

import { answer, isJson, objectOf, readUpTo } from './http.ts';

/** The most each part may hold. The dialog's text box stops at `message`. */
export const LIMITS = { body: 128 * 1024, message: 10_000, details: 30_000 };

/** How long a message is kept before the daily purge deletes it. The privacy page says so. */
export const KEPT_DAYS = 365;

/** The origins besides padbench.com's own that may post: the Windows app's pages. */
export const APP_ORIGINS = ['http://tauri.localhost'];

/** One message, as it is kept. */
export type Message = {
  /** When it arrived, in UTC, as 2026-10-08T12:34:56.789Z. */
  received: string;
  message: string;
  /** The test details, when the sender included them. */
  details: string | null;
};

export type Services = {
  /** Whether this address may send again now: false once it has sent too many in a minute. */
  allow(address: string): Promise<boolean>;
  keep(message: Message): Promise<void>;
  now(): Date;
};

/** What the dialog posts. `website` is the honeypot, hidden from people, so only a bot fills it. */
type Sent = { message: string; details: string | null; website: string };

export async function handleFeedback(request: Request, services: Services): Promise<Response> {
  const origin = request.headers.get('origin');
  // The app's pages are another origin, so the browser asks before it posts, and reads the answer
  // only when the Worker allows it. Any other origin is refused, so no other site's page can post.
  const cors: Record<string, string> =
    origin !== null && APP_ORIGINS.includes(origin)
      ? { 'access-control-allow-origin': origin, vary: 'origin' }
      : {};
  if (origin !== null && origin !== new URL(request.url).origin && !APP_ORIGINS.includes(origin)) {
    return answer(403);
  }
  if (request.method === 'OPTIONS') {
    return answer(204, {
      ...cors,
      'access-control-allow-methods': 'POST',
      'access-control-allow-headers': 'content-type',
      'access-control-max-age': '86400'
    });
  }
  if (request.method !== 'POST') return answer(405, { ...cors, allow: 'POST, OPTIONS' });
  if (!isJson(request.headers.get('content-type'))) return answer(415, cors);

  // Before anything is read or written, so a flood costs as little as it can.
  if (!(await services.allow(request.headers.get('cf-connecting-ip') ?? ''))) {
    return answer(429, cors);
  }
  const text = await readUpTo(request, LIMITS.body);
  if (text === undefined) return answer(413, cors);
  const sent = parse(text);
  if (!sent) return answer(400, cors);
  // A bot is told it worked, so it learns nothing, and nothing is kept.
  if (sent.website !== '') return answer(204, cors);

  try {
    await services.keep({
      received: services.now().toISOString(),
      message: sent.message,
      details: sent.details
    });
  } catch (error) {
    // Only the error: never what was sent.
    console.error('Feedback could not be kept:', error instanceof Error ? error.message : error);
    return answer(500, cors);
  }
  return answer(204, cors);
}

/** The time before which kept messages are deleted, from the moment the purge runs. */
export function purgeBefore(now: Date): string {
  return new Date(now.getTime() - KEPT_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

function parse(text: string): Sent | undefined {
  const value = objectOf(text);
  if (!value) return undefined;
  const { message, details = null, website = '' } = value;
  if (typeof message !== 'string' || message.trim() === '' || message.length > LIMITS.message) {
    return undefined;
  }
  if (details !== null && (typeof details !== 'string' || details.length > LIMITS.details)) {
    return undefined;
  }
  if (typeof website !== 'string') return undefined;
  return { message, details, website };
}
