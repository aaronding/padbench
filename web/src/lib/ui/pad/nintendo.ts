// The Switch Pro Controller, drawn as itself (docs/plan.md, Controller drawings): the real pad's
// outline and parts, drawn by eye until they are measured, in padbench's own SVG, with no logo or
// wordmark of Nintendo's, so Home carries the house every drawing's guide button carries. Its
// component, NintendoPad.svelte, draws it from this table, which the Switch 2 Pro Controller joins
// once padbench reads it. In the default skin it takes the colours the pad stores of itself.

import type { PadColours, Rgb } from '$lib/input/contract';
import type { Half, Point } from './shapes';

/** The Nintendo pads drawn as themselves. */
export type NintendoSkin = 'switch-pro';

export interface NintendoPad {
  /** The box it is drawn in, as an SVG viewBox. */
  viewBox: readonly [x: number, y: number, width: number, height: number];
  /** The body's right half, from the top centre round to the bottom centre, through which a
   * curve with no corners runs. */
  outline: Half;
  /** Where the right grip meets the face: a line across the handle, from beyond its outer edge to
   * beyond its inner one, under which the grip shows, in the colour the pad stores for it. The
   * left mirrors it. */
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
  /** The face buttons' centre, how far each sits from it, and their radius. */
  face: { x: number; y: number; spread: number; r: number };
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
}

export const NINTENDO_PADS: Record<NintendoSkin, NintendoPad> = {
  // Its published size is about 152 × 106 mm, drawn at the DualSense's scale: the wide body with
  // the near-flat top edge, the long grips flaring out as they reach down, and the broad curve
  // between them.
  'switch-pro': {
    viewBox: [0, 0, 600, 440],
    outline: [
      [300, 64],
      [370, 64],
      [440, 66],
      [490, 71],
      [517, 80.5],
      [533.5, 96],
      [541.5, 119],
      [544, 150],
      [546, 195],
      [549.5, 245],
      [554, 295],
      [559, 340],
      [563.5, 375],
      [566, 398],
      [563.5, 414.5],
      [555, 425.5],
      [541.5, 431],
      [526, 430.5],
      [512.5, 424.5],
      [501.5, 412],
      [491, 393],
      [478.5, 367],
      [464.5, 340],
      [448, 318],
      [426, 302],
      [394, 292],
      [348, 287.5],
      [300, 286]
    ],
    grip: [
      [576, 290],
      [546, 314],
      [508, 339],
      [470, 362]
    ],
    shoulder: {
      outline: [
        [398, 72],
        [402, 59],
        [424, 51],
        [474, 50],
        [514, 57],
        [540, 76],
        [520, 84],
        [460, 76]
      ],
      label: [468, 59]
    },
    trigger: {
      outline: [
        [410, 60],
        [416, 35],
        [442, 24],
        [484, 23],
        [512, 34],
        [526, 61],
        [470, 56]
      ],
      label: [466, 39]
    },
    sticks: [
      [178, 150],
      [370, 234]
    ],
    dpad: { x: 230, y: 234, scale: 0.78 },
    face: { x: 424, y: 148, spread: 35, r: 16 },
    start: { x: 347, y: 94, r: 9.5 },
    capture: { x: 271, y: 138, side: 17 },
    home: { x: 329, y: 138, r: 11, ring: 16.5 },
    players: { y: 277.5, spacing: 16, width: 9, height: 3.5 },
    motor: { x: 526, y: 376 },
    status: 0.68
  }
};

/** A Home ring's brightness, from 0 to 15 as padbench set it, as the drawing shows it: unlit,
 * dimly lit, or brightly lit. Nothing reads the ring back, so where padbench set none, it is
 * unlit. */
export function ringOf(home: number | undefined): 'off' | 'dim' | 'bright' {
  if (!home || home <= 0) return 'off';
  return home <= 8 ? 'dim' : 'bright';
}

/** A colour's relative luminance, as WCAG works out contrast from it. */
function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Whether black or white has the greater contrast on a colour, for the labels on a button. */
export function labelOn(rgb: Rgb): 'black' | 'white' {
  const l = luminance(rgb);
  return (l + 0.05) / 0.05 > 1.05 / (l + 0.05) ? 'black' : 'white';
}

/** The colours a pad stores of itself, as the drawing paints them in the default skin: its body,
 * its buttons with their labels in black or white, whichever has the greater contrast on them,
 * and its grips, where it stores them; and `ink`, black or white as it reads better on the body,
 * for the heavier outline a pressed control takes over it. */
export function paintOf({ body, buttons, grips }: PadColours): {
  body: string;
  buttons: string;
  label: string;
  ink: string;
  grips?: readonly [left: string, right: string];
} {
  const css = ([r, g, b]: Rgb) => `rgb(${r} ${g} ${b})`;
  return {
    body: css(body),
    buttons: css(buttons),
    label: `var(--${labelOn(buttons)})`,
    ink: `var(--${labelOn(body)})`,
    grips: grips && [css(grips[0]), css(grips[1])]
  };
}
