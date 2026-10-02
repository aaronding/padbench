// The racing test's state (docs/plan.md, The racing test): the pad it watches while its dialog is
// open, the tab shown, what the left stick's axis across and the triggers report, and the two
// exercises. The readings and the exercises stay while the page is open, for the pad they were
// taken on, and start over for another; nothing of them is kept on the device.

import type { DeviceId, DeviceInfo, Micros } from './contract';
import { PEDALS, PedalsGame, SteeringGame, TravelGaps, type Pedal } from '$lib/model/racing';
import { TriggerReadings } from '$lib/model/shooter';

export const RACING_TABS = ['steering', 'pedals'] as const;
export type RacingTab = (typeof RACING_TABS)[number];

/** The trigger each pedal is. */
export const PEDAL_TRIGGERS: Record<Pedal, 'right_trigger' | 'left_trigger'> = {
  throttle: 'right_trigger',
  brake: 'left_trigger'
};

/** Whether a device has a left stick's axis across, to steer with. */
export function hasSteering(info: DeviceInfo): boolean {
  return info.axes.some((axis) => axis.id === 'leftx');
}

/** The pedals a device has: its triggers read as axes. */
export function pedalsOf(info: DeviceInfo): Pedal[] {
  return PEDALS.filter((pedal) => info.axes.some((axis) => axis.id === PEDAL_TRIGGERS[pedal]));
}

/** Whether a device can take the test: it has a left stick or a trigger. */
export function takesRacingTest(info: DeviceInfo): boolean {
  return hasSteering(info) || pedalsOf(info).length > 0;
}

/** Smaller differences than this are the same reading, a float's rounding. */
const SAME = 1e-6;

/** What the test reads from the pad, every row, while it watches: the steering's reach and
 * smallest step, each pedal's range, levels and the travel it reported, and the latest values,
 * which the exercises read each frame. Not reactive. */
export class RacingReadings {
  x = 0;
  left: number | undefined;
  right: number | undefined;
  step: number | undefined;
  readonly pedals: Record<Pedal, { value: number; readings: TriggerReadings; gaps: TravelGaps }> = {
    throttle: { value: 0, readings: new TriggerReadings(), gaps: new TravelGaps() },
    brake: { value: 0, readings: new TriggerReadings(), gaps: new TravelGaps() }
  };
  #lastX: number | undefined;

  /** Takes a row's left stick across and triggers, normalised, where the pad has them. */
  sample(
    x: number | undefined,
    throttle: number | undefined,
    brake: number | undefined,
    t: Micros
  ): void {
    if (x !== undefined) {
      this.x = x;
      this.left = Math.max(this.left ?? 0, -x);
      this.right = Math.max(this.right ?? 0, x);
      const last = this.#lastX;
      if (last !== undefined) {
        const change = Math.abs(x - last);
        if (change > SAME && (this.step === undefined || change < this.step - SAME)) {
          this.step = change;
        }
      }
      this.#lastX = x;
    }
    for (const [pedal, value] of [
      ['throttle', throttle],
      ['brake', brake]
    ] as const) {
      if (value === undefined) continue;
      const read = this.pedals[pedal];
      read.value = value;
      read.readings.sample(value, t);
      read.gaps.sample(value);
    }
  }
}

export class RacingTest {
  /** The pad the test watches, while its dialog is open. */
  device: DeviceId | undefined = $state();
  tab: RacingTab = $state('steering');
  /** Not reactive: the tabs read them each frame. */
  readings = new RacingReadings();
  steering = new SteeringGame();
  pedals = new PedalsGame();
  #for: DeviceId | undefined;

  /** Watches `device`, with its `pedals`, going on with its readings and exercises, or starting
   * over for another pad. */
  start(device: DeviceId, pedals: readonly Pedal[]): void {
    if (this.#for !== device) {
      this.#for = device;
      this.readings = new RacingReadings();
      this.steering = new SteeringGame();
      this.pedals = new PedalsGame(pedals);
    }
    this.device = device;
  }

  stop(): void {
    this.device = undefined;
  }
}
