// Axes as the readout shows them: the sticks, each an x and a y axis drawn together, the triggers,
// and whatever else a pad has, each listed on its own. A stick is only drawn when the device has
// both of its axes; half a stick is listed as a plain value, since a dot that can only move one way
// would look like a stick that is stuck. Every value reads as a percentage, the same whichever
// source reads the pad, with the source's raw value beside it.

import { normalizeAxis, type AxisInfo, type StandardAxisId } from '$lib/input/contract';
import { TRIGGERS, isTrigger } from './triggers';

export type StickSide = 'left' | 'right';

/** A stick, by the indices of its axes in the device's axes. */
export interface Stick {
  side: StickSide;
  x: number;
  y: number;
}

/** A device's axes as the readout groups them, each by its index in the device's axes. */
export interface AxisGroups {
  /** The left stick, then the right. */
  sticks: Stick[];
  /** The left trigger, then the right. */
  triggers: number[];
  /** Everything else, in the device's order. */
  others: number[];
}

const STICKS: readonly [StickSide, StandardAxisId, StandardAxisId][] = [
  ['left', 'leftx', 'lefty'],
  ['right', 'rightx', 'righty']
];

/** Groups a device's axes into sticks, triggers and the rest. */
export function axisGroups(axes: readonly AxisInfo[]): AxisGroups {
  const at = (id: string) => axes.findIndex((axis) => axis.id === id);
  const grouped = new Set<number>();
  const sticks: Stick[] = [];
  for (const [side, xId, yId] of STICKS) {
    const x = at(xId);
    const y = at(yId);
    if (x < 0 || y < 0) continue;
    sticks.push({ side, x, y });
    grouped.add(x).add(y);
  }
  const triggers: number[] = [];
  for (const id of TRIGGERS) {
    const i = at(id);
    if (i < 0 || !isTrigger(axes[i])) continue;
    triggers.push(i);
    grouped.add(i);
  }
  const others = axes.map((_, i) => i).filter((i) => !grouped.has(i));
  return { sticks, triggers, others };
}

/**
 * Positions are drawn in steps of 1/POSITION_STEPS of an axis's normalized range on either side
 * of zero: finer than a pixel at the readout's size, and few enough that each step's text is made
 * once, so drawing a moving stick allocates nothing.
 */
export const POSITION_STEPS = 200;

/** Every step's text, from −POSITION_STEPS at index 0 to POSITION_STEPS at the end, as CSS reads
 * a number. */
const POSITION_TEXT: readonly string[] = Array.from({ length: 2 * POSITION_STEPS + 1 }, (_, i) =>
  String((i - POSITION_STEPS) / POSITION_STEPS)
);

/**
 * A normalized axis value as a whole number of steps, from −POSITION_STEPS to POSITION_STEPS.
 * A value past its range, which real pads report, is drawn at the edge; so is one below `lowest`,
 * which a trigger's bar passes as 0 so that it never fills backwards. NaN is drawn at rest.
 */
export function positionStep(value: number, lowest: -1 | 0 = -1): number {
  if (Number.isNaN(value)) return 0;
  const clamped = Math.min(1, Math.max(lowest, value));
  return Math.round(clamped * POSITION_STEPS);
}

/** A step's text, for a CSS custom property. */
export function positionText(step: number): string {
  return POSITION_TEXT[step + POSITION_STEPS];
}

/**
 * An axis's value as the readout's percentage shows it, as a fraction: the same for a pad
 * whichever source reads it, since it comes from `normalizeAxis`. A stick's y (`stickY`) is
 * flipped so that up is positive, as it is for the dot, because a person reads a stick pushed up
 * as a positive amount. SDL and the Gamepad API count down as positive and XInput counts up as
 * positive, so the raw value beside it, which keeps its source's own sign, can disagree with it.
 * A stick's x, a trigger and any other axis are as `normalizeAxis` gives them.
 */
export function readoutFraction(axis: AxisInfo, value: number, stickY: boolean): number {
  const normalized = normalizeAxis(axis, value);
  return stickY ? -normalized : normalized;
}

/**
 * How the readout writes a fraction as a percentage in `locale`: to a tenth of a percent, and with
 * no sign on a value that rounds to zero, so a stick at rest does not flicker between 0% and −0%.
 * Nothing is clamped, so a worn stick can read past 100%.
 */
export function percentFormat(locale: string): Intl.NumberFormat {
  return new Intl.NumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: 1,
    signDisplay: 'negative'
  });
}

/** The live numbers change at most once in each of these, in milliseconds: about ten times a
 * second, since a value that changes every frame flickers rather than reads. What is drawn, such
 * as a stick's dot, follows every sample. */
export const NUMBERS_EVERY_MS = 100;

/** Says, frame by frame, when the live numbers may change: once in each NUMBERS_EVERY_MS of the
 * page's clock, so however fast the frames come, they change at most ten times a second. */
export class NumberPace {
  #slot = -Infinity;

  /** Whether the numbers may change at `now`, in page milliseconds. */
  due(now: number): boolean {
    const slot = Math.floor(now / NUMBERS_EVERY_MS);
    if (slot === this.#slot) return false;
    this.#slot = slot;
    return true;
  }
}
