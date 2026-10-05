// The Xbox One controller, the Xbox Wireless Controller of the Series X|S and the Elite Series 2,
// drawn as themselves (docs/plan.md, Controller drawings): each pad's real outline and parts,
// traced from a front photograph of it and drawn in outlines as the DualSense is, in padbench's
// own SVG, with no logo or wordmark of Microsoft's, so the guide button carries the house every
// drawing's guide button carries. One component, XboxPad.svelte, draws all three from this table,
// as SonyPad.svelte draws the two Sony pads from sony.ts; which pads are drawn as themselves,
// skins.ts says.

import type { Half, Point } from './shapes';

/** The Xbox pads drawn as themselves. */
export const XBOX_SKINS = ['xbox-one', 'xbox-series', 'xbox-elite-2'] as const;
export type XboxSkin = (typeof XBOX_SKINS)[number];

/** Whether a pad drawn as itself is one of these. */
export function isXbox(skin: string): skin is XboxSkin {
  return (XBOX_SKINS as readonly string[]).includes(skin);
}

/** A small part, a pill lying flat: its centre and its size. */
type Pill = { x: number; y: number; width: number; height: number };

/** A back paddle's tab, below the right grip along its inner edge: its centre, and how far it is
 * turned with the edge, in degrees clockwise. */
type Tab = { x: number; y: number; tilt: number };

export interface XboxPad {
  /** The box it is drawn in, as an SVG viewBox. */
  viewBox: readonly [x: number, y: number, width: number, height: number];
  /** The body's right half, from the top centre round to the bottom centre, through which a
   * curve with no corners runs. Under RB its top edge follows RB's lower edge, so that RB shows
   * as much of itself as on the pad, and dips where RB's inner end wraps over the top. */
  outline: Half;
  /** The right bumper and trigger, each a closed curve through its points, with where its label
   * sits; the left ones mirror them. Both are behind the body: only what stands above its top edge
   * shows, and the trigger, which a photograph from the front hides behind the bumper, stands
   * behind the bumper too, so it fills from behind it (see triggerFill in shapes.ts): `base` is
   * the bumper's top at the trigger's label. */
  shoulder: { outline: Half; label: Point };
  trigger: { outline: Half; label: Point; base: number };
  /** The sticks' centres, left first. */
  sticks: readonly [Point, Point];
  /** The d-pad's centre, its kind and its size: the One's cross in a round well of `well`'s
   * radius, or a cross on a round plate, as the Series' and the Elite's are. */
  dpad: { x: number; y: number; kind: 'cross' | 'disc'; scale: number; well?: number };
  /** The face buttons' centre, how far each sits from it, and their radius. */
  face: { x: number; y: number; spread: number; r: number };
  /** The guide button, in the nose of the face. */
  guide: { x: number; y: number; r: number };
  /** Menu, round; View mirrors it. */
  start: { x: number; y: number; r: number };
  /** The Series' Share, a pill under the guide button. */
  share?: Pill;
  /** The Elite's profile button, a pill under the guide button, whose presses no source reports,
   * so it is drawn as a part and never lights. */
  profile?: Pill;
  /** The Elite's three profile lights, short bars in a column right of the d-pad: their middle,
   * each one's height down the column, and their size. padbench cannot read the profile, so they
   * are drawn unlit. */
  profiles?: { x: number; y: readonly number[]; width: number; height: number };
  /** The marks printed round the Elite's d-pad, sixteen at even steps from straight up, between
   * these radii from its centre; the four on its directions reach `long`. */
  ticks?: { inner: number; outer: number; long: number };
  /** Where the face's top edge dips under the guide button: its right half, from the middle out
   * to beyond the body's top edge under RB, which clips it. The left mirrors it. */
  nose?: Half;
  /** The edge of the Elite's rubber grip, on the right: from beyond the outline where RB ends,
   * down the outer edge and across the handle to beyond its inner edge, which the body clips. */
  grip?: Half;
  /** The Elite's back paddles, P1 the upper and P2 the lower on the right, which P3 and P4
   * mirror on the left: tabs below the grip along its inner edge, as every drawing's paddles. */
  paddles?: { upper: Tab; lower: Tab };
  /** The right motor's centre, in the right grip, which the drawing shows while Vibrate tests
   * them, the left mirroring it: a spinning motor, as an Xbox pad's are. */
  motor: Point;
  /** The right trigger's motor's centre, which the drawing shows while the motor test plays it,
   * the left mirroring it: on the part of the trigger above its bumper, beside its label, drawn as
   * TRIGGER_MOTOR says. */
  triggerMotor: Point;
  /** Where the connection and battery sit, as a share of the box's height down from its top: the
   * middle of their line, between LB and RB, above the top edge. */
  status: number;
  /** The share of the box's width left empty on each side of the pad's top third, beside its
   * triggers, where their meters stand on the stage. */
  margin: number;
}

