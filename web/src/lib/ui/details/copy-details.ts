// Copy details, in the Controller tab and the Debug tab (docs/plan.md, Sending a pad's details):
// a pad's test details, as Feedback attaches them, and what its source can measure, as plain text
// for the clipboard. Nothing is sent: where the text goes is the person's to choose.

import type { Controller, Controllers } from '$lib/input/controllers.svelte';
import { measuresOf, testDetails } from '../dialogs/test-details';
import { nameOf } from '../names';
import type { PadWrites } from '../pad-writes.svelte';
import type { Screen } from '../screen/screen-state.svelte';
import { inApp } from '../screen/window';

/** A pad's details as Copy details puts them on the clipboard: its test details, and what its
 * source measures, but for a polling rate it cannot measure, which the test details say already. */
export function detailsText(
  controller: Controller,
  controllers: Controllers,
  screen: Screen,
  writes: PadWrites
): string {
  const { info } = controller;
  const [changes, rate] = measuresOf(info);
  return [
    testDetails(controller, screen.drawn(info), {
      app: inApp(),
      agent: navigator.userAgent,
      name: nameOf(controller, controllers),
      known: screen.recognise(info),
      lights: writes.answers(info.id),
      sweeps: writes.sweeps(info.id),
      switched: writes.switched(info.id)
    }),
    changes,
    ...(info.capabilities.reportRate === 'none' ? [] : [rate])
  ].join('\n');
}

/** Puts text on the clipboard, and says whether the browser let it. */
export async function toClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
