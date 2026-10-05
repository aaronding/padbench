// Triggers are axes, as in SDL, and also count as pressed or not, like a button: pressed from
// TRIGGER_PRESS of their travel, and released again only below TRIGGER_RELEASE. Between the two a
// trigger stays as it was, so whether it is pressed depends on every value before, and every
// sample goes through here, not only the latest: a short pull that one sample of a batch caught
// is still a press.
//
// A trigger that only clicks, fully pulled or let go, as a Switch pad's ZL and ZR, is a button
// wherever the screen shows travel (`triggerClicks`; docs/plan.md, The source contract).

import {
  TRIGGER_PRESS,
  TRIGGER_RELEASE,
  normalizeAxis,
  type AxisInfo,
  type DeviceInfo,
  type StandardAxisId
} from '$lib/input/contract';
import type { Layout } from '$lib/ui/pad/layouts';
import type { Family } from './models';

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

/** The families whose pads' triggers only click, through the Gamepad API, which says nothing of
 * it: the Switch 2's GameCube controller has analog L and R, so its family is not here. */
const CLICKING: readonly Family[] = ['switch', 'switch-pro', 'joy-con'];
/** The layouts that draw triggers as buttons. */
const BUTTON_LAYOUTS: readonly Layout[] = ['fight-pad', 'arcade', 'leverless', 'leverless-keys'];
const NINTENDO = 0x057e;

/**
 * Whether a device's axis at `index` is a trigger that only clicks, fully pulled or let go, which
 * the screen takes as a button: no meter, percentage or ticks, and its presses timed. A layout
 * that draws triggers as buttons takes them as clicks; otherwise a source that reads one as such
 * declares it over one step, and the Gamepad API, which declares every trigger from 0 to 1, has
 * it from recognition: a Switch pad's, or failing any family, one with Nintendo's vendor id.
 */
export function triggerClicks(
  info: Pick<DeviceInfo, 'source' | 'axes' | 'vendor'>,
  index: number,
  { layout, family }: { layout?: Layout; family?: Family } = {}
): boolean {
  const axis = info.axes[index];
  if (!axis || !isTrigger(axis)) return false;
  if (layout && BUTTON_LAYOUTS.includes(layout)) return true;
  if (info.source !== 'gamepad') return axis.max - axis.min <= 1;
  return family ? CLICKING.includes(family) : info.vendor === NINTENDO;
}

/** The triggers whose pull the stage follows with a meter beside them: those a device has as axes
 * and that do not only click, by their ids and their axes' indices, L2's first. */
export function meteredTriggers(
  info: Pick<DeviceInfo, 'source' | 'axes' | 'vendor'>,
  context: { layout?: Layout; family?: Family } = {}
): { id: TriggerId; index: number }[] {
  return TRIGGERS.flatMap((id) => {
    const index = info.axes.findIndex((axis) => axis.id === id);
    return index < 0 || triggerClicks(info, index, context) ? [] : [{ id, index }];
  });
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
