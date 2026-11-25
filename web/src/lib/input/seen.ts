// For now, and on padbench.com alone (docs/plan.md, Privacy): tells padbench.com of each kind of
// controller the website sees, the source it reads it through, and how the page read it, so the
// developer learns whether anyone uses padbench, and which pads it could only number. What goes
// names the kind of pad as every pad of its model names itself, by its ids and its name, with the
// layout the browser gave it, how many controls its source lists, and what named them, and says
// nothing about the person, their browser or their device. The app, `just dev`, a preview and the
// tests send nothing, since the root layout sends only from padbench.com.

import { deviceKey, type DeviceInfo } from './contract';
import { hasNumbered } from './control-map';

/** The only origin whose pages send it. */
export const SEEN_ORIGIN = 'https://padbench.com';

/** The longest name, and the longest mapping, the Worker takes (worker/src/seen.ts). */
const NAME_LIMIT = 128;
const MAPPING_LIMIT = 16;

/** What named a pad's controls when the page first saw it: its `source`, where it names them
 * itself, as a browser does a pad it gives the standard layout and a decoder does the pad it
 * reads; a map, as `DeviceInfo.named` says, its `record`, its `ids` or a `capture` kept here; or
 * `none`, where the page could only number them, which SDL_GameControllerDB or a guess may name
 * later. */
export type Named = NonNullable<DeviceInfo['named']> | 'source' | 'none';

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

/** What sends each kind of controller once a page load, by `post`: a pad that comes back, or a
 * second pad of the same kind, is not sent again, nor one whose controls a map names later, but
 * the same pad read through another source is. */
export function reporter(post: (seen: Seen) => void = send): (info: DeviceInfo) => void {
  const sent = new Set<string>();
  return (info) => {
    const seen = seenOf(info);
    if (!seen) return;
    const { source, ids, name, xinput } = seen;
    const kind = JSON.stringify({ source, ids, name, xinput });
    if (sent.has(kind)) return;
    sent.add(kind);
    post(seen);
  };
}

/** Posts it to padbench.com, the page's own origin. Nothing on the page waits for it, or changes
 * whether it went. */
function send(seen: Seen): void {
  fetch('/api/seen', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(seen)
  }).catch(() => {});
}
