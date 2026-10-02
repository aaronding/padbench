// The shooter test's state (docs/plan.md, The shooter test): the pad it watches while its dialog
// is open, the tab shown, what the pad's right stick, right trigger and gyroscope report, and the
// four games. The readings and the games stay while the page is open, for the pad they were taken on,
// and start over for another; nothing of them is kept on the device.

import type { DeviceId, DeviceInfo, Micros } from './contract';
import {
  AimGame,
  GyroReadings,
  RapidFireGame,
  StickReadings,
  TrackingGame,
  TriggerReadings
} from '$lib/model/shooter';

export const SHOOTER_TABS = ['aim', 'tracking', 'rapid', 'gyro'] as const;
export type ShooterTab = (typeof SHOOTER_TABS)[number];

/** Whether a device has a right stick. */
export function hasRightStick(info: DeviceInfo): boolean {
  return (
    info.axes.some((axis) => axis.id === 'rightx') && info.axes.some((axis) => axis.id === 'righty')
  );
}

/** Whether a device has a right trigger read as an axis. */
export function hasRightTrigger(info: DeviceInfo): boolean {
  return info.axes.some((axis) => axis.id === 'right_trigger');
}

/** Whether a device can take the test: it has a right stick or a right trigger. */
export function takesShooterTest(info: DeviceInfo): boolean {
  return hasRightStick(info) || hasRightTrigger(info);
}

/** Whether a device's source reads its motion sensors, as Gyro aim needs. */
export function readsMotion(info: DeviceInfo): boolean {
  return info.motion !== undefined;
}

/** What the test reads from the pad, every row, while it watches: the stick's, the trigger's and
 * the gyroscope's readings, and the stick's and the trigger's latest values, which the games read
 * each frame. Not reactive. */
export class ShooterReadings {
  readonly stick = new StickReadings();
  readonly trigger = new TriggerReadings();
  readonly gyro = new GyroReadings();
  x = 0;
  y = 0;
  pull = 0;

  /** Takes a row's right stick and right trigger, normalised, where the pad has them. */
  sample(x: number | undefined, y: number | undefined, pull: number | undefined, t: Micros): void {
    if (x !== undefined && y !== undefined) {
      this.x = x;
      this.y = y;
      this.stick.sample(x, y, t);
    }
    if (pull !== undefined) {
      this.pull = pull;
      this.trigger.sample(pull, t);
    }
  }
}

export class ShooterTest {
  /** The pad the test watches, while its dialog is open. */
  device: DeviceId | undefined = $state();
  tab: ShooterTab = $state('aim');
  /** Not reactive: the tabs read them each frame. */
  readings = new ShooterReadings();
  aim = new AimGame();
  tracking = new TrackingGame();
  rapid = new RapidFireGame();
  gyroAim = new AimGame(2);
  #for: DeviceId | undefined;

  /** Watches `device`, going on with its readings and games, or starting over for another pad. */
  start(device: DeviceId): void {
    if (this.#for !== device) {
      this.#for = device;
      this.readings = new ShooterReadings();
      this.aim = new AimGame();
      this.tracking = new TrackingGame();
      this.rapid = new RapidFireGame();
      this.gyroAim = new AimGame(2);
    }
    this.device = device;
  }

  stop(): void {
    this.device = undefined;
  }
}
