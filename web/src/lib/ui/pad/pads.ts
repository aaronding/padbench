import type { LabelSet } from '$lib/model/controls';

// The pad drawings for each label set, the ordinary pads and the fight pads: where their parts sit.
// Each ordinary pad takes its family's layout: where the d-pad, sticks and small buttons sit, and
// the kind of d-pad. Their outlines are in outlines.ts.

export type DpadKind = 'cross' | 'disc' | 'split' | 'octagon';

type Point = { x: number; y: number };
// A small button: round, or a slim bar, whose icon goes on it (`icon`) or is printed on the body
// above it (`print`). Beside a touchpad, back and start lean with its edges.
type Small = Point &
  ({ r: number } | { width: number; height: number; icon?: boolean; print?: boolean });

export interface Pad {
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
  // C, the button the Switch 2's pads add, round, where the pad has a place for it: the Nintendo
  // pad draws it low in the middle, between the d-pad and the right stick, as the Switch 2 Pro
  // Controller has it.
  misc2?: Point & { r: number };
  // Its bottom edge is `narrow` shorter at each end than its top.
  touchpad?: Point & { width: number; height: number; narrow: number };
  // Where a fight pad shows its direction in numpad notation.
  readout?: Point;
  // Whether the d-pad and the left stick share one plate, as on a PC fight pad.
  plate?: boolean;
}

export const PADS: Record<LabelSet, Pad> = {
  // Offset sticks, a cross d-pad on a round disc, and a large guide button at the top with back
  // and start below it and a small share bar under them.
  xbox: {
    leftStick: { x: 152, y: 164 },
    rightStick: { x: 372, y: 242 },
    dpad: { x: 228, y: 242, kind: 'disc' },
    face: { x: 448, y: 164, kind: 'diamond' },
    guide: { x: 300, y: 124, r: 19 },
    back: { x: 254, y: 168, r: 13 },
    start: { x: 346, y: 168, r: 13 },
    misc1: { x: 300, y: 206, width: 28, height: 14, icon: true }
  },

  // Offset sticks, a cross d-pad, and minus and plus at the top with capture below minus and
  // home below plus, and C, where the pad has it, low between the d-pad and the right stick.
  nintendo: {
    leftStick: { x: 152, y: 166 },
    rightStick: { x: 372, y: 254 },
    dpad: { x: 228, y: 254, kind: 'cross' },
    face: { x: 448, y: 166, kind: 'diamond' },
    back: { x: 250, y: 132, r: 12 },
    start: { x: 350, y: 132, r: 12 },
    misc1: { x: 262, y: 178, r: 11 },
    guide: { x: 338, y: 178, r: 13 },
    misc2: { x: 300, y: 286, r: 10 }
  },

  // Sticks side by side below, a d-pad of four separate buttons, a touchpad narrowing towards
  // the bottom between the d-pad and the face buttons with create and options leaning beside
  // it, and the guide button between the sticks with mute lying at their lower edge.
  playstation: {
    leftStick: { x: 228, y: 230 },
    rightStick: { x: 372, y: 230 },
    dpad: { x: 144, y: 162, kind: 'split' },
    face: { x: 456, y: 162, kind: 'diamond' },
    touchpad: { x: 212, y: 94, width: 176, height: 68, narrow: 12 },
    back: { x: 198, y: 112, width: 8, height: 22, print: true },
    start: { x: 402, y: 112, width: 8, height: 22, print: true },
    guide: { x: 300, y: 230, r: 15 },
    misc1: { x: 300, y: 266, width: 30, height: 7 }
  }
};

// Fight pads, in the likeness of HORI's Fighting Commander OCTA: a large d-pad on an octagonal
// plate at the top left, where a pad's left stick would be; one stick below it; six face buttons in
// two rows, mapped as fight sticks map them, so R1 and R2 are among them; L1 and L2 on the right
// shoulder, completing a fight stick's eight under the right hand; and the stick clicks on the
// left shoulder. The PC one, for Xbox's labels and Nintendo's, sets the d-pad and the stick on one
// plate, with the guide button at the top and the small buttons in a row under it; the PlayStation
// one has the touchpad across the top, Create and Options beside it and the PS button under it.
const FIGHT = {
  dpad: { x: 126, y: 178, kind: 'octagon' },
  face: { x: 392, y: 196, kind: 'rows' },
  readout: { x: 96, y: 266 }
} as const;

const PC_FIGHT = { ...FIGHT, leftStick: { x: 209, y: 242 }, plate: true } as const;

export const FIGHT_PADS: Record<LabelSet, Pad> = {
  xbox: {
    ...PC_FIGHT,
    guide: { x: 300, y: 126, r: 17 },
    back: { x: 246, y: 164, r: 12 },
    start: { x: 354, y: 164, r: 12 },
    misc1: { x: 300, y: 180, width: 26, height: 13, icon: true }
  },
  nintendo: {
    ...PC_FIGHT,
    back: { x: 256, y: 132, r: 12 },
    start: { x: 344, y: 132, r: 12 },
    misc1: { x: 266, y: 176, r: 11 },
    guide: { x: 334, y: 176, r: 13 }
  },
  playstation: {
    ...FIGHT,
    leftStick: { x: 220, y: 246 },
    touchpad: { x: 200, y: 94, width: 200, height: 62, narrow: 10 },
    back: { x: 188, y: 108, width: 8, height: 22, print: true },
    start: { x: 412, y: 108, width: 8, height: 22, print: true },
    guide: { x: 300, y: 186, r: 15 },
    misc1: { x: 300, y: 264, width: 30, height: 8 }
  }
};
