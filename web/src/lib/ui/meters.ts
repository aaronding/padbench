// The trigger meters (TriggerMeters.svelte): which triggers the stage draws one beside, whose tiles
// in the Buttons card say how far each is pulled too; and their drawing: each frame, every meter
// under a root, or every tile's pull, gets its trigger's pull now as --value, the highest it
// reached as --high, and the class `on` while it counts as pressed; and at most ten times a second
// its `.value` the percentage, with the class `pulled` while that reads above 0%, and a meter's for
// screen readers the pull, with the lowest and highest it reached in words. Outside Svelte's
// reactivity, only where something changed, and in one animation frame for every meter on the page,
// however many draw.

import { normalizeAxis } from '$lib/input/contract';
import type { Controller } from '$lib/input/controllers.svelte';
import { NumberPace } from '$lib/model/axes';
import { meteredTriggers, type TriggerId } from '$lib/model/triggers';
import { m } from '$lib/paraglide/messages.js';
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

interface Meters {
  root: HTMLElement;
  controller: () => Controller;
  percent: Intl.NumberFormat;
  /** What it draws under the root: the meters, or the tiles' pulls. */
  selector: string;
  /** What each one last drew, by its axis's index, so a trigger at rest costs a comparison a
   * frame. */
  last: Record<string, string>;
}

const drawn = new Set<Meters>();
const pace = new NumberPace();
let frame: number | undefined;

function draw(time: number): void {
  frame = requestAnimationFrame(draw);
  // The fills follow every frame, and the percentages change at most ten times a second.
  const numbers = pace.due(time);
  for (const meters of drawn) {
    const { info, axes, triggers, stats } = meters.controller();
    for (const el of meters.root.querySelectorAll<HTMLElement>(meters.selector)) {
      const index = Number(el.dataset.index);
      const axis = info.axes[index];
      if (!axis) continue;
      const value = Math.min(1, Math.max(0, normalizeAxis(axis, axes[index])));
      const high = Math.min(1, Math.max(0, stats.high[index] ?? 0));
      if (numbers) {
        const text = el.querySelector('.value')!;
        const shown = meters.percent.format(value);
        if (text.textContent !== shown) text.textContent = shown;
        el.classList.toggle('pulled', value >= 0.005);
      }
      // What screen readers hear, for a meter of its own rather than a tile's pull.
      if (numbers && el.getAttribute('role') === 'meter') {
        const shown = meters.percent.format(value);
        const low = stats.low[index];
        const said =
          low === undefined
            ? shown
            : m.trigger_meter_value({
                pull: shown,
                low: meters.percent.format(Math.min(1, Math.max(0, low))),
                high: meters.percent.format(high)
              });
        if (el.getAttribute('aria-valuetext') !== said) {
          el.setAttribute('aria-valuenow', String(Math.round(value * 100)));
          el.setAttribute('aria-valuetext', said);
        }
      }
      const key = `${value.toFixed(3)} ${high.toFixed(3)} ${triggers[index]}`;
      if (meters.last[index] === key) continue;
      meters.last[index] = key;
      el.style.setProperty('--value', String(value));
      el.style.setProperty('--high', String(high));
      el.classList.toggle('on', triggers[index] === true);
    }
  }
}

/** Draws the meters under `root`, or what else `selector` picks there, as the Buttons card's tiles'
 * pulls, on every frame from the controller `controller` gives then, as a component's prop gives
 * the one it holds now, until the returned function stops it. Each names its axis by its index in
 * the device's axes, in data-index. */
export function driveMeters(
  root: HTMLElement,
  controller: () => Controller,
  percent: Intl.NumberFormat,
  selector = '[data-meter]'
): () => void {
  const meters: Meters = { root, controller, percent, selector, last: {} };
  drawn.add(meters);
  frame ??= requestAnimationFrame(draw);
  return () => {
    drawn.delete(meters);
    if (drawn.size > 0 || frame === undefined) return;
    cancelAnimationFrame(frame);
    frame = undefined;
  };
}
