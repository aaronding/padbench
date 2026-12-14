// Copy details, in the Controller tab (docs/plan.md, Sending a pad's details):
// a pad's test details, as Feedback attaches them, what its source reported of it and what the
// source can measure, as plain text for the clipboard. Nothing is sent: where the text goes is the
// person's to choose.

import type { Controller, Controllers } from '$lib/input/controllers.svelte';
import { m } from '$lib/paraglide/messages.js';
import { measuresOf, testDetails } from '../dialogs/test-details';
import { batteryText, motionText, unreadText } from '../extras';
import { nameOf } from '../names';
import type { PadWrites } from '../pad-writes.svelte';
import type { Screen } from '../screen/screen-state.svelte';
import { inApp } from '../screen/window';

/** A pad's details as Copy details puts them on the clipboard: its test details, what its source
 * reported of it, and what the source measures, but for a polling rate it cannot measure, which
 * the test details say already. */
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
      switched: writes.switched(info.id),
      setup: writes.setup(info.id)
    }),
    ...reportedLines(controller),
    changes,
    ...(info.capabilities.reportRate === 'none' ? [] : [rate])
  ].join('\n');
}

/** What the source reported of a pad, as the Raw tab lists it, beside what the test details say
 * already, its id, mapping, key and model: the buttons and axes the Gamepad API counts; a HID
 * pad's product name and its collections whole, as JSON, as a record or a fixture is written from
 * them; and whether the touchpad, the motion and the battery are read, the battery's level and
 * status as last read, but no finger's place, which changes with every report; and, for a pad
 * whose touch sensors its source reads, that they are, but not which are touched. */
function reportedLines({ info, battery }: Controller): string[] {
  const lines: string[] = [];
  if (info.reported) {
    const { buttons, axes } = info.reported;
    const counts = m.details_counts_value({ buttons: String(buttons), axes: String(axes) });
    lines.push(m.details_text_counts({ counts }));
  }
  if (info.hid) {
    lines.push(m.details_text_product({ name: JSON.stringify(info.hid.productName) }));
    lines.push(m.details_text_collections({ collections: JSON.stringify(info.hid.collections) }));
  }
  const touch = info.touch ? m.details_text_extra_read() : unreadText(info.capabilities.touch);
  lines.push(m.details_text_touch({ touch }));
  lines.push(m.details_text_motion({ motion: motionText(info) }));
  lines.push(m.details_text_battery({ battery: batteryText(info, battery) }));
  if (info.capsense) lines.push(m.details_text_capsense({ capsense: m.details_text_extra_read() }));
  return lines;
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
