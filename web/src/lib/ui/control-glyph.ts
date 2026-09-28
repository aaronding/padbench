// Which of the drawings' shapes stands for a control's label where the label is shown as text,
// in the details and on the tiles, drawn alone in place of the text, which stays for screen
// readers: the symbols a system font draws its own way (✕ ○ □ △, the d-pad's arrows, Nintendo's −
// and +), and the small function buttons' icons as the drawing has them (Create's rays, Options'
// lines, Mute's microphone, PS). A pad that prints another word there (a DualShock 4's Share,
// where the DualSense has Create) keeps its word, since the icon is the set's, and so does a
// control with no icon, such as the touchpad.

import { labelOf, type Control, type LabelSet } from '$lib/model/controls';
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
