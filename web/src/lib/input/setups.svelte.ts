// How each pad's setup through WebUSB stands, for the pads WebHID reads that send nothing until
// they are set up, as WebHID's reader says it (hid/switch2-usb.ts): the stage shows it for a pad
// still to report, and the test details carry it. See docs/plan.md, The Switch 2 Pro Controller.

import type { DeviceId } from './contract';
import type { SetupState } from './hid/switch2-setup';

/** Whether a pad's setup leaves it still to report: not once it reports, set up by padbench or
 * not. */
export function awaitsReports(state: SetupState): boolean {
  if (state.phase === 'reporting') return false;
  return state.phase !== 'done' || !state.outcome.reported;
}

export class Setups {
  #states = $state<Record<DeviceId, SetupState>>({});

  /** How a pad's setup stands, where it has one. */
  of(device: DeviceId): SetupState | undefined {
    return this.#states[device];
  }

  /** Keeps how a pad's setup stands, or forgets it once the pad is gone. */
  set(device: DeviceId, state: SetupState | undefined): void {
    const states = { ...this.#states };
    if (state) states[device] = state;
    else delete states[device];
    this.#states = states;
  }

  /** Forgets every pad's, as the reader that set them up stops. */
  clear(): void {
    this.#states = {};
  }
}
