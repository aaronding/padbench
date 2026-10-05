// Why an Xbox pad's trigger motors cannot run where it is read (docs/plan.md, Xbox's stage), which
// each trigger's part of the motor test says in place of its controls (MotorPart.svelte). Apart
// from xbox.ts, which the stage loads before the page paints, since only the motor test, one of
// the parts the page loads after it paints, asks.

import { deviceKey, type DeviceInfo, type WriteSupport } from '$lib/input/contract';

/** The ids an Xbox pad with trigger motors has over Bluetooth, as their records list them. */
const BLUETOOTH_IDS: ReadonlySet<string> = new Set([
  '045e:02e0',
  '045e:02fd',
  '045e:0b20',
  '045e:0b05',
  '045e:0b22',
  '045e:0b13'
]);

/** Whether a pad with trigger motors is over Bluetooth, by its ids. */
export function overBluetooth(device: Pick<DeviceInfo, 'vendor' | 'product'>): boolean {
  const { vendor, product } = device;
  return (
    vendor !== undefined && product !== undefined && BLUETOOTH_IDS.has(deviceKey(vendor, product))
  );
}

/**
 * Why an Xbox pad's trigger motors cannot run: `bluetooth`, over Bluetooth on Windows, which
 * drives them only by cable and the adapter, though Chrome still offers them there; `browser`, a
 * browser that cannot play them; `press`, in the app, before the engine has found the interface
 * they are written through, which a press of the pad's buttons lets it tell from another Xbox
 * pad's.
 */
export type NoTriggers = 'bluetooth' | 'browser' | 'press';

/** Why a pad's trigger motors cannot run, by what its source can write to them, or undefined
 * where they can; `windows` says whether the page runs on Windows, as the app always does. */
export function noTriggers(
  info: Pick<DeviceInfo, 'source' | 'vendor' | 'product'>,
  support: WriteSupport,
  windows: boolean
): NoTriggers | undefined {
  if (overBluetooth(info) && (windows || info.source === 'engine')) return 'bluetooth';
  if (support !== 'none') return undefined;
  return info.source === 'engine' ? 'press' : 'browser';
}
