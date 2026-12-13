// The pads drawn as themselves (docs/plan.md, Controller drawings): the DualSense, the DualShock 4,
// the Switch Pro Controller, the Switch 2 Pro Controller, the Xbox One controller, the Xbox
// Wireless Controller of the Series X|S and the Elite Series 2, and Valve's Steam Controller, each
// in the real pad's shape, in padbench's own SVG, whatever the layout, so none has Layout in its
// pad tools. SonyPad.svelte draws the two Sony pads from the table in sony-pads.ts,
// NintendoPad.svelte the two Nintendo pads from the table in nintendo.ts, XboxPad.svelte the three
// Xbox pads from the table in xbox-pads.ts, and SteamPad.svelte the Steam Controller from
// steam-pad.ts, which only the drawings load. Here: which pads are drawn so, and what the rest of
// the page needs of each drawing, so it needs none of their tables.

import { deviceKey, type DeviceInfo } from '$lib/input/contract';
import type { LabelSet } from '$lib/model/controls';
import { NONE, type Recognition } from '$lib/model/models';
import { SONY_IDS, SONY_MODELS } from './sony';
import { STEAM_IDS, STEAM_MODELS, STEAM_SKIN } from './steam';
import { XBOX_IDS, XBOX_MODELS, XBOX_SKINS } from './xbox';

/** The pads drawn as themselves. */
export const SKINS = [
  'dualsense',
  'dualshock-4',
  'switch-pro',
  'switch-2-pro',
  ...XBOX_SKINS,
  STEAM_SKIN
] as const;
export type Skin = (typeof SKINS)[number];

/** What the page needs of a pad drawn as itself: the label set its drawing prints, by which the
 * page names its controls too; the box it is drawn in, as an SVG viewBox, which the stage sizes
 * it from; where the connection and battery sit, as a share of the box's height down from its
 * top, the middle of their line, between the shoulder buttons, above the top edge; and the share
 * of the box's width left empty beside the pad's top third, where the trigger meters stand. */
export interface Drawing {
  labels: LabelSet;
  viewBox: readonly [x: number, y: number, width: number, height: number];
  status: number;
  margin: number;
}

// The Xbox pads' box, which all three share.
const XBOX_BOX = [0, 0, 600, 424] as const;

export const DRAWINGS: Record<Skin, Drawing> = {
  dualsense: { labels: 'playstation', viewBox: [0, 0, 600, 424], status: 0.057, margin: 0.08 },
  'dualshock-4': { labels: 'playstation', viewBox: [0, 2, 600, 398], status: 0.068, margin: 0.075 },
  'switch-pro': { labels: 'nintendo', viewBox: [0, 0, 600, 440], status: 0.073, margin: 0.11 },
  'switch-2-pro': { labels: 'nintendo', viewBox: [0, 0, 600, 440], status: 0.073, margin: 0.12 },
  'xbox-one': { labels: 'xbox', viewBox: XBOX_BOX, status: 0.054, margin: 0.13 },
  'xbox-series': { labels: 'xbox', viewBox: XBOX_BOX, status: 0.056, margin: 0.13 },
  'xbox-elite-2': { labels: 'xbox', viewBox: XBOX_BOX, status: 0.054, margin: 0.13 },
  'steam-controller': { labels: 'xbox', viewBox: [0, 0, 600, 464], status: 0.054, margin: 0.09 }
};

/** The skin each model padbench draws as itself is drawn in, by its id in web/models/. */
const BY_MODEL: Readonly<Record<string, Skin>> = {
  ...SONY_MODELS,
  'nintendo-switch-pro-controller': 'switch-pro',
  'nintendo-switch-2-pro-controller': 'switch-2-pro',
  ...XBOX_MODELS,
  ...STEAM_MODELS
};

/** The ids that present as each: Sony's, the Switch Pro Controller's, which copies present too,
 * such as GameSir's G7 Pro 8K and GP2040-CE in their Switch modes, the Switch 2 Pro Controller's,
 * Microsoft's, and Valve's. */
const BY_IDS: Readonly<Record<string, Skin>> = {
  ...SONY_IDS,
  '057e:2009': 'switch-pro',
  '057e:2069': 'switch-2-pro',
  ...XBOX_IDS,
  ...STEAM_IDS
};

/**
 * The pad a device is drawn as, if it is drawn as itself: the model it is recognised as, when that
 * is one of these; failing a model, what its ids present it as, or with no ids, the model its
 * name presents it as. A pad padbench knows is another model, by the answer to "Which pad is
 * this?" or by a name that settles it, is drawn as what it is, and so is one answered "None of
 * these", which says it is none of the models its ids offered, the pad they belong to among them.
 */
export function skinOf(
  { vendor, product }: Pick<DeviceInfo, 'vendor' | 'product'>,
  known: Pick<Recognition, 'model' | 'presenting'>,
  answer: string | undefined
): Skin | undefined {
  const model = known.model ?? known.presenting;
  if (model) return BY_MODEL[model.id];
  if (answer === NONE || vendor === undefined || product === undefined) return undefined;
  return BY_IDS[deviceKey(vendor, product)];
}
