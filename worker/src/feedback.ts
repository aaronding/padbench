// POST /api/feedback (docs/plan.md, Feedback): what someone wrote in the Feedback dialog, kept for
// the developer to read. Plain TypeScript on the standard Request and Response: what it needs from
// the platform comes in as `Services`, which src/index.ts makes from Cloudflare's bindings.

/** What the dialog can say a message is about: the keys its checkboxes send. */
export const ABOUT = ['bug', 'controller', 'idea', 'translation'] as const;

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
  about: string[];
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
type Sent = { about: string[]; message: string; details: string | null; website: string };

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
      about: sent.about,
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

function answer(status: number, headers: Record<string, string> = {}): Response {
  return new Response(null, { status, headers });
}

function isJson(type: string | null): boolean {
  return type?.split(';')[0].trim().toLowerCase() === 'application/json';
}

/** The body as text, or undefined once it is longer than `limit` bytes, read no further. */
async function readUpTo(request: Request, limit: number): Promise<string | undefined> {
  if (Number(request.headers.get('content-length')) > limit) return undefined;
  if (!request.body) return '';
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return undefined;
    }
    text += decoder.decode(value, { stream: true });
  }
}

function parse(text: string): Sent | undefined {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const { about = [], message, details = null, website = '' } = value as Record<string, unknown>;
  const known: readonly unknown[] = ABOUT;
  if (
    !Array.isArray(about) ||
    !about.every((key) => known.includes(key)) ||
    new Set(about).size !== about.length
  ) {
    return undefined;
  }
  if (typeof message !== 'string' || message.trim() === '' || message.length > LIMITS.message) {
    return undefined;
  }
  if (details !== null && (typeof details !== 'string' || details.length > LIMITS.details)) {
    return undefined;
  }
  if (typeof website !== 'string') return undefined;
  return { about, message, details, website };
}
