// A pad's motion sensors in their units (docs/plan.md, Engine messages and Details panel), in
// the DualSense's axes: x across the pad to the right, y up out of its face while it lies flat, z
// towards the player. How the pad is turned is orientation.ts's.

import type { DeviceInfo } from '$lib/input/contract';

/** A raw 16-bit motion value's share of the sensor's full scale. */
export const FULL_SCALE = 32768;

/** A motion row's values in their units: the gyroscope in degrees a second, the accelerometer in
 * g, from the sensors' nominal full scale. */
export function motionUnits(
  values: readonly number[],
  gyroRange: number,
  accelRange: number
): { gyro: [number, number, number]; accel: [number, number, number] } {
  const gyro = (i: number) => (values[i] * gyroRange) / FULL_SCALE;
  const accel = (i: number) => (values[i] * accelRange) / FULL_SCALE;
  return { gyro: [gyro(0), gyro(1), gyro(2)], accel: [accel(3), accel(4), accel(5)] };
}

/** Whether a device has no motion sensors at all, rather than sensors its source does not read:
 * an Xbox pad, which XInput reads (Microsoft's own, or any the browser read as an XInput pad), and
 * the keyboard. */
export function hasNoMotion(
  info: Pick<DeviceInfo, 'vendor' | 'keyboard'> & { reported?: { xinput: boolean } }
): boolean {
  return info.reported?.xinput === true || info.vendor === 0x045e || info.keyboard === true;
}
