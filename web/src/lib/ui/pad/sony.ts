// The DualSense and the DualShock 4, drawn as themselves (docs/plan.md, Controller drawings): each
// pad's real outline, parts and colours, in padbench's own SVG, with no logo or wordmark of Sony's,
// so the PS button is plain. One component, SonyPad.svelte, draws both from this table, as Pad.svelte
// draws the label sets' pads from pads.ts. Which pads are drawn so, and which present as one for
// the PlayStation stage, is decided here too.

import { deviceKey, type DeviceInfo } from '$lib/input/contract';
import { NONE, type Recognition } from '$lib/model/models';

/** The pads drawn as themselves. */
export const SKINS = ['dualsense', 'dualshock-4'] as const;
export type Skin = (typeof SKINS)[number];

type Point = readonly [x: number, y: number];
/** A right half, or a right part: points along it, which the left mirrors about x = 300. */
type Half = readonly Point[];

/** A small button: a pill, standing, leaning `tilt` degrees clockwise. */
type Pill = { x: number; y: number; width: number; height: number; tilt: number };

export interface SonyPad {
  /** The box it is drawn in, as an SVG viewBox. */
  viewBox: readonly [x: number, y: number, width: number, height: number];
  /** The body's right half, from the top centre round to the bottom centre, through which a
   * curve with no corners runs. */
  outline: Half;
  /** The DualSense's black core: its right half, from the top centre round the right stick and
   * past the outline's inner edge to below the bottom centre, where the body's outline cuts it. */
  core?: Half;
  /** The right shoulder button and trigger, each a closed curve through its points, with where
   * its label sits; the left ones mirror them. */
  shoulder: { outline: Half; label: Point };
  trigger: { outline: Half; label: Point };
  /** The touchpad: its top edge's left end, its width, its height, how much shorter its bottom
   * edge is at each end, and its corners' radius. */
  touchpad: { x: number; y: number; width: number; height: number; narrow: number; radius: number };
  /** The light bar: along the touchpad's right side, as a curve from, through and to these
   * points, mirrored on its left; or along the top edge between the shoulders. */
  light: { side: readonly [Point, Point, Point] } | { top: readonly [Point, Point] };
  /** The DualSense's five player lights, in a row under the touchpad's lower edge: their centre,
   * the space between them, and each one's size. */
  players?: { y: number; spacing: number; width: number; height: number };
  /** The speaker grille: rows of holes, centred, from `y` down, with how many in each. */
  speaker: { y: number; rows: readonly number[]; across: number; down: number; r: number };
  /** The d-pad's centre and size; on a DualShock 4 it sits in a round well of `well`'s radius. */
  dpad: { x: number; y: number; scale: number; well?: number };
  /** The face buttons' centre, how far each sits from it, their radius, and their well on a
   * DualShock 4. Their symbols' colours are the drawing's styles'. */
  face: { x: number; y: number; spread: number; r: number; well?: number };
  /** The sticks' centres, left first. */
  sticks: readonly [Point, Point];
  /** The PS button, plain. */
  guide: { x: number; y: number; r: number };
  /** Create or Share, and Options, the right one given; and whether their icons are printed
   * beside them, as a DualSense's are. */
  start: Pill;
  printed: boolean;
  /** The DualSense's Mute, a slim bar under the PS button. */
  mute?: Pill;
  /** Where the connection and battery sit, as a share of the box's height down from its top:
   * just under the bottom edge between the grips. */
  status: number;
}

