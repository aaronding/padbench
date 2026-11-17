// POST /api/seen (docs/plan.md, Privacy): for now, the website tells padbench.com of each kind of
// controller it sees, and the source it reads it through, so the developer learns whether anyone
// uses padbench. What is kept names the kind of pad and nothing else: no address, no browser, and
// nothing that tells one visit from another. Plain TypeScript on the standard Request and
// Response, as feedback.ts is: what it needs from the platform comes in as `Services`.

import { answer, isJson, objectOf, readUpTo } from './http.ts';

/** The most each part may hold: far more than one pad's body, and a name as long as a USB product
 * string can be. The page cuts a name to `name` before it sends it. */
export const LIMITS = { body: 1024, name: 128 };

/** How long a row is kept before the daily purge deletes it. */
export const KEPT_DAYS = 90;

/** The sources the website reads pads through. */
const SOURCES = ['gamepad', 'webhid'] as const;

/** A vendor and a product id, as 054c:0ce6. */
const IDS = /^[0-9a-f]{4}:[0-9a-f]{4}$/;

/** Characters that would act on a terminal printing the name, or hide what it says. */
const UNPRINTABLE = /[\p{Cc}\p{Cf}]/gu;

/** One kind of controller seen, as it is kept. */
export type Seen = {
  /** When it arrived, in UTC, as 2026-11-16T12:34:56.789Z. */
  received: string;
  source: (typeof SOURCES)[number];
  /** Its vendor and product ids, as 054c:0ce6, where its source gave them. */
  ids: string | null;
  /** The name it reports, where it reports one. */
  name: string | null;
  /** Whether the browser read it as an XInput pad, which gives neither. */
  xinput: boolean;
};

export type Services = {
  /** Whether this address may send again now: false once it has sent too many in a minute. */
  allow(address: string): Promise<boolean>;
  keep(seen: Seen): Promise<void>;
  now(): Date;
};

export async function handleSeen(request: Request, services: Services): Promise<Response> {
  // Only padbench.com's own pages send it: the app never does, and no other site's page may.
  const origin = request.headers.get('origin');
  if (origin !== null && origin !== new URL(request.url).origin) return answer(403);
  if (request.method !== 'POST') return answer(405, { allow: 'POST' });
  if (!isJson(request.headers.get('content-type'))) return answer(415);

  // Before anything is read or written, so a flood costs as little as it can.
  if (!(await services.allow(request.headers.get('cf-connecting-ip') ?? ''))) return answer(429);
  const text = await readUpTo(request, LIMITS.body);
  if (text === undefined) return answer(413);
  const sent = parse(text);
  if (!sent) return answer(400);

  try {
    await services.keep({ received: services.now().toISOString(), ...sent });
  } catch (error) {
    console.error(
      'A controller seen could not be kept:',
      error instanceof Error ? error.message : error
    );
    return answer(500);
  }
  return answer(204);
}

/** The time before which kept rows are deleted, from the moment the purge runs. */
export function purgeBefore(now: Date): string {
  return new Date(now.getTime() - KEPT_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

function parse(text: string): Omit<Seen, 'received'> | undefined {
  const value = objectOf(text);
  if (!value) return undefined;
  const { source, ids, name, xinput } = value;
  const known = SOURCES.find((kind) => kind === source);
  if (known === undefined) return undefined;
  if (ids !== null && (typeof ids !== 'string' || !IDS.test(ids))) return undefined;
  if (name !== null && (typeof name !== 'string' || name.length > LIMITS.name)) return undefined;
  if (typeof xinput !== 'boolean') return undefined;
  const printable = name?.replace(UNPRINTABLE, '').trim();
  return { source: known, ids, name: printable ? printable : null, xinput };
}
