// POST /api/seen (docs/plan.md, Privacy): for now, for testing, the website tells padbench.com of
// each kind of controller it sees, the source it reads it through, and how the page read it, so the
// developer learns whether anyone uses padbench, and which pads it could only number. Each is kept
// with the sender's IP address, the browser and the
// system its user agent names, which come with the request as they do with any, the country and
// the city Cloudflare places the address in, and the network it says the address belongs to: the
// page sends nothing more for them. With each the page also sends the site whose link brought the
// visitor to padbench, by its host alone, so the developer learns where they come from. Once a
// player's check of every control maps a pad padbench could only number, the page sends the map it
// made too, unasked, so the developer learns which numbered control is which without waiting for
// the player to send it: a player's map, unverified, which a record takes only marked so. Plain
// TypeScript on the standard Request and Response, as feedback.ts is: what it needs from the
// platform comes in as `Services`.

import { answer, isJson, objectOf, readUpTo } from './http.ts';

/** The most each part may hold: far more than one pad's body, a map of every control included, a
 * name as long as a USB product string can be, a mapping as long as the Gamepad API's longest,
 * `xr-standard`, more buttons or axes than a HID report could carry, and more entries in a map, and
 * in the numbered controls it leaves out as repeats, than a pad has controls. The page cuts a name
 * and a mapping to these before it sends them. */
export const LIMITS = { body: 2048, name: 128, mapping: 16, controls: 1000, entries: 64 };

/** How long a row is kept before the daily purge deletes it, or strips it of its sender. */
export const KEPT_DAYS = 90;

/** The sources the website reads pads through. */
const SOURCES = ['gamepad', 'webhid'] as const;

/** What the page says named a pad's controls when it first saw it (web/src/lib/input/seen.ts),
 * or `headset`, its mark for a device the Gamepad API lists that it set aside as no controller, a
 * headset, a microphone or their dongle, and shows no tab for. */
const NAMED = [
  'source',
  'record',
  'ids',
  'capture',
  'sdl',
  'recording',
  'guess',
  'none',
  'headset'
] as const;

/** A vendor and a product id, as 054c:0ce6. */
const IDS = /^[0-9a-f]{4}:[0-9a-f]{4}$/;

/** A control a map names, as web/src/lib/input/contract.ts writes its ids, as `right_shoulder`. */
const CONTROL = /^[a-z][a-z0-9_]{0,31}$/;

/** What a map names a control from: a numbered button, or a numbered axis, with `~` for one that
 * runs the other way, or `+` or `-` for its upper or lower half (web/src/lib/input/control-map.ts). */
const NUMBERED = /^(?:button(?:0|[1-9][0-9]{0,2})|axis(?:0|[1-9][0-9]{0,2})[~+-]?)$/;

/** A numbered control a map leaves out as a repeat of a named one. */
const REPEAT = /^(?:button|axis)(?:0|[1-9][0-9]{0,2})$/;

/** Whose numbering a map is in: `hid`, padbench's own for a HID pad, which Chrome and Edge give on
 * Windows and macOS, and `firefox-mac`, Firefox's on the Mac; null for the browser's own, which
 * padbench does not know. */
const NUMBERINGS = ['hid', 'firefox-mac'] as const;

/** The host of the site a link to padbench was followed from, as bing.com, or the package of the
 * Android app it was followed in. */
const REFERRER = /^[a-z0-9._-]{1,253}$/;

/** An IPv4 or IPv6 address, as Cloudflare writes it. */
const ADDRESS = /^[0-9a-f.:]{2,45}$/i;

/** A country, as Cloudflare names it: ISO 3166's two letters, or its own XX for none and T1 for
 * Tor. */
const COUNTRY = /^[A-Z][A-Z0-9]$/;

