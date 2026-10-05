// A DualSense's haptics over USB (docs/plan.md, The DualSense's haptics). Over USB the pad is
// also a USB audio device, whose third and fourth channels drive its left and right actuators with
// whatever wave they are given, so the motor test's tones play there as sound: in the app through
// the engine, whose device line says whether it can. Its frequencies are the Switch Pro
// Controller's steps up to 1000 Hz: Sony's haptic streams are sampled at 3 kHz, so a tone above
// 1.5 kHz would come back felt as a lower one, and feeling falls away above about 1 kHz anyway.

import type { DeviceInfo } from './contract';
import { FREQUENCIES } from './hid/switchpro-rumble';

const SONY = 0x054c;
const DUALSENSE = 0x0ce6;

/** The highest frequency a DualSense's actuators are asked for, in hertz. */
export const HAPTIC_TOP_HZ = 1000;

/** The frequencies the motor test steps through on a DualSense's actuators: the start of the
 * Switch Pro Controller's, so a step stands for the same frequency on both. */
export const HAPTIC_FREQUENCIES: readonly number[] = FREQUENCIES.filter(
  (hz) => hz <= HAPTIC_TOP_HZ
);

/** Whether a pad's actuators play its audio over USB, as a DualSense's do. */
export function playsAudio(info: Pick<DeviceInfo, 'vendor' | 'product'>): boolean {
  return info.vendor === SONY && info.product === DUALSENSE;
}

/** The frequencies the motor test steps through for a pad's tones: a DualSense's, or the
 * Switch Pro Controller's every step. */
export function toneSteps(info: Pick<DeviceInfo, 'vendor' | 'product'>): readonly number[] {
  return playsAudio(info) ? HAPTIC_FREQUENCIES : FREQUENCIES;
}

/** Why a DualSense plays no frequencies: over Bluetooth, which has no audio device, they need its
 * cable; through the engine over USB, Windows must mix its speakers in four channels. */
export type FrequencyHint = 'cable' | 'quadraphonic';

/** Why a DualSense plays no frequencies, where it plays none; undefined for any other pad, where
 * it plays them, for a recording, and wherever nothing here can say. */
export function frequencyHint(
  info: Pick<DeviceInfo, 'vendor' | 'product' | 'bus' | 'source' | 'recording'>,
  tones: boolean
): FrequencyHint | undefined {
  if (tones || !playsAudio(info) || info.recording !== undefined) return undefined;
  if (info.bus === 'bluetooth') return 'cable';
  if (info.bus === 'usb' && info.source === 'engine') return 'quadraphonic';
  return undefined;
}
