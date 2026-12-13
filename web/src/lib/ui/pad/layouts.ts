import type { Control, LabelSet } from '$lib/model/controls';
import type { GlyphName } from './Glyph.svelte';
import { FIGHT_PADS, PADS } from './pads';
import { DRAWINGS, type Skin } from './skins';

// The layouts. Which one a controller gets comes from its model, or from the layout picker, on the
// website and in the app alike; its labels come from the label set. A pad or a fight pad is drawn
// for its label set (see pads.ts). Fight pads have ids of their own, so a known one can be
// recognised; leverless boards with keyboard keys report nothing that sets them apart, so the
// picker lists both leverless layouts as one, and only the toggle on that drawing chooses the keys
// (LeverlessDirections.svelte).
export const LAYOUTS = ['pad', 'fight-pad', 'arcade', 'leverless', 'leverless-keys'] as const;
export type Layout = (typeof LAYOUTS)[number];

// The layouts drawn as a pad in the hands, on a taller box than the boards.
export function isPad(layout: Layout): boolean {
  return layout === 'pad' || layout === 'fight-pad';
}

// The box a layout is drawn in, as an SVG viewBox: a pad's is taller than a board's. A pad drawn as
// itself has its own (skins.ts). The stage sizes the drawing from its width over its height.
export function viewBoxOf(
  layout: Layout,
  skin?: Skin
): readonly [x: number, y: number, w: number, h: number] {
  if (skin) return DRAWINGS[skin].viewBox;
  return isPad(layout) ? [0, 0, 600, 420] : [0, 0, 600, 340];
}

/** The share of a drawing's box width left empty on each side of the pad's top third, beside its
 * triggers, where their meters stand on the stage: a pad drawn as itself says its own; every other
 * pad's outline (outlines.ts) reaches to within 5% of its box there; a board has no trigger
 * meters. */
export function marginOf(layout: Layout, skin?: Skin): number {
  if (skin) return DRAWINGS[skin].margin;
  return isPad(layout) ? 0.05 : 0;
}

// A pad's back buttons or paddles, which a pad or a fight pad shows only when the device has them.
export const PADDLES = ['left_paddle1', 'left_paddle2', 'right_paddle1', 'right_paddle2'] as const;
export type Paddle = (typeof PADDLES)[number];

// The buttons a drawing shows only when the device has them: a pad's or a fight pad's paddles, and
// C, the button the Switch 2's pads add, where the pad has a place for it; and the touchpad's
// button of an arcade stick or a leverless board, which a pad or a fight pad shows by its labels.
export const EXTRA_BUTTONS = [...PADDLES, 'misc2', 'touchpad'] as const;
export type ExtraButton = (typeof EXTRA_BUTTONS)[number];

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

// The controls of a pad drawn as itself: a pad's, with the touchpad on the Sony pads, Mute on a
// DualSense alone, Capture on a Switch Pro Controller, whose ZL and ZR are triggers that only
// click, and on a Switch 2 Pro Controller C, GL and GR besides, Share on the Series' Xbox pad, the
// four paddles on an Elite, and on a Steam Controller Quick Access, its trackpads' clicks, the left
// as SDL's touchpad and the right as its misc2, and its four back buttons.
const NO_MISC1 = PAD.filter((control) => control !== 'misc1');
const SKINNED: Record<Skin, readonly Control[]> = {
  dualsense: [...PAD, 'touchpad'],
  'dualshock-4': [...NO_MISC1, 'touchpad'],
  'switch-pro': PAD,
  'switch-2-pro': [...PAD, 'misc2', 'left_paddle1', 'right_paddle1'],
  'xbox-one': NO_MISC1,
  'xbox-series': PAD,
  'xbox-elite-2': [...NO_MISC1, ...PADDLES],
  'steam-controller': [...PAD, 'touchpad', 'misc2', ...PADDLES]
};

// Every control a drawing shows. A control a drawing lacks is never "broken", only unseen. A fight
// pad shows a pad's controls, some of them moved: R1, R2 and the stick clicks. A pad or a fight
// pad also shows the extra buttons the device has, where it has a place for them, and a touchpad
// where its labels are PlayStation's; an arcade stick or a leverless board shows a touchpad's
// button where the device has one. A pad drawn as itself shows its own.
export function shownControls(
  layout: Layout,
  labels: LabelSet,
  extras: readonly ExtraButton[] = [],
  skin?: Skin
): readonly Control[] {
  if (skin) return SKINNED[skin];
  if (layout === 'pad' || layout === 'fight-pad') {
    const pad = (layout === 'pad' ? PADS : FIGHT_PADS)[labels];
    const placed = extras.filter((id) => id !== 'touchpad' && (id !== 'misc2' || pad.misc2));
    return [...(pad.touchpad ? [...PAD, 'touchpad' as const] : PAD), ...placed];
  }
  return extras.includes('touchpad') ? [...ARCADE, 'touchpad'] : ARCADE;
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
