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
import { hasNumbered } from './control-map';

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

/** What named a pad's controls when the page first saw it: its `source`, where it names them
 * itself, as a browser does a pad it gives the standard layout and a decoder does the pad it
 * reads; a map, as `DeviceInfo.named` says, its `record`, its `ids` or a `capture` kept here; or
 * `none`, where the page could only number them, which SDL_GameControllerDB or a guess may name
 * later. `headset` marks what is no controller at all: a device the Gamepad API lists that the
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
  /** What named its controls when the page first saw it. */
  named: Named;
}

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

/** What is sent of a reading, or undefined for one that is not sent: the keyboard's, a
 * recording's, played back rather than read now, or the engine's, in the app. */
export function seenOf(info: DeviceInfo): Seen | undefined {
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
    buttons: reported?.buttons ?? info.buttons.length,
    axes: reported?.axes ?? info.axes.length,
    named: namedOf(info)
  };
}

/** What sends each kind of controller once a page load, by `post`, with `referrer`, the site that
 * led to padbench: a pad that comes back, or a second pad of the same kind, is not sent again, nor
 * one whose controls a map names later, but the same pad read through another source is. It takes
 * a reading, or what to send as it is, as a later part gives it of a device set aside as no
 * controller (ui/others.svelte.ts). */
export function reporter(
  referrer: string | null,
  post: (report: Report) => void = send
): (of: DeviceInfo | Seen) => void {
  const sent = new Set<string>();
  return (of) => {
    const seen = 'id' in of ? seenOf(of) : of;
    if (!seen) return;
    const { source, ids, name, xinput } = seen;
    const kind = JSON.stringify({ source, ids, name, xinput });
    if (sent.has(kind)) return;
    sent.add(kind);
    post({ ...seen, referrer });
  };
}

/** Posts it to padbench.com, the page's own origin. Nothing on the page waits for it, or changes
 * whether it went. */
function send(report: Report): void {
  fetch('/api/seen', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(report)
  }).catch(() => {});
}
