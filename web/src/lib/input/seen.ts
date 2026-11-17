// For now, and on padbench.com alone (docs/plan.md, Privacy): tells padbench.com of each kind of
// controller the website sees, and the source it reads it through, so the developer learns whether
// anyone uses padbench. What goes names the kind of pad as every pad of its model names itself, by
// its ids and its name, and says nothing about the person, their browser or their device. The
// app, `just dev`, a preview and the tests send nothing, since the root layout sends only from
// padbench.com.

import { deviceKey, type DeviceInfo } from './contract';

/** The only origin whose pages send it. */
export const SEEN_ORIGIN = 'https://padbench.com';

/** The longest name the Worker takes (worker/src/seen.ts). */
const NAME_LIMIT = 128;

/** What is sent of one kind of controller, as the Worker takes it. */
export interface Seen {
  source: 'gamepad' | 'webhid';
  /** Its vendor and product ids, as 054c:0ce6, where its source gives them. */
  ids: string | null;
  /** The name it reports, where it reports one. */
  name: string | null;
  /** Whether the browser read it as an XInput pad, which gives neither. */
  xinput: boolean;
}

/** What is sent of a reading, or undefined for one that is not sent: the keyboard's, a
 * recording's, played back rather than read now, or the engine's, in the app. */
export function seenOf(info: DeviceInfo): Seen | undefined {
  const { source, vendor, product } = info;
  if (source !== 'gamepad' && source !== 'webhid') return undefined;
  if (info.keyboard || info.recording !== undefined) return undefined;
  return {
    source,
    ids: vendor !== undefined && product !== undefined ? deviceKey(vendor, product) : null,
    name: info.name?.slice(0, NAME_LIMIT) ?? null,
    xinput: info.reported?.xinput === true
  };
}

/** What sends each kind of controller once a page load, by `post`: a pad that comes back, or a
 * second pad of the same kind, is not sent again, but the same pad read through another source
 * is. */
export function reporter(post: (seen: Seen) => void = send): (info: DeviceInfo) => void {
  const sent = new Set<string>();
  return (info) => {
    const seen = seenOf(info);
    if (!seen) return;
    const kind = JSON.stringify(seen);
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
