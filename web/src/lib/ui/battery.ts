// A battery's level in words, for the stage's status and the Controller tab (docs/plan.md, The
// stage): the share of its most it reaches, the lowest step said as under the first, since it
// means more than none, and no level while the battery reports a fault or a status padbench
// cannot read.

import type { BatteryState } from '$lib/input/contract';
import { m } from '$lib/paraglide/messages.js';

/** Whether a battery's level means anything: not while it reports a fault, or a status padbench
 * cannot read, when the sources give it as 0. */
export function hasLevel(state: BatteryState): boolean {
  return state.status !== 'error' && state.status !== 'unknown';
}

/** A battery's level as a share of its most, from 0 to 1. */
export function levelShare(state: BatteryState, max: number): number {
  return Math.min(1, Math.max(0, state.level / max));
}

/** A battery's level in words, `percent` formatting a share: the share it reaches, or under the
 * first step for the lowest, as "<10%" for a DualSense's 0, which means 0 to 9%. */
export function levelText(state: BatteryState, max: number, percent: Intl.NumberFormat): string {
  return state.level <= 0
    ? m.battery_under({ level: percent.format(1 / max) })
    : percent.format(levelShare(state, max));
}
