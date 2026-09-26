// Controls a pad has that the browser's Gamepad API leaves out, by model, and where advanced mode
// reads them instead. Chrome's mappings (device/gamepad/gamepad_standard_mappings_*.cc) cut a
// DualSense's buttons after the touchpad's click, so its Mute button never reaches a page;
// advanced mode reads it from the pad's reports, where a report carries it. The page says so in
// words rather than drawing the control as dead, which would read as a broken pad (see
// docs/plan.md, WebHID: opt-in advanced mode).

import { deviceKey, type Bus, type DeviceInfo, type StandardButtonId } from '$lib/input/contract';
import { decoderFor } from '$lib/input/hid/decoders';

const DROPPED: Readonly<Record<string, readonly StandardButtonId[]>> = {
  // DualSense. Chrome maps the DualSense Edge the same way, which drops its back and function
  // buttons too; it joins with its decoder, when someone can test one.
  '054c:0ce6': ['misc1']
};

/** The controls the Gamepad API does not report for this pad, when its model is one that has
 * them and the pad came through the Gamepad API with the standard layout. */
export function unreported(
  device: Pick<DeviceInfo, 'source' | 'vendor' | 'product' | 'buttons'>
): readonly StandardButtonId[] {
  if (device.source !== 'gamepad' || !device.buttons.some((b) => b.id === 'south')) return [];
  const dropped = DROPPED[deviceKey(device.vendor, device.product)] ?? [];
  return dropped.filter((id) => !device.buttons.some((b) => b.id === id));
}

/**
 * The buses on which advanced mode reads every one of `controls`: those where a report the pad
 * sends unasked declares them all. A report the pad sends only after a switch padbench does not
 * make yet does not count. None when padbench has no decoder for the pad.
 */
export function advancedReadsOn(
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
