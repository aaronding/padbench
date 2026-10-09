// The Switch Pro Controller and the Switch 2 Pro Controller, drawn as themselves (docs/plan.md,
// Controller drawings): each real pad's outline and parts, traced from a front photograph of it
// and drawn in outlines as the DualSense is, in padbench's own SVG, with no logo or wordmark of
// Nintendo's, so Home carries the house every drawing's guide button carries. Their component,
// NintendoPad.svelte, draws them from this table.

import type { Family } from '$lib/model/models';
import type { Half, Point } from './shapes';

/** The Nintendo pads drawn as themselves. */
export type NintendoSkin = 'switch-pro' | 'switch-2-pro';

export interface NintendoPad {
  /** The body's right half, from the top centre round to the bottom centre, through which a
   * curve with no corners runs. Under R its top edge follows R's lower edge, so that R shows as
   * much of itself as on the pad. */
  outline: Half;
  /** Where the right grip meets the face, a seam from beyond the body's outer edge, which the body
   * clips: across the handle to beyond its inner edge, on the Switch Pro Controller; down the
   * face's side and round under it to the middle, where the left's meets it, on the Switch 2 Pro
   * Controller. The left mirrors it. */
  grip: Half;
  /** The right shoulder button and trigger, each a closed curve through its points, with where
   * its label sits; the left ones mirror them. Both are behind the body: only what stands above
   * its top edge shows, and the trigger stands behind the shoulder too. ZR only clicks, so it has
   * no fill. */
  shoulder: { outline: Half; label: Point };
  trigger: { outline: Half; label: Point };
  /** The sticks' centres, left first. */
  sticks: readonly [Point, Point];
  /** The d-pad's centre and size: a plain cross. */
  dpad: { x: number; y: number; scale: number };
  /** The face buttons' centre, how far Y and A sit from it across and X and B up and down, which
   * on this pad is less, and their radius. */
  face: { x: number; y: number; across: number; down: number; r: number };
  /** +, round; − mirrors it. */
  start: { x: number; y: number; r: number };
  /** Capture, a square under −: its centre and its side. */
  capture: { x: number; y: number; side: number };
  /** Home under +, round, and the ring round it that lights, where it has one: its outer
   * radius. */
  home: { x: number; y: number; r: number; ring?: number };
  /** C, the button the Switch 2's pads add, a square as Capture is: its centre and its side. */
  c?: { x: number; y: number; side: number };
  /** GR, on the back of the right grip, drawn as a tab below the grip along its inner edge, as
   * every drawing's back buttons are, turned with the edge; GL mirrors it. */
  paddle?: { x: number; y: number; tilt: number };
  /** The family whose words it prints where Nintendo's labels have others or none, as the Switch
   * 2's pads print GL, GR and C (model/labels.ts). */
  printed?: Family;
  /** The four player lights, in a row on the bottom edge between the grips: their centre's
   * height, the space between their centres, and each one's size. None where a front view does
   * not show them, as on the Switch 2 Pro Controller, whose lights are on its top edge. */
  players?: { y: number; spacing: number; width: number; height: number };
  /** The right actuator's centre, in the right grip, which the drawing shows while Vibrate tests
   * the motors, the left mirroring it: a round magnet in its ring, as its HD rumble's linear
   * actuators are. */
  motor: { x: number; y: number };
}

