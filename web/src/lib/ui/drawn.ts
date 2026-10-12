// Which of a device's controls its drawing shows, in the order the screen lists controls: the
// ones the Buttons tile counts. A control the drawing lacks, such as a numbered button, is listed
// among the Controller tab's buttons all the same.

import { NUMBERED_BUTTON, type DeviceInfo } from '$lib/input/contract';
import type { LabelSet } from '$lib/model/controls';
import type { Recognition } from '$lib/model/models';
import { shownControls, type ShownControl } from '$lib/model/labels';
import {
  EXTRA_BUTTONS,
  shownControls as drawnOn,
  type ExtraButton,
  type Layout
} from './pad/layouts';
import type { Skin } from './pad/skins';

/** Whether a pad's record gives it a touchpad's button, as recognised. */
export function listsTouchpad(known: Pick<Recognition, 'model' | 'presenting'>): boolean {
  return (known.model ?? known.presenting)?.extras?.includes('touchpad') ?? false;
}

/** The extra buttons a device's drawing shows: those the device has, and a touchpad's button its
 * record says it has (`touchpad`), which a board shows while its source only numbers some of its
 * buttons, before anything names the one that is it. A source that names every button, as XInput
 * does, and none of them the touchpad's, reports no touchpad's button. */
export function extrasOf(info: Pick<DeviceInfo, 'buttons'>, touchpad = false): ExtraButton[] {
  const numbered = info.buttons.some((button) => NUMBERED_BUTTON.test(button.id));
  return EXTRA_BUTTONS.filter(
    (id) =>
      info.buttons.some((button) => button.id === id) || (id === 'touchpad' && touchpad && numbered)
  );
}

export function drawnControls(
  info: Pick<DeviceInfo, 'buttons' | 'axes'>,
  layout: Layout,
  labels: LabelSet,
  skin?: Skin
): ShownControl[] {
  const drawn = new Set<string>(drawnOn(layout, labels, extrasOf(info), skin));
  return shownControls(info).filter(({ control }) => drawn.has(control.id));
}
