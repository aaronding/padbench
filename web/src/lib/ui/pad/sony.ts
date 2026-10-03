// The DualSense and the DualShock 4, drawn as themselves (docs/plan.md, Controller drawings): each
// pad's real outline and parts, in padbench's own SVG and the colours every drawing has, with no
// logo or wordmark of Sony's, so the PS button is plain. One component, SonyPad.svelte, draws both
// from this table, as Pad.svelte draws the label sets' pads from pads.ts. Which pads are drawn so,
// and which present as one for the PlayStation stage, is decided here too.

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

/**
 * A touchpad, or the bezel round one: its top edge's left end and its middle's height, its width,
 * its height from that middle, and how much shorter its bottom edge is at each end. Its top edge's
 * ends sit `crown` lower than its middle, so it follows the body's top edge; its top corners have
 * the radius `radius`, and its bottom ones `foot`, or `radius` too.
 */
export type Touchpad = {
  x: number;
  y: number;
  width: number;
  height: number;
  narrow: number;
  radius: number;
  foot?: number;
  crown?: number;
};

export interface SonyPad {
  /** The box it is drawn in, as an SVG viewBox. */
  viewBox: readonly [x: number, y: number, width: number, height: number];
  /** The body's right half, from the top centre round to the bottom centre, through which a
   * curve with no corners runs. */
  outline: Half;
  /** Where the DualSense's shell's parts meet, on the right: a line from beside the light bar,
   * under the bezel, down to the grip's tip, on the outline. The left mirrors it. */
  seam?: Half;
  /** The right shoulder button and trigger, each a closed curve through its points, with where
   * its label sits; the left ones mirror them. Both are behind the body: only what stands above
   * its top edge shows. The trigger stands behind the shoulder too, and `base` is the shoulder's
   * top at the trigger's label, where the trigger starts to show (see triggerFill). */
  shoulder: { outline: Half; label: Point };
  trigger: { outline: Half; label: Point; base: number };
  touchpad: Touchpad;
  /** The DualSense's bezel: the touchpad's shape, larger, under it. The light bar's strips lie in
   * its sides, and the player lights on its lip, under the touchpad's lower edge. */
  bezel?: Touchpad;
  /** The light bar: a strip along the touchpad's right side, as a curve through these points,
   * which may turn round its lower corner, mirrored on its left; or a strip along the top edge
   * between the shoulders. */
  light: { side: Half } | { top: readonly [Point, Point] };
  /** The DualSense's five player lights, in a row on the bezel's lip: their centre, the space
   * between them, and each one's size. */
  players?: { y: number; spacing: number; width: number; height: number };
  /** The right motor's centre, in the right grip, which the drawing shows while Vibrate tests
   * them, the left mirroring it; and whether it is a voice coil, as a DualSense's are, rather than
   * a spinning motor. */
  motor: { x: number; y: number; coil: boolean };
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
  // Its proportions measured from the pad, its outline through landmarks placed by hand: the long
  // grips, flaring out to their widest low down, the wide, nearly flat edge between them, and the
  // seams where the shell's parts meet. The light bar runs along both sides of the touchpad and
  // round its lower corners, in a bezel with the player lights on its lip.
  dualsense: {
    viewBox: [0, 0, 600, 424],
    outline: [
      [300, 49],
      [350, 49],
      [420, 56.5],
      [475, 61.5],
      [513, 70],
      [524.5, 80],
      [533.5, 100],
      [549, 140],
      [563, 182],
      [573, 230],
      [578, 280],
      [579, 315],
      [575.5, 352],
      [567, 382],
      [552.5, 401.5],
      [530, 411],
      [508, 412.5],
      [496, 404],
      [471, 350],
      [453.5, 302],
      [438, 288],
      [418, 283],
      [360, 284.5],
      [300, 285.5]
    ],
    seam: [
      [401.5, 140],
      [405, 161],
      [416, 179],
      [433, 199.5],
      [451, 225.5],
      [467.5, 254],
      [481.5, 282],
      [493, 310],
      [503, 336],
      [512, 361],
      [520, 385],
      [526.5, 400],
      [533, 410.5]
    ],
    shoulder: {
      outline: [
        [437.5, 68],
        [438.5, 50],
        [445, 45],
        [460, 43.5],
        [476, 44.5],
        [492, 50],
        [505, 57],
        [516, 74],
        [495, 78],
        [460, 75]
      ],
      label: [471, 53]
    },
    trigger: {
      outline: [
        [509, 49],
        [506, 29],
        [490, 12.5],
        [466, 8],
        [447, 14],
        [439.5, 31],
        [440.5, 47.5],
        [472, 49.5]
      ],
      label: [473, 29],
      base: 44
    },
    touchpad: {
      x: 190,
      y: 50.5,
      width: 220,
      height: 117,
      narrow: 19,
      radius: 8,
      foot: 20,
      crown: 5
    },
    bezel: {
      x: 181.5,
      y: 50.5,
      width: 237,
      height: 127,
      narrow: 19,
      radius: 8,
      foot: 25,
      crown: 8
    },
    light: {
      side: [
        [414, 61],
        [404.5, 104],
        [396, 146],
        [390.5, 163],
        [378, 172]
      ]
    },
    players: { y: 172.5, spacing: 8, width: 4, height: 2.5 },
    motor: { x: 530, y: 338, coil: true },
    speaker: { y: 190.5, rows: [5, 4], across: 10.5, down: 6.5, r: 2 },
    dpad: { x: 126, y: 150.5, scale: 0.82 },
    face: { x: 474, y: 150.5, spread: 41, r: 18 },
    sticks: [
      [210, 226.5],
      [390, 226.5]
    ],
    guide: { x: 300, y: 226, r: 13.5 },
    start: { x: 431, y: 91, width: 11.5, height: 23, tilt: 9.5 },
    printed: true,
    mute: { x: 300, y: 256.5, width: 27, height: 6.5, tilt: 0 },
    status: 0.705
  },

