// The controller models padbench decodes through WebHID, and what counts as a controller: what
// its device pickers list, and what the reader opens. An approved controller with no decoder is
// still opened: its reports are counted for the report rate and shown in the raw report view,
// with no controls, until a decoder for it exists.

import { DUALSENSE_MODEL } from './dualsense';
import type { PadModel } from './formats';
import type { HIDDevice, HIDDeviceFilter } from './webhid-types';

export const DECODED: readonly PadModel[] = [DUALSENSE_MODEL];

export function decoderFor(vendor: number, product: number): PadModel | undefined {
  return DECODED.find((model) => model.vendor === vendor && model.product === product);
}

/** Generic Desktop's controller usages: joystick, gamepad, and multi-axis controller. */
const GENERIC_DESKTOP = 0x01;
const CONTROLLER_USAGES = [0x04, 0x05, 0x08];

/**
 * What the picker for any controller lists: every decoded model by its USB ids, and anything
 * whose top-level collection is a joystick, gamepad or multi-axis controller. Models are listed
 * by product rather than by whole vendor, since Sony, Nintendo and Razer also make headsets,
 * keyboards and mice.
 */
export function controllerFilters(): HIDDeviceFilter[] {
  return [
    ...DECODED.map(({ vendor, product }) => ({ vendorId: vendor, productId: product })),
    ...CONTROLLER_USAGES.map((usage) => ({ usagePage: GENERIC_DESKTOP, usage }))
  ];
}

/**
 * Whether a device is one the pickers could have listed. Chrome can hold one approval for all of
 * a device's interfaces, so `getDevices()` may also return a keyboard's or a headset's other
 * interfaces, which the reader leaves alone.
 */
export function isController(
  device: Pick<HIDDevice, 'vendorId' | 'productId' | 'collections'>
): boolean {
  if (decoderFor(device.vendorId, device.productId)) return true;
  return device.collections.some(
    (c) => c.usagePage === GENERIC_DESKTOP && CONTROLLER_USAGES.includes(c.usage ?? -1)
  );
}
