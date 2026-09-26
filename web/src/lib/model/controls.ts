// Named controls and the label sets printed on controllers. The ids are the contract's (SDL3's
// names, lowercased without their prefix), the same on every controller; see Named controls in
// docs/plan.md.
//
// Letters, abbreviations and symbols are printed as they are and read the same in every
// language, so they are not translated. Words on or for a controller's buttons (View, Options,
// Home) are, like every string a user can read.

import type { StandardAxisId, StandardButtonId } from '$lib/input/contract';
import { m } from '$lib/paraglide/messages.js';
import type { TriggerId } from './triggers';

export type Button = StandardButtonId;
export type Axis = StandardAxisId;
export type Trigger = TriggerId;

// A control the drawings show as one part: a button, or a trigger.
export type Control = Button | Trigger;

// Which printed names a controller carries. The drawing's shape is chosen separately, so a
// leverless board in PS4 mode shows PlayStation labels on its buttons.
export const LABEL_SETS = ['xbox', 'playstation', 'nintendo'] as const;
export type LabelSet = (typeof LABEL_SETS)[number];

// What is printed on the controller, or a word for it (see above). Controls with no printed name,
// such as the touchpad, have no label here.
export const LABELS: Record<LabelSet, Partial<Record<Control, string | (() => string)>>> = {
  xbox: {
    south: 'A',
    east: 'B',
    west: 'X',
    north: 'Y',
    left_shoulder: 'LB',
    right_shoulder: 'RB',
    left_trigger: 'LT',
    right_trigger: 'RT',
    back: m.label_view,
    start: m.label_menu,
    guide: m.label_guide,
    left_stick: 'LS',
    right_stick: 'RS',
    misc1: m.label_share
  },
  playstation: {
    south: '✕',
    east: '○',
    west: '□',
    north: '△',
    left_shoulder: 'L1',
    right_shoulder: 'R1',
    left_trigger: 'L2',
    right_trigger: 'R2',
    back: m.label_create,
    start: m.label_options,
    guide: 'PS',
    left_stick: 'L3',
    right_stick: 'R3',
    misc1: m.label_mute
  },
  nintendo: {
    south: 'B',
    east: 'A',
    west: 'Y',
    north: 'X',
    left_shoulder: 'L',
    right_shoulder: 'R',
    left_trigger: 'ZL',
    right_trigger: 'ZR',
    back: '−',
    start: '+',
    guide: m.label_home,
    left_stick: 'LS',
    right_stick: 'RS',
    misc1: m.label_capture
  }
};

export function labelOf(set: LabelSet, control: Control): string | undefined {
  const label = LABELS[set][control];
  return typeof label === 'function' ? label() : label;
}
