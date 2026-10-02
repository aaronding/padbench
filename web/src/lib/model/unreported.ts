// Controls a pad has that the browser's Gamepad API leaves out, and where WebHID reads them
// instead. The pad's model says which controls it has beyond a standard pad's (its record's
// extras, in web/models/), and the source declares the ones it reports: Chrome's mappings
// (device/gamepad/gamepad_standard_mappings_*.cc) cut a DualSense's buttons after the touchpad's
// click, so its Mute button never reaches a page, and WebHID reads it from the pad's
// reports, where a report carries it. The page says so in words rather than drawing the control
// as dead, which would read as a broken pad (see docs/plan.md, WebHID: opt-in, pad by pad).

import {
  NUMBERED_BUTTON,
  type Bus,
  type DeviceInfo,
  type StandardButtonId
} from '$lib/input/contract';
import { decoderFor } from '$lib/input/hid/decoders';

/** The controls of its model the Gamepad API does not report for this pad, when it came through
 * the Gamepad API with the standard layout. A pad with buttons the browser only numbers says
 * nothing: any of them could be the control. */
export function unreported(
  device: Pick<DeviceInfo, 'source' | 'buttons'>,
  extras: readonly StandardButtonId[] = []
): readonly StandardButtonId[] {
  if (device.source !== 'gamepad' || !device.buttons.some((b) => b.id === 'south')) return [];
  if (device.buttons.some((b) => NUMBERED_BUTTON.test(b.id))) return [];
  return extras.filter((id) => !device.buttons.some((b) => b.id === id));
}

/**
 * The buses on which WebHID reads every one of `controls`: those where a report the pad
 * sends unasked declares them all. A report the pad sends only once switched to it, which padbench
 * does only when the player asks, does not count. None when padbench has no decoder for the pad.
 */
export function webHidReadsOn(
  device: Pick<DeviceInfo, 'vendor' | 'product'>,
  controls: readonly StandardButtonId[]
): Bus[] {
  if (device.vendor === undefined || device.product === undefined) return [];
  const model = decoderFor(device.vendor, device.product);
  if (!model) return [];
  const buses = new Set<Bus>();
  for (const format of model.formats) {
    if (format.afterSwitch) continue;
    if (controls.every((id) => format.buttons.some((b) => b.id === id))) buses.add(format.bus);
  }
  return [...buses];
}

/** Every bus some format of the pad's model uses: the buses on which it can be read at all. */
export function decodedBuses(device: Pick<DeviceInfo, 'vendor' | 'product'>): Bus[] {
  if (device.vendor === undefined || device.product === undefined) return [];
  const model = decoderFor(device.vendor, device.product);
  return model ? [...new Set(model.formats.map((format) => format.bus))] : [];
}
