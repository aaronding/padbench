// The open-world test's state (docs/plan.md, The open-world test): the pad it watches while its
// dialog is open, the tab shown, what its sticks report, and the two exercises. The readings and
// the exercises stay while the page is open, for the pad they were taken on, and start over for
// another; nothing of them is kept on the device.

import type { DeviceId, DeviceInfo } from './contract';
import { CameraGame, SlowLevels, WalkGame } from '$lib/model/openworld';
import { hasRightStick } from './shooter-test.svelte';

export const OPEN_WORLD_TABS = ['walk', 'camera'] as const;
export type OpenWorldTab = (typeof OPEN_WORLD_TABS)[number];

/** Whether a device has a left stick. */
export function hasLeftStick(info: DeviceInfo): boolean {
  return (
    info.axes.some((axis) => axis.id === 'leftx') && info.axes.some((axis) => axis.id === 'lefty')
  );
}

/** Whether a device can take the test: it has a stick. */
export function takesOpenWorldTest(info: DeviceInfo): boolean {
  return hasLeftStick(info) || hasRightStick(info);
}

/** What the test reads from the pad, every row, while it watches: both sticks' latest values,
 * which the exercises read each frame, and the right stick's slow levels. Not reactive. */
export class OpenWorldReadings {
  lx = 0;
  ly = 0;
  rx = 0;
  ry = 0;
  readonly slow = new SlowLevels();

  /** Takes a row's sticks, normalised, where the pad has them. */
  sample(
    lx: number | undefined,
    ly: number | undefined,
    rx: number | undefined,
    ry: number | undefined
  ): void {
    if (lx !== undefined && ly !== undefined) {
      this.lx = lx;
      this.ly = ly;
    }
    if (rx !== undefined && ry !== undefined) {
      this.rx = rx;
      this.ry = ry;
      this.slow.sample(rx);
    }
  }
}

export class OpenWorldTest {
  /** The pad the test watches, while its dialog is open. */
  device: DeviceId | undefined = $state();
  tab: OpenWorldTab = $state('walk');
  /** Not reactive: the tabs read them each frame. */
  readings = new OpenWorldReadings();
  walk = new WalkGame();
  camera = new CameraGame();
  #for: DeviceId | undefined;

  /** Watches `device`, going on with its readings and exercises, or starting over for another pad. */
  start(device: DeviceId): void {
    if (this.#for !== device) {
      this.#for = device;
      this.readings = new OpenWorldReadings();
      this.walk = new WalkGame();
      this.camera = new CameraGame();
    }
    this.device = device;
  }

  stop(): void {
    this.device = undefined;
  }
}
