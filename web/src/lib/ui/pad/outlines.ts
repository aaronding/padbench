// The outlines of the pads drawn for their labels and the fight pads (docs/plan.md, Controller
// drawings). Each pad drawn for its labels is in its family's likeness, so an Xbox, PlayStation or
// Nintendo pad shows at a glance, in padbench's own outline, which copies no real pad's: the pads
// drawn as themselves do that (skins.ts). The fight pads are in their makers' likeness rather than
// a family's.

import type { LabelSet } from '$lib/model/controls';
import type { Half } from './shapes';

/**
 * A pad's shape, drawn curved through its points (shapes.ts): the right half of its outline, from
 * the top centre round to the bottom centre; its right shoulder button and trigger, which stand
 * behind the body (ShouldersBehind.svelte); the right grip's inner edge, from its tip up to where
 * it meets the middle, where back buttons sit; and where the right motor sits.
 */
export interface Shape {
  outline: Half;
  shoulder: { outline: Half; label: Spot };
  trigger: { outline: Half; label: Spot; base: number };
  grip: readonly [tip: Spot, bend: Spot, top: Spot];
  motor: Spot;
  /** The right trigger's motor's centre, which the motor test shows on an Xbox pad's, the left
   * mirroring it: on the part of the trigger above the shoulder, clear of its label, drawn as
   * TRIGGER_MOTOR says. */
  triggerMotor: Spot;
}

/** A point as an outline lists it: [x, y]. */
type Spot = Half[number];

/** How the trigger motors are drawn on these pads: at half a grip motor's size, which the
 * triggers leave room for above their shoulders, and upright. */
export const TRIGGER_MOTOR = { scale: 0.5, tilt: 0 } as const;

export const PAD_SHAPES: Record<LabelSet, Shape> = {
  // Compact and broad, the bumpers wrapping the top corners, and short, full grips.
  xbox: {
    outline: [
      [300, 88],
      [420, 90],
      [464, 98],
      [498, 112],
      [520, 134],
      [534, 166],
      [560, 264],
      [568, 310],
      [566, 350],
      [550, 380],
      [522, 394],
      [496, 388],
      [472, 360],
      [448, 326],
      [422, 304],
      [380, 298],
      [300, 298]
    ],
    shoulder: {
      outline: [
        [404, 76],
        [446, 78],
        [486, 90],
        [516, 108],
        [536, 134],
        [544, 154],
        [530, 160],
        [512, 130],
        [488, 114],
        [452, 102],
        [410, 98],
        [402, 88]
      ],
      label: [462, 90]
    },
    trigger: {
      outline: [
        [414, 78],
        [418, 56],
        [434, 42],
        [460, 38],
        [486, 44],
        [506, 60],
        [516, 84],
        [504, 94],
        [474, 84],
        [444, 80]
      ],
      label: [462, 60],
      base: 82
    },
    grip: [
      [496, 388],
      [448, 326],
      [422, 304]
    ],
    motor: [514, 320],
    triggerMotor: [485, 60]
  },

  // A flat top, wide round the touchpad, short shoulder buttons on the corners, and long grips
  // reaching down and out.
  playstation: {
    outline: [
      [300, 80],
      [446, 82],
      [494, 88],
      [520, 98],
      [536, 118],
      [548, 158],
      [572, 268],
      [582, 324],
      [580, 356],
      [568, 386],
      [548, 402],
      [526, 404],
      [510, 390],
      [470, 310],
      [446, 294],
      [404, 288],
      [300, 288]
    ],
    shoulder: {
      outline: [
        [440, 84],
        [442, 68],
        [456, 60],
        [484, 60],
        [508, 68],
        [524, 84],
        [530, 104],
        [516, 104],
        [490, 94],
        [458, 90]
      ],
      label: [484, 74]
    },
    trigger: {
      outline: [
        [448, 64],
        [450, 44],
        [464, 28],
        [486, 24],
        [506, 32],
        [518, 50],
        [522, 76],
        [504, 70],
        [476, 64]
      ],
      label: [486, 46],
      base: 61
    },
    grip: [
      [510, 390],
      [470, 310],
      [446, 294]
    ],
    motor: [536, 330],
    triggerMotor: [485, 33]
  },

  // A long, flat top under a long bumper, and long grips that run nearly straight down.
  nintendo: {
    outline: [
      [300, 92],
      [440, 94],
      [488, 102],
      [516, 116],
      [530, 140],
      [538, 178],
      [556, 342],
      [560, 376],
      [550, 398],
      [528, 406],
      [506, 402],
      [490, 384],
      [470, 350],
      [448, 324],
      [418, 316],
      [300, 316]
    ],
    shoulder: {
      outline: [
        [396, 94],
        [398, 78],
        [440, 76],
        [486, 82],
        [516, 96],
        [536, 118],
        [542, 140],
        [528, 144],
        [512, 122],
        [486, 108],
        [440, 100],
        [400, 100]
      ],
      label: [462, 87]
    },
    trigger: {
      outline: [
        [410, 80],
        [414, 60],
        [436, 48],
        [470, 46],
        [500, 54],
        [522, 72],
        [530, 96],
        [512, 94],
        [480, 84],
        [440, 82]
      ],
      label: [468, 64],
      base: 79
    },
    grip: [
      [506, 402],
      [470, 350],
      [448, 324]
    ],
    motor: [512, 330],
    triggerMotor: [491, 64]
  }
};

