// Triggers are axes, as in SDL, and also count as pressed or not, like a button: pressed from
// TRIGGER_PRESS of their travel, and released again only below TRIGGER_RELEASE. Between the two a
// trigger stays as it was, so whether it is pressed depends on every value before, and every
// sample goes through here, not only the latest: a short pull that one sample of a batch caught
// is still a press.

import {
  TRIGGER_PRESS,
  TRIGGER_RELEASE,
  normalizeAxis,
  type AxisInfo,
  type StandardAxisId
} from '$lib/input/contract';

/** The axes that are triggers. */
export const TRIGGERS = [
  'left_trigger',
  'right_trigger'
] as const satisfies readonly StandardAxisId[];
export type TriggerId = (typeof TRIGGERS)[number];

const TRIGGER_IDS: readonly string[] = TRIGGERS;

export function isTrigger(axis: AxisInfo): axis is AxisInfo & { id: TriggerId } {
  return TRIGGER_IDS.includes(axis.id);
}

/** Whether a trigger is pressed at `travel`, from 0 at rest to 1 fully pulled, given whether it
 * was pressed before. */
export function triggerPressed(was: boolean, travel: number): boolean {
  return travel >= (was ? TRIGGER_RELEASE : TRIGGER_PRESS);
}

/** A device's triggers, and whether each is pressed, kept up to date one sample at a time. */
export class TriggerState {
  /** Each trigger's index in the device's axes. */
  readonly axes: readonly number[];
  /** Whether each trigger is pressed, in `axes` order. */
  readonly pressed: boolean[];
  readonly #info: readonly AxisInfo[];

  /**
   * The triggers among `axes`, pressed or not at `values`, an authoritative state. A trigger that
   * `previous` had pressed stays pressed until it falls below TRIGGER_RELEASE, so a new state for
   * the same pad does not release a trigger resting between the thresholds.
   */
  constructor(axes: readonly AxisInfo[], values: readonly number[], previous?: TriggerState) {
    const indices: number[] = [];
    const info: AxisInfo[] = [];
    axes.forEach((axis, i) => {
      if (!isTrigger(axis)) return;
      indices.push(i);
      info.push(axis);
    });
    this.axes = indices;
    this.#info = info;
    this.pressed = info.map((axis, i) => {
      const was = previous !== undefined && previous.#isPressed(axis.id);
      return triggerPressed(was, normalizeAxis(axis, values[indices[i]]));
    });
  }

  #isPressed(id: string): boolean {
    const i = this.#info.findIndex((axis) => axis.id === id);
    return i >= 0 && this.pressed[i];
  }

  /**
   * Takes one sample of every axis, axis `i` at `values[offset + i]`: an axis row passes 1, to
   * skip its time. Returns whether any trigger was pressed or released by it.
   */
  sample(values: readonly number[], offset = 0): boolean {
    let flipped = false;
    for (let i = 0; i < this.axes.length; i++) {
      const was = this.pressed[i];
      const now = triggerPressed(was, normalizeAxis(this.#info[i], values[offset + this.axes[i]]));
      if (now === was) continue;
      this.pressed[i] = now;
      flipped = true;
    }
    return flipped;
  }
}
