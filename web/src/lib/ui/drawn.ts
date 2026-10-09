// Which of a device's controls its drawing shows, in the order the screen lists controls: the
// ones the Buttons tile counts. A control the drawing lacks, such as a numbered button, is listed
// among the Controller tab's buttons all the same.

import type { DeviceInfo } from '$lib/input/contract';
import type { LabelSet } from '$lib/model/controls';
import { shownControls, type ShownControl } from '$lib/model/labels';
import { EXTRA_BUTTONS, shownControls as drawnOn, type Layout } from './pad/layouts';
import type { Skin } from './pad/skins';

export function drawnControls(
  info: Pick<DeviceInfo, 'buttons' | 'axes'>,
  layout: Layout,
  labels: LabelSet,
  skin?: Skin
): ShownControl[] {
  const extras = EXTRA_BUTTONS.filter((id) => info.buttons.some((button) => button.id === id));
  const drawn = new Set<string>(drawnOn(layout, labels, extras, skin));
  return shownControls(info).filter(({ control }) => drawn.has(control.id));
}