export const SONY_PADS: Record<Skin, SonyPad> = {
  // White, with a black core between the grips, around the sticks; the light bar curves along
  // both sides of the touchpad, with the player lights under its lower edge.
  dualsense: {
    viewBox: [0, 0, 600, 430],
    outline: [
      [300, 49],
      [408.5, 49],
      [464.5, 55],
      [517, 68.5],
      [552, 89.5],
      [571.5, 128],
      [578.5, 177],
      [578.5, 226],
      [571.5, 282],
      [559, 338],
      [543.5, 383.5],
      [520.5, 410],
      [489, 417],
      [457.5, 410],
      [438.5, 387],
      [424.5, 355.5],
      [405, 327.5],
      [373.5, 310],
      [335, 303],
      [300, 301.5]
    ],
    core: [
      [300, 170],
      [391, 170],
      [417.5, 179],
      [440, 201.5],
      [452.5, 233],
      [450.5, 268],
      [438.5, 299.5],
      [421, 329.5],
      [398, 346],
      [300, 348]
    ],
    shoulder: {
      outline: [
        [520.5, 63.5],
        [485.5, 46],
        [436.5, 40],
        [405, 42],
        [401.5, 55],
        [436.5, 54.5],
        [482, 61],
        [513.5, 77.5]
      ],
      label: [454, 51.5]
    },
    trigger: {
      outline: [
        [513.5, 44],
        [503, 19.5],
        [475, 4],
        [440, 2],
        [415.5, 11],
        [408.5, 33.5],
        [412, 46]
      ],
      label: [461, 23]
    },
    touchpad: { x: 193.5, y: 53, width: 213, height: 115.5, narrow: 14, radius: 7.5 },
    light: {
      side: [
        [414, 58],
        [413.5, 114],
        [397.5, 154.5]
      ]
    },
    players: { y: 161, spacing: 8, width: 3.5, height: 2.5 },
    speaker: { y: 187.5, rows: [7, 5, 3], across: 6, down: 5.6, r: 1.5 },
    dpad: { x: 125, y: 156, scale: 0.85 },
    face: { x: 475, y: 156, spread: 36.75, r: 18 },
    sticks: [
      [218, 243.5],
      [382, 243.5]
    ],
    guide: { x: 300, y: 252.5, r: 15 },
    start: { x: 424, y: 88, width: 11, height: 26.5, tilt: 8 },
    printed: true,
    mute: { x: 300, y: 282.5, width: 32, height: 8.5, tilt: 0 },
    status: 0.735
  },

  // Black, with shorter grips, the d-pad and face buttons each in a round well, a wide flat
  // touchpad, and the light bar along the top edge between the shoulders.
  'dualshock-4': {
    viewBox: [0, 8, 600, 392],
    outline: [
      [300, 51.5],
      [391, 51.5],
      [461, 56.5],
      [517, 68.5],
      [555.5, 93],
      [575, 135],
      [582, 184],
      [578.5, 236.5],
      [566, 296],
      [548.5, 345],
      [526, 376.5],
      [494.5, 387],
      [463, 378.5],
      [443.5, 354],
      [428, 320.5],
      [407, 296],
      [370, 284],
      [335, 280.5],
      [300, 280]
    ],
    shoulder: {
      outline: [
        [520.5, 70.5],
        [489, 52.5],
        [440, 45.5],
        [403.5, 47.5],
        [401, 61],
        [436.5, 61],
        [485.5, 68],
        [512, 84.5]
      ],
      label: [454, 57]
    },
    trigger: {
      outline: [
        [508.5, 51],
        [498, 28.5],
        [471.5, 16],
        [440, 15],
        [417.5, 23],
        [410.5, 40.5],
        [414, 49.5]
      ],
      label: [457.5, 31.5]
    },
    touchpad: { x: 208.5, y: 59.5, width: 183, height: 83, narrow: 2, radius: 5.5 },
    light: {
      top: [
        [205.5, 53],
        [394.5, 53]
      ]
    },
    speaker: { y: 198.5, rows: [6, 6, 6], across: 5.6, down: 5.25, r: 1.4 },
    dpad: { x: 116.5, y: 149, scale: 0.85, well: 47 },
    face: { x: 484, y: 149, spread: 36.75, r: 18, well: 55 },
    sticks: [
      [219.5, 233],
      [380.5, 233]
    ],
    guide: { x: 300, y: 254, r: 14.5 },
    start: { x: 414, y: 86, width: 10.5, height: 21, tilt: 12 },
    printed: false,
    status: 0.735
  }
};

/** The left counterpart of a point on the right. */
export function mirror([x, y]: Point): Point {
  return [600 - x, y];
}

/** A whole outline from its right half, the left mirrored after it, from the bottom centre back
 * up to the top. */
export function whole(right: Half): Point[] {
  return [...right, ...right.slice(1, -1).map(mirror).reverse()];
}

/** The skin each model padbench draws as itself is drawn in, by its id in web/models/. */
const BY_MODEL: Readonly<Record<string, Skin>> = {
  'sony-dualsense': 'dualsense',
  'sony-dualshock-4': 'dualshock-4'
};

/** The ids that present as each: Sony's own, the DualShock 4's first and second. */
const BY_IDS: Readonly<Record<string, Skin>> = {
  '054c:0ce6': 'dualsense',
  '054c:05c4': 'dualshock-4',
  '054c:09cc': 'dualshock-4'
};

type Ids = Pick<DeviceInfo, 'vendor' | 'product'>;

function byIds({ vendor, product }: Ids): Skin | undefined {
  return vendor === undefined || product === undefined
    ? undefined
    : BY_IDS[deviceKey(vendor, product)];
}

/**
 * The pad a device presents as, for the PlayStation stage (docs/plan.md, The stage): by its ids,
 * whoever made it, since a pad with those ids sends their reports and takes their output report;
 * or, for a pad that reports no ids, as in Safari, the model it is recognised as.
 */
export function presentsAs(device: Ids, known: Pick<Recognition, 'model'>): Skin | undefined {
  return byIds(device) ?? (known.model ? BY_MODEL[known.model.id] : undefined);
}

/**
 * The pad a device is drawn as, if it is drawn as itself: the model it is recognised as, when that
 * is a DualSense or a DualShock 4; failing a model, what its ids present it as. A pad padbench
 * knows is another model, by the answer to "Which pad is this?" or by a name that settles it, is
 * drawn as what it is, and so is one answered "None of these", which says it is none of the models
 * its ids offered, the pad they belong to among them.
 */
export function skinOf(
  device: Ids,
  known: Pick<Recognition, 'model'>,
  answer: string | undefined
): Skin | undefined {
  if (known.model) return BY_MODEL[known.model.id];
  return answer === NONE ? undefined : byIds(device);
}