export const NINTENDO_PADS: Record<NintendoSkin, NintendoPad> = {
  // Traced from a straight front photograph of the pad, whose outline is its published 152 ×
  // 106 mm, and drawn at the DualSense's scale: the wide body with the near-flat top edge, the
  // grips flaring out as they reach down to their rounded tips, and the nearly flat edge between
  // them, which turns sharply into each grip. Each part sits where the photograph has it; the
  // pad is not symmetric, so the d-pad is further from the middle than the right stick.
  'switch-pro': {
    outline: [
      [300, 64],
      [356.5, 64.5],
      [382, 66.5],
      [413, 71],
      [442.5, 73],
      [471.5, 82],
      [497.5, 97],
      [512.5, 106],
      [526, 129],
      [533, 159.5],
      [539, 188.5],
      [549.5, 246.5],
      [559.5, 307],
      [565.5, 362.5],
      [559, 396],
      [541.5, 418.5],
      [512.5, 427],
      [487.5, 415.5],
      [470, 390],
      [442.5, 337],
      [427.5, 321],
      [408.5, 318],
      [360, 318],
      [300, 318]
    ],
    grip: [
      [541, 168],
      [531.5, 183.5],
      [507, 222],
      [480, 260],
      [451.5, 298.5],
      [427, 333]
    ],
    shoulder: {
      outline: [
        [379, 70],
        [387, 64.6],
        [397, 60.6],
        [408, 57.6],
        [420, 58.2],
        [440, 60.6],
        [460, 64.2],
        [476, 70],
        [491, 79.5],
        [502, 90.5],
        [509.5, 104],
        [504, 109],
        [488, 97],
        [466, 85],
        [440, 78],
        [410, 74.5],
        [390, 72]
      ],
      label: [418, 65]
    },
    trigger: {
      outline: [
        [392, 68],
        [396, 55],
        [405, 47.5],
        [420, 44],
        [440, 44],
        [460, 47.5],
        [477, 54],
        [490, 64],
        [499, 77],
        [499, 92],
        [485, 84],
        [460, 72],
        [430, 68],
        [405, 69]
      ],
      label: [440, 52.5]
    },
    sticks: [
      [153.5, 169],
      [370, 242]
    ],
    dpad: { x: 217.5, y: 242.5, scale: 0.81 },
    face: { x: 440.5, y: 170, across: 41.5, down: 36, r: 18 },
    start: { x: 366, y: 129, r: 10 },
    capture: { x: 262, y: 168.5, side: 17.5 },
    home: { x: 338, y: 170, r: 11, ring: 16.5 },
    players: { y: 313.5, spacing: 28.5, width: 9, height: 3.5 },
    motor: { x: 513, y: 372 }
  },

  // Traced from a straight front photograph of the pad, whose outline is its published 148 ×
  // 105 mm, and drawn at the DualSense's scale: a body much like the Switch Pro Controller's, its
  // grips running nearly straight down to rounder tips, and the face a plate of its own, its seam
  // running down each side and round under the face. C sits low in the middle, between the d-pad
  // and the right stick, and the right stick right under +. Its player lights are on its top
  // edge, out of view, and its Home button has no ring that lights.
  'switch-2-pro': {
    outline: [
      [300, 64],
      [351, 64.5],
      [401, 66.5],
      [449.5, 73],
      [492.5, 92],
      [509, 105],
      [519.5, 129.5],
      [530.5, 176],
      [539.5, 223.5],
      [547.5, 271],
      [555.5, 319],
      [557, 368.5],
      [551, 393],
      [536, 410],
      [513.5, 420],
      [491, 416],
      [474.5, 401],
      [460.5, 379],
      [439.5, 336.5],
      [424, 315.5],
      [402, 313],
      [351, 313],
      [300, 313]
    ],
    grip: [
      [497, 88],
      [502.5, 110],
      [508.5, 140],
      [509, 165],
      [507.5, 184],
      [502, 206],
      [493, 226],
      [481, 247.5],
      [467, 268],
      [451, 287],
      [433, 296.5],
      [412, 300],
      [360, 300],
      [300, 300]
    ],
    shoulder: {
      outline: [
        [388, 67],
        [392, 56],
        [401, 53],
        [418, 53.4],
        [436, 55.6],
        [454, 59.2],
        [471, 65.8],
        [486, 74.5],
        [497.5, 87],
        [505.5, 101],
        [502, 109],
        [486, 95],
        [462, 83],
        [436, 76],
        [410, 72.5],
        [393, 70.5]
      ],
      label: [428, 61.5]
    },
    trigger: {
      outline: [
        [394, 66],
        [397, 52],
        [405, 44.5],
        [420, 40.5],
        [440, 40.5],
        [460, 44],
        [477, 51],
        [491, 62],
        [500, 76],
        [502, 92],
        [488, 84],
        [463, 70],
        [434, 63],
        [406, 64]
      ],
      label: [440, 48.5]
    },
    sticks: [
      [160, 163],
      [362, 238]
    ],
    dpad: { x: 225, y: 237.5, scale: 0.8 },
    face: { x: 433.5, y: 164, across: 41.5, down: 36, r: 18 },
    start: { x: 362, y: 124, r: 9.5 },
    capture: { x: 269, y: 164.5, side: 18 },
    home: { x: 331, y: 163, r: 10 },
    c: { x: 300, y: 276, side: 17 },
    paddle: { x: 436.5, y: 359.5, tilt: 63.5 },
    printed: 'switch-2',
    motor: { x: 505, y: 370 }
  }
};

/** A Home ring's brightness, from 0 to 15 as padbench last set it, as the drawing shows it:
 * unlit, dimly lit or brightly lit; or unknown, where padbench has not set it, since the pad has
 * no command that reports it and another program may have lit it. */
export function ringOf(home: number | undefined): 'unknown' | 'off' | 'dim' | 'bright' {
  if (home === undefined) return 'unknown';
  if (home <= 0) return 'off';
  return home <= 8 ? 'dim' : 'bright';
}
