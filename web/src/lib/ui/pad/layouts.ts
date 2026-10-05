import type { Control, LabelSet } from '$lib/model/controls';
import type { GlyphName } from './Glyph.svelte';
import { FIGHT_PADS, PADS } from './pads';
import { DRAWINGS, type Skin } from './skins';

// The layouts, as the layout picker offers them. Which one a controller gets comes from its model,
// or from the picker, on the website and in the app alike; its labels come from the label set. A
// pad or a fight pad is drawn for its label set (see pads.ts); a retro pad and a GameCube-style
// pad print their own letters whatever the set. Fight pads have ids of their own, so a known one
// can be recognised; leverless boards with keyboard keys report nothing that sets them apart, so
// only the picker chooses that layout.
export const LAYOUTS = [
  'pad',
  'fight-pad',
  'retro',
  'gamecube',
  'arcade',
  'leverless',
  'leverless-keys'
] as const;
export type Layout = (typeof LAYOUTS)[number];

// The layouts drawn as a pad in the hands, on a taller box than the boards.
export function isPad(layout: Layout): boolean {
  return layout === 'pad' || layout === 'fight-pad' || layout === 'retro' || layout === 'gamecube';
}

// The layouts that print their own letters whatever the label set, so the picker offers no set
// for them.
export function printsOwnLetters(layout: Layout): boolean {
  return layout === 'retro' || layout === 'gamecube';
}

// The box a layout is drawn in, as an SVG viewBox: a pad's is taller than a board's, and a retro
// pad, smaller than the others, gets one cropped close round it, so it does not sit in a margin
// of empty space. A pad drawn as itself has its own (skins.ts). The stage sizes the drawing from
// its width over its height.
export function viewBoxOf(
  layout: Layout,
  skin?: Skin
): readonly [x: number, y: number, w: number, h: number] {
  if (skin) return DRAWINGS[skin].viewBox;
  if (layout === 'retro') return [20, 70, 560, 300];
  return isPad(layout) ? [0, 0, 600, 420] : [0, 0, 600, 340];
}

/** The share of a drawing's box width left empty on each side of the pad's top third, beside its
 * triggers, where their meters stand on the stage: a pad drawn as itself says its own; the shared
 * pad outline (body.ts) reaches to within 5% of its box there, and the retro pad's lobes to within
 * 7%; a board has no trigger meters. */
export function marginOf(layout: Layout, skin?: Skin): number {
  if (skin) return DRAWINGS[skin].margin;
  if (layout === 'retro') return 0.07;
  return isPad(layout) ? 0.05 : 0;
}

// A pad's back buttons or paddles, which a pad or a fight pad shows only when the device has them.
export const PADDLES = ['left_paddle1', 'left_paddle2', 'right_paddle1', 'right_paddle2'] as const;
export type Paddle = (typeof PADDLES)[number];

const PAD: readonly Control[] = [
  'south',
  'east',
  'west',
  'north',
  'back',
  'guide',
  'start',
  'left_stick',
  'right_stick',
  'left_shoulder',
  'right_shoulder',
  'left_trigger',
  'right_trigger',
  'dpad_up',
  'dpad_down',
  'dpad_left',
  'dpad_right',
  'misc1'
];

// The eight attack buttons of an arcade stick or a leverless board, in the order fight sticks map
// them: the top row, then the bottom row, from the left.
export const ATTACK_ROWS: readonly (readonly Control[])[] = [
  ['west', 'north', 'right_shoulder', 'left_shoulder'],
  ['south', 'east', 'right_trigger', 'left_trigger']
];

// Arcade sticks and leverless boards all show the same controls, laid out differently.
const ARCADE: readonly Control[] = [
  ...ATTACK_ROWS.flat(),
  'back',
  'guide',
  'start',
  'left_stick',
  'right_stick',
  'dpad_up',
  'dpad_down',
  'dpad_left',
  'dpad_right'
];

// A retro six-button pad: the eight buttons of a fight stick (six on the face, L and R on top),
// the three small buttons and the d-pad; no sticks.
const RETRO: readonly Control[] = [
  ...ATTACK_ROWS.flat(),
  'back',
  'guide',
  'start',
  'dpad_up',
  'dpad_down',
  'dpad_left',
  'dpad_right'
];

// A GameCube-style pad: four face buttons, Z and ZL, the analog L and R, start, and the home and
// capture buttons of the newer ones; its sticks do not click.
const GAMECUBE: readonly Control[] = [
  'south',
  'east',
  'west',
  'north',
  'left_shoulder',
  'right_shoulder',
  'left_trigger',
  'right_trigger',
  'start',
  'guide',
  'misc1',
  'dpad_up',
  'dpad_down',
  'dpad_left',
  'dpad_right'
];

// The controls of a pad drawn as itself: a pad's, with the touchpad on the Sony pads, Mute on a
// DualSense alone, Capture on a Switch Pro Controller, whose ZL and ZR are triggers that only
// click, Share on the Series' Xbox pad, and the four paddles on an Elite.
const NO_MISC1 = PAD.filter((control) => control !== 'misc1');
const SKINNED: Record<Skin, readonly Control[]> = {
  dualsense: [...PAD, 'touchpad'],
  'dualshock-4': [...NO_MISC1, 'touchpad'],
  'switch-pro': PAD,
  'xbox-one': NO_MISC1,
  'xbox-series': PAD,
  'xbox-elite-2': [...NO_MISC1, ...PADDLES]
};

// Every control a drawing shows. A control a drawing lacks is never "broken", only unseen. A fight
// pad shows a pad's controls, some of them moved: R1, R2 and the stick clicks. A pad or a fight
// pad also shows the paddles the device has. A pad drawn as itself shows its own.
export function shownControls(
  layout: Layout,
  labels: LabelSet,
  paddles: readonly Paddle[] = [],
  skin?: Skin
): readonly Control[] {
  if (skin) return SKINNED[skin];
  if (layout === 'pad' || layout === 'fight-pad') {
    const pad = (layout === 'pad' ? PADS : FIGHT_PADS)[labels];
    return [...(pad.touchpad ? [...PAD, 'touchpad' as const] : PAD), ...paddles];
  }
  if (layout === 'retro') return RETRO;
  if (layout === 'gamecube') return GAMECUBE;
  return ARCADE;
}

// The small function buttons carry an icon rather than their name.
export const FUNCTION_GLYPHS: Record<
  LabelSet,
  Record<'back' | 'start' | 'guide' | 'misc1', GlyphName>
> = {
  xbox: { back: 'view', start: 'menu', guide: 'home', misc1: 'share' },
  playstation: { back: 'create', start: 'menu', guide: 'ps', misc1: 'mute' },
  nintendo: { back: 'minus', start: 'plus', guide: 'home', misc1: 'capture' }
};
