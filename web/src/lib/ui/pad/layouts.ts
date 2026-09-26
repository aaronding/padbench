import type { Control, LabelSet } from '$lib/model/controls';
import type { GlyphName } from './Glyph.svelte';
import { PADS } from './pads';

// The layouts, as the layout picker offers them. Which one a controller gets comes from its model,
// or from the picker; its labels come from the label set. A pad is drawn for its label set (see
// PADS in pads.ts). Leverless boards with keyboard keys report nothing that sets them apart, so
// only the picker chooses that layout.
export const LAYOUTS = ['pad', 'arcade', 'leverless', 'leverless-keys'] as const;
export type Layout = (typeof LAYOUTS)[number];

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

// Every control a drawing shows. A control a drawing lacks is never "broken", only unseen.
export function shownControls(layout: Layout, labels: LabelSet): readonly Control[] {
  if (layout === 'pad') return PADS[labels].touchpad ? [...PAD, 'touchpad'] : PAD;
  return ARCADE;
}

// The small function buttons carry an icon rather than their name.
export const FUNCTION_GLYPHS: Record<
  LabelSet,
  Record<'back' | 'start' | 'guide' | 'misc1', GlyphName>
> = {
  xbox: { back: 'view', start: 'menu', guide: 'guide', misc1: 'share' },
  playstation: { back: 'share', start: 'menu', guide: 'guide', misc1: 'mute' },
  nintendo: { back: 'minus', start: 'plus', guide: 'home', misc1: 'capture' }
};
