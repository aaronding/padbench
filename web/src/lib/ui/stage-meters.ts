// Which triggers the stage draws a meter beside (TriggerMeters.svelte), whose tiles in the Buttons
// card say how far each is pulled too. Apart from their drawing (meters.ts), which comes only with
// what a pad shows, so the stage asks this at its first paint without loading the drawing with it
// (docs/plan.md, Performance).

import type { Controller } from '$lib/input/controllers.svelte';
import { meteredTriggers, type TriggerId } from '$lib/model/triggers';
import { isPad } from './pad/layouts';
import { nintendoStage } from './screen/nintendo';
import type { Screen } from './screen/screen-state.svelte';

/** The triggers the stage draws a meter beside: a pad's, not a board's, off Nintendo's stage,
 * whose triggers only click, each that does not. */
export function stageMeters(
  controller: Controller,
  screen: Pick<Screen, 'all' | 'recognise' | 'drawn'>
): { id: TriggerId; index: number }[] {
  const { layout } = screen.drawn(controller.info);
  if (!isPad(layout) || nintendoStage(controller, screen)) return [];
  return meteredTriggers(controller.info, {
    layout,
    family: screen.recognise(controller.info).family
  });
}
