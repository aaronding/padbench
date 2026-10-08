// The trigger meters' drawing (TriggerMeters.svelte), and the Buttons card's tiles' pulls, which
// say how far each metered trigger is pulled too (which triggers have one is stage-meters.ts): each
// frame, every meter, or every tile's pull, gets its trigger's pull now as the scale of its fill,
// set as the fill's transform, the highest it reached as --high on its mark, and the class `on`
// while it counts as pressed; and at most ten times a second its percentage, with the class
// `pulled` while that reads above 0%, and a meter's for screen readers the pull, with the lowest
// and highest it reached in words. Outside Svelte's reactivity, only where something changed, and
// in one animation frame for every meter on the page, however many draw, each found once as it is
// put on the page.

import type { Attachment } from 'svelte/attachments';
import { normalizeAxis } from '$lib/input/contract';
import type { Controller } from '$lib/input/controllers.svelte';
import { NumberPace } from '$lib/model/axes';
import { m } from '$lib/paraglide/messages.js';

/** A meter, or a tile's pull, as it is drawn: its parts, found once as it is put on the page, and
 * what it last drew, so a trigger at rest costs a comparison a frame. */
interface Drawn {
  el: HTMLElement;
  controller: () => Controller;
  /** Its trigger, by its axis's index in the device's axes. */
  index: number;
  percent: Intl.NumberFormat;
  /** Where its percentage is written, in a box laid out alone, the fill its pull scales, and the
   * mark at the highest it reached, where it has one. */
  text: Element | null;
  fill: HTMLElement | null;
  mark: HTMLElement | null;
  /** Whether screen readers hear it: a meter of its own, rather than a tile's pull. */
  heard: boolean;
  /** The pull and the highest it last drew, in thousandths, and whether it counted as pressed. */
  value: number;
  high: number;
  on: boolean | undefined;
}

const drawn: Drawn[] = [];
const pace = new NumberPace();
let frame: number | undefined;

function draw(time: number): void {
  frame = requestAnimationFrame(draw);
  // The fills follow every frame, and the percentages change at most ten times a second.
  const numbers = pace.due(time);
  for (let i = 0; i < drawn.length; i++) {
    const meter = drawn[i];
    const { info, axes, triggers, stats } = meter.controller();
    const index = meter.index;
    const axis = info.axes[index];
    if (!axis) continue;
    const value = Math.min(1, Math.max(0, normalizeAxis(axis, axes[index])));
    const high = Math.min(1, Math.max(0, stats.high[index] ?? 0));
    if (numbers) writeNumbers(meter, value, high, stats.low[index]);
    // Each on the part it moves, and only once it moves by a thousandth, so a trigger at rest
    // restyles nothing. The fill's transform itself, which restyles it more cheaply than a
    // custom property it would read.
    const atValue = Math.round(value * 1000);
    if (meter.fill && atValue !== meter.value) {
      meter.value = atValue;
      meter.fill.style.transform = `scaleY(${value})`;
    }
    const atHigh = Math.round(high * 1000);
    if (meter.mark && atHigh !== meter.high) {
      meter.high = atHigh;
      meter.mark.style.setProperty('--high', String(high));
    }
    const on = triggers[index] === true;
    if (on === meter.on) continue;
    meter.on = on;
    meter.el.classList.toggle('on', on);
  }
}

/** Writes a meter's percentage, with the class `pulled` while it reads above 0%, and for one
 * screen readers hear, the pull with the lowest and highest it reached in words. */
function writeNumbers(meter: Drawn, value: number, high: number, low: number | undefined): void {
  const { el, text, percent } = meter;
  const shown = percent.format(value);
  if (text && text.textContent !== shown) text.textContent = shown;
  el.classList.toggle('pulled', value >= 0.005);
  if (!meter.heard) return;
  const said =
    low === undefined
      ? shown
      : m.trigger_meter_value({
          pull: shown,
          low: percent.format(Math.min(1, Math.max(0, low))),
          high: percent.format(high)
        });
  if (el.getAttribute('aria-valuetext') === said) return;
  el.setAttribute('aria-valuenow', String(Math.round(value * 100)));
  el.setAttribute('aria-valuetext', said);
}

/** Draws a trigger's meter, or its pull in a tile of the Buttons card, on every frame while it is
 * on the page: the trigger whose axis is at `index` in the device's axes, of the controller
 * `controller` gives then, as a component's prop gives the one it holds now. Its percentage is
 * written into the figure in its `.value`, its pull scales its `.fill` from the foot, and the
 * highest it reached is marked by its `.high`, where it has one. */
export function meter(
  controller: () => Controller,
  index: number,
  percent: Intl.NumberFormat
): Attachment<HTMLElement> {
  return (el) => {
    const one: Drawn = {
      el,
      controller,
      index,
      percent,
      text: el.querySelector('.value .live-figure'),
      fill: el.querySelector<HTMLElement>('.fill'),
      mark: el.querySelector<HTMLElement>('.high'),
      heard: el.getAttribute('role') === 'meter',
      value: NaN,
      high: NaN,
      on: undefined
    };
    drawn.push(one);
    frame ??= requestAnimationFrame(draw);
    return () => {
      drawn.splice(drawn.indexOf(one), 1);
      if (drawn.length > 0 || frame === undefined) return;
      cancelAnimationFrame(frame);
      frame = undefined;
    };
  };
}
