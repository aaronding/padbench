// Each pad's source, chosen on the pad (docs/plan.md, WebHID: opt-in, pad by pad): its
// "Gamepad API | WebHID" segments in the pad tools; the link to WebHID where a pad the Gamepad API
// reads could be measured there, in the details; Light and Triggers on the PlayStation stage, which
// choose WebHID on a pad the Gamepad API reads, since it sets neither (docs/plan.md, Pad tools); Use
// WebHID at each game's top, which the games are handed (see Dialogs.svelte); and "+", which adds a
// controller the Gamepad API does not list. The browser's picker opens only from a click, so each
// opens it before anything else the click does.

import { tick } from 'svelte';
import { deviceKey, type DeviceInfo } from '$lib/input/contract';
import { isXInput, XBOX_ON_WINDOWS, type Controllers } from '$lib/input/controllers.svelte';
import { controllerFilters, DECODED, decoderFor } from '$lib/input/hid/decoders';
import type { PadModel } from '$lib/input/hid/formats';
import type { HIDDeviceFilter } from '$lib/input/hid/webhid-types';
import type { WebHidSource } from '$lib/input/webhid';
import { whereRead } from '$lib/help/where';
import { CONTROLLERS_HEADING, focusHeading, headingId } from './headings';
import type { Screen } from './screen/screen-state.svelte';
import { inApp } from './screen/window';

/** What choosing a pad's source acts on. */
export interface SourceWays {
  webhid: WebHidSource;
  screen: Screen;
  controllers: Controllers;
}

/** Microsoft's vendor id. The Gamepad API gives an Xbox pad its own ids only where it reads it
 * otherwise than through Windows' Xbox driver, over Bluetooth or on a Mac, where nothing shows
 * WebHID can open it. */
const MICROSOFT = 0x045e;

/** Whether the page runs on a phone or tablet, Android or iPhone and iPad, told from what the
 * browser says of itself, whatever the window's width: none of their browsers has WebHID, so a
 * pad there is read through the Gamepad API alone, and its tools offer no other. */
export function onPhoneOrTablet(): boolean {
  if (typeof navigator === 'undefined') return false;
  const { system } = whereRead(navigator.userAgent, navigator.maxTouchPoints);
  return system === 'android' || system === 'ios';
}

/** Whether this browser has WebHID, so choosing it on a pad opens its picker rather than saying
 * where it runs. Decided by the feature, never by the browser's name; the app's engine reads HID
 * itself, so it has no choice to make. */
export function hasWebHid(): boolean {
  return !inApp() && typeof navigator !== 'undefined' && 'hid' in navigator;
}

/** Whether a pad has a source to choose: one the Gamepad API reads that WebHID could too, or one
 * WebHID reads that the Gamepad API reads as well. An Xbox pad with its own ids has none, nor an
 * XInput pad where the browser has no WebHID; one where it has, which WebHID reaches through the
 * device Windows makes for it on either of its Xbox drivers, has. The keyboard, the app's engine and a pad
 * played from a recording have none. */
export function sourceChoice(info: DeviceInfo, controllers: Controllers): boolean {
  if (inApp() || info.recording !== undefined) return false;
  if (info.source === 'webhid') {
    const controller = controllers.devices.find((c) => c.info.id === info.id);
    return controller !== undefined && controllers.linkOf(controller) !== undefined;
  }
  if (info.source !== 'gamepad' || info.vendor === MICROSOFT) return false;
  return info.reported?.xinput !== true || (isXInput(info) && hasWebHid());
}

/**
 * The decoders of its own WebHID would read a pad with: its ids' one, where the Gamepad API gives
 * them; failing ids, those of the model its name settles or presents it as, for the model's own
 * ids, not those it copies in another mode, and only where WebHID would name the pad as the
 * Gamepad API does, so the two readings link, as for a DualSense Chrome on a Mac lists by its name
 * alone. None for a pad only the generic decoder would read.
 */
export function decodersOf(
  info: DeviceInfo,
  screen: Pick<Screen, 'recognise'> & Partial<Pick<Screen, 'knownBy'>>
): PadModel[] {
  const resolved = screen.knownBy ? screen.knownBy(info) : info;
  const { vendor, product } = resolved;
  if (vendor !== undefined && product !== undefined) {
    const own = decoderFor(vendor, product);
    return own ? [own] : [];
  }
  const name = resolved.name?.trim().toLowerCase();
  if (!name) return [];
  const known = screen.recognise(info);
  const ids = (known.model ?? known.presenting)?.ids ?? [];
  return DECODED.filter(
    (d) =>
      d.productName?.toLowerCase() === name &&
      ids.some(({ id, copied }) => !copied && id === deviceKey(d.vendor, d.product))
  );
}

/**
 * Whether a pad read through the Gamepad API could be read through a decoder of its own in WebHID,
 * where WebHID runs, and not one played from a recording: what WebHID would set on it, such as
 * its lights, waits on that.
 */
export function webHidDecodes(
  info: DeviceInfo,
  controllers: Controllers,
  screen: Pick<Screen, 'recognise'> & Partial<Pick<Screen, 'knownBy'>>
): boolean {
  if (controllers.sources.webhid !== 'live' || info.source !== 'gamepad') return false;
  if (info.recording !== undefined) return false;
  return decodersOf(info, screen).length > 0;
}

/**
 * Whether a pad read through the Gamepad API could be measured through WebHID: one padbench can
 * decode (see webHidDecodes), one already linked to a live WebHID twin, or an XInput pad, whose
 * report rate the device Windows makes for it counts, where WebHID runs. Its links choose WebHID
 * on it, whether or not it is approved yet.
 */
