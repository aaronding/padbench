// The DualSense and the DualShock 4, drawn as themselves (docs/plan.md, Controller drawings): each
// pad's real outline and parts, in padbench's own SVG and the colours every drawing has, with no
// logo or wordmark of Sony's, so the PS button is plain. One component, SonyPad.svelte, draws both
// from this table, as Pad.svelte draws the label sets' pads from pads.ts. Only the drawings load
// it, after the page has painted; where each sits on the stage, skins.ts says.

import type { Half, Point } from './shapes';
import type { SonySkin } from './sony';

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
  /** The body's right half, from the top centre round to the bottom centre, through which a
   * curve with no corners runs. */
  outline: Half;
  /** Where the DualSense's shell's parts meet, on the right: a line from beside the light bar,
   * under the bezel, down to the grip's tip, on the outline. The left mirrors it. */
  seam?: Half;
  /** The right shoulder button and trigger, each a closed curve through its points, with where
   * its label sits; the left ones mirror them. Both are behind the body: only what stands above
   * its top edge shows. The trigger stands behind the shoulder too, and `base` is the shoulder's
   * top at the trigger's label, where the trigger starts to show (see triggerFill in shapes.ts). */
  shoulder: { outline: Half; label: Point };
  trigger: { outline: Half; label: Point; base: number };
  touchpad: Touchpad;
  /** The DualSense's bezel: the touchpad's shape, larger, under it. The light bar's strips lie in
   * its sides, and the player lights on its lip, under the touchpad's lower edge. */
  bezel?: Touchpad;
  /** The light bar: a strip along the touchpad's right side, as a curve through these points,
   * turning round its lower corner, mirrored on its left, and fading out from `fade`'s first
   * height to its second, as the pad's light does into the clear lip; or a strip across the
   * touchpad's top, where a DualShock 4 shows it. */
  light: { side: Half; fade: readonly [number, number] } | { top: readonly [Point, Point] };
  /** The DualSense's five player lights, in a row on the bezel's lip: their height, each one's
   * place across from the pad's middle, from the left, and each one's size. */
  players?: { y: number; at: readonly number[]; width: number; height: number };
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
}

export const SONY_PADS: Record<SonySkin, SonyPad> = {
  // Its proportions measured from the pad, its outline through landmarks placed by hand: the long
  // grips, flaring out to their widest low down, the wide, nearly flat edge between them, and the
  // seams where the shell's parts meet. The light bar runs along both sides of the touchpad and
  // round its lower corners, in a bezel with the player lights on its lip.
  dualsense: {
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
      [398.5, 140],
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
    // The touchpad's top arches a little above the shell's edge, as the pad's does, and the
    // bezel's top runs along the same arch out to its corners, so only the touchpad's shows. The
    // bezel is a band of one width round the touchpad's sides and bottom.
    touchpad: {
      x: 190,
      y: 47,
      width: 220,
      height: 120.5,
      narrow: 19,
      radius: 8,
      foot: 26,
      crown: 6
    },
    bezel: {
      x: 181.5,
      y: 47,
      width: 237,
      height: 130.5,
      narrow: 19,
      radius: 8,
      foot: 34.5,
      crown: 7.04
    },
    light: {
      side: [
        [414.4, 61],
        [408.6, 85],
        [403.7, 106],
        [398.8, 127],
        [395.25, 142.25],
        [390.6, 155.5],
        [384.1, 164.9],
        [375.6, 170.6],
        [365, 172.5]
      ],
      fade: [138, 170]
    },
    // Measured from photographs of the pad lit: the middle light, the inner pair close beside it
    // and the outer pair far out towards the lip's corners.
    players: { y: 172.5, at: [-59, -18.5, 0, 18.5, 59], width: 9, height: 2.5 },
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
    mute: { x: 300, y: 256.5, width: 27, height: 6.5, tilt: 0 }
  },

  // Traced from a front photograph of the second model, whose body, at the published width, comes
  // to the published 162 by 98 mm: the shell rising under L1 and R1, which stand about 3 mm above
  // it, the shorter grips, and the bottom edge bulging under each stick. The d-pad and the face
  // buttons each sit in a round well, Share and Options stand upright beside the touchpad, the
  // light bar shows as a strip across the touchpad's top, the speaker's holes are in rows of five,
  // four and three, and the PS button is level with the sticks.
  'dualshock-4': {
    outline: [
      [300, 55],
      [377, 55],
      [413.5, 56],
      [433, 53],
      [450.5, 50],
      [481, 49.5],
      [504.5, 51],
      [515.5, 56],
      [526.5, 72],
      [540, 97.5],
      [550, 128],
      [561.5, 171],
      [570, 207.5],
      [577, 244.5],
      [582, 281],
      [582.5, 318],
      [578.5, 348.5],
      [568.5, 368.5],
      [553.5, 382.5],
      [535, 390],
      [515.5, 390.5],
      [499.5, 386],
      [486, 374.5],
      [473, 355.5],
      [460, 331],
      [448, 302.5],
      [439.5, 278],
      [432.5, 267.5],
      [423.5, 269.5],
      [407.5, 277],
      [389, 280],
      [370.5, 276],
      [355, 267],
      [340, 264.5],
      [300, 264.5]
    ],
    shoulder: {
      outline: [
        [436.5, 82],
        [437, 54.5],
        [439.5, 43.5],
        [448.5, 40],
        [461.5, 38],
        [476, 38],
        [491, 39.5],
        [501, 43.5],
        [508.5, 49.5],
        [513, 82],
        [487, 92.5],
        [456.5, 88.5]
      ],
      label: [470, 43.5]
    },
    trigger: {
      outline: [
        [507, 52],
        [503, 28],
        [488, 13],
        [466, 9],
        [448, 14.5],
        [441, 30],
        [442, 46],
        [470, 48]
      ],
      label: [473, 24.5],
      base: 38
    },
    touchpad: { x: 207, y: 76, width: 186, height: 86, narrow: 0, radius: 3, foot: 6.5 },
    light: {
      top: [
        [221, 73],
        [379, 73]
      ]
    },
    motor: { x: 519, y: 330, coil: false },
    speaker: { y: 177, rows: [5, 4, 3], across: 10.3, down: 7.5, r: 2.1 },
    dpad: { x: 122.5, y: 142.5, scale: 0.84, well: 65 },
    face: { x: 477.5, y: 142.5, spread: 41.5, r: 18, well: 65 },
    sticks: [
      [208.5, 221.5],
      [391.5, 221.5]
    ],
    guide: { x: 300, y: 223, r: 13.5 },
    start: { x: 417, y: 85.5, width: 17, height: 29, tilt: 0 },
    printed: false
  }
};
