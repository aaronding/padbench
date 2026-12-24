// The Series X|S Xbox Wireless Controller's traced geometry, kept in its own small module so the
// disconnected workbench on / and /polling-rate-test can draw the real Xbox Series outline on
// first paint without pulling the Xbox One, Elite Series 2, or generic Pad outlines into the
// initial bundle. xbox-pads.ts re-exports it alongside the other two skins.

import type { Half, Point } from './shapes';

/** A small part, a pill lying flat: its centre and its size. */
export type Pill = { x: number; y: number; width: number; height: number };

/** A back paddle's tab, below the right grip along its inner edge: its centre, and how far it is
 * turned with the edge, in degrees clockwise. */
export type Tab = { x: number; y: number; tilt: number };

export interface XboxPad {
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
}

/** How the trigger motors are drawn on these pads: at half a grip motor's size, the most a
 * trigger leaves room for above its bumper, and turned as the bumper's top edge slopes there. */
export const TRIGGER_MOTOR = { scale: 0.5, tilt: 22.5 } as const;

// Traced from a straight front photograph of the pad, whose outline at its published 153 mm wide
// comes to its published 102 mm deep, with RB and LB standing about 4 mm above its top edge: the
// smaller bumpers, the face running flat up to the top edge with the guide button on it, Share
// under the guide button, and the d-pad a cross on a round plate.
export const XBOX_SERIES: XboxPad = {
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
  triggerMotor: [452, 40.5]
};
