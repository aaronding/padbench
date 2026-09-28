// Labels: what the UI shows for each control, from the label set printed on the controller (see
// controls.ts). Until models are matched (docs/plan.md, milestone 8), the set comes from the USB
// vendor, which every source that knows it reports alike: Sony's pads get PlayStation's,
// Nintendo's get Nintendo's, and every other pad Xbox's, the layout most pads copy. A few
// products are named where their vendor's set would misname them.
//
// Controls are shown in one order, whichever source read the pad: each source declares a pad's
// buttons in its own order (the Gamepad API's by index, XInput's by bit), and the same pad must
// read the same in the browser and in the app.

import {
  NUMBERED_BUTTON,
  deviceKey,
  type AxisInfo,
  type ButtonInfo,
  type DeviceInfo,
  type StandardButtonId
} from '$lib/input/contract';
import { labelOf, type Control, type LabelSet } from './controls';
import { m } from '$lib/paraglide/messages.js';
import { isTrigger, type TriggerId } from './triggers';

const SONY = 0x054c;
const NINTENDO = 0x057e;

/** A lone Joy-Con, left or right, which Chrome turns sideways: its buttons reach the page in
 * other places than a Pro Controller's, so Nintendo's labels would name every one wrongly. */
const SIDEWAYS = new Set(['057e:2006', '057e:2007']);

/** Words a product prints where its vendor's set has others: the PlayStation set's are the
 * DualSense's, and the pads before it named those buttons differently. */
const PRINTED: Readonly<Record<string, Partial<Record<Control, () => string>>>> = {
  // DualShock 4, both versions, and its wireless adapter: Share, not Create.
  '054c:05c4': { back: m.label_share },
  '054c:09cc': { back: m.label_share },
  '054c:0ba0': { back: m.label_share },
  // DualShock 3: Select and Start.
  '054c:0268': { back: m.label_select, start: m.label_start }
};

type Ids = Pick<DeviceInfo, 'vendor' | 'product'>;

/** The label set a pad is shown with, from its vendor. */
export function labelSetOf(device: Ids): LabelSet {
  if (SIDEWAYS.has(deviceKey(device.vendor, device.product))) return 'xbox';
  if (device.vendor === SONY) return 'playstation';
  if (device.vendor === NINTENDO) return 'nintendo';
  return 'xbox';
}

/** The label for a control of this pad, in a label set: its vendor's unless the player chose
 * another. In its vendor's set, a product's own word wins where it prints one; otherwise the
 * set's (see controlLabel). */
export function deviceLabel(
  control: ButtonInfo | AxisInfo,
  device: Ids,
  set: LabelSet = labelSetOf(device)
): string {
  const own = set === labelSetOf(device);
  const printed = own && PRINTED[deviceKey(device.vendor, device.product)]?.[control.id as Control];
  return printed ? printed() : controlLabel(control, set);
}

/** Labels every set shares: the d-pad's arrows, and the Elite's paddles, numbered as printed on
 * it, P1 and P2 under the right hand, upper first. */
export const SHARED_LABELS: Partial<Record<StandardButtonId, string>> = {
  dpad_up: '↑',
  dpad_down: '↓',
  dpad_left: '←',
  dpad_right: '→',
  right_paddle1: 'P1',
  right_paddle2: 'P2',
  left_paddle1: 'P3',
  left_paddle2: 'P4'
};

/** Words for controls with nothing printed on them, which a raw name would leave unrecognisable. */
const UNPRINTED: Partial<Record<StandardButtonId, () => string>> = {
  touchpad: m.label_touchpad
};

/** The label for a control: the set's for a standard id, otherwise a word for it, otherwise the
 * device's own name for it, otherwise its id. */
export function controlLabel(control: ButtonInfo | AxisInfo, set: LabelSet = 'xbox'): string {
  const id = control.id as Control;
  const word = UNPRINTED[id as StandardButtonId];
  return (
    labelOf(set, id) ??
    SHARED_LABELS[id as StandardButtonId] ??
    word?.() ??
    control.raw ??
    control.id
  );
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
