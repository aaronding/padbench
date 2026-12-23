// The shoot 'em up test's state (docs/plan.md, The shoot 'em up test): the pad it watches while its
// dialog is open, what its d-pad and sticks report, and the game. The readings and the game stay
// while the page is open, for the pad they were taken on, and start over for another; nothing of
// them is kept on the device. The game comes with the test's dialog, a chunk of its own loaded as
// it first opens (docs/plan.md, Performance), so only its types are imported here.

import type { DeviceId } from './contract';
import type { DodgeGame, DodgeReadings } from '$lib/model/dodge';
export { hasDpad, hasLeftStick, hasRightStick, takesDodgeTest } from './game-checks';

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
