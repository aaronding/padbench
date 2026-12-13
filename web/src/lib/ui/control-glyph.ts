// Which of the drawings' shapes stands for a control's label where the label is shown as text,
// in the details and on the cards, drawn alone in place of the text, which stays for screen
// readers: the symbols a system font draws its own way (✕ ○ □ △, the d-pad's arrows, Nintendo's −
// and +), the small function buttons' icons as the drawing has them (Create's rays, Options'
// lines, Mute's microphone, PS), Share's arrow wherever a pad prints Share (a DualShock 4's, where
// the DualSense has Create, as well as the Series' Xbox pad's), the house on Steam's pads' Steam
// button and the three dots on their Quick Access button, and the touchpad, which has no printed
// name, as its outline. Another word a pad prints (a DualShock 3's Select and Start, a Steam pad's
// trackpads) keeps its word, since the icon there is the set's or none.

import { labelOf, type Control, type LabelSet } from '$lib/model/controls';
import { m } from '$lib/paraglide/messages.js';
import { glyphFor, type GlyphName } from './pad/Glyph.svelte';
import { FUNCTION_GLYPHS } from './pad/layouts';

export interface LabelGlyph {
  name: GlyphName;
  /** Degrees clockwise: the arrow is drawn pointing up. */
  turn: number;
}

const ARROWS: Record<string, number> = { '↑': 0, '→': 90, '↓': 180, '←': 270 };
const SIGNS: Record<string, GlyphName> = { '−': 'minus', '+': 'plus' };
const FUNCTIONS = new Set(['back', 'start', 'guide', 'misc1']);

/** The shape for a control's label, if it has one: `id` is the control's, `text` its label in
 * `labels`, the set the drawing uses. */
export function labelGlyph(id: string, text: string, labels: LabelSet): LabelGlyph | undefined {
  if (text in ARROWS) return { name: 'arrow', turn: ARROWS[text] };
  const symbol = glyphFor(text) ?? SIGNS[text];
  if (symbol) return { name: symbol, turn: 0 };
  if (id === 'touchpad' && text === m.label_touchpad()) return { name: 'touchpad', turn: 0 };
  if (FUNCTIONS.has(id) && text === m.label_share()) return { name: 'share', turn: 0 };
  if (id === 'guide' && text === m.label_steam()) return { name: 'home', turn: 0 };
  if (id === 'misc1' && text === m.label_quick_access()) return { name: 'more', turn: 0 };
  if (FUNCTIONS.has(id) && labelOf(labels, id as Control) === text) {
    const name = FUNCTION_GLYPHS[labels][id as keyof (typeof FUNCTION_GLYPHS)[LabelSet]];
    return { name, turn: 0 };
  }
  return undefined;
}

/** A stand-in for a control's label inside a message, which `between` splits at. */
export const LABEL_MARK = '\u{E000}';

/** A message's text around its labels, each written as LABEL_MARK: one more part than labels. */
export function between(text: string): string[] {
  return text.split(LABEL_MARK);
}
