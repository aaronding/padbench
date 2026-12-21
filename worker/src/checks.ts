// POST /api/checks (docs/plan.md, Sending a pad's details and Privacy): on padbench.com alone,
// when a player finishes or stops Check every control (on any controller, mapped or unmapped), or
// finishes a guided capture that maps an unnamed pad, the page sends the check summary, controller
// details text, and any control map it made. Plain TypeScript on the standard Request and Response:
// what it needs from the platform comes in as `Services`.

import { answer, isJson, objectOf, readUpTo } from './http.ts';
import { purgeBefore, senderOf, whereFrom, type Cf } from './seen.ts';

/** Limits for a check report: generous enough for full HID collections JSON in `details` and every
 * control in a map, while capping abuse. */
export const LIMITS = {
  body: 64 * 1024,
  name: 128,
  mapping: 16,
  controls: 1000,
  steps: 128,
  entries: 64,
  details: 30_000
};

/** The sources a check or capture can come from on the website. */
const SOURCES = ['gamepad', 'webhid', 'keyboard'] as const;

/** What named the pad's controls. */
const NAMED = ['source', 'record', 'ids', 'capture', 'sdl', 'recording', 'guess', 'none'] as const;

/** What produced the report: a regular check, a mapping check, or a guided capture. */
const KINDS = ['check', 'map', 'capture'] as const;

/** Whose numbering a map is in: `hid`, `firefox-mac`, or null for the browser's own. */
const NUMBERINGS = ['hid', 'firefox-mac'] as const;

/** A vendor and a product id, as 054c:0ce6. */
const IDS = /^[0-9a-f]{4}:[0-9a-f]{4}$/;

/** A step or control key, as `south`, `roll_left`, `push_left_down`, or `right_shoulder`. */
const KEY = /^[a-z][a-z0-9_]{0,31}$/;

/** What a map names a control from: a numbered button or axis, with optional `~`, `+` or `-`. */
const NUMBERED = /^(?:button(?:0|[1-9][0-9]{0,2})|axis(?:0|[1-9][0-9]{0,2})[~+-]?)$/;

/** A numbered control a map leaves out as a repeat of a named one. */
const REPEAT = /^(?:button|axis)(?:0|[1-9][0-9]{0,2})$/;

/** An IPv4 or IPv6 address, as Cloudflare writes it. */
const ADDRESS = /^[0-9a-f.:]{2,45}$/i;

/** Characters that would act on a terminal printing a single-line name. */
const UNPRINTABLE = /[\p{Cc}\p{Cf}]/gu;

/** Characters stripped from multi-line `details` text (keeps newlines and tabs). */
// eslint-disable-next-line no-control-regex
const UNSAFE_DETAILS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\p{Cf}]/gu;

/** One check result, as it is kept in D1. */
export type Check = {
  received: string;
  source: (typeof SOURCES)[number];
  ids: string | null;
  name: string | null;
  xinput: boolean;
  mapping: string | null;
  buttons: number;
  axes: number;
  named: (typeof NAMED)[number];
  kind: (typeof KINDS)[number];
  done: number;
  total: number;
  /** JSON array of skipped step keys. */
  skipped: string;
  /** JSON array of absent step keys. */
  absent: string;
  /** Canonical JSON of `{ map, repeats }`, or null when no map was made. */
  map: string | null;
  /** Whose numbering `map` is in, or null. */
  numbering: (typeof NUMBERINGS)[number] | null;
  /** Plain-text details (same as Copy details), or null. */
  details: string | null;
  ip: string | null;
  browser: string | null;
  system: string | null;
  country: string | null;
  city: string | null;
  network: string | null;
};

export type Services = {
  allow(address: string): Promise<boolean>;
  keep(check: Check): Promise<void>;
  now(): Date;
  cf(): Cf | undefined;
};

export async function handleCheck(request: Request, services: Services): Promise<Response> {
  // Only padbench.com's own pages send it: the app never does, and no other site's page may.
  const origin = request.headers.get('origin');
  if (origin !== null && origin !== new URL(request.url).origin) return answer(403);
  if (request.method !== 'POST') return answer(405, { allow: 'POST' });
  if (!isJson(request.headers.get('content-type'))) return answer(415);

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
      'A check result could not be kept:',
      error instanceof Error ? error.message : error
    );
    return answer(500);
  }
  return answer(204);
}

/** Daily purge: deletes check rows older than 90 days that carry no map, and strips sender info
 * from rows that carry a map so the unverified player maps remain available without sender data. */
