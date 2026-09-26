import type { LabelSet } from '$lib/model/controls';

// The pad drawing for each label set. Each borrows its family's layout, never its look: where
// the d-pad, sticks and small buttons sit, and the kind of d-pad. All three share one neutral
// outline (body.ts) and padbench's own style.

export type DpadKind = 'cross' | 'disc' | 'split';

type Point = { x: number; y: number };
// A small button: round, or a slim bar, whose icon goes on it (`icon`) or is printed on the body
// above it (`print`).
type Small = Point &
  ({ r: number } | { width: number; height: number; icon?: boolean; print?: boolean });

export interface Pad {
  leftStick: Point;
  rightStick: Point;
  dpad: Point & { kind: DpadKind };
  // The centre of the four face buttons.
  face: Point;
  back: Small;
  start: Small;
  guide: Small;
  misc1: Small;
  // Its bottom edge is `narrow` shorter at each end than its top.
  touchpad?: Point & { width: number; height: number; narrow: number };
}

export const PADS: Record<LabelSet, Pad> = {
  // Offset sticks, a cross d-pad on a round disc, and a large guide button at the top with back
  // and start below it and a small share bar under them.
  xbox: {
    leftStick: { x: 150, y: 158 },
    rightStick: { x: 372, y: 246 },
    dpad: { x: 228, y: 246, kind: 'disc' },
    face: { x: 450, y: 154 },
    guide: { x: 300, y: 118, r: 19 },
    back: { x: 252, y: 160, r: 13 },
    start: { x: 348, y: 160, r: 13 },
    misc1: { x: 300, y: 198, width: 28, height: 14, icon: true }
  },

  // Offset sticks, a cross d-pad, and minus and plus at the top with capture below minus and
  // home below plus.
  nintendo: {
    leftStick: { x: 150, y: 160 },
    rightStick: { x: 372, y: 248 },
    dpad: { x: 228, y: 248, kind: 'cross' },
    face: { x: 450, y: 156 },
    back: { x: 250, y: 126, r: 12 },
    start: { x: 350, y: 126, r: 12 },
    misc1: { x: 262, y: 170, r: 11 },
    guide: { x: 338, y: 170, r: 13 }
  },

  // Sticks side by side below, a d-pad of four separate buttons, a touchpad narrowing towards
  // the bottom between the d-pad and the face buttons with create and options standing beside
  // it, and the guide button between the sticks with mute lying at their lower edge.
  playstation: {
    leftStick: { x: 228, y: 238 },
    rightStick: { x: 372, y: 238 },
    dpad: { x: 144, y: 162, kind: 'split' },
    face: { x: 456, y: 162 },
    touchpad: { x: 212, y: 94, width: 176, height: 68, narrow: 12 },
    back: { x: 196, y: 110, width: 11, height: 30, print: true },
    start: { x: 404, y: 110, width: 11, height: 30, print: true },
    guide: { x: 300, y: 230, r: 15 },
    misc1: { x: 300, y: 278, width: 30, height: 7 }
  }
};
