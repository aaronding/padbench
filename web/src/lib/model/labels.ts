// Labels: what the UI shows for each control, from the label set printed on the controller (see
// controls.ts). Recognising the pad proposes the set (models.ts); failing that, as while the
// models are read, the set comes from the USB vendor, which every source that knows it reports
// alike: Sony's pads get PlayStation's, Nintendo's get Nintendo's, and every other pad Xbox's,
// the layout most pads copy. A lone Joy-Con is named where its vendor's set would misname it, and
// the pads of an older console print their own words for buttons their set names otherwise.
//
// Controls are shown in one order, whichever source read the pad: each source declares a pad's
// buttons in its own order (the Gamepad API's by index, XInput's by bit), and the same pad must
// read the same in the browser and in the app.

import {
  NUMBERED_AXIS,
  NUMBERED_BUTTON,
  deviceKey,
  type AxisInfo,
  type ButtonInfo,
  type DeviceInfo,
  type StandardButtonId
} from '$lib/input/contract';
import { labelOf, type Control, type LabelSet } from './controls';
import { m } from '$lib/paraglide/messages.js';
import { FAMILY_LABELS, type Family } from './models';
import { isTrigger, type TriggerId } from './triggers';

const SONY = 0x054c;
const NINTENDO = 0x057e;

/** A lone Joy-Con, left or right, which Chrome turns sideways: its buttons reach the page in
 * other places than a Pro Controller's, so Nintendo's labels would name every one wrongly. */
const SIDEWAYS = new Set(['057e:2006', '057e:2007']);

/** Words a family's pads print where their set has others: the PlayStation set's are the
 * DualSense's, and the pads before it named those buttons differently, the PS4's Share, and the
 * PS3's Select and Start; the Switch 2's pads print GL and GR on their back buttons, where every
 * set shares the Elite's numbers, and C on the button they add; and Steam's pads, the Steam
 * Controller, the Steam Deck and HORI's pad for Steam, have the Steam button where the Xbox set has
 * its guide button, and Quick Access where it has Share, and Steam names their back buttons L4 and
 * L5 on the left and R4 and R5 on the right, the upper first, and their trackpads' clicks, which
 * SDL reports as the touchpad's, the left, and as misc2, the right. */
const WORDS: Readonly<Partial<Record<Family, Partial<Record<Control, () => string>>>>> = {
  ps4: { back: m.label_share },
  ps3: { back: m.label_select, start: m.label_start },
  'switch-2': { left_paddle1: () => 'GL', right_paddle1: () => 'GR', misc2: () => 'C' },
  steam: {
    guide: m.label_steam,
    misc1: m.label_quick_access,
    touchpad: m.label_left_trackpad,
    misc2: m.label_right_trackpad,
    left_paddle1: () => 'L4',
    left_paddle2: () => 'L5',
    right_paddle1: () => 'R4',
    right_paddle2: () => 'R5'
  }
};

type Ids = Pick<DeviceInfo, 'vendor' | 'product'>;

/** How a pad is labelled: its label set, and the family whose words it prints (see
 * Recognition.printed in models.ts). */
export interface Labelling {
  labels: LabelSet;
  printed?: Family;
}

/** The label set a pad is shown with when nothing else says, from its vendor. */
export function labelSetOf(device: Ids): LabelSet {
  if (SIDEWAYS.has(deviceKey(device.vendor, device.product))) return 'xbox';
  if (device.vendor === SONY) return 'playstation';
  if (device.vendor === NINTENDO) return 'nintendo';
  return 'xbox';
}

/** The label for a control of a pad, as it is labelled: in its family's own set, the family's
 * word wins where it prints one; otherwise the set's (see controlLabel). */
export function deviceLabel(control: ButtonInfo | AxisInfo, labelling: Labelling): string {
  return familyWord(control.id as Control, labelling) ?? controlLabel(control, labelling.labels);
}

/** The word a pad's family prints on a control where its set has another or none, when the pad is
 * labelled in the family's own set. */
export function familyWord(control: Control, { labels, printed }: Labelling): string | undefined {
  const words = printed && FAMILY_LABELS[printed] === labels ? WORDS[printed] : undefined;
  return words?.[control]?.();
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

/** The label for a control: the set's for a standard id, otherwise a word for it; for a control
 * only numbered, B or A and its number, as the Gamepad API's are known (B4, A2), whichever source
 * numbered it; otherwise the device's own name for it, otherwise its id. */
export function controlLabel(control: ButtonInfo | AxisInfo, set: LabelSet = 'xbox'): string {
  const id = control.id as Control;
  const word = UNPRINTED[id as StandardButtonId];
  return (
    labelOf(set, id) ??
    SHARED_LABELS[id as StandardButtonId] ??
    word?.() ??
    numberedLabel(control.id) ??
    control.raw ??
    control.id
  );
}

/** A numbered control's label: `B4` for `button4`, `A2` for `axis2`. */
function numberedLabel(id: string): string | undefined {
  if (NUMBERED_BUTTON.test(id)) return `B${id.slice('button'.length)}`;
  if (NUMBERED_AXIS.test(id)) return `A${id.slice('axis'.length)}`;
  return undefined;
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
