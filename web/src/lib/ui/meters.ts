// The trigger meters' drawing, shared by the meters on the drawing (TriggerMeters.svelte) and the
// PlayStation stage's trigger columns (TriggerColumn.svelte): each frame, every element with
// data-meter under a root gets its trigger's pull now as --value, the highest it reached as
// --high, and the class `on` while it counts as pressed, and its `.value` the percentage, at most
// ten times a second. Outside Svelte's reactivity, only where something changed, and in one
// animation frame for every meter on the page, however many draw.

import { normalizeAxis } from '$lib/input/contract';
import type { Controller } from '$lib/input/controllers.svelte';
import { NumberPace } from '$lib/model/axes';

interface Meters {
  root: HTMLElement;
  controller: () => Controller;
  percent: Intl.NumberFormat;
  /** What each meter last drew, so a trigger at rest costs a comparison a frame. */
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
    for (const el of meters.root.querySelectorAll<HTMLElement>('[data-meter]')) {
      const index = Number(el.dataset.index);
      const axis = info.axes[index];
      if (!axis) continue;
      const value = Math.min(1, Math.max(0, normalizeAxis(axis, axes[index])));
      if (numbers) {
        const text = el.querySelector('.value')!;
        const shown = meters.percent.format(value);
        if (text.textContent !== shown) text.textContent = shown;
      }
      const high = Math.min(1, Math.max(0, stats.high[index] ?? 0));
      const key = `${value.toFixed(3)} ${high.toFixed(3)} ${triggers[index]}`;
      if (meters.last[el.dataset.meter!] === key) continue;
      meters.last[el.dataset.meter!] = key;
      el.style.setProperty('--value', String(value));
      el.style.setProperty('--high', String(high));
      el.classList.toggle('on', triggers[index] === true);
    }
  }
}

/** Draws the meters under `root` on every frame from the controller `controller` gives then, as a
 * component's prop gives the one it holds now, until the returned function stops it. A meter
 * names its axis by its index in the device's axes, in data-index. */
export function driveMeters(
  root: HTMLElement,
  controller: () => Controller,
  percent: Intl.NumberFormat
): () => void {
  const meters: Meters = { root, controller, percent, last: {} };
  drawn.add(meters);
  frame ??= requestAnimationFrame(draw);
  return () => {
    drawn.delete(meters);
    if (drawn.size > 0 || frame === undefined) return;
    cancelAnimationFrame(frame);
    frame = undefined;
  };
}