/** The longest city or network name kept. */
const CF_NAME_LIMIT = 100;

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
  /** The Gamepad API's `mapping`, `standard` or empty, as the browser gives it; null through
   * WebHID, which has none, and from a page from before it was sent. */
  mapping: string | null;
  /** How many buttons and axes its source lists; null from a page from before they were sent. */
  buttons: number | null;
  axes: number | null;
  /** What the page says named its controls when it first saw it: `source`, where the source
   * named them itself, `none`, where the page could only number them, or the map that named them;
   * `headset` for a device it set aside as no controller; null from a page from before it was
   * sent. */
  named: (typeof NAMED)[number] | null;
  /** The map a player's check of every control made, where this row sends one: as JSON, its
   * entries in order, as `{"map":{"east":"button2","south":"button1"},"repeats":["button7"]}`, and
   * only where a capture named the pad's controls. A player's map is unverified. */
  map: string | null;
  /** Whose numbering the map is in, `hid` or `firefox-mac`, or null for the browser's own, and for
   * a row with no map. */
  numbering: (typeof NUMBERINGS)[number] | null;
  /** The host of the site whose link brought the visitor to padbench, as bing.com; empty where the
   * page says the browser named none, as for an address typed or a link whose site withholds it;
   * null from a page from before it was sent. */
  referrer: string | null;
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
  /** The network the sender's address belongs to, by its owner's name as Cloudflare gives it, as
   * Mozilla Corporation, where it gives one: a relay's or a VPN's says whose it is, and that the
   * place is the relay's. */
  network: string | null;
};

/** What Cloudflare tells of a request, its `cf`, by the little of it used here: where it places
 * the sender, and who owns the network the address belongs to. */
export type Cf = { country?: unknown; city?: unknown; asOrganization?: unknown };

