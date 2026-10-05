// The Switch Pro Controller, drawn as itself (docs/plan.md, Controller drawings): the real pad's
// outline and parts, traced from a front photograph of it and drawn in outlines as the DualSense
// is, in padbench's own SVG, with no logo or wordmark of Nintendo's, so Home carries the house
// every drawing's guide button carries. Its component, NintendoPad.svelte, draws it from this
// table, which the Switch 2 Pro Controller joins once padbench reads it.

import type { Half, Point } from './shapes';

/** The Nintendo pads drawn as themselves. */
export type NintendoSkin = 'switch-pro';

export interface NintendoPad {
  /** The box it is drawn in, as an SVG viewBox. */
  viewBox: readonly [x: number, y: number, width: number, height: number];
  /** The body's right half, from the top centre round to the bottom centre, through which a
   * curve with no corners runs. Under R its top edge follows R's lower edge, so that R shows as
   * much of itself as on the pad. */
  outline: Half;
  /** Where the right grip meets the face: a seam across the handle, from beyond its outer edge to
   * beyond its inner one, which the body clips. The left mirrors it. */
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
  /** Home under +, round, and the ring round it that lights: its outer radius. */
  home: { x: number; y: number; r: number; ring: number };
  /** The four player lights, in a row on the bottom edge between the grips: their centre's
   * height, the space between their centres, and each one's size. */
  players: { y: number; spacing: number; width: number; height: number };
  /** The right actuator's centre, in the right grip, which the drawing shows while Vibrate tests
   * the motors, the left mirroring it: a round magnet in its ring, as its HD rumble's linear
   * actuators are. */
  motor: { x: number; y: number };
  /** Where the connection and battery sit, as a share of the box's height down from its top:
   * just under the bottom edge between the grips, below the player lights. */
  status: number;
  /** The share of the box's width left empty on each side of the pad's top third, beside its
   * triggers, where their meters stand on the stage. */
  margin: number;
}

export const NINTENDO_PADS: Record<NintendoSkin, NintendoPad> = {
  // Traced from a straight front photograph of the pad, whose outline is its published 152 ×
  // 106 mm, and drawn at the DualSense's scale: the wide body with the near-flat top edge, the
  // grips flaring out as they reach down to their rounded tips, and the nearly flat edge between
  // them, which turns sharply into each grip. Each part sits where the photograph has it; the
  // pad is not symmetric, so the d-pad is further from the middle than the right stick.
  'switch-pro': {
    viewBox: [0, 0, 600, 440],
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
    motor: { x: 513, y: 372 },
    status: 0.74,
    margin: 0.11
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
