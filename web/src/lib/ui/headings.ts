// The ids of what takes focus when a control a keyboard user was on goes away: the controllers'
// heading, on the stage, and the chosen controller's name, which heads it.

import type { DeviceId } from '$lib/input/contract';

export const CONTROLLERS_HEADING = 'controllers-heading';

/** The id of a controller's name at the stage's head. */
export function headingId(device: DeviceId): string {
  return `controller-${device.replaceAll(':', '-')}`;
}

/** Moves focus to a heading, which takes it only from script (tabindex="-1"), or to a pad's name. */
export function focusHeading(id: string): void {
  document.getElementById(id)?.focus();
}
