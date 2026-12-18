// For now, and on padbench.com alone (docs/plan.md, Privacy): tells padbench.com of each kind of
// controller the website sees, the source it reads it through, and how the page read it, so the
// developer learns whether anyone uses padbench, and which pads it could only number. What goes
// names the kind of pad as every pad of its model names itself, by its ids and its name, with the
// layout the browser gave it, how many controls its source lists, and what named them, and says
// nothing about the person, their browser or their device. With each goes the site whose link
// brought the visitor to padbench, by its host alone, so the developer learns what brings people.
// The app, `just dev`, a preview and the tests send nothing, since the root layout sends only from
// padbench.com.

import { deviceKey, type DeviceInfo } from './contract';
import { hasNumbered, type ControlMap } from './control-map';
import type { Numbering } from '$lib/model/models';

/** The only origin whose pages send it. */
export const SEEN_ORIGIN = 'https://padbench.com';

/** Where the tab keeps the referrer it arrived with, for as long as it stays open: padbench's own
 * pages send none to each other, so the page static/language.js goes to, and one the language
 * picker reloads, would not know it. language.js keeps it there too, by this name. */
export const REFERRER_KEY = 'padbench-referrer';

/** A host as the Worker takes one, or an Android app's package. */
const HOST = /^[a-z0-9._-]{1,253}$/;

/** The longest name, and the longest mapping, the Worker takes (worker/src/seen.ts). */
const NAME_LIMIT = 128;
const MAPPING_LIMIT = 16;

/** What named a pad's controls as it was sent (see `reporter`): its `source`, where it names them
 * itself, as a browser does a pad it gives the standard layout and a decoder does the pad it
 * reads; a map, as `DeviceInfo.named` says, its `record`, its `ids` or a `capture` kept here; or
 * `none`, where the page could only number them once all that could name them had loaded, which a
 * guess may still name later. `headset` marks what is no controller at all: a device the Gamepad API lists that the
 * source set aside, a headset, a microphone or their dongle, which a later part sends
 * (ui/others.svelte.ts). */
export type Named = NonNullable<DeviceInfo['named']> | 'source' | 'none' | 'headset';

/** What is sent of one kind of controller, as the Worker takes it. */
export interface Seen {
  source: 'gamepad' | 'webhid';
  /** Its vendor and product ids, as 054c:0ce6, where its source gives them. */
  ids: string | null;
  /** The name it reports, where it reports one. */
  name: string | null;
  /** Whether the browser read it as an XInput pad, which gives neither. */
  xinput: boolean;
  /** The Gamepad API's `mapping`, `standard` or empty, as the browser gives it; null through
   * WebHID, which has none. */
  mapping: string | null;
  /** How many buttons and axes its source lists: the browser's counts through the Gamepad API,
   * the decoder's through WebHID. */
  buttons: number;
  axes: number;
  /** What named its controls as it was sent (see `reporter`). */
  named: Named;
  /** The map a player's check of every control, or guided capture, made of it, where this says
   * one did, with `named` a capture: which numbered button or axis each control is, and which
   * numbered controls only repeat another, but no range, which neither makes. A player's map, which
   * nothing has checked: padbench.com keeps it as unverified. */
  map?: Pick<ControlMap, 'map' | 'repeats'>;
  /** Whose numbering the map is in: padbench's own for a HID pad, `hid`, which Chrome and Edge give
   * on Windows and macOS, Firefox's on the Mac, or null for the browser's own, which padbench does
   * not know. */
  numbering?: Numbering | null;
}

/** The map a player's check or capture made of a pad, as it is sent (see `reporter`). */
export type Made = Required<Pick<Seen, 'map' | 'numbering'>>;

/** What is posted: a kind of controller, and the site that led to padbench, by its host, as
 * cn.bing.com, or null where the browser named none. */
export type Report = Seen & { referrer: string | null };

/** The host of a referrer, as cn.bing.com for a search there, with nothing of the page it was or
 * what was searched for; null for none, for one that is not an address, and for `own`, the page's
 * own host. An Android app's, as android-app://com.google.android.gm, gives its package. */
export function hostOf(referrer: string, own: string): string | null {
  let host: string;
  try {
    host = new URL(referrer).hostname.toLowerCase();
  } catch {
    return null;
  }
  return host !== own && HOST.test(host) ? host : null;
}

/** The site whose link brought this tab to padbench, by its host: the page's own referrer, or the
 * one the tab arrived with, kept since, where this page came from another of padbench's. */
export function arrival(): string | null {
  const from = hostOf(document.referrer, location.hostname);
  try {
    if (from === null) return hostOf(sessionStorage.getItem(REFERRER_KEY) ?? '', location.hostname);
    sessionStorage.setItem(REFERRER_KEY, document.referrer);
  } catch {
    // Storage can be blocked; this page's own referrer is all there is.
  }
  return from;
}

/** What named a pad's controls, as `Named` says. */
export function namedOf(info: DeviceInfo): Named {
  if (info.named !== undefined) return info.named;
  return hasNumbered(info) ? 'none' : 'source';
}

/** A pad's buttons and axes as its source declared them, before any map named them. */
export type Declared = Pick<DeviceInfo, 'buttons' | 'axes'>;

