// How padbench can still reach a Switch 2 Pro Controller through WebUSB where WebHID reads it set up
// already, before padbench opened it, and no pad through WebUSB is known to be it (docs/plan.md,
// The Switch 2 Pro Controller): the reads of its memory alone, which find its sticks' calibration
// and let padbench set its lights, run only once WebUSB has approved the pad. The light card and
// the Sticks card offer that approval where nothing was read, and to try again where the reads
// failed (UsbReach.svelte).

import type { SetupState } from '$lib/input/hid/switch2-setup';

/** What the cards offer: WebUSB's approval, where nothing was read, or to read again, where the
 * reads failed. */
export type UsbReach = 'allow' | 'again';

/** What the cards offer for a pad whose setup stands so, in a page that has WebUSB or not:
 * nothing for a pad that needs no setup, is being set up or read, or was read. */
export function usbReach(setup: SetupState | undefined, usb: boolean): UsbReach | undefined {
  if (setup?.phase !== 'reporting') return undefined;
  if (setup.read === undefined) return usb ? 'allow' : undefined;
  return setup.read.phase === 'failed' ? 'again' : undefined;
}
