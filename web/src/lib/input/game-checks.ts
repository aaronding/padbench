// Pure checks for which game tests a controller has the controls to take. Kept apart from the
// tests' reactive state modules so the top bar's Games menu does not pull game state into the
// home page's first paint (docs/plan.md, Performance).

import type { DeviceInfo } from './contract';
import { DPAD_IDS } from '$lib/model/socd';

/** Whether a device has all four of a d-pad's directions. */
export function hasDpad(info: DeviceInfo): boolean {
  return Object.values(DPAD_IDS).every((id) => info.buttons.some((button) => button.id === id));
}

/** Whether a device has the stick whose axes are named `x` and `y`. */
function hasStick(info: DeviceInfo, x: string, y: string): boolean {
  return info.axes.some((axis) => axis.id === x) && info.axes.some((axis) => axis.id === y);
}

export function hasLeftStick(info: DeviceInfo): boolean {
  return hasStick(info, 'leftx', 'lefty');
}

export function hasRightStick(info: DeviceInfo): boolean {
  return hasStick(info, 'rightx', 'righty');
}

/** Whether a device can take the shoot 'em up test: it has a d-pad or a stick. */
export function takesDodgeTest(info: DeviceInfo): boolean {
  return hasDpad(info) || hasLeftStick(info) || hasRightStick(info);
}

/** Whether a device can take the fighting-game test: it has a d-pad or a left stick to move and
 * make motions with. */
export function takesFightingTest(info: DeviceInfo): boolean {
  return info.buttons.some((button) => button.id.startsWith('dpad_')) || hasLeftStick(info);
}

/** Whether a device can take the racing test: it has a left stick, which steers where its turn is
 * not read, and triggers or shoulders, which drive and brake. */
export function takesRacingTest(info: DeviceInfo): boolean {
  const has = (id: string) =>
    info.axes.some((axis) => axis.id === id) || info.buttons.some((button) => button.id === id);
  return (
    hasLeftStick(info) &&
    ((has('left_trigger') && has('right_trigger')) ||
      (has('left_shoulder') && has('right_shoulder')))
  );
}

/** Whether a device can take the first-person shooter test: it has both sticks, the left to move
 * and the right to look. */
export function takesShooterTest(info: DeviceInfo): boolean {
  return hasLeftStick(info) && hasRightStick(info);
}
