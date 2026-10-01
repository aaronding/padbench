// Vibrate, the pad tools' rumble (docs/plan.md, Pad tools): asked of whichever source reads the
// pad, which says beforehand whether it can, and offered only where it can, with the reason in the
// pad's Controller tab where it cannot. Through the Gamepad API the browser's actuator is asked;
// advanced mode and the app write the pad's own output report, and a Bluetooth Sony pad in its
// reduced mode is switched to its full report by it, so the page warns first, as it does for a
// DualShock 4 that Chrome on Windows would switch the same way, if it is on Bluetooth.

import type { DeviceInfo } from '$lib/input/contract';
import type { Controllers } from '$lib/input/controllers.svelte';
import type { EngineSource } from '$lib/input/engine';
import type { GamepadSource } from '$lib/input/gamepad';
import { decoderFor } from '$lib/input/hid/decoders';
import type { WebHidSource } from '$lib/input/webhid';
import { advancedOffered } from './advanced';

/** Both motors at 0.8 for half a second, as the Gamepad API's rumble is. */
const STRENGTH = 0.8;
const DURATION_MS = 500;

export interface Rumblers {
  gamepad: GamepadSource;
  webhid: WebHidSource;
  engine: EngineSource;
}

/** Whether the source that reads a pad can rumble it, and whether that first needs the Bluetooth
 * Sony warning: `after_switch`. */
export function rumbleSupport(
  info: DeviceInfo,
  rumblers: Rumblers
): 'write' | 'after_switch' | 'none' {
  if (info.source === 'gamepad') {
    if (!rumblers.gamepad.canVibrate(info.id)) return 'none';
    return rumblers.gamepad.mayHaveToSwitch(info.id) ? 'after_switch' : 'write';
  }
  return info.capabilities.rumble ?? 'none';
}

/** Whether advanced mode could rumble a pad the Gamepad API reads and cannot, as Chrome cannot a
 * DualSense on Windows. */
export function advancedRumbles(info: DeviceInfo, controllers: Controllers): boolean {
  const { vendor, product } = info;
  if (!advancedOffered(info, controllers) || vendor === undefined || product === undefined) {
    return false;
  }
  return decoderFor(vendor, product)?.rumble !== undefined;
}

/** Why Vibrate is not offered for a pad, which its Controller tab says: the browser cannot rumble
 * it, though advanced mode could; the browser cannot; or its source could, but padbench cannot
 * rumble this pad yet. Undefined where it can. */
export type NoRumble = 'advanced' | 'browser' | 'later';

export function noRumble(
  info: DeviceInfo,
  rumblers: Rumblers,
  controllers: Controllers
): NoRumble | undefined {
  if (rumbleSupport(info, rumblers) !== 'none') return undefined;
  if (info.source !== 'gamepad') return 'later';
  return advancedRumbles(info, controllers) ? 'advanced' : 'browser';
}

/** Rumbles a pad, and resolves with whether its source did. */
export function rumble(info: DeviceInfo, rumblers: Rumblers): Promise<boolean> {
  switch (info.source) {
    case 'gamepad':
      return rumblers.gamepad.vibrate(info.id);
    case 'webhid':
      return rumblers.webhid.rumble(info.id, STRENGTH, STRENGTH, DURATION_MS);
    case 'engine':
      return rumblers.engine.rumble(info.id, STRENGTH, STRENGTH, DURATION_MS * 1000);
    default:
      return Promise.resolve(false);
  }
}
