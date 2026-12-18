// For now, and on padbench.com alone (docs/plan.md, Privacy): once a player's check of every
// control, or a guided capture, maps a pad whose controls its source only numbers, the page tells
// padbench.com of the map it keeps, beside the kind of pad seen.ts sends, so the developer learns
// which numbered control is which without waiting for the player to send it. A player's map is
// unverified: one wrong press makes a wrong map, so padbench.com keeps it as one, and a record
// takes it only marked so. Only the check and the capture, which come with the tester's later
// parts, use this, and it goes through the page's own reporter, which the root layout gives the
// controllers on padbench.com alone, so the page's first paint carries none of it.

import type { DeviceInfo } from './contract';
import type { ControlMap } from './control-map';
import { numberingOf } from './gamepad';
import type { Made, Reporter } from './seen';

/** What is sent of a map a check or capture made of a pad: the map as it names the pad, its
 * numbered controls and repeats but no range, which neither makes, and whose numbering it is in,
 * padbench's own for a HID pad, `hid`, as WebHID and Chrome and Edge on Windows and macOS number
 * one, Firefox's on the Mac, or null for the browser's own, as `agent`'s browser gives the pad. */
export function madeOf(info: DeviceInfo, map: ControlMap, agent = navigator.userAgent): Made {
  const numbering = info.source === 'webhid' ? 'hid' : (numberingOf(info, agent) ?? null);
  return { map: { map: map.map, ...(map.repeats && { repeats: [...map.repeats] }) }, numbering };
}

/** Sends the map a check or capture just made of a pad through `report`, the page's reporter,
 * where it has one: on padbench.com alone, never in the app, `just dev`, a preview or the tests. */
export function sendMap(report: Reporter | undefined, info: DeviceInfo, map: ControlMap): void {
  report?.(info, true, undefined, madeOf(info, map));
}