/** How the trigger motors are drawn on these pads: at half a grip motor's size, the most a
 * trigger leaves room for above its bumper, and turned as the bumper's top edge slopes there. */
export const TRIGGER_MOTOR = { scale: 0.5, tilt: 22.5 } as const;

/** The box each is drawn in. */
const BOX = [0, 0, 600, 424] as const;

export const XBOX_PADS: Record<XboxSkin, XboxPad> = {
  // Traced from a straight front photograph of the One S, the second model, at its published
  // 153 mm wide, and standing for the first model too, as their record does: the large bumpers,
  // which stand above the top edge and wrap over its corners, the grips flaring out low down, and
  // the face's top edge dipping under the large guide button. The d-pad is a cross in a round
  // well.
  'xbox-one': {
    viewBox: BOX,
    outline: [
      [300, 48.5],
      [340, 48.5],
      [370, 49.5],
      [379.5, 57],
      [414.5, 56],
      [459, 71.5],
      [480, 86],
      [496, 90],
      [510, 113.5],
      [520, 141],
      [530.5, 170],
      [539, 195.5],
      [548.5, 225],
      [560, 271.5],
      [565.5, 307.5],
      [566.5, 340.5],
      [557.5, 377],
      [541, 398],
      [517.5, 410.5],
      [509.5, 411.5],
      [502.5, 407.5],
      [494.5, 401],
      [482, 388.5],
      [460.5, 361],
      [434, 328.5],
      [427, 321.5],
      [416.5, 314],
      [395, 307.5],
      [356, 307],
      [329, 307],
      [300, 307]
    ],
    shoulder: {
      outline: [
        [372.5, 59],
        [374.5, 49],
        [383.5, 45],
        [397, 38.5],
        [432, 44],
        [465.5, 56.5],
        [480.5, 67.5],
        [488.5, 82],
        [495, 89.5],
        [491, 114.5],
        [487.5, 117],
        [463.5, 100],
        [430.5, 86.5],
        [395.5, 81],
        [385, 83],
        [377, 82],
        [373, 72.5],
        [372.5, 66.5]
      ],
      label: [428, 51]
    },
    trigger: {
      outline: [
        [400, 38],
        [403, 28],
        [410.5, 19.5],
        [432, 16],
        [452, 24.5],
        [467, 41],
        [474, 62],
        [473, 67.5],
        [458.5, 60.5],
        [438, 52.5],
        [416.5, 47.5],
        [401.5, 45.5]
      ],
      label: [432, 30],
      base: 44
    },
    sticks: [
      [161.5, 140],
      [372, 221.5]
    ],
    dpad: { x: 229, y: 228.5, kind: 'cross', scale: 0.83, well: 45.5 },
    face: { x: 439.5, y: 141.5, spread: 36.5, r: 15.5 },
    guide: { x: 300, y: 86.5, r: 20.5 },
    start: { x: 339.5, y: 140, r: 9 },
    nose: [
      [300, 115],
      [321.5, 114.5],
      [339, 112],
      [348.5, 109.5],
      [355.5, 104],
      [366, 93.5],
      [375, 83],
      [384, 72],
      [395, 61.5],
      [408.5, 56],
      [413.5, 53.5]
    ],
    motor: [506, 340],
    triggerMotor: [452, 42.5],
    status: 0.054,
    margin: 0.13
  },

  // Traced from a straight front photograph of the pad, whose outline at its published 153 mm wide
  // comes to its published 102 mm deep, with RB and LB standing about 4 mm above its top edge: the
  // smaller bumpers, the face running flat up to the top edge with the guide button on it, Share
  // under the guide button, and the d-pad a cross on a round plate.
  'xbox-series': {
    viewBox: BOX,
    outline: [
      [300, 48],
      [331, 48],
      [381, 48],
      [393.5, 51],
      [416, 54],
      [439, 58],
      [460, 64.5],
      [470, 69.5],
      [480, 77.5],
      [491.5, 85.5],
      [506.5, 115.5],
      [519.5, 147.5],
      [531, 179.5],
      [545.5, 225.5],
      [560, 279.5],
      [566.5, 322],
      [566.5, 331],
      [566.5, 339.5],
      [558.5, 373],
      [541.5, 396],
      [513.5, 408],
      [506.5, 405],
      [494.5, 396],
      [464.5, 364],
      [437.5, 328.5],
      [415.5, 311],
      [399, 305],
      [348, 304],
      [323, 304],
      [300, 304]
    ],
    shoulder: {
      outline: [
        [384.5, 57.5],
        [386, 46],
        [404, 38],
        [435.5, 41.5],
        [464.5, 54],
        [480, 68],
        [486, 77],
        [492, 86],
        [489.5, 107],
        [487, 111.5],
        [483, 106],
        [468.5, 94.5],
        [439, 84],
        [407.5, 79],
        [387, 75.5],
        [384.5, 65]
      ],
      label: [428, 48]
    },
    trigger: {
      outline: [
        [400, 38.5],
        [402.5, 29],
        [410.5, 19.5],
        [432, 16],
        [452.5, 25],
        [467, 41.5],
        [474, 62.5],
        [472.5, 67],
        [459.5, 58],
        [438.5, 49.5],
        [417, 45],
        [400.5, 45]
      ],
      label: [432, 28.5],
      base: 40.5
    },
    sticks: [
      [163, 138.5],
      [371, 220.5]
    ],
    dpad: { x: 230, y: 229, kind: 'disc', scale: 0.86 },
    face: { x: 437.5, y: 140.5, spread: 36, r: 16 },
    guide: { x: 300, y: 85, r: 17.5 },
    start: { x: 339.5, y: 138.5, r: 10.5 },
    share: { x: 300, y: 167.5, width: 25, height: 12 },
    motor: [505, 338],
    triggerMotor: [452, 40.5],
    status: 0.056,
    margin: 0.13
  },

  // Traced from a straight front photograph of the pad at the same 153 mm wide, which its face
  // buttons' spacing, the same as on the other two, bears out: an outline and bumpers close to the
  // One's, the rubber grips, whose edge runs down each grip's outer side and across its handle, the d-pad a
  // dish on its plate with sixteen marks round it, the three profile lights beside it, and the
  // profile button under the guide button. The paddles, on its back, show below the grips.
  'xbox-elite-2': {
    viewBox: BOX,
    outline: [
      [300, 48],
      [334, 48],
      [360, 48.5],
      [371.5, 48],
      [381.5, 57],
      [413.5, 54.5],
      [455.5, 66.5],
      [482, 84],
      [492.5, 85.5],
      [505.5, 101],
      [509.5, 110.5],
      [518.5, 134.5],
      [530, 166],
      [542, 202.5],
      [548, 222],
      [558.5, 263],
      [562.5, 281.5],
      [566, 314],
      [566, 337.5],
      [559.5, 368],
      [552.5, 382],
      [537.5, 398],
      [510.5, 410.5],
      [503.5, 407],
      [495, 400.5],
      [476, 381],
      [446, 342.5],
      [434, 329.5],
      [428, 326.5],
      [421.5, 320],
      [416, 314.5],
      [407.5, 309.5],
      [395, 308],
      [356, 307.5],
      [329, 307.5],
      [300, 307.5]
    ],
    shoulder: {
      outline: [
        [372, 58],
        [374, 49],
        [383, 44.5],
        [397, 38.5],
        [431.5, 43],
        [464, 55],
        [480.5, 66.5],
        [487, 80],
        [492, 86],
        [490.5, 105],
        [489.5, 113],
        [484.5, 111.5],
        [461, 95],
        [428.5, 83],
        [407, 80],
        [393.5, 81.5],
        [377.5, 81.5],
        [373, 74],
        [372, 64.5]
      ],
      label: [428, 50]
    },
    trigger: {
      outline: [
        [400, 38],
        [403, 28],
        [410.5, 19.5],
        [432, 15.5],
        [452, 24],
        [467, 40.5],
        [474, 61],
        [473, 66.5],
        [459, 59.5],
        [438, 52],
        [416.5, 47],
        [401.5, 45.5]
      ],
      label: [432, 29.5],
      base: 43
    },
    sticks: [
      [161, 139.5],
      [371, 222.5]
    ],
    dpad: { x: 227, y: 229, kind: 'disc', scale: 0.9 },
    face: { x: 440.5, y: 141.5, spread: 36, r: 14.5 },
    guide: { x: 300, y: 86.5, r: 19.5 },
    start: { x: 338, y: 141.5, r: 10.5 },
    profile: { x: 300, y: 169, width: 24, height: 9 },
    profiles: { x: 300, y: [219.5, 228, 236.5], width: 12, height: 3 },
    ticks: { inner: 48, outer: 52.5, long: 55 },
    nose: [
      [300, 115],
      [322, 114.5],
      [339.5, 113.5],
      [348.5, 112],
      [358, 107.5],
      [366.5, 99.5],
      [374, 90.5],
      [382.5, 80],
      [391.5, 69],
      [402.5, 62],
      [410.5, 56.5],
      [414, 53]
    ],
    grip: [
      [494, 85],
      [504, 117.5],
      [512, 144],
      [517.5, 171],
      [512, 182.5],
      [493, 198],
      [473.5, 213.5],
      [454, 229],
      [435, 248],
      [420, 267],
      [412.5, 286.5],
      [410.5, 302],
      [408.5, 316]
    ],
    paddles: {
      upper: { x: 434, y: 353, tilt: 47.5 },
      lower: { x: 465, y: 387, tilt: 47.5 }
    },
    motor: [506, 340],
    triggerMotor: [452.5, 42.5],
    status: 0.054,
    margin: 0.13
  }
};