/** What is sent of a reading, or undefined for one that is not sent: the keyboard's, a
 * recording's, played back rather than read now, or the engine's, in the app. Its counts are its
 * source's: the browser's through the Gamepad API, and through WebHID those of `declared`, the pad
 * as its decoder declared it, since a map that names its controls makes two trigger buttons axes
 * and leaves out a button that repeats another, so the reading itself lists other counts. */
export function seenOf(info: DeviceInfo, declared: Declared = info): Seen | undefined {
  const { source, vendor, product } = info;
  if (source !== 'gamepad' && source !== 'webhid') return undefined;
  if (info.keyboard || info.recording !== undefined) return undefined;
  const { reported } = info;
  return {
    source,
    ids: vendor !== undefined && product !== undefined ? deviceKey(vendor, product) : null,
    name: info.name?.slice(0, NAME_LIMIT) ?? null,
    xinput: reported?.xinput === true,
    mapping: reported?.mapping.slice(0, MAPPING_LIMIT) ?? null,
    buttons: reported?.buttons ?? declared.buttons.length,
    axes: reported?.axes ?? declared.axes.length,
    named: namedOf(info)
  };
}

/** What `reporter` gives: takes a reading, or what to send as it is, as a later part gives it of a
 * device set aside as no controller (ui/others.svelte.ts). `settled` says whether everything that
 * could name a pad's numbered controls has loaded, so one nothing names yet is not held back, and
 * `declared` is a reading's pad as its source declared it, where a map has named its controls
 * since (see `seenOf`). `made` is the map a player's check or capture made of the pad, which goes
 * as a capture named it, once for each different map of each kind in a page load, whatever was sent
 * of the pad before (input/seen-maps.ts). `flush` sends what is held back as it stands. */
export interface Reporter {
  (of: DeviceInfo | Seen, settled?: boolean, declared?: Declared, made?: Made): void;
  flush(): void;
}

/** How often a kind is posted in a page load, where its posts keep failing, and how long after a
 * failed one the next waits: a headset is seen again twice a second (ui/others.svelte.ts), and a
 * Worker that is failing is not to be asked that often. */
const ATTEMPTS = 3;
const RETRY_AFTER_MS = 30_000;

/** What posts a report: `false`, or a promise of it, says it did not arrive and may be tried
 * again; anything else, that it is done with. */
export type Post = (report: Report) => unknown;

/** What sends each kind of controller once a page load, by `post`, with `referrer`, the site that
 * led to padbench: a pad that comes back, or a second pad of the same kind, is not sent again, nor
 * one whose controls a map names after it was sent, but the same pad read through another source
 * is. A pad nothing names is held back until what could name it has all loaded, since the models
 * and the later parts, which bring SDL_GameControllerDB's mapping and the guess, come after the
 * page does and a pad may come before them: it goes as the map names it once one does, as numbered
 * once all has loaded and none did, and as it stands when `flush` is called, as the page is hidden
 * or left. A kind whose post did not arrive is sent again the next time it is seen, as when the pad
 * comes back, once RETRY_AFTER_MS has passed by `now`, and ATTEMPTS times at most. */
export function reporter(
  referrer: string | null,
  post: Post = send,
  now: () => number = Date.now
): Reporter {
  const sent = new Set<string>();
  const held = new Map<string, Seen>();
  /** The kinds whose posts failed: how many did, and when the next may go. */
  const failed = new Map<string, { count: number; next: number }>();
  const go = (kind: string, seen: Seen) => {
    held.delete(kind);
    sent.add(kind);
    void Promise.resolve(post({ ...seen, referrer })).then((arrived) => {
      if (arrived !== false) return;
      const count = (failed.get(kind)?.count ?? 0) + 1;
      failed.set(kind, { count, next: now() + RETRY_AFTER_MS });
      if (count < ATTEMPTS) sent.delete(kind);
    });
  };
  const report = (of: DeviceInfo | Seen, settled = true, declared?: Declared, made?: Made) => {
    const read = 'id' in of ? seenOf(of, declared) : of;
    if (!read) return;
    // A map a player's check or capture made goes as a capture named the pad, a kind of its own.
    const seen: Seen = made ? { ...read, named: 'capture', ...made } : read;
    const { source, ids, name, xinput, map, numbering } = seen;
    const kind = JSON.stringify({ source, ids, name, xinput, map, numbering });
    if (sent.has(kind) || (failed.get(kind)?.next ?? 0) > now()) return;
    if (seen.named === 'none' && !settled) held.set(kind, seen);
    else go(kind, seen);
  };
  return Object.assign(report, {
    flush: () => {
      for (const [kind, seen] of [...held]) go(kind, seen);
    }
  });
}

/** Posts it to padbench.com, the page's own origin, kept alive past the page, so one sent as the
 * page is left still goes, and says whether it arrived: not where the request failed, as offline,
 * or the Worker answered that it had (a status from 500). Any other answer is final: the Worker
 * turning it down, or having counted too many from this address in a minute (429), which sending
 * again would only add to. Nothing on the page waits for it. */
function send(report: Report): Promise<boolean> {
  return fetch('/api/seen', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(report),
    keepalive: true
  }).then(
    (response) => response.status < 500,
    () => false
  );
}
