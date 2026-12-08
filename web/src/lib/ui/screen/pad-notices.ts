// Which of the four notices about the pad shown are due (docs/plan.md, The stage): a pad padbench
// names but cannot read, a pad whose buttons padbench can only number, a pad whose buttons a guess
// names, and a layout that may be drawn wrong. They come with the tester's later parts, as the notices themselves do
// (PadNotice.svelte), so the first paint carries none of what decides them; Notices.svelte shows
// them after its own.

import { NUMBERED_BUTTON, type DeviceInfo } from '$lib/input/contract';
import { hasNumbered } from '$lib/input/control-map';
import type { Controller, Controllers } from '$lib/input/controllers.svelte';
import { notRead } from '$lib/model/not-read';
import { guesses } from '../guesses.svelte';
import { others } from '../others.svelte';
import type { Notice, Screen } from './screen-state.svelte';

/** The d-pad's buttons, which a hat gives a pad whose other buttons are only numbered. */
const DPAD = /^dpad_/;

/** Whether the Gamepad API reads a pad with only numbered buttons, beside the d-pad a hat gives
 * it (input/gamepad-shape.ts): one the browser gives no standard layout, nor puts in the standard
 * order, and no map names (see control-map.ts), not a standard pad with a button past the
 * layout's, which alone stays numbered. */
function onlyNumbered(info: DeviceInfo): boolean {
  return (
    info.source === 'gamepad' &&
    info.buttons.some((button) => NUMBERED_BUTTON.test(button.id)) &&
    info.buttons.every((button) => NUMBERED_BUTTON.test(button.id) || DPAD.test(button.id))
  );
}

/** The notices due about the pad shown, `info`, that were not dismissed, in the order they show;
 * `changed` says whether the pad has changed since its source listed it. */
export function padNotices(screen: Screen, info: DeviceInfo, changed = true): Notice[] {
  // A pad padbench names but cannot read, as a DualShock 3, which sends nothing until it is asked
  // to, has that said alone, until it changes, as a copy that reports by itself would: nothing
  // can be pressed to guess its buttons, and how it is drawn matters to nobody.
  const silent =
    !changed &&
    (info.source === 'gamepad' || info.source === 'webhid') &&
    info.recording === undefined &&
    notRead(screen.recognise(info)) !== undefined;
  if (silent) return screen.dismissed.includes('unread') ? [] : ['unread'];
  const shown: Notice[] = [];
  const decoded = info.buttons.length > 0 || info.axes.length > 0;
  // Only once the models are read, or failed to be, so a pad they place never shows it as the
  // page loads.
  const read = screen.models !== undefined || screen.modelsFailed;
  // A pad nothing but a guess from its axes names, until buttons are pressed for one, where its
  // buttons can be guessed; then one its guess names, unless the check of every control set the
  // guess aside to map it.
  const pressed = guesses.asked(info);
  const guess = info.named === 'guess';
  const unnamed =
    read &&
    !info.recording &&
    (!info.named || guess) &&
    !pressed &&
    (info.hid !== undefined ? hasNumbered(info) : onlyNumbered(info));
  if (unnamed && !screen.dismissed.includes('unnamed')) shown.push('unnamed');
  if (guess && pressed && !screen.dismissed.includes('guessed')) shown.push('guessed');
  // A pad drawn as itself is no guess: a pad that only presents as one says so under its name,
  // with "Which pad is this?".
  const guessed =
    decoded &&
    read &&
    !screen.chose(info) &&
    !screen.recognise(info).layoutFrom &&
    !screen.drawn(info).skin;
  if (guessed && !screen.dismissed.includes('layout')) shown.push('layout');
  return shown;
}

/** The notices that come with the later parts, in the order they show: those due about the pad
 * shown, `shown`, where one pad is, then that of a device the Gamepad API lists that was set
 * aside as no controller, as a headset (../others.svelte.ts), while the page reads pads through
 * that API and shows no controller, since only then is anyone left wondering why nothing shows,
 * until "Not now" hides it; neither stops the looking. */
export function laterNotices(
  screen: Screen,
  controllers: Controllers,
  shown: Controller | undefined
): Notice[] {
  const notices = shown ? padNotices(screen, shown.info, shown.changed) : [];
  // Read before whether it shows: what is set aside is looked for, and padbench.com told of it,
  // whether or not the notice does.
  const other =
    controllers.sources.gamepad === 'live' &&
    others.last(controllers.report) !== undefined &&
    controllers.devices.length === 0 &&
    !screen.dismissed.includes('other');
  return other ? [...notices, 'other'] : notices;
}
