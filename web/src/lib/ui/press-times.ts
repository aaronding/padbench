// How long a press was held, as the stage shows it by its control (PressTimes.svelte) and the
// Buttons card says it to screen readers (docs/plan.md, The stage): in milliseconds, to the tenth
// where the source reads often enough to time a press finer than a frame, and to the whole one
// through the Gamepad API, which is read once a frame and timed by the browser's own clock; from a
// second up, in seconds. And which side of its control the stage stacks a control's press times
// on, so a cluster's, as the face buttons', cover as little of the others as they can, and a down
// direction's stand below it, the way it points, where that covers no more.

import { m } from '$lib/paraglide/messages.js';
import { getLocale } from '$lib/paraglide/runtime';

/** How long a press time shows by its control, in milliseconds, fading all the while. */
export const PRESS_TIME_SHOWN_MS = 1500;

/** Says a press held `us` microseconds, finer where `fine`. */
export function pressTimeFormat(): (us: number, fine: boolean) => string {
  const locale = getLocale();
  const whole = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const tenths = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const seconds = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1
  });
  return (us, fine) =>
    us >= 1_000_000
      ? m.press_time_s({ time: seconds.format(us / 1_000_000) })
      : m.press_time_ms({ time: (fine ? tenths : whole).format(us / 1000) });
}

/** A box on the page, in pixels. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The side of its control a stack of press times stands on. The drawing never mirrors, and
 * neither does this. */
export type StackSide = 'above' | 'below' | 'left' | 'right';

/** About the size of a full stack, three press times, and its gap from its control, in pixels, as
 * PressTimes.svelte draws it. */
export const STACK_PX = { width: 58, height: 47, gap: 3 };

/** How much of `a` lies over `b`. */
function overlap(a: Box, b: Box): number {
  const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return width > 0 && height > 0 ? width * height : 0;
}

/**
 * Which side of a control, drawn at `part`, its press times stand on: whichever covers least of
 * the drawing's other parts, `others`, and leaves least of the stack outside the drawing,
 * `bounds`; on a tie `first`, where given, then above it, then below it, then on its side away
 * from the drawing's middle, then towards it.
 */
export function stackSide(
  part: Box,
  others: readonly Box[],
  bounds: Box,
  first?: StackSide
): StackSide {
  const { width, height, gap } = STACK_PX;
  const x = (part.left + part.right) / 2;
  const y = (part.top + part.bottom) / 2;
  const across = (left: number): Pick<Box, 'left' | 'right'> => ({ left, right: left + width });
  const down = (top: number): Pick<Box, 'top' | 'bottom'> => ({ top, bottom: top + height });
  const boxes: Record<StackSide, Box> = {
    above: { ...across(x - width / 2), ...down(part.top - gap - height) },
    below: { ...across(x - width / 2), ...down(part.bottom + gap) },
    left: { ...across(part.left - gap - width), ...down(y - height / 2) },
    right: { ...across(part.right + gap), ...down(y - height / 2) }
  };
  const outer = x > (bounds.left + bounds.right) / 2 ? 'right' : 'left';
  const order: StackSide[] = ['above', 'below', outer, outer === 'right' ? 'left' : 'right'];
  if (first) order.unshift(...order.splice(order.indexOf(first), 1));
  const cost = (box: Box) =>
    others.reduce((sum, other) => sum + overlap(box, other), 0) +
    width * height -
    overlap(box, bounds);
  return order.reduce((best, side) => (cost(boxes[side]) < cost(boxes[best]) ? side : best));
}
