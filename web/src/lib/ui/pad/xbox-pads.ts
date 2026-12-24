// The Xbox One controller, the Xbox Wireless Controller of the Series X|S and the Elite Series 2,
// drawn as themselves (docs/plan.md, Controller drawings): each pad's real outline and parts,
// traced from a front photograph of it and drawn in outlines as the DualSense is, in padbench's
// own SVG, with no logo or wordmark of Microsoft's, so the guide button carries the house every
// drawing's guide button carries. One component, XboxPad.svelte, draws all three from this table,
// as SonyPad.svelte draws the two Sony pads from sony-pads.ts. Only the drawings load it, after
// the page has painted; where each sits on the stage, skins.ts says.

import type { XboxSkin } from './xbox';
import { TRIGGER_MOTOR, XBOX_SERIES, type XboxPad } from './xbox-series-pad';

export { TRIGGER_MOTOR, type XboxPad };

export const XBOX_PADS: Record<XboxSkin, XboxPad> = {
  // Traced from a straight front photograph of the One S, the second model, at its published
  // 153 mm wide, and standing for the first model too, as their record does: the large bumpers,
  // which stand above the top edge and wrap over its corners, the grips flaring out low down, and
  // the face's top edge dipping under the large guide button. The d-pad is a cross in a round
  // well.
  'xbox-one': {
    outline: [
      [300, 48.5],
      [340, 48.5],
      [370, 49.5],
      [379.5, 57],
      [414.5, 56],
      [459, 71.5],
      [480, 86],
      [496, 90],
      [510, 113.5],
      [520, 141],
      [530.5, 170],
      [539, 195.5],
      [548.5, 225],
      [560, 271.5],
      [565.5, 307.5],
      [566.5, 340.5],
      [557.5, 377],
      [541, 398],
      [517.5, 410.5],
      [509.5, 411.5],
      [502.5, 407.5],
      [494.5, 401],
      [482, 388.5],
      [460.5, 361],
      [434, 328.5],
      [427, 321.5],
      [416.5, 314],
      [395, 307.5],
      [356, 307],
      [329, 307],
      [300, 307]
    ],
    shoulder: {
      outline: [
        [372.5, 59],
        [374.5, 49],
        [383.5, 45],
        [397, 38.5],
        [432, 44],
        [465.5, 56.5],
        [480.5, 67.5],
        [488.5, 82],
        [495, 89.5],
        [491, 114.5],
        [487.5, 117],
        [463.5, 100],
        [430.5, 86.5],
        [395.5, 81],
        [385, 83],
        [377, 82],
        [373, 72.5],
        [372.5, 66.5]
      ],
      label: [428, 51]
    },
    trigger: {
      outline: [
        [400, 38],
        [403, 28],
        [410.5, 19.5],
        [432, 16],
        [452, 24.5],
        [467, 41],
        [474, 62],
        [473, 67.5],
        [458.5, 60.5],
        [438, 52.5],
        [416.5, 47.5],
        [401.5, 45.5]
      ],
      label: [432, 30],
      base: 44
    },
    sticks: [
      [161.5, 140],
      [372, 221.5]
    ],
    dpad: { x: 229, y: 228.5, kind: 'cross', scale: 0.83, well: 45.5 },
    face: { x: 439.5, y: 141.5, spread: 36.5, r: 15.5 },
    guide: { x: 300, y: 86.5, r: 20.5 },
    start: { x: 339.5, y: 140, r: 9 },
    nose: [
      [300, 115],
      [321.5, 114.5],
      [339, 112],
      [348.5, 109.5],
      [355.5, 104],
      [366, 93.5],
      [375, 83],
      [384, 72],
      [395, 61.5],
      [408.5, 56],
      [413.5, 53.5]
    ],
    motor: [506, 340],
    triggerMotor: [452, 42.5]
  },

  'xbox-series': XBOX_SERIES,

  // Traced from a straight front photograph of the pad at the same 153 mm wide, which its face
  // buttons' spacing, the same as on the other two, bears out: an outline and bumpers close to the
  // One's, the rubber grips, whose edge runs down each grip's outer side and across its handle, the d-pad a
  // dish on its plate with sixteen marks round it, the three profile lights beside it, and the
  // profile button under the guide button. The paddles, on its back, show below the grips.
  'xbox-elite-2': {
    outline: [
      [300, 48],
      [334, 48],
      [360, 48.5],
      [371.5, 48],
      [381.5, 57],
      [413.5, 54.5],
      [455.5, 66.5],
      [482, 84],
      [492.5, 85.5],
      [505.5, 101],
      [509.5, 110.5],
      [518.5, 134.5],
      [530, 166],
      [542, 202.5],
      [548, 222],
      [558.5, 263],
      [562.5, 281.5],
      [566, 314],
      [566, 337.5],
      [559.5, 368],
      [552.5, 382],
      [537.5, 398],
      [510.5, 410.5],
      [503.5, 407],
      [495, 400.5],
      [476, 381],
      [446, 342.5],
      [434, 329.5],
      [428, 326.5],
      [421.5, 320],
      [416, 314.5],
      [407.5, 309.5],
      [395, 308],
      [356, 307.5],
      [329, 307.5],
      [300, 307.5]
    ],
    shoulder: {
      outline: [
        [372, 58],
        [374, 49],
        [383, 44.5],
        [397, 38.5],
        [431.5, 43],
        [464, 55],
        [480.5, 66.5],
        [487, 80],
        [492, 86],
        [490.5, 105],
        [489.5, 113],
        [484.5, 111.5],
        [461, 95],
        [428.5, 83],
        [407, 80],
        [393.5, 81.5],
        [377.5, 81.5],
        [373, 74],
        [372, 64.5]
      ],
      label: [428, 50]
    },
    trigger: {
      outline: [
        [400, 38],
        [403, 28],
        [410.5, 19.5],
        [432, 15.5],
        [452, 24],
        [467, 40.5],
        [474, 61],
        [473, 66.5],
        [459, 59.5],
        [438, 52],
        [416.5, 47],
        [401.5, 45.5]
      ],
      label: [432, 29.5],
      base: 43
    },
    sticks: [
      [161, 139.5],
      [371, 222.5]
    ],
    dpad: { x: 227, y: 229, kind: 'disc', scale: 0.9 },
    face: { x: 440.5, y: 141.5, spread: 36, r: 14.5 },
    guide: { x: 300, y: 86.5, r: 19.5 },
    start: { x: 338, y: 141.5, r: 10.5 },
    profile: { x: 300, y: 169, width: 24, height: 9 },
    profiles: { x: 300, y: [219.5, 228, 236.5], width: 12, height: 3 },
    ticks: { inner: 48, outer: 52.5, long: 55 },
    nose: [
      [300, 115],
      [322, 114.5],
      [339.5, 113.5],
      [348.5, 112],
      [358, 107.5],
      [366.5, 99.5],
      [374, 90.5],
      [382.5, 80],
      [391.5, 69],
      [402.5, 62],
      [410.5, 56.5],
      [414, 53]
    ],
    grip: [
      [494, 85],
      [504, 117.5],
      [512, 144],
      [517.5, 171],
      [512, 182.5],
      [493, 198],
      [473.5, 213.5],
      [454, 229],
      [435, 248],
      [420, 267],
      [412.5, 286.5],
      [410.5, 302],
      [408.5, 316]
    ],
    paddles: {
      upper: { x: 434, y: 353, tilt: 47.5 },
      lower: { x: 465, y: 387, tilt: 47.5 }
    },
    motor: [506, 340],
    triggerMotor: [452.5, 42.5]
  }
};
