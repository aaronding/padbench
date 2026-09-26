// Named controls: SDL3's gamepad names, lowercased without their prefix, the same on every
// controller. See Named controls in docs/plan.md.

export const BUTTONS = [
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
  'dpad_up',
  'dpad_down',
  'dpad_left',
  'dpad_right',
  'misc1',
  'right_paddle1',
  'left_paddle1',
  'right_paddle2',
  'left_paddle2',
  'touchpad',
  'misc2',
  'misc3',
  'misc4',
  'misc5',
  'misc6'
] as const;

// Triggers are axes, as in SDL, with a "pressed" threshold on top.
export const AXES = [
  'leftx',
  'lefty',
  'rightx',
  'righty',
  'left_trigger',
  'right_trigger'
] as const;

export type Button = (typeof BUTTONS)[number];
export type Axis = (typeof AXES)[number];
export type Trigger = 'left_trigger' | 'right_trigger';

// A control the drawings show as one part: a button, or a trigger.
export type Control = Button | Trigger;

// Which printed names a controller carries. The drawing's shape is chosen separately, so a
// leverless board in PS4 mode shows PlayStation labels on its buttons.
export const LABEL_SETS = ['xbox', 'playstation', 'nintendo'] as const;
export type LabelSet = (typeof LABEL_SETS)[number];

// What is printed on the controller, never translated. The words around the labels are. Controls
// with no printed name, such as the touchpad, have no label here.
export const LABELS: Record<LabelSet, Partial<Record<Control, string>>> = {
  xbox: {
    south: 'A',
    east: 'B',
    west: 'X',
    north: 'Y',
    left_shoulder: 'LB',
    right_shoulder: 'RB',
    left_trigger: 'LT',
    right_trigger: 'RT',
    back: 'View',
    start: 'Menu',
    guide: 'Xbox',
    left_stick: 'LS',
    right_stick: 'RS',
    misc1: 'Share'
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
    back: 'Create',
    start: 'Options',
    guide: 'PS',
    left_stick: 'L3',
    right_stick: 'R3',
    misc1: 'Mute'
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
    guide: 'Home',
    left_stick: 'LS',
    right_stick: 'RS',
    misc1: 'Capture'
  }
};

export function labelOf(set: LabelSet, control: Control): string | undefined {
  return LABELS[set][control];
}
