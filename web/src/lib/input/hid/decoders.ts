// The controller models padbench decodes through WebHID, and what counts as a controller: what
// its device pickers list, and what the reader opens. A controller with no model decoder is read
// through its own report descriptor (generic.ts), its controls numbered; one whose descriptor
// gives it no control padbench reads is still opened: its reports are counted for the report rate
// and shown in the raw report view, with no controls.

import type { DeviceInfo } from '../contract';
import { DUALSENSE_MODEL } from './dualsense';
import { DUALSHOCK_4_MODEL, DUALSHOCK_4_SECOND_MODEL } from './dualshock4';
import type { PadModel } from './formats';
import { genericModel } from './generic';
import { SWITCH_2_PRO_MODEL } from './switch2pro';
import { STEAM_CONTROLLER_MODELS } from './steam';
import { NINTENDO, SWITCH_PRO_MODEL } from './switchpro';
import type { HIDDevice, HIDDeviceFilter } from './webhid-types';

export const DECODED: readonly PadModel[] = [
  DUALSENSE_MODEL,
  DUALSHOCK_4_MODEL,
  DUALSHOCK_4_SECOND_MODEL,
  SWITCH_PRO_MODEL,
  SWITCH_2_PRO_MODEL,
  ...STEAM_CONTROLLER_MODELS
];

/** The model decoder for a pad's ids, where padbench has one. */
export function decoderFor(vendor: number, product: number): PadModel | undefined {
  return DECODED.find((model) => model.vendor === vendor && model.product === product);
}

/**
 * The decoder for a HID device: its model's, or failing one the one its descriptor makes. Not for
 * Nintendo's pads, which speak the Joy-Con protocol, whose reports their descriptors do not
 * describe: a Pro Controller's declares a report 0x30 unlike the one it sends once a host has
 * shaken hands with it, as SDL and Steam do. So the generic decoder reads none of them, the boards
 * that borrow their ids included: the Pro Controller and the Switch 2 Pro Controller have decoders
 * of their own (switchpro.ts, switch2pro.ts), and the rest wait for theirs.
 */
export function decoderOf(
  device: Pick<DeviceInfo, 'vendor' | 'product' | 'hid'>
): PadModel | undefined {
  const { vendor, product, hid } = device;
  if (vendor === undefined || product === undefined) return undefined;
  const model = decoderFor(vendor, product);
  if (model || vendor === NINTENDO || !hid) return model;
  return genericModel(vendor, product, hid.collections);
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
