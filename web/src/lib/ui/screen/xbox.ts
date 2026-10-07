// Xbox's stage (docs/plan.md, The stage): for a pad that presents as one of Microsoft's pads with
// trigger motors, the stage lays itself out as Nintendo's does, with no light panel, since Windows
// runs the guide light: the drawing with its trigger meters beside it, and under it the stick
// circles, or the motor test in their place, which Vibrate in the pad tools opens, a card under
// each side for its grip's motor and its trigger's. Here: which pad gets it, and whether its motor
// test can show; why its trigger motors cannot run, where they cannot, is the motor test's own
// (trigger-motors.ts), so it loads only with the test.

import { deviceKey, type DeviceInfo } from '$lib/input/contract';
import { XBOX_ON_WINDOWS, type Controller, type Controllers } from '$lib/input/controllers.svelte';
import type { Recognition } from '$lib/model/models';
import type { Screen } from './screen-state.svelte';

/** The ids Chrome offers `trigger-rumble` to, every connection's: the Xbox One Wireless
 * Controller's, the Elite's and the Elite Series 2's, and the Xbox Wireless Controller's. */
const TRIGGER_IDS: ReadonlySet<string> = new Set([
  '045e:02d1',
  '045e:02dd',
  '045e:02e3',
  '045e:02ea',
  '045e:02e0',
  '045e:02fd',
  '045e:0b06',
  '045e:0b20',
  '045e:0b00',
  '045e:0b05',
  '045e:0b22',
  '045e:0b12',
  '045e:0b13'
]);

/** The device Windows makes for every pad on its Xbox driver, which WebHID reads a wired one
 * through in Chrome on Windows, and which presents as the One. */
const ON_WINDOWS = deviceKey(XBOX_ON_WINDOWS.vendor, XBOX_ON_WINDOWS.product);

/** The models with trigger motors, for a pad the browser gives no ids. */
const MODELS: ReadonlySet<string> = new Set([
  'microsoft-xbox-one-controller',
  'microsoft-xbox-elite-series-2',
  'microsoft-xbox-wireless-controller'
]);

/**
 * Whether a device presents as an Xbox pad with trigger motors, for Xbox's stage: by its ids,
 * whoever made the pad, since the browser offers the trigger motors to every pad with them, and by
 * the device Windows makes for a wired one, as WebHID reads it; and where the browser gives no ids,
 * by the model it is recognised as, or its name presents it as, or by its actuator listing
 * `trigger-rumble`, as Chrome on Windows reads a wired one, with no name or ids, as it reads an
 * Xbox 360 pad, whose actuator lists only the dual rumble.
 */
export function presentsAsXbox(
  device: Pick<DeviceInfo, 'vendor' | 'product'>,
  known: Pick<Recognition, 'model' | 'presenting'>,
  listsTriggers: boolean
): boolean {
  const { vendor, product } = device;
  if (vendor !== undefined && product !== undefined) {
    const key = deviceKey(vendor, product);
    return TRIGGER_IDS.has(key) || key === ON_WINDOWS;
  }
  const model = known.model ?? known.presenting;
  return (model !== undefined && MODELS.has(model.id)) || listsTriggers;
}

/** Xbox's stage, where the chosen pad gets it: only while one pad is drawn, read one way, so not
 * in All, nor while Compare draws its two readings. `listsTriggers` says whether a pad's actuator
 * lists `trigger-rumble`. */
export function xboxStage(
  chosen: Controller | undefined,
  screen: Pick<Screen, 'all' | 'compare' | 'recognise'>,
  controllers: Pick<Controllers, 'details' | 'twinOf'>,
  listsTriggers: (info: DeviceInfo) => boolean
): boolean {
  if (!chosen || screen.all || chosen.info.keyboard) return false;
  if (screen.compare && controllers.details && controllers.twinOf(chosen)) return false;
  const { info } = chosen;
  return presentsAsXbox(info, screen.recognise(info), listsTriggers(info));
}

/** Whether Xbox's motor test can show for a pad, as Vibrate opens it: wherever the source reading
 * it plays any of its motors, the grips' or the triggers', and never for a recording, which takes
 * no writes. Through WebHID, which reads a wired pad through the device Windows makes for it and
 * writes nothing to it, it cannot, so Vibrate chooses the pad's Gamepad API reading there
 * (PadTools.svelte). */
export function xboxMotorsShow(info: Pick<DeviceInfo, 'recording'>, plays: boolean): boolean {
  return info.recording === undefined && plays;
}
