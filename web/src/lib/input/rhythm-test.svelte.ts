// The rhythm test's state (docs/plan.md, The rhythm test): the pad it watches while its dialog is
// open, and its taps. The taps stay while the page is open, for the pad they were made on, and
// start over for another, the beat with them; nothing of them is kept on the device.

import type { DeviceId, DeviceInfo } from './contract';
import { RhythmReadings, TAP_CONTROLS } from '$lib/model/rhythm';

/** Whether a device can take the test: it has a button to tap. */
export function takesRhythmTest(info: DeviceInfo): boolean {
  return (
    info.buttons.some((button) => TAP_CONTROLS.has(button.id)) ||
    info.axes.some((axis) => TAP_CONTROLS.has(axis.id))
  );
}

export class RhythmTest {
  /** The pad the test watches, while its dialog is open. */
  device: DeviceId | undefined = $state();
  /** Not reactive: the dialog reads them each frame. */
  readings = new RhythmReadings(0);
  #for: DeviceId | undefined;

  /** Watches `device` from `now`, in page time, going on with its taps and beat, or starting over
   * for another pad, the first bar beginning now. */
  start(device: DeviceId, now: number): void {
    if (this.#for !== device) {
      this.#for = device;
      this.readings = new RhythmReadings(now);
    }
    this.device = device;
  }

  stop(): void {
    this.device = undefined;
  }
}
