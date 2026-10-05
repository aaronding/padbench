// The pads drawn as themselves (docs/plan.md, Controller drawings): the DualSense, the DualShock 4,
// the Switch Pro Controller, and the Xbox One controller, the Xbox Wireless Controller of the
// Series X|S and the Elite Series 2, each in the real pad's shape, in padbench's own SVG, whatever
// the layout, so none has Layout in its pad tools. SonyPad.svelte draws the two Sony pads from the
// table in sony.ts, NintendoPad.svelte the Switch Pro Controller from the table in nintendo.ts,
// and XboxPad.svelte the three Xbox pads from the table in xbox.ts. Here: which pads are drawn so,
// and what the rest of the page needs of each drawing.

import { deviceKey, type DeviceInfo } from '$lib/input/contract';
import type { LabelSet } from '$lib/model/controls';
import { NONE, type Recognition } from '$lib/model/models';
import { NINTENDO_PADS } from './nintendo';
import { SONY_IDS, SONY_MODELS, SONY_PADS } from './sony';
import { XBOX_IDS, XBOX_MODELS, XBOX_PADS, XBOX_SKINS } from './xbox';

/** The pads drawn as themselves. */
export const SKINS = ['dualsense', 'dualshock-4', 'switch-pro', ...XBOX_SKINS] as const;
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

const drawing = (
  labels: LabelSet,
  { viewBox, status, margin }: Omit<Drawing, 'labels'>
): Drawing => ({ labels, viewBox, status, margin });

export const DRAWINGS: Record<Skin, Drawing> = {
  dualsense: drawing('playstation', SONY_PADS.dualsense),
  'dualshock-4': drawing('playstation', SONY_PADS['dualshock-4']),
  'switch-pro': drawing('nintendo', NINTENDO_PADS['switch-pro']),
  'xbox-one': drawing('xbox', XBOX_PADS['xbox-one']),
  'xbox-series': drawing('xbox', XBOX_PADS['xbox-series']),
  'xbox-elite-2': drawing('xbox', XBOX_PADS['xbox-elite-2'])
};

/** The skin each model padbench draws as itself is drawn in, by its id in web/models/. */
const BY_MODEL: Readonly<Record<string, Skin>> = {
  ...SONY_MODELS,
  'nintendo-switch-pro-controller': 'switch-pro',
  ...XBOX_MODELS
};

/** The ids that present as each: Sony's, the Switch Pro Controller's, which copies present too,
 * such as GameSir's G7 Pro 8K and GP2040-CE in their Switch modes, and Microsoft's. */
const BY_IDS: Readonly<Record<string, Skin>> = {
  ...SONY_IDS,
  '057e:2009': 'switch-pro',
  ...XBOX_IDS
};

/**
 * The pad a device is drawn as, if it is drawn as itself: the model it is recognised as, when that
 * is one of these; failing a model, what its ids present it as. A pad padbench knows is another
 * model, by the answer to "Which pad is this?" or by a name that settles it, is drawn as what it
 * is, and so is one answered "None of these", which says it is none of the models its ids
 * offered, the pad they belong to among them.
 */
export function skinOf(
  { vendor, product }: Pick<DeviceInfo, 'vendor' | 'product'>,
  known: Pick<Recognition, 'model'>,
  answer: string | undefined
): Skin | undefined {
  if (known.model) return BY_MODEL[known.model.id];
  if (answer === NONE || vendor === undefined || product === undefined) return undefined;
  return BY_IDS[deviceKey(vendor, product)];
}
