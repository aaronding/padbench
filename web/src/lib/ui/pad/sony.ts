// The DualSense and the DualShock 4, drawn as themselves (docs/plan.md, Controller drawings): which
// models and ids are drawn so, and which pads present as one for the PlayStation stage. Their
// drawings' table is in sony-pads.ts, which only the drawings load; which pads are drawn as
// themselves, skins.ts says.

import { deviceKey, type DeviceInfo } from '$lib/input/contract';
import type { Recognition } from '$lib/model/models';

/** The Sony pads drawn as themselves, which the PlayStation stage is for. */
export type SonySkin = 'dualsense' | 'dualshock-4';

/** Each Sony pad drawn as itself, by the id of the model in web/models/. */
export const SONY_MODELS: Readonly<Record<string, SonySkin>> = {
  'sony-dualsense': 'dualsense',
  'sony-dualshock-4': 'dualshock-4'
};

/** The ids that present as each: Sony's own, the DualShock 4's first and second. */
export const SONY_IDS: Readonly<Record<string, SonySkin>> = {
  '054c:0ce6': 'dualsense',
  '054c:05c4': 'dualshock-4',
  '054c:09cc': 'dualshock-4'
};

/**
 * The pad a device presents as, for the PlayStation stage (docs/plan.md, The stage): by its ids,
 * whoever made it, since a pad with those ids sends their reports and takes their output report;
 * or, for a pad that reports no ids, as in Safari, the model it is recognised as, or its name
 * presents it as. Only Sony's pads: a Switch Pro Controller is drawn as itself too, but gets
 * Nintendo's stage.
 */
export function presentsAs(
  { vendor, product }: Pick<DeviceInfo, 'vendor' | 'product'>,
  known: Pick<Recognition, 'model' | 'presenting'>
): SonySkin | undefined {
  const byIds =
    vendor === undefined || product === undefined
      ? undefined
      : SONY_IDS[deviceKey(vendor, product)];
  const model = known.model ?? known.presenting;
  return byIds ?? (model ? SONY_MODELS[model.id] : undefined);
}