export const PURGE: readonly string[] = [
  'DELETE FROM checks WHERE received < ? AND map IS NULL',
  'UPDATE checks SET ip = NULL, country = NULL, city = NULL, network = NULL' +
    ' WHERE received < ? AND map IS NOT NULL' +
    ' AND COALESCE(ip, country, city, network) IS NOT NULL'
];

export { purgeBefore };

type Sent = Pick<
  Check,
  | 'source'
  | 'ids'
  | 'name'
  | 'xinput'
  | 'mapping'
  | 'buttons'
  | 'axes'
  | 'named'
  | 'kind'
  | 'done'
  | 'total'
  | 'skipped'
  | 'absent'
  | 'map'
  | 'numbering'
  | 'details'
>;

function parse(text: string): Sent | undefined {
  const value = objectOf(text);
  if (!value) return undefined;
  const {
    source,
    ids,
    name,
    xinput,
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
    details = null
  } = value;
  const knownSource = SOURCES.find((s) => s === source);
  if (knownSource === undefined) return undefined;
  if (ids !== null && (typeof ids !== 'string' || !IDS.test(ids))) return undefined;
  if (name !== null && (typeof name !== 'string' || name.length > LIMITS.name)) return undefined;
  if (typeof xinput !== 'boolean') return undefined;
  if (mapping !== null && (typeof mapping !== 'string' || mapping.length > LIMITS.mapping))
    return undefined;
  const intIn = (n: unknown, max: number): n is number =>
    typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= max;
  if (!intIn(buttons, LIMITS.controls) || !intIn(axes, LIMITS.controls)) return undefined;
  const how = NAMED.find((n) => n === named);
  if (how === undefined) return undefined;
  const knownKind = KINDS.find((k) => k === kind);
  if (knownKind === undefined) return undefined;
  if (!intIn(total, LIMITS.steps) || !intIn(done, total)) return undefined;
  const skippedList = keysOf(skipped);
  const absentList = keysOf(absent);
  if (skippedList === undefined || absentList === undefined) return undefined;
  if (details !== null && (typeof details !== 'string' || details.length > LIMITS.details))
    return undefined;

  let keptMap: string | null = null;
  let whoseNumbering: (typeof NUMBERINGS)[number] | null = null;
  if (map !== undefined || numbering !== undefined) {
    if (knownKind === 'check') return undefined;
    const whose = numbering === null ? null : NUMBERINGS.find((n) => n === numbering);
    const kept = mapOf(map);
    if (whose === undefined || kept === undefined) return undefined;
    keptMap = kept;
    whoseNumbering = whose;
  } else if (knownKind === 'capture') {
    return undefined;
  }

  const printableName = name?.replace(UNPRINTABLE, '').trim();
  const plainMapping = mapping?.replace(UNPRINTABLE, '');
  const cleanDetails = details === null ? null : details.replace(UNSAFE_DETAILS, '');
  return {
    source: knownSource,
    ids,
    name: printableName ? printableName : null,
    xinput,
    mapping: plainMapping ?? null,
    buttons,
    axes,
    named: how,
    kind: knownKind,
    done,
    total,
    skipped: JSON.stringify(skippedList),
    absent: JSON.stringify(absentList),
    map: keptMap,
    numbering: whoseNumbering,
    details: cleanDetails
  };
}

function keysOf(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || value.length > LIMITS.steps) return undefined;
  if (!value.every((item): item is string => typeof item === 'string' && KEY.test(item)))
    return undefined;
  return value;
}

/** A map as the page sends one, `{ map, repeats }`, canonicalized as JSON with keys in order, or
 * undefined for anything invalid. */
function mapOf(value: unknown): string | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const { map, repeats, ...rest } = value as Record<string, unknown>;
  if (Object.keys(rest).length > 0) return undefined;
  if (typeof map !== 'object' || map === null || Array.isArray(map)) return undefined;
  const entries = Object.entries(map);
  if (entries.length === 0 || entries.length > LIMITS.entries) return undefined;
  if (!entries.every(([control, from]) => KEY.test(control) && typeof from === 'string'))
    return undefined;
  if (!entries.every(([, from]) => NUMBERED.test(from as string))) return undefined;
  const sorted = Object.fromEntries(entries.sort(([a], [b]) => (a < b ? -1 : 1)));
  if (repeats === undefined) return JSON.stringify({ map: sorted });
  if (!Array.isArray(repeats) || repeats.length > LIMITS.entries) return undefined;
  if (!repeats.every((id): id is string => typeof id === 'string' && REPEAT.test(id)))
    return undefined;
  return JSON.stringify({ map: sorted, repeats: [...new Set(repeats)].sort() });
}