// The fight pads' shapes, their makers' rather than a family's, in the likeness of HORI's Fighting
// Commander OCTA: long, flat shoulder buttons along the top edge, a broad body, and short grips.
// The PC one, for Xbox's labels and Nintendo's, is squarer, with longer grips; the PlayStation one
// rounder.
const PC_FIGHT: Shape = {
  outline: [
    [300, 88],
    [400, 88],
    [480, 90],
    [528, 96],
    [552, 108],
    [566, 130],
    [574, 170],
    [578, 230],
    [578, 290],
    [572, 340],
    [556, 378],
    [528, 398],
    [498, 394],
    [474, 366],
    [448, 330],
    [416, 314],
    [364, 308],
    [300, 306]
  ],
  shoulder: {
    outline: [
      [372, 90],
      [374, 78],
      [384, 74],
      [518, 74],
      [532, 80],
      [542, 94],
      [548, 114],
      [372, 104]
    ],
    label: [458, 82]
  },
  trigger: {
    outline: [
      [384, 76],
      [386, 56],
      [396, 50],
      [508, 50],
      [520, 56],
      [526, 78]
    ],
    label: [456, 62],
    base: 74
  },
  grip: [
    [498, 394],
    [448, 330],
    [416, 314]
  ],
  motor: [522, 320],
  triggerMotor: [479, 62]
};

const PS_FIGHT: Shape = {
  outline: [
    [300, 86],
    [380, 86],
    [452, 88],
    [504, 96],
    [538, 110],
    [558, 136],
    [568, 176],
    [572, 232],
    [570, 290],
    [562, 334],
    [542, 370],
    [514, 388],
    [488, 382],
    [466, 354],
    [442, 324],
    [410, 306],
    [362, 300],
    [300, 300]
  ],
  shoulder: {
    outline: [
      [380, 90],
      [382, 78],
      [394, 72],
      [506, 72],
      [524, 78],
      [536, 94],
      [542, 116],
      [380, 104]
    ],
    label: [458, 82]
  },
  trigger: {
    outline: [
      [390, 74],
      [392, 56],
      [402, 50],
      [500, 50],
      [514, 56],
      [520, 76]
    ],
    label: [456, 62],
    base: 72
  },
  grip: [
    [488, 382],
    [442, 324],
    [410, 306]
  ],
  motor: [518, 318],
  triggerMotor: [479, 62]
};

export const FIGHT_SHAPES: Record<LabelSet, Shape> = {
  xbox: PC_FIGHT,
  nintendo: PC_FIGHT,
  playstation: PS_FIGHT
};