export type Services = {
  /** Whether this address may send again now: false once it has sent too many in a minute. */
  allow(address: string): Promise<boolean>;
  keep(seen: Seen): Promise<void>;
  now(): Date;
  /** What Cloudflare tells of the request, where it tells anything. */
  cf(): Cf | undefined;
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
      ...senderOf(services.cf())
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

/** The country and the city Cloudflare places a sender in, and the network it says the address
 * belongs to, each null where it gives none, or one that is not what it gives. */
export function senderOf(cf: Cf | undefined): Pick<Seen, 'country' | 'city' | 'network'> {
  const { country, city, asOrganization } = cf ?? {};
  const named = (text: unknown) => {
    const printable = typeof text === 'string' ? text.replace(UNPRINTABLE, '').trim() : '';
    return printable !== '' && printable.length <= CF_NAME_LIMIT ? printable : null;
  };
  return {
    country: typeof country === 'string' && COUNTRY.test(country) ? country : null,
    city: named(city),
    network: named(asOrganization)
  };
}

/** What the daily purge does, each with the time `purgeBefore` gives: it deletes the rows that
 * arrived before then, but those of a pad the page could only number, which padbench has yet to
 * learn to name, and those with the map a player's check made of one, which says how. Those it
 * keeps for good, as the kind of pad alone, with its source, how the page read it, the map, and
 * the browser and system that read it so, which the same pad's layout differs by; it strips them of
 * what says anything of the sender, the address, where Cloudflare placed it, its network and the
 * site that led there. A headset goes with the rest, whether the page marked it one, as it does now
 * for a device it sets aside (`isController` in web/src/lib/input/gamepad.ts), or the page of the
 * time took it for a pad it could only number, no standard layout, no axes and seven buttons. */
export const PURGE: readonly string[] = [
  'DELETE FROM seen WHERE received < ? AND map IS NULL' +
    " AND (named IS NOT 'none' OR (axes = 0 AND buttons = 7 AND mapping IS NOT 'standard'))",
  'UPDATE seen SET referrer = NULL, ip = NULL, country = NULL, city = NULL, network = NULL' +
    " WHERE received < ? AND (named = 'none' OR map IS NOT NULL)" +
    ' AND COALESCE(referrer, ip, country, city, network) IS NOT NULL'
];

/** The time before which kept rows are purged, from the moment the purge runs. */
export function purgeBefore(now: Date): string {
  return new Date(now.getTime() - KEPT_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

type Sent = Pick<
  Seen,
  | 'source'
  | 'ids'
  | 'name'
  | 'xinput'
  | 'mapping'
  | 'buttons'
  | 'axes'
  | 'named'
  | 'map'
  | 'numbering'
  | 'referrer'
>;

/** What the page sent, or undefined for what it never sends. How the page read the pad may be
 * missing as a whole, from a page loaded before it was sent, and is then null, but not in part;
 * the site that led to padbench may be missing too, and is then null, and where the page says there
 * was none it is kept empty. A map comes only with what a capture named, with its numbering. */
function parse(text: string): Sent | undefined {
  const value = objectOf(text);
  if (!value) return undefined;
  const { source, ids, name, xinput, mapping, buttons, axes, named, referrer } = value;
  const { map, numbering } = value;
  const known = SOURCES.find((kind) => kind === source);
  if (known === undefined) return undefined;
  if (ids !== null && (typeof ids !== 'string' || !IDS.test(ids))) return undefined;
  if (name !== null && (typeof name !== 'string' || name.length > LIMITS.name)) return undefined;
  if (typeof xinput !== 'boolean') return undefined;
  if (referrer != null && (typeof referrer !== 'string' || !REFERRER.test(referrer)))
    return undefined;
  const printable = name?.replace(UNPRINTABLE, '').trim();
  const sent: Sent = {
    source: known,
    ids,
    name: printable ? printable : null,
    xinput,
    mapping: null,
    buttons: null,
    axes: null,
    named: null,
    map: null,
    numbering: null,
    referrer: referrer === undefined ? null : (referrer ?? '')
  };
  if ([mapping, buttons, axes, named].every((part) => part === undefined)) {
    return map === undefined && numbering === undefined ? sent : undefined;
  }
  if (mapping !== null && (typeof mapping !== 'string' || mapping.length > LIMITS.mapping))
    return undefined;
  const count = (n: unknown): n is number =>
    typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= LIMITS.controls;
  if (!count(buttons) || !count(axes)) return undefined;
  const how = NAMED.find((kind) => kind === named);
  if (how === undefined) return undefined;
  const plain = mapping?.replace(UNPRINTABLE, '');
  const read = { ...sent, mapping: plain ?? null, buttons, axes, named: how };
  if (map === undefined && numbering === undefined) return read;
  const whose = numbering === null ? null : NUMBERINGS.find((kind) => kind === numbering);
  const kept = mapOf(map);
  if (how !== 'capture' || whose === undefined || kept === undefined) return undefined;
  return { ...read, map: kept, numbering: whose };
}

/** A map as the page sends one, `{ map, repeats }`, as JSON with its entries in order, so two that
 * say the same read the same; or undefined for anything else: a control or a numbered control not
 * written as the page writes them, a map naming none, or more entries than a pad has. */
function mapOf(value: unknown): string | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const { map, repeats, ...rest } = value as Record<string, unknown>;
  if (Object.keys(rest).length > 0) return undefined;
  if (typeof map !== 'object' || map === null || Array.isArray(map)) return undefined;
  const entries = Object.entries(map);
  if (entries.length === 0 || entries.length > LIMITS.entries) return undefined;
  if (!entries.every(([control, from]) => CONTROL.test(control) && typeof from === 'string'))
    return undefined;
  if (!entries.every(([, from]) => NUMBERED.test(from as string))) return undefined;
  const sorted = Object.fromEntries(entries.sort(([a], [b]) => (a < b ? -1 : 1)));
  if (repeats === undefined) return JSON.stringify({ map: sorted });
  if (!Array.isArray(repeats) || repeats.length > LIMITS.entries) return undefined;
  if (!repeats.every((id) => typeof id === 'string' && REPEAT.test(id))) return undefined;
  return JSON.stringify({ map: sorted, repeats: [...new Set(repeats as string[])].sort() });
}
