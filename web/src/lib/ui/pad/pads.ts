import type { LabelSet } from '$lib/model/controls';
import type { Grips } from './body';

// The pad drawings for each label set: the ordinary pads, and the fight pads. Each borrows its
// family's layout, never its look: where the d-pad, sticks and small buttons sit, and the kind of
// d-pad. All share one neutral outline (body.ts), whose grips alone follow the family, and
// padbench's own style.

export type DpadKind = 'cross' | 'disc' | 'split' | 'octagon';

type Point = { x: number; y: number };
// A small button: round, or a slim bar, whose icon goes on it (`icon`) or is printed on the body
// above it (`print`). Beside a touchpad, back and start lean with its edges.
type Small = Point &
  ({ r: number } | { width: number; height: number; icon?: boolean; print?: boolean });

export interface Pad {
  // The only part of the shared outline that differs by family.
  grips: Grips;
  leftStick: Point;
  // A fight pad has none: both stick clicks are buttons on its left shoulder, and its one stick
  // has no click.
  rightStick?: Point;
  dpad: Point & { kind: DpadKind };
  // Four face buttons in a diamond round this point, or a fight pad's six in two rows rising to
  // the right, from the first, top left, at this point.
  face: Point & { kind: 'diamond' | 'rows' };
  back: Small;
  start: Small;
  guide: Small;
  misc1: Small;
  // Its bottom edge is `narrow` shorter at each end than its top.
  touchpad?: Point & { width: number; height: number; narrow: number };
  // Where a fight pad shows its direction in numpad notation.
  readout?: Point;
}

export const PADS: Record<LabelSet, Pad> = {
  // Offset sticks, a cross d-pad on a round disc, and a large guide button at the top with back
  // and start below it and a small share bar under them.
  xbox: {
    grips: 'broad',
    leftStick: { x: 150, y: 158 },
    rightStick: { x: 372, y: 246 },
    dpad: { x: 228, y: 246, kind: 'disc' },
    face: { x: 450, y: 154, kind: 'diamond' },
    guide: { x: 300, y: 118, r: 19 },
    back: { x: 252, y: 160, r: 13 },
    start: { x: 348, y: 160, r: 13 },
    misc1: { x: 300, y: 198, width: 28, height: 14, icon: true }
  },

  // Offset sticks, a cross d-pad, and minus and plus at the top with capture below minus and
  // home below plus.
  nintendo: {
    grips: 'slim',
    leftStick: { x: 150, y: 160 },
    rightStick: { x: 372, y: 248 },
    dpad: { x: 228, y: 248, kind: 'cross' },
    face: { x: 450, y: 156, kind: 'diamond' },
    back: { x: 250, y: 126, r: 12 },
    start: { x: 350, y: 126, r: 12 },
    misc1: { x: 262, y: 170, r: 11 },
    guide: { x: 338, y: 170, r: 13 }
  },

  // Sticks side by side below, a d-pad of four separate buttons, a touchpad narrowing towards
  // the bottom between the d-pad and the face buttons with create and options leaning beside
  // it, and the guide button between the sticks with mute lying at their lower edge.
  playstation: {
    grips: 'middle',
    leftStick: { x: 228, y: 238 },
    rightStick: { x: 372, y: 238 },
    dpad: { x: 144, y: 162, kind: 'split' },
    face: { x: 456, y: 162, kind: 'diamond' },
    touchpad: { x: 212, y: 94, width: 176, height: 68, narrow: 12 },
    back: { x: 198, y: 112, width: 8, height: 22, print: true },
    start: { x: 402, y: 112, width: 8, height: 22, print: true },
    guide: { x: 300, y: 230, r: 15 },
    misc1: { x: 300, y: 278, width: 30, height: 7 }
  }
};

// Fight pads: a large d-pad on an octagonal plate at the top left, where a pad's left stick
// would be; one stick below it; six face buttons in two rows, mapped as fight sticks map them,
// so R1 and R2 are among them; L1 and L2 on the right shoulder, completing a fight stick's
// eight under the right hand; and the stick clicks on the left shoulder. The small buttons sit
// as on the family's pads, fitted round the six.
const FIGHT = {
  // A fight pad's body is its maker's, not a console family's.
  grips: 'middle',
  leftStick: { x: 236, y: 240 },
  dpad: { x: 150, y: 165, kind: 'octagon' },
  face: { x: 392, y: 192, kind: 'rows' },
  readout: { x: 150, y: 262 }
} as const;

export const FIGHT_PADS: Record<LabelSet, Pad> = {
  xbox: {
    ...FIGHT,
    guide: { x: 300, y: 118, r: 19 },
    back: { x: 254, y: 160, r: 13 },
    start: { x: 346, y: 160, r: 13 },
    misc1: { x: 300, y: 196, width: 28, height: 14, icon: true }
  },
  nintendo: {
    ...FIGHT,
    back: { x: 252, y: 128, r: 12 },
    start: { x: 348, y: 128, r: 12 },
    misc1: { x: 262, y: 172, r: 11 },
    guide: { x: 338, y: 172, r: 13 }
  },
  playstation: {
    ...FIGHT,
    touchpad: { x: 222, y: 94, width: 140, height: 66, narrow: 10 },
    back: { x: 208, y: 112, width: 8, height: 22, print: true },
    start: { x: 376, y: 112, width: 8, height: 22, print: true },
    guide: { x: 300, y: 196, r: 15 },
    misc1: { x: 300, y: 280, width: 30, height: 7 }
  }
};
