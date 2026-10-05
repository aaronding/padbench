// The 3D pad's shape and how it is seen (docs/plan.md, Tiles and Details panel): a pad's outline
// given thickness, turned as the controller is (model/orientation.ts), and seen from where the
// player sits, looking down at it on a table. The outline and the controls' places are the label
// set's pad's, as its drawing has them (outlines.ts and pads.ts): an Xbox, PlayStation or Nintendo pad.

import type { LabelSet } from '$lib/model/controls';
import type { Vector } from '$lib/model/orientation';
import { PAD_SHAPES } from './pad/outlines';
import { PADS } from './pad/pads';
import { stretches, whole, type Point } from './pad/shapes';

/** A point on the pad: x to the right, y away from the player, z up out of its face. */
export type Point3 = [x: number, y: number, z: number];

/** Half the pad's thickness, in the units of its half-width. */
export const THICKNESS = 0.08;

/** Where the controls sit, in the drawing's coordinates: each stick with the control its click
 * is, the d-pad's centre, the face buttons' centre, and a PlayStation pad's touchpad as its
 * corner, width and height. */
export interface Face {
  sticks: [x: number, y: number, control: string][];
  dpad: [number, number];
  buttons: [number, number];
  touchpad?: [x: number, y: number, width: number, height: number];
}

/** The controls of the label set's pad, where its drawing has them (pads.ts). */
export function faceOf(set: LabelSet): Face {
  const { leftStick, rightStick, dpad, face, touchpad } = PADS[set];
  return {
    sticks: [
      [leftStick.x, leftStick.y, 'left_stick'],
      ...(rightStick ? [[rightStick.x, rightStick.y, 'right_stick'] as Face['sticks'][number]] : [])
    ],
    dpad: [dpad.x, dpad.y],
    buttons: [face.x, face.y],
    touchpad: touchpad && [touchpad.x, touchpad.y, touchpad.width, touchpad.height]
  };
}

/** Points along the curve smooth() draws through a closed outline (pad/shapes.ts), `steps` to each
 * stretch between two of its points. */
function curve(points: readonly Point[], steps: number): Point[] {
  return stretches(points, true).flatMap(([from, first, second, to]) =>
    Array.from({ length: steps }, (_, k): Point => {
      const t = k / steps;
      const u = 1 - t;
      const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
      const along = (i: 0 | 1) =>
        w[0] * from[i] + w[1] * first[i] + w[2] * second[i] + w[3] * to[i];
      return [along(0), along(1)];
    })
  );
}

/** How many points each stretch of the outline's curve is drawn with. */
const STEPS = 2;

/** Each label set's outline, worked out once. */
const outlines = new Map<LabelSet, [number, number][]>();

/** A point of the drawing, in the pad's own units: its half-width is 1. */
export function onPad(px: number, py: number): [number, number] {
  return [(px - 300) / 300, (210 - py) / 300];
}

/** The pad's outline, all the way round, in its own units: the curve its drawing draws. */
export function outlineOf(set: LabelSet): [number, number][] {
  let outline = outlines.get(set);
  if (!outline) {
    outline = curve(whole(PAD_SHAPES[set].outline), STEPS).map(([x, y]) => onPad(x, y));
    outlines.set(set, outline);
  }
  return outline;
}

/** The view: the pad on a table, seen from above at this angle, in degrees. */
const VIEW = 56;

/** Turns points as the pad is turned, `rotate` taking a vector from the pad's own axes to the
 * world's (model/orientation.ts), whatever way up that leaves it. Then into the view, where z is
 * towards the viewer. Both are linear, so where they take each of the pad's axes says where they
 * take any point, and the pad's many points are turned with a few multiplications each. */
export function turner(rotate: (v: Vector) => Vector): (p: Point3) => Point3 {
  const rad = Math.PI / 180;
  const [cv, sv] = [Math.cos(VIEW * rad), Math.sin(VIEW * rad)];
  const axis = (p: Point3): Point3 => {
    const [a, b, c] = fromSensor(rotate(toSensor(p)));
    return [a, b * cv + c * sv, -b * sv + c * cv];
  };
  const [x, y, z] = [axis([1, 0, 0]), axis([0, 1, 0]), axis([0, 0, 1])];
  return ([a, b, c]) => [
    a * x[0] + b * y[0] + c * z[0],
    a * x[1] + b * y[1] + c * z[1],
    a * x[2] + b * y[2] + c * z[2]
  ];
}

/** Whether the pad's face is towards the viewer. */
export function faceUp(turn: (p: Point3) => Point3): boolean {
  return turn([0, 0, 1])[2] > 0;
}

/** A sensor's vector in the pad's own axes (the DualSense's: x to the right, y up out of the
 * face, z towards the player) as a point in the drawing's model (x right, y away from the
 * player, z up out of the face). */
export function fromSensor([x, y, z]: readonly number[]): Point3 {
  return [x, -z, y];
}

/** A point in the drawing's model as a vector in the pad's own axes, as fromSensor turned back. */
function toSensor([x, y, z]: Point3): Vector {
  return [x, z, -y];
}

/** How long the accelerometer's arrow is for each g, in the pad's half-widths. */
export const ARROW_PER_G = 0.45;

/** The accelerometer's arrow, from the pad's centre: gravity's pull as the pad feels it, so a
 * pad at rest points it straight down at 1 g. The sensor reads the push that holds the pad up,
 * which is the pull turned round. Its length stops at 2.5 g. */
export function accelArrow(accel: readonly number[]): Point3 {
  const [x, y, z] = fromSensor(accel);
  const g = Math.hypot(x, y, z);
  const scale = g > 2.5 ? 2.5 / g : 1;
  return [-x * ARROW_PER_G * scale, -y * ARROW_PER_G * scale, -z * ARROW_PER_G * scale];
}

/** The gyroscope's axes in the drawing's model, each with its turning arrow's radius: about x
 * (the nose lifting), about the face's normal (turning flat), and about the axis towards the
 * player (rolling). */
export const GYRO_AXES: { axis: Point3; radius: number }[] = [
  { axis: fromSensor([1, 0, 0]), radius: 0.5 },
  { axis: fromSensor([0, 1, 0]), radius: 0.78 },
  { axis: fromSensor([0, 0, 1]), radius: 0.62 }
];

/** How far a turning arrow sweeps for each °/s, in degrees, and the most it sweeps. */
export const SWEEP_PER_DPS = 0.6;
export const MOST_SWEEP = 300;

/** The points of a turning arrow round `axis`, a circle's arc of `radius` from a fixed start,
 * sweeping one way or the other as the rate's sign says, and further the faster it turns. */
export function turningArc(axis: Point3, radius: number, rate: number, steps = 32): Point3[] {
  const sweep = Math.max(-MOST_SWEEP, Math.min(MOST_SWEEP, rate * SWEEP_PER_DPS));
  // Two directions square to the axis, and to each other, span the circle's plane.
  const [ax, ay, az] = axis;
  const helper: Point3 = Math.abs(az) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const u = normalise(cross(axis, helper));
  const v = cross([ax, ay, az], u);
  const points: Point3[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = ((sweep * i) / steps) * (Math.PI / 180);
    const c = Math.cos(a) * radius;
    const s = Math.sin(a) * radius;
    points.push([u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s]);
  }
  return points;
}

function cross(a: Point3, b: Point3): Point3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function normalise(v: Point3): Point3 {
  const length = Math.hypot(...v) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
}
