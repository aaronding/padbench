// Valve's Steam Controller, drawn as itself (docs/plan.md, Controller drawings): the real pad's
// outline and parts, traced from a straight front view of it and drawn in outlines as the
// DualSense is, in padbench's own SVG, with no logo or wordmark of Valve's, so the Steam button
// carries the house every drawing's guide button carries. SteamPad.svelte draws it from this
// table. Only the drawings load it, after the page has painted; where it sits on the stage,
// skins.ts says.

import type { Half, Point } from './shapes';

/** A small part, a pill lying flat: its centre and its size. */
type Pill = { x: number; y: number; width: number; height: number };

/** A tab below a grip along its inner edge, where a back button is drawn: its centre, and how far
 * it is turned with the edge, in degrees clockwise. */
type Tab = { x: number; y: number; tilt: number };

export interface SteamPad {
  /** The body's right half, from the top centre round to the bottom centre, through which a
   * curve with no corners runs. Under RB its top edge follows RB's lower edge, as on the pad. */
  outline: Half;
  /** The right bumper and trigger, each a closed curve through its points, with where its label
   * sits; the left ones mirror them. Both are behind the body: only what stands above its top edge
   * shows, and the trigger, which a front view hides behind the bumper, stands behind the bumper
   * too, so it fills from behind it (see triggerFill in shapes.ts): `base` is the bumper's top at
   * the trigger's label. */
  shoulder: { outline: Half; label: Point };
  trigger: { outline: Half; label: Point; base: number };
  /** The edge of the tray the trackpads lie in, on the right: from the middle, along its top
   * under the sticks, round its corner and down the grip, where it fades out. The left mirrors
   * it. */
  tray: Half;
  /** The sticks' centres, left first, side by side over the tray's top edge. */
  sticks: readonly [Point, Point];
  /** The d-pad's centre and size: a cross. */
  dpad: { x: number; y: number; scale: number };
  /** The face buttons' centre, how far each sits from it, and their radius. */
  face: { x: number; y: number; spread: number; r: number };
  /** The Steam button, between the sticks. */
  guide: { x: number; y: number; r: number };
  /** Menu, a pill near the top; View mirrors it. */
  start: Pill;
  /** The status light, between View and Menu, which padbench cannot read, so it is drawn unlit. */
  light: { x: number; y: number; r: number };
  /** The Quick Access button, a pill between the trackpads, with its three dots. */
  quick: Pill;
  /** The right trackpad, a square with rounded corners, turned `tilt` degrees clockwise, its outer
   * top corner the higher; the left mirrors it. */
  trackpad: { x: number; y: number; side: number; radius: number; tilt: number };
  /** R4, the upper, and R5, the lower, on the back of the right grip, which L4 and L5 mirror on
   * the left: tabs below the grip along its inner edge, as every drawing's back buttons are. */
  paddles: { upper: Tab; lower: Tab };
  /** The right motor's centre, in the right grip, which the drawing shows while Vibrate tests
   * them, the left mirroring it: a linear actuator, as the grips' are. */
  motor: Point;
  /** Where the right grip's touch sensor is drawn: the body within an ellipse, its centre and its
   * radii, whose top rounds over the grip below the trackpad; the left one's mirrors it. */
  grip: { x: number; y: number; rx: number; ry: number };
}

// Traced from Valve's straight front render of the pad, at its published 159 mm wide and at the
// DualSense's scale: the render makes it 116 mm from the top edge to the grips' tips, against the
// 111 mm Valve publishes, and the drawing keeps the render's proportions. The bumpers stand only
// about 2 mm above the top edge in a front view; here they stand about 4 mm above it, enough to
// carry their labels, as the triggers stand above them. Its sticks sit side by side over the
// tray that holds the trackpads, each trackpad turned so its outer top corner is the higher, with
// the Quick Access button between them.
export const STEAM_PAD: SteamPad = {
  outline: [
    [300, 48],
    [339.5, 48],
    [378.5, 49],
    [417.5, 50.5],
    [440, 53],
    [466, 56.5],
    [489, 60.5],
    [502, 68.5],
    [514.5, 80],
    [524.5, 95.5],
    [535, 127],
    [544.5, 158],
    [553, 189.5],
    [561, 220.5],
    [568, 252],
    [573, 283.5],
    [576.5, 314.5],
    [578, 346],
    [576.5, 377],
    [571.5, 400.5],
    [565, 416.5],
    [554, 432],
    [541, 442],
    [527.5, 448],
    [511.5, 450.5],
    [496, 450],
    [485.5, 445],
    [477.5, 436.5],
    [473, 427.5],
    [468.5, 412],
    [463, 396],
    [457, 384.5],
    [449, 372.5],
    [438.5, 364],
    [425.5, 361.5],
    [378.5, 361],
    [300, 360.5]
  ],
  shoulder: {
    outline: [
      [428, 50],
      [433, 43.5],
      [445, 40],
      [460, 39.5],
      [474, 42],
      [486, 47],
      [496, 53.5],
      [503.5, 61],
      [509.5, 70.5],
      [513, 81],
      [508, 90],
      [490, 84],
      [468, 79],
      [448, 77],
      [433, 76],
      [428, 66]
    ],
    label: [458, 46.5]
  },
  trigger: {
    outline: [
      [434, 47],
      [436, 31],
      [444, 21],
      [462, 15],
      [481, 20],
      [494, 32],
      [501, 48],
      [503, 64],
      [496, 59],
      [480, 49],
      [462, 44.5],
      [446, 45]
    ],
    label: [465, 27],
    base: 40
  },
  tray: [
    [300, 173],
    [440.5, 176.5],
    [453.5, 178.5],
    [472, 184.5],
    [481, 190.5],
    [488.5, 200.5],
    [493.5, 210.5],
    [500.5, 236.5],
    [506, 262.5],
    [510.5, 288.5],
    [514.5, 314.5],
    [517, 340.5],
    [519, 365],
    [521, 389.5]
  ],
  sticks: [
    [217.5, 161],
    [382.5, 161]
  ],
  dpad: { x: 126, y: 122, scale: 0.86 },
  face: { x: 474, y: 121, spread: 31.5, r: 17.5 },
  guide: { x: 300, y: 119, r: 18.5 },
  start: { x: 400, y: 81.5, width: 34, height: 13 },
  light: { x: 300, y: 81.5, r: 2.5 },
  quick: { x: 300, y: 267.5, width: 48, height: 17 },
  trackpad: { x: 408.5, y: 268.5, side: 120, radius: 14, tilt: -8.75 },
  paddles: {
    upper: { x: 437, y: 386, tilt: 62 },
    lower: { x: 456, y: 422, tilt: 62 }
  },
  motor: [520, 385],
  grip: { x: 530, y: 460, rx: 78, ry: 165 }
};
