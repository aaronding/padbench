// Advanced mode's ways in (docs/plan.md, WebHID: opt-in advanced mode): the top bar's Standard |
// Advanced, which picks the view; the links to it where a pad the Gamepad API reads could be
// measured there, on the Polling rate, Chatter and Motion tiles and in the details; and adding a
// controller, in the Advanced view. The browser's picker opens only from a click, so each opens it
// before anything else the click does.

import { tick } from 'svelte';
import type { DeviceInfo } from '$lib/input/contract';
import type { Controllers } from '$lib/input/controllers.svelte';
import { controllerFilters, decoderFor } from '$lib/input/hid/decoders';
import type { WebHidSource } from '$lib/input/webhid';
import { CONTROLLERS_HEADING, focusHeading, headingId } from './headings';
import type { Screen } from './screen/screen-state.svelte';
import { inApp } from './screen/window';

/** What a way into advanced mode acts on. */
export interface AdvancedWays {
  webhid: WebHidSource;
  screen: Screen;
  controllers: Controllers;
}

/** Whether this browser has WebHID, so choosing Advanced opens its picker rather than saying
 * where advanced mode runs. Decided by the feature, never by the browser's name; the app's engine
 * reads HID itself, so it has no Advanced. */
export function hasWebHid(): boolean {
  return !inApp() && typeof navigator !== 'undefined' && 'hid' in navigator;
}

/**
 * Whether a pad could be measured in advanced mode: one read through the Gamepad API that padbench
 * can decode, where WebHID runs. Its link switches to the Advanced view, whether or not WebHID
 * already reads it there.
 */
export function advancedOffered(info: DeviceInfo, controllers: Controllers): boolean {
  const { source, vendor, product } = info;
  if (controllers.sources.webhid !== 'live' || source !== 'gamepad') return false;
  return vendor !== undefined && product !== undefined && decoderFor(vendor, product) !== undefined;
}

/** Whether advanced mode has a pad approved: one the browser lists, as the page last heard, or one
 * WebHID reads now. */
function approved({ webhid, controllers }: AdvancedWays): boolean {
  return webhid.approved || controllers.devices.some((c) => c.info.source === 'webhid');
}

/** Opens the browser's picker, listing what `filters` allow. Where it approves nothing and
 * advanced mode has no pad approved, the Standard view comes back. */
export function pickInAdvancedMode(ways: AdvancedWays, filters = controllerFilters()): void {
  const back = () => {
    if (!approved(ways) && ways.screen.view === 'advanced') ways.screen.setView('standard');
  };
  ways.webhid.request(filters).then((count) => {
    if (count === 0) back();
  }, back);
}

/**
 * Shows the Advanced view, from a click. Where advanced mode has no pad approved yet, the picker
 * opens, for any controller; asked for a pad the Gamepad API reads, it opens unless WebHID reads a
 * pad of that model already, which is then chosen, and lists that model alone. Focus that was on
 * something the switch took away goes to the chosen pad's heading, or the controllers'.
 */
export function chooseAdvanced(ways: AdvancedWays, pad?: DeviceInfo): void {
  const { screen, controllers } = ways;
  const from = document.activeElement;
  screen.setView('advanced');
  if (pad) {
    const read = controllers.devices.find(
      (c) =>
        c.info.source === 'webhid' && c.info.vendor === pad.vendor && c.info.product === pad.product
    );
    if (read) screen.choose(read.info.id);
    else pickInAdvancedMode(ways, [{ vendorId: pad.vendor, productId: pad.product }]);
  } else if (!approved(ways)) {
    pickInAdvancedMode(ways);
  }
  void tick().then(() => {
    if (!from || from.isConnected) return;
    if (screen.chosen) focusHeading(headingId(screen.chosen));
    if (document.activeElement === document.body) focusHeading(CONTROLLERS_HEADING);
  });
}
