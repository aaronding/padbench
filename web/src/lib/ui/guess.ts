// The four presses a guess at a generic pad's buttons asks for (docs/plan.md, Model matching), in
// their own dialog (dialogs/GuessDialog.svelte): the buttons input/control-guess.ts asks for that
// the pad's drawing shows and nothing names yet, each found among its numbered buttons as the
// check of every control finds a control, the drawing ringing it. Once they are over, the buttons
// pressed are kept in this browser, and the guess names the pad's buttons from them. They live on
// the pad's controller, outside Svelte's state, so whatever starts, skips, stops or ends them moves
// the controller's version, which the dialog follows.

import { NUMBERED_BUTTON } from '$lib/input/contract';
import { ASKED } from '$lib/input/control-guess';
import type { Controller } from '$lib/input/controllers.svelte';
import { PadCheck } from '$lib/model/pad-check';
import { guesses } from './guesses.svelte';
import { shownControls } from './pad/layouts';
import type { Drawn } from './screen/screen-state.svelte';

/** The presses whose end was seen to, so a later look is never taken for another end. */
const settled = new WeakSet<PadCheck>();

/** The presses a pad's guess asks for, as it is drawn: the buttons ASKED names that the drawing
 * shows and the pad does not name, in the screen's order, each answered by a numbered button.
 * None where the pad has no numbered button to answer them. */
export function planPresses(controller: Controller, drawn: Drawn): PadCheck {
  const { buttons } = controller.info;
  const ids = buttons.map((button) => button.id);
  const shown = new Set(shownControls(drawn.layout, drawn.labels, [], drawn.skin));
  const asked = ids.some((id) => NUMBERED_BUTTON.test(id))
    ? ASKED.filter((id) => shown.has(id) && !ids.includes(id))
    : [];
  return new PadCheck(asked, [], { buttons: ids, axes: [] });
}

/** Starts asking for a pad's presses, as it is drawn, unless there is none to ask for. Says
 * whether it started. */
export function startPresses(controller: Controller, drawn: Drawn): boolean {
  const presses = planPresses(controller, drawn);
  if (presses.steps.length === 0) return false;
  controller.presses = presses;
  controller.version++;
  return true;
}

/** Passes the press asked for, for a button the pad does not have. */
export function skipPress(controller: Controller): void {
  controller.presses?.skip();
  controller.version++;
}

/** Ends the presses where they are. */
export function stopPresses(controller: Controller): void {
  controller.presses?.stop();
  controller.version++;
}

/** Sees to the end of a pad's presses once they are over: the buttons pressed, if any, are kept,
 * and the guess names the pad's buttons from them in this browser. Does nothing while they go on,
 * or once their end was seen to. */
export function settlePresses(controller: Controller): void {
  const presses = controller.presses;
  if (!presses?.over || settled.has(presses)) return;
  settled.add(presses);
  const pressed = presses.map();
  if (Object.keys(pressed.map).length > 0) guesses.press(controller.info, pressed);
  controller.version++;
}
