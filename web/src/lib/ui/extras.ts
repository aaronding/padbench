// What a pad's source reads of its touchpad, motion sensors and battery, in words, as the Raw tab
// lists them (ExtrasReadout.svelte) and Copy details copies them (details/copy-details.ts): why
// the source reads one not at all, or only once the pad is switched to its full report; whether
// its motion is calibrated by the pad's own calibration; its battery's level and status; and
// which of its touch sensors are touched.

import type {
  BatteryState,
  BatteryStatus,
  CapSenseId,
  CapSenseInfo,
  DeviceInfo,
  ExtraSupport
} from '$lib/input/contract';
import { m } from '$lib/paraglide/messages.js';
import { getLocale } from '$lib/paraglide/runtime';

const statusText: Record<BatteryStatus, () => string> = {
  discharging: m.details_battery_discharging,
  charging: m.details_battery_charging,
  full: m.details_battery_full,
  error: m.details_battery_error,
  unknown: m.details_battery_unknown
};

/** What to say of an extra the source does not read for this pad. */
export function unreadText(support: ExtraSupport | undefined): string {
  return support === 'after_switch' ? m.details_extra_after_switch() : m.details_extra_none();
}

/** Whether the source reads the pad's motion, and calibrated by the pad's own calibration or in
 * the sensors' nominal units. */
export function motionText(info: Pick<DeviceInfo, 'motion' | 'capabilities'>): string {
  if (!info.motion) return unreadText(info.capabilities.motion);
  return info.motion.calibrated ? m.details_motion_calibrated() : m.details_motion_uncalibrated();
}

/** The battery's level and status as last read, or why there are none. */
export function batteryText(
  info: Pick<DeviceInfo, 'battery' | 'capabilities'>,
  battery: BatteryState | undefined
): string {
  if (!info.battery || !battery) return unreadText(info.capabilities.battery);
  const whole = new Intl.NumberFormat(getLocale(), { useGrouping: false });
  return m.details_battery_value({
    level: whole.format(battery.level),
    max: whole.format(info.battery.max),
    status: statusText[battery.status]()
  });
}

const capSenseName: Record<CapSenseId, () => string> = {
  left_stick: m.details_capsense_left_stick,
  right_stick: m.details_capsense_right_stick,
  left_grip: m.details_capsense_left_grip,
  right_grip: m.details_capsense_right_grip
};

/** The touch sensors touched, by name in their declared order, from their bits. */
export function capSenseNames(capsense: CapSenseInfo, touched: number | undefined): string[] {
  return capsense.sensors
    .filter((_, i) => (touched ?? 0) & (1 << i))
    .map((id) => capSenseName[id]());
}

/** Whether a touch sensor is touched, by its bit among those `capsense` declares. */
export function capSenseTouched(
  capsense: CapSenseInfo | undefined,
  touched: number | undefined,
  sensor: CapSenseId
): boolean {
  const i = capsense?.sensors.indexOf(sensor) ?? -1;
  return i >= 0 && ((touched ?? 0) & (1 << i)) !== 0;
}
