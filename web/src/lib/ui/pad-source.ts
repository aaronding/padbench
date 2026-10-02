// Each pad's source, chosen on the pad (docs/plan.md, WebHID: opt-in, pad by pad): its "Gamepad
// API | WebHID" segments in the pad tools; the links to WebHID where a pad the Gamepad API reads
// could be measured there, on the Polling rate, Chatter and Motion tiles and in the details; and
// "+", which adds a controller the Gamepad API does not list. The browser's picker opens only
// from a click, so each opens it before anything else the click does.

import { tick } from 'svelte';
import type { DeviceInfo } from '$lib/input/contract';
import type { Controllers } from '$lib/input/controllers.svelte';
import { controllerFilters, decoderFor } from '$lib/input/hid/decoders';
import type { WebHidSource } from '$lib/input/webhid';
import { CONTROLLERS_HEADING, focusHeading, headingId } from './headings';
import type { Screen } from './screen/screen-state.svelte';
import { inApp } from './screen/window';

/** What choosing a pad's source acts on. */
export interface SourceWays {
  webhid: WebHidSource;
  screen: Screen;
  controllers: Controllers;
}

/** Microsoft's vendor id, whose pads WebHID cannot open. */
const MICROSOFT = 0x045e;

/** Whether this browser has WebHID, so choosing it on a pad opens its picker rather than saying
 * where it runs. Decided by the feature, never by the browser's name; the app's engine reads HID
 * itself, so it has no choice to make. */
export function hasWebHid(): boolean {
  return !inApp() && typeof navigator !== 'undefined' && 'hid' in navigator;
}

/** Whether a pad has a source to choose: one the Gamepad API reads that WebHID could too, which
 * an Xbox pad is not, or one WebHID reads that the Gamepad API reads as well. The keyboard and the
 * app's engine have none. */
export function sourceChoice(info: DeviceInfo, controllers: Controllers): boolean {
  if (inApp()) return false;
  if (info.source === 'webhid') {
    const controller = controllers.devices.find((c) => c.info.id === info.id);
    return controller !== undefined && controllers.linkOf(controller) !== undefined;
  }
  return info.source === 'gamepad' && info.reported?.xinput !== true && info.vendor !== MICROSOFT;
}

/**
 * Whether a pad read through the Gamepad API could be measured through WebHID: one padbench can
 * decode, where WebHID runs. Its links choose WebHID on it, whether or not it is approved yet.
 */
export function webHidOffered(info: DeviceInfo, controllers: Controllers): boolean {
  const { source, vendor, product } = info;
  if (controllers.sources.webhid !== 'live' || source !== 'gamepad') return false;
  return vendor !== undefined && product !== undefined && decoderFor(vendor, product) !== undefined;
}

/** Opens the browser's picker, listing what `filters` allow, and resolves with how many
 * controllers it approved: none when it was cancelled or failed. */
export function pickInWebHid(
  { webhid }: Pick<SourceWays, 'webhid'>,
  filters = controllerFilters()
): Promise<number> {
  return webhid.request(filters).catch(() => 0);
}

/**
 * Reads a pad through WebHID, from a click. Where its readings are linked, it just switches;
 * where WebHID reads a pad with its ids that another pad shares, it asks for a press on this one,
 * which links them; otherwise the picker opens, for its model alone where the Gamepad API gives
 * its ids, and for any controller where it does not, and the pad switches once the picker approves
 * it and its readings link, asking for a press where another pad shares its ids. Asked for a press
 * already, it opens the picker again: the picker cannot tell two pads of a model apart, and may
 * have approved the other. Focus that was on something the switch took away goes to the chosen
 * pad's heading, or the controllers'.
 */
export function chooseWebHid(ways: SourceWays, pad: DeviceInfo): void {
  const { screen, controllers } = ways;
  const controller = controllers.devices.find((c) => c.info.id === pad.id);
  if (!controller) return;
  const from = document.activeElement;
  const twin = controllers.linkOf(controller);
  if (twin) {
    screen.setSource(pad, 'webhid', controllers);
    screen.choose(twin.info.id);
  } else if (controllers.awaitsPress(controller) && screen.linking !== pad.id) {
    screen.setSource(pad, 'webhid', controllers);
    screen.askForPress(pad.id);
  } else {
    const { vendor, product } = pad;
    const filters =
      vendor !== undefined && product !== undefined
        ? [{ vendorId: vendor, productId: product }]
        : controllerFilters();
    void pickInWebHid(ways, filters).then((count) => {
      if (count === 0) return;
      screen.setSource(pad, 'webhid', controllers);
      if (controllers.matchesOthers(controller)) screen.askForPress(pad.id);
    });
  }
  keepFocus(screen, from);
}

/** Reads a pad through the Gamepad API, from a click, choosing that reading; on a pad asked for a
 * press, it ends the request, in place of the WebHID asked for (see Screen.setSource). */
export function chooseGamepad({ screen, controllers }: SourceWays, pad: DeviceInfo): void {
  const controller = controllers.devices.find((c) => c.info.id === pad.id);
  const from = document.activeElement;
  screen.setSource(pad, 'gamepad', controllers);
  const twin = controller && controllers.linkOf(controller);
  if (twin) screen.choose(twin.info.id);
  keepFocus(screen, from);
}

/** Moves focus that was on something a switch took away to the chosen pad's heading, or the
 * controllers'. */
function keepFocus(screen: Screen, from: Element | null): void {
  void tick().then(() => {
    if (!from || from.isConnected) return;
    if (screen.chosen) focusHeading(headingId(screen.chosen));
    if (document.activeElement === document.body) focusHeading(CONTROLLERS_HEADING);
  });
}
