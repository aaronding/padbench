// The ids of the headings that take focus when a control a keyboard user was on goes away: the
// controllers' own, on the stage, and each controller's, in its details.

import type { DeviceId } from '$lib/input/contract';

export const CONTROLLERS_HEADING = 'controllers-heading';

/** The id of a controller's heading. */
export function headingId(device: DeviceId): string {
  return `controller-${device.replaceAll(':', '-')}`;
}

/** Moves focus to a heading, which takes it only from script (tabindex="-1"). */
export function focusHeading(id: string): void {
  document.getElementById(id)?.focus();
}