/** Each Xbox pad drawn as itself, by the id of the model in web/models/. */
export const XBOX_MODELS: Readonly<Record<string, XboxSkin>> = {
  'microsoft-xbox-one-controller': 'xbox-one',
  'microsoft-xbox-wireless-controller': 'xbox-series',
  'microsoft-xbox-elite-series-2': 'xbox-elite-2'
};

/** The ids that present as each, Microsoft's own: the One's over USB, the first model's and the
 * One S's, and the One S's over Bluetooth; the Series' and the Elite's over USB and Bluetooth;
 * and the device Windows makes for any pad on its Xbox driver, `045e:02ff`, which presents as the
 * One, as the pad is drawn until the player says which it is. Not the One S's first Bluetooth id,
 * `045e:02e0`, which 8BitDo's pads present too (see web/models/overrides.json): a genuine pad has
 * moved off it with its firmware, so a pad that still presents it is more often a copy. */
export const XBOX_IDS: Readonly<Record<string, XboxSkin>> = {
  '045e:02d1': 'xbox-one',
  '045e:02dd': 'xbox-one',
  '045e:02ea': 'xbox-one',
  '045e:02fd': 'xbox-one',
  '045e:0b20': 'xbox-one',
  '045e:02ff': 'xbox-one',
  '045e:0b12': 'xbox-series',
  '045e:0b13': 'xbox-series',
  '045e:0b00': 'xbox-elite-2',
  '045e:0b05': 'xbox-elite-2',
  '045e:0b22': 'xbox-elite-2'
};
