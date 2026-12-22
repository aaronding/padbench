// Shared vibration types and WebHID rumble detection used by the Vibrate card and controller
// drawings. Actual rumble playback goes through PadWrites (pad-writes.svelte.ts).

import type { DeviceInfo } from '$lib/input/contract';
import type { Controllers } from '$lib/input/controllers.svelte';
import { decodersOf, webHidOffered } from './pad-source';
import type { Screen } from './screen/screen-state.svelte';

/** The grip motors a pad can play, by side: each motor alone, or both. */
export const MOTORS = ['left', 'right', 'both'] as const;
export type Motor = (typeof MOTORS)[number];

/** An Xbox pad's trigger motors, as the motor test plays them and the drawing shows them, by
 * side: one alone, or both. */
export type TriggerMotor = `${Motor}-trigger`;

/** Whether WebHID could rumble a pad the Gamepad API reads and cannot, as Chrome cannot a
 * DualSense on Windows: one whose output report it knows, or whose link writes its rumble. */
export function webHidRumbles(
  info: DeviceInfo,
  controllers: Controllers,
  screen: Pick<Screen, 'recognise'>
): boolean {
  if (!webHidOffered(info, controllers, screen)) return false;
  return decodersOf(info, screen).some((model) => model.output !== undefined || !!model.link);
}