export function webHidOffered(
  info: DeviceInfo,
  controllers: Controllers,
  screen: Pick<Screen, 'recognise'> & Partial<Pick<Screen, 'knownBy'>>
): boolean {
  if (controllers.sources.webhid !== 'live' || info.source !== 'gamepad') return false;
  if (info.recording !== undefined) return false;
  const device = controllers.devices?.find((c) => c.info.id === info.id);
  if (device && controllers.linkOf(device) !== undefined) return true;
  if (isXInput(info)) return true;
  return decodersOf(info, screen).length > 0;
}

/** Where WebHID would read a pad the Gamepad API reads for a game, which needs its controls
 * decoded: here, or in Chrome or Edge, where this browser has none. */
export type WebHidReach = 'here' | 'elsewhere';

/**
 * Where WebHID would read a pad the Gamepad API reads, for a game: here, where this browser's
 * WebHID would (see webHidOffered); elsewhere, where this browser has none, for a pad padbench
 * decodes that its WebHID segment offers WebHID on there (see sourceChoice), as WebHID in Chrome
 * or Edge would read it; otherwise nowhere.
 */
export function webHidReach(
  info: DeviceInfo,
  controllers: Controllers,
  screen: Pick<Screen, 'recognise'> & Partial<Pick<Screen, 'knownBy'>>
): WebHidReach | undefined {
  if (hasWebHid()) return webHidOffered(info, controllers, screen) ? 'here' : undefined;
  const decoded = sourceChoice(info, controllers) && decodersOf(info, screen).length > 0;
  return decoded ? 'elsewhere' : undefined;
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
 * Reads a pad through WebHID, from a click, and resolves with whether it chose WebHID on the pad:
 * not where the picker was cancelled. Where its readings are linked, it just switches; where
 * WebHID reads a pad with its ids that another pad shares, it asks for a press on this one, which
 * links them; otherwise the picker opens, for its model alone where the Gamepad API gives its ids
 * or its name settles its model (see decodersOf), and for any controller where neither does, and
 * the pad switches once the picker approves it and its readings link, asking for a press where
 * another pad shares its ids. Asked for a press already, it opens the picker again: the picker
 * cannot tell two pads of a model apart, and may have approved the other. Focus that was on
 * something the switch took away goes to the chosen pad's heading, or the controllers'.
 */
export function chooseWebHid(ways: SourceWays, pad: DeviceInfo): Promise<boolean> {
  const { screen, controllers } = ways;
  const controller = controllers.devices.find((c) => c.info.id === pad.id);
  if (!controller) return Promise.resolve(false);
  const from = document.activeElement;
  const twin = controllers.linkOf(controller);
  let chosen: Promise<boolean>;
  if (twin) {
    screen.setSource(pad, 'webhid', controllers);
    screen.choose(twin.info.id);
    chosen = Promise.resolve(true);
  } else if (controllers.awaitsPress(controller) && screen.linking !== pad.id) {
    screen.setSource(pad, 'webhid', controllers);
    screen.askForPress(pad.id);
    chosen = Promise.resolve(true);
  } else {
    chosen = pickInWebHid(ways, filtersOf(pad, screen)).then((count) => {
      if (count === 0) return false;
      screen.setSource(pad, 'webhid', controllers);
      if (controllers.matchesOthers(controller)) screen.askForPress(pad.id);
      return true;
    });
  }
  keepFocus(screen, from);
  return chosen;
}

/** Generic Desktop's gamepad, the top-level collection of the device Windows makes for a pad on
 * either of its Xbox drivers. */
const GAMEPAD = { usagePage: 0x01, usage: 0x05 } as const;

/** The picker's filters for a pad: its ids, its model's that padbench decodes, or failing both,
 * any controller. For an XInput pad, whose ids nothing gives: the device Windows makes for one on
 * its Xbox One driver, and every gamepad, since the device of a pad on its Xbox 360 driver has the
 * pad's own ids. */
function filtersOf(pad: DeviceInfo, screen: Pick<Screen, 'recognise'>): HIDDeviceFilter[] {
  if (isXInput(pad)) {
    return [{ vendorId: XBOX_ON_WINDOWS.vendor, productId: XBOX_ON_WINDOWS.product }, GAMEPAD];
  }
  const { vendor, product } = pad;
  if (vendor !== undefined && product !== undefined) {
    return [{ vendorId: vendor, productId: product }];
  }
  const models = decodersOf(pad, screen);
  if (models.length === 0) return controllerFilters();
  return models.map((model) => ({ vendorId: model.vendor, productId: model.product }));
}

/** WebHID on a pad the Gamepad API reads, as a game offers it (see Dialogs.svelte): where WebHID
 * would read the pad (see webHidReach), and Use WebHID, from a click, which does what the pad's
 * WebHID segment does: chooses WebHID on the pad (see chooseWebHid), or where this browser has
 * none, opens the dialog that says where it runs. */
export interface WebHidOffer {
  reach(info: DeviceInfo): WebHidReach | undefined;
  choose(info: DeviceInfo): void;
}

/** The offer of WebHID through `ways`, for the games, which are handed it; `where` opens the
 * dialog that says where WebHID runs. */
export function webHidOffer(ways: SourceWays, where: () => void): WebHidOffer {
  return {
    reach: (info) => webHidReach(info, ways.controllers, ways.screen),
    choose: (info) => {
      if (hasWebHid()) void chooseWebHid(ways, info);
      else where();
    }
  };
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
