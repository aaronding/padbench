// A pad's tilt from its accelerometer (docs/plan.md, Tiles): at rest it measures gravity alone,
// so which way gravity points in the pad's own axes says how the pad is tilted. The axes are the
// DualSense's: x across the pad to the right, y up out of its face while it lies flat, z towards
// the player. Pitch is the nose lifting away from the player, roll the right grip dipping. Yaw,
// the turn about gravity, cannot be told from gravity; the gyroscope adds it up (stats.ts).

import type { DeviceInfo } from '$lib/input/contract';

/** A raw 16-bit motion value's share of the sensor's full scale. */
export const FULL_SCALE = 32768;

/** Pitch and roll, in degrees, from an accelerometer reading in g. */
export function tilt(ax: number, ay: number, az: number): { pitch: number; roll: number } {
  const degrees = 180 / Math.PI;
  return {
    pitch: Math.atan2(-az, Math.hypot(ax, ay)) * degrees,
    roll: Math.atan2(ax, Math.hypot(ay, az)) * degrees
  };
}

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
