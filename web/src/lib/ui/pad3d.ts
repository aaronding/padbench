// The 3D pad's shape and how it is seen (docs/plan.md, Tiles and Details panel): a pad's outline
// given thickness, turned by the controller's pitch, roll and yaw, and seen from where the player
// sits, looking down at it on a table. The outline and the controls' places follow the label
// set's drawing: an Xbox, PlayStation or Nintendo pad.

import type { LabelSet } from '$lib/model/controls';

/** A point on the pad: x to the right, y away from the player, z up out of its face. */
export type Point3 = [x: number, y: number, z: number];

/** Half the pad's thickness, in the units of its half-width. */
export const THICKNESS = 0.08;

// The outline's right half, in the 600 × 420 drawing's own coordinates, y down; the left half is
// its mirror.
const TOP_EDGE: [number, number][] = [
  [300, 82],
  [378, 82],
  [392, 70],
  [526, 79],
  [558, 106],
  [584, 206],
  [598, 330]
];
const GRIPS: Record<LabelSet, [number, number][]> = {
  xbox: [
    [576, 396],
    [496, 410],
    [448, 364],
    [408, 322]
  ],
  playstation: [
    [580, 390],
    [524, 404],
    [474, 356],
    [430, 318]
  ],
  nintendo: [
    [583, 386],
    [546, 398],
    [500, 352],
    [452, 318]
  ]
};

/** Where the controls sit, in the drawing's coordinates: each stick with the control its click
 * is, the d-pad's centre, the face buttons' centre, and a PlayStation pad's touchpad as its
 * corner, width and height. */
export interface Face {
  sticks: [x: number, y: number, control: string][];
  dpad: [number, number];
  buttons: [number, number];
  touchpad?: [x: number, y: number, width: number, height: number];
}

export const FACES: Record<LabelSet, Face> = {
  xbox: {
    sticks: [
      [150, 158, 'left_stick'],
      [372, 246, 'right_stick']
    ],
    dpad: [228, 246],
    buttons: [450, 154]
  },
  playstation: {
    sticks: [
      [228, 238, 'left_stick'],
      [372, 238, 'right_stick']
    ],
    dpad: [144, 162],
    buttons: [456, 162],
    touchpad: [212, 94, 176, 68]
  },
  nintendo: {
    sticks: [
      [150, 160, 'left_stick'],
      [372, 248, 'right_stick']
    ],
    dpad: [228, 248],
    buttons: [450, 156]
  }
};

/** A point of the drawing, in the pad's own units: its half-width is 1. */
export function onPad(px: number, py: number): [number, number] {
  return [(px - 300) / 300, (210 - py) / 300];
}

/** The pad's outline, all the way round, in its own units. */
export function outlineOf(set: LabelSet): [number, number][] {
  const right = [...TOP_EDGE, ...GRIPS[set], [300, 314] as [number, number]];
  const left = right
    .slice(1, -1)
    .map(([x, y]) => [600 - x, y] as [number, number])
    .reverse();
  return [...right, ...left].map(([x, y]) => onPad(x, y));
}

/** How far the pad is shown tilted, in degrees, either way: past this the view flips. */
const MOST = 80;
/** The view: the pad on a table, seen from above at this angle, in degrees. */
const VIEW = 56;

/** Turns points by the pad's pitch, roll and yaw, in degrees, as tilt() and the gyroscope give
 * them (model/motion.ts): a positive pitch lifts the far edge and a positive roll the right
 * side, as when gravity is read along them. Then into the view, where z is towards the viewer. */
export function turner(pitch: number, roll: number, yaw: number): (p: Point3) => Point3 {
  const rad = Math.PI / 180;
  const clamp = (v: number) => Math.max(-MOST, Math.min(MOST, v));
  const [cp, sp] = [Math.cos(clamp(pitch) * rad), Math.sin(clamp(pitch) * rad)];
  const [cr, sr] = [Math.cos(clamp(roll) * rad), Math.sin(clamp(roll) * rad)];
  const [cy, sy] = [Math.cos(yaw * rad), Math.sin(yaw * rad)];
  const [cv, sv] = [Math.cos(VIEW * rad), Math.sin(VIEW * rad)];
  return ([x, y, z]) => {
    let a = x * cy - y * sy;
    let b = x * sy + y * cy;
    let c = z;
    [a, c] = [a * cr - c * sr, a * sr + c * cr];
    [b, c] = [b * cp - c * sp, b * sp + c * cp];
    return [a, b * cv + c * sv, -b * sv + c * cv];
  };
}

/** Whether the pad's face is towards the viewer. */
export function faceUp(turn: (p: Point3) => Point3): boolean {
  return turn([0, 0, 1])[2] > 0;
}
