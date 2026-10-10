// What padbench can play or set on a pad, as its Controller tab lists them (docs/plan.md, Details
// panel): Vibrate, Light and Triggers, by what the pad presents as. A DualSense has all three; a
// DualShock 4 and the two Switch Pro Controllers have Vibrate and Light; an Xbox pad has Vibrate
// alone, since Windows runs its light; any other pad, Vibrate. Each is listed only where padbench
// can reach it: through the source reading the pad, or through WebHID, which choosing it on the pad
// would bring. What it cannot reach is not listed.

import type { Settable } from './pad-writes.svelte';
import type { SonySkin } from './pad/sony';
import type { NintendoPad } from './screen/nintendo';

/** The pads whose features are their own: those with a stage of their own (docs/plan.md, The
 * stage). */
export type FeaturePad = SonySkin | NintendoPad | 'xbox';

/** Each feature by the pad tool that runs it. */
export type Feature = 'vibrate' | 'light' | 'triggers';

/** How padbench reaches a feature: through the source reading the pad, or through WebHID. */
export type Reach = 'here' | 'webhid';

const FEATURES: Readonly<Record<FeaturePad, readonly Feature[]>> = {
  dualsense: ['vibrate', 'light', 'triggers'],
  'dualshock-4': ['vibrate', 'light'],
  'switch-pro': ['vibrate', 'light'],
  'switch-2-pro': ['vibrate', 'light'],
  xbox: ['vibrate']
};

/** The features a pad has, in the pad tools' order; any other pad's, Vibrate alone. */
export function featuresOf(pad: FeaturePad | undefined): readonly Feature[] {
  return pad ? FEATURES[pad] : ['vibrate'];
}

/** What a source must write for a feature on a pad: any one of them will do. */
export function settablesOf(feature: Feature, pad: FeaturePad | undefined): readonly Settable[] {
  switch (feature) {
    case 'vibrate':
      return ['rumble', 'triggerRumble'];
    case 'triggers':
      return ['triggers'];
    case 'light':
      if (pad === 'dualsense') return ['light', 'players'];
      if (pad === 'switch-pro') return ['players', 'home'];
      if (pad === 'switch-2-pro') return ['players'];
      return ['light'];
  }
}

/** The features a pad's Controller tab lists, each with how padbench reaches it, leaving out those
 * it cannot. */
export function listedFeatures(
  pad: FeaturePad | undefined,
  reach: (feature: Feature) => Reach | undefined
): { feature: Feature; reach: Reach }[] {
  return featuresOf(pad).flatMap((feature) => {
    const how = reach(feature);
    return how ? [{ feature, reach: how }] : [];
  });
}
