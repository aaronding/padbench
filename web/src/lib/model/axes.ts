// Axes as the Raw tab's readout lists them: the sticks, each an x and a y axis together, the
// triggers, and whatever else a pad has, each listed on its own. A stick is only a stick when the
// device has both of its axes; half a stick is listed as a plain value. Every value reads as a
// percentage, the same whichever source reads the pad, with the source's raw value beside it. And
// whose range the sticks are measured against, as the Controller tab says it.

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

/** Whose range a pad's sticks are measured against, where their axes say (see AxisInfo): the
 * pad's own calibration, read from it, for every stick that says, `read`; none, each range
 * assumed, so what the sticks measure is an estimate, `unread`; or one and not the other,
 * `partly`. */
export type StickCalibration = 'read' | 'unread' | 'partly';

/** Whose range a pad's sticks are measured against, or nothing where no stick says, as where its
 * reports fix the range. A stick whose either axis is assumed counts as unread. */
export function stickCalibration(axes: readonly AxisInfo[]): StickCalibration | undefined {
  const said = axisGroups(axes).sticks.flatMap(({ x, y }) => {
    if (axes[x].assumed || axes[y].assumed) return ['unread' as const];
    return axes[x].calibrated && axes[y].calibrated ? ['read' as const] : [];
  });
  if (said.length === 0) return undefined;
  if (said.every((stick) => stick === 'read')) return 'read';
  return said.every((stick) => stick === 'unread') ? 'unread' : 'partly';
}

/**
 * An axis's value as the readout's percentage shows it, as a fraction: the same for a pad
 * whichever source reads it, since it comes from `normalizeAxis`. A stick's y (`stickY`) is
 * flipped so that up is positive, as it is on the stick circles, because a person reads a stick
 * pushed up as a positive amount. SDL and the Gamepad API count down as positive and XInput
 * counts up as positive, so the raw value beside it, which keeps its source's own sign, can
 * disagree with it.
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
 * as a stick's diamond on its circle, follows every sample. */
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
