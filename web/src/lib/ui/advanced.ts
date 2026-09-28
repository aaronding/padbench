// When a pad can be read in advanced mode, which the screen offers in several places: the notice
// on the stage, the Polling rate and Motion tiles, and the pad's Device tab (docs/plan.md, WebHID:
// opt-in advanced mode).

import type { DeviceInfo } from '$lib/input/contract';
import type { Controllers } from '$lib/input/controllers.svelte';
import { decoderFor } from '$lib/input/hid/decoders';
import type { WebHidSource } from '$lib/input/webhid';

/**
 * Whether advanced mode is offered for a pad: one read through the Gamepad API that padbench can
 * decode, where WebHID runs, while WebHID reads fewer pads of its model than the Gamepad API
 * shows. Until the comparison view links the two sources' pads, which of two identical pads
 * WebHID reads cannot be told, so both keep the offer until both are read.
 */
export function advancedOffered(info: DeviceInfo, controllers: Controllers): boolean {
  const { source, vendor, product } = info;
  if (controllers.sources.webhid !== 'live' || source !== 'gamepad') return false;
  if (vendor === undefined || product === undefined || !decoderFor(vendor, product)) return false;
  const sameModel = (kind: string) =>
    controllers.devices.filter(
      (c) => c.info.source === kind && c.info.vendor === vendor && c.info.product === product
    ).length;
  return sameModel('webhid') < sameModel('gamepad');
}

/** Opens the browser's picker for this pad's model alone. It opens only from a click, so this is
 * called before anything else the click does. */
export function readInAdvancedMode(webhid: WebHidSource, info: DeviceInfo): void {
  webhid.request([{ vendorId: info.vendor, productId: info.product }]).catch(() => {
    // The browser refused to show its picker; the offer stays for another try.
  });
}
