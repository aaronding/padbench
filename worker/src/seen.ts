// POST /api/seen (docs/plan.md, Privacy): for now, for testing, the website tells padbench.com of
// each kind of controller it sees, and the source it reads it through, so the developer learns
// whether anyone uses padbench. Each is kept with the sender's IP address, the browser and the
// system its user agent names, which come with the request as they do with any, and the country
// and the city Cloudflare places the address in: the page sends nothing more for them. Plain
// TypeScript on the standard Request and Response, as feedback.ts is: what it needs from the
// platform comes in as `Services`.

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

/** An IPv4 or IPv6 address, as Cloudflare writes it. */
const ADDRESS = /^[0-9a-f.:]{2,45}$/i;

/** A country, as Cloudflare names it: ISO 3166's two letters, or its own XX for none and T1 for
 * Tor. */
const COUNTRY = /^[A-Z][A-Z0-9]$/;

/** The longest city name kept. */
const CITY_LIMIT = 100;

/** Characters that would act on a terminal printing the name, or hide what it says. */
const UNPRINTABLE = /[\p{Cc}\p{Cf}]/gu;

/** The browsers a user agent can name, in the order they are tried: Edge, Opera and Samsung
 * Internet say they are Chrome too, and Chrome and Firefox on an iPhone say they are Safari. */
const BROWSERS: [string, RegExp][] = [
  ['Edge', /Edg(?:e|A|iOS)?\//],
  ['Opera', /OPR\/|OPT\/|Opera/],
  ['Samsung Internet', /SamsungBrowser\//],
  ['Firefox', /Firefox\/|FxiOS\//],
  ['Chrome', /Chrome\/|CriOS\/|Chromium\//],
  ['Safari', /Version\/[\d.]+.*Safari\//]
];

/** The systems, in the order they are tried: an iPhone and an iPad say "like Mac OS X", and Android
 * and ChromeOS say Linux. An iPad asking for a computer's pages says it is a Mac. */
const SYSTEMS: [string, RegExp][] = [
  ['iPhone', /iPhone|iPod/],
  ['iPad', /iPad/],
  ['Android', /Android/],
  ['ChromeOS', /CrOS/],
  ['Windows', /Windows/],
  ['macOS', /Macintosh|Mac OS X/],
  ['Linux', /Linux|X11/]
];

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
  /** The sender's IP address, where Cloudflare gives one. */
  ip: string | null;
  /** The browser and the system the sender's user agent names, as Chrome and Windows, each where
   * it names one of those known. */
  browser: string | null;
  system: string | null;
  /** Where Cloudflare places the sender's address: its country, as CA, and its city, as Toronto,
   * each where it places it. */
  country: string | null;
  city: string | null;
};

/** What Cloudflare tells of where a request came from, its `cf`, by the little of it used here. */
export type Place = { country?: unknown; city?: unknown };

export type Services = {
  /** Whether this address may send again now: false once it has sent too many in a minute. */
  allow(address: string): Promise<boolean>;
  keep(seen: Seen): Promise<void>;
  now(): Date;
  /** Where Cloudflare places the request's sender, where it does. */
  place(): Place | undefined;
};

export async function handleSeen(request: Request, services: Services): Promise<Response> {
  // Only padbench.com's own pages send it: the app never does, and no other site's page may.
  const origin = request.headers.get('origin');
  if (origin !== null && origin !== new URL(request.url).origin) return answer(403);
  if (request.method !== 'POST') return answer(405, { allow: 'POST' });
  if (!isJson(request.headers.get('content-type'))) return answer(415);

  // Before anything is read or written, so a flood costs as little as it can.
  const address = request.headers.get('cf-connecting-ip');
  if (!(await services.allow(address ?? ''))) return answer(429);
  const text = await readUpTo(request, LIMITS.body);
  if (text === undefined) return answer(413);
  const sent = parse(text);
  if (!sent) return answer(400);

  try {
    await services.keep({
      received: services.now().toISOString(),
      ...sent,
      ip: address !== null && ADDRESS.test(address) ? address : null,
      ...whereFrom(request.headers.get('user-agent') ?? ''),
      ...placeOf(services.place())
    });
  } catch (error) {
    console.error(
      'A controller seen could not be kept:',
      error instanceof Error ? error.message : error
    );
    return answer(500);
  }
  return answer(204);
}

/** The browser and the system a user agent names, each null where it names none of those known. */
export function whereFrom(agent: string): { browser: string | null; system: string | null } {
  const named = (list: [string, RegExp][]) =>
    list.find(([, pattern]) => pattern.test(agent))?.[0] ?? null;
  return { browser: named(BROWSERS), system: named(SYSTEMS) };
}

/** The country and the city Cloudflare places a sender in, each null where it gives none, or one
 * that is not what it gives. */
export function placeOf(place: Place | undefined): { country: string | null; city: string | null } {
  const { country, city } = place ?? {};
  const printable = typeof city === 'string' ? city.replace(UNPRINTABLE, '').trim() : '';
  return {
    country: typeof country === 'string' && COUNTRY.test(country) ? country : null,
    city: printable !== '' && printable.length <= CITY_LIMIT ? printable : null
  };
}

/** The time before which kept rows are deleted, from the moment the purge runs. */
export function purgeBefore(now: Date): string {
  return new Date(now.getTime() - KEPT_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

function parse(text: string): Pick<Seen, 'source' | 'ids' | 'name' | 'xinput'> | undefined {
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
