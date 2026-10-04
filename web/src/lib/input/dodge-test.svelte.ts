// The shoot 'em up test's state (docs/plan.md, The shoot 'em up test): the pad it watches while its
// dialog is open, what its d-pad and sticks report, and the game. The readings and the game stay
// while the page is open, for the pad they were taken on, and start over for another; nothing of
// them is kept on the device. The game comes with the test's dialog, a chunk of its own loaded as
// it first opens (docs/plan.md, Performance), so only its types are imported here.

import type { DeviceId, DeviceInfo } from './contract';
import type { DodgeGame, DodgeReadings } from '$lib/model/dodge';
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

/** Whether a device can take the test: it has a d-pad or a stick. */
export function takesDodgeTest(info: DeviceInfo): boolean {
  return hasDpad(info) || hasLeftStick(info) || hasRightStick(info);
}

export class DodgeTest {
  /** The pad the test watches, while its dialog is open. */
  device: DeviceId | undefined = $state();
  /** Not reactive: the dialog reads them each frame. Made by the classes `use` takes. */
  readings: DodgeReadings | undefined;
  game: DodgeGame | undefined;
  #make: { Readings: typeof DodgeReadings; Game: typeof DodgeGame } | undefined;
  #for: DeviceId | undefined;

  /** Takes the classes the readings and the game are made by, making the first of each. */
  use(Readings: typeof DodgeReadings, Game: typeof DodgeGame): void {
    if (this.#make) return;
    this.#make = { Readings, Game };
    this.readings = new Readings();
    this.game = new Game();
  }

  /** Watches `device`, going on with its readings and game, or starting over for another pad. */
  start(device: DeviceId): void {
    const make = this.#make;
    if (!make) return;
    if (this.#for !== device) {
      this.#for = device;
      this.readings = new make.Readings();
      this.game = new make.Game();
    }
    this.device = device;
  }

  stop(): void {
    this.device = undefined;
  }
}
