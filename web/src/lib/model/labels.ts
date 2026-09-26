// Labels: what the UI shows for each control, standing for what is printed on the controller.
// Letters, abbreviations and arrows are printed as they are, and read the same in every language,
// so they are not translated. Buttons that carry an icon instead (View, Menu, Share, the Xbox
// button) are named in words, which are. Until layouts are detected every pad gets Xbox's, the
// layout most pads copy.
//
// Controls are shown in one order, whichever source read the pad: each source declares a pad's
// buttons in its own order (the Gamepad API's by index, XInput's by bit), and the same pad must
// read the same in the browser and in the app.

import {
  NUMBERED_BUTTON,
  type AxisInfo,
  type ButtonInfo,
  type DeviceInfo,
  type StandardAxisId,
  type StandardButtonId
} from '$lib/input/contract';
import { m } from '$lib/paraglide/messages.js';
import { isTrigger, type TriggerId } from './triggers';

const XBOX: Partial<Record<StandardButtonId | StandardAxisId, string | (() => string)>> = {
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
  dpad_up: '↑',
  dpad_down: '↓',
  dpad_left: '←',
  dpad_right: '→',
  misc1: m.label_share,
  // The Elite's paddles, numbered as printed on it: P1 and P2 under the right hand, upper first.
  right_paddle1: 'P1',
  right_paddle2: 'P2',
  left_paddle1: 'P3',
  left_paddle2: 'P4'
};

/** The label for a control: Xbox's for a standard id, otherwise the device's own name for it,
 * otherwise its id. */
export function controlLabel(control: ButtonInfo | AxisInfo): string {
  const label = XBOX[control.id as StandardButtonId | StandardAxisId];
  if (typeof label === 'function') return label();
  return label ?? control.raw ?? control.id;
}

/**
 * The order controls are shown in: the face buttons, the shoulders and triggers, the middle
 * buttons and stick clicks, the d-pad, then the rarer buttons. Numbered buttons follow, by
 * number.
 */
export const CONTROL_ORDER = [
  'south',
  'east',
  'west',
  'north',
  'left_shoulder',
  'right_shoulder',
  'left_trigger',
  'right_trigger',
  'back',
  'start',
  'left_stick',
  'right_stick',
  'dpad_up',
  'dpad_down',
  'dpad_left',
  'dpad_right',
  'guide',
  'misc1',
  'touchpad',
  'left_paddle1',
  'right_paddle1',
  'left_paddle2',
  'right_paddle2',
  'misc2',
  'misc3',
  'misc4',
  'misc5',
  'misc6'
] as const satisfies readonly (StandardButtonId | TriggerId)[];

const ORDER: readonly string[] = CONTROL_ORDER;

/** Where a control goes: its place in CONTROL_ORDER, or after all of it by its number. */
function rank(id: string): number {
  const named = ORDER.indexOf(id);
  if (named >= 0) return named;
  // A device's buttons are standard or numbered, so nothing else reaches here; if something did,
  // it would go last. Not Infinity, whose difference with itself is no order at all.
  if (!NUMBERED_BUTTON.test(id)) return Number.MAX_VALUE;
  return ORDER.length + Number(id.slice('button'.length));
}

/** A control the UI shows as pressable: a button, by its index in the device's buttons, or a
 * trigger, by its index in the device's axes. */
export type ShownControl =
  | { kind: 'button'; index: number; control: ButtonInfo }
  | { kind: 'trigger'; index: number; control: AxisInfo };

/** A device's buttons and triggers, in CONTROL_ORDER, to show as pressed or not. Its axes' values,
 * triggers' included, are shown apart from these. */
export function shownControls(device: Pick<DeviceInfo, 'buttons' | 'axes'>): ShownControl[] {
  const shown: ShownControl[] = device.buttons.map((control, index) => ({
    kind: 'button',
    index,
    control
  }));
  device.axes.forEach((control, index) => {
    if (isTrigger(control)) shown.push({ kind: 'trigger', index, control });
  });
  return shown.sort((a, b) => rank(a.control.id) - rank(b.control.id));
}