  // Shorter grips, L1 and R1 as humps above the top edge, the d-pad and face buttons each in a
  // round well, a wide flat touchpad, and the light bar along the top edge between the shoulders.
  'dualshock-4': {
    viewBox: [0, 2, 600, 398],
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
        [436, 68],
        [437, 47],
        [444, 41],
        [461, 39.5],
        [480, 41],
        [497, 47],
        [510, 56],
        [521, 75],
        [495, 82],
        [460, 76]
      ],
      label: [470, 50]
    },
    trigger: {
      outline: [
        [508, 52],
        [504, 28],
        [488, 13],
        [465, 9],
        [447, 14.5],
        [440, 30],
        [441, 46],
        [470, 48]
      ],
      label: [473, 27],
      base: 40
    },
    touchpad: { x: 208.5, y: 59.5, width: 183, height: 83, narrow: 2, radius: 5.5 },
    light: {
      top: [
        [205.5, 53],
        [394.5, 53]
      ]
    },
    motor: { x: 497, y: 335, coil: false },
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
    status: 0.74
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

/** How far under its lowest point a trigger's curve may bulge, which its fill's block starts
 * below. */
const BULGE = 8;

/**
 * The right trigger's fill, which the left mirrors. A trigger stands behind its shoulder, so its
 * fill rises from behind the shoulder, in the shoulder's shape, and all of the trigger that shows
 * fills from the first pull: the shoulder, and a block across the trigger that starts under its
 * curve and above the shoulder's bottom edge, so the two leave no gap, rise together by the
 * pull's share of `reach`, from the shoulder's top at the trigger's label to the trigger's top.
 */
export function triggerFill({ trigger }: SonyPad): {
  x: number;
  y: number;
  width: number;
  reach: number;
} {
  const xs = trigger.outline.map(([x]) => x);
  const ys = trigger.outline.map(([, y]) => y);
  return {
    x: Math.min(...xs),
    y: Math.max(...ys) + BULGE,
    width: Math.max(...xs) - Math.min(...xs),
    reach: trigger.base - Math.min(...ys)
  };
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
