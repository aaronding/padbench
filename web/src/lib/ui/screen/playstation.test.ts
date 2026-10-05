import { describe, expect, it } from 'vitest';
import type { DeviceInfo, DeviceState } from '$lib/input/contract';
import { Controller } from '$lib/input/controllers.svelte';
import type { Recognition } from '$lib/model/models';
import { playstationStage } from './playstation';

function pad(vendor: number, product: number, extra: Partial<DeviceInfo> = {}): Controller {
  const info: DeviceInfo = {
    id: 'gamepad:1',
    source: 'gamepad',
    key: 'key',
    vendor,
    product,
    bus: 'unknown',
    buttons: [{ id: 'south', raw: 'B0' }],
    axes: [],
    capabilities: { buttonChanges: { kind: 'sampled', intervalUs: 16_000 }, reportRate: 'none' },
    ...extra
  };
  const state: DeviceState = { t: 0, held: [], axes: [], changeCount: 0 };
  return new Controller(info, state, 1);
}

const recognise = (): Recognition => ({ candidates: [] });

describe('the PlayStation stage', () => {
  const dualsense = pad(0x054c, 0x0ce6);
  const controllers = { details: false, twinOf: () => undefined };

  it('is for one pad that presents as a DualSense or a DualShock 4', () => {
    const screen = { all: false, compare: false, recognise };
    expect(playstationStage(dualsense, screen, controllers)).toBe('dualsense');
    expect(playstationStage(pad(0x054c, 0x09cc), screen, controllers)).toBe('dualshock-4');
    expect(playstationStage(pad(0x045e, 0x028e), screen, controllers)).toBeUndefined();
    expect(playstationStage(undefined, screen, controllers)).toBeUndefined();
  });

  it('is not in All, nor while Compare draws a pad’s two readings', () => {
    expect(
      playstationStage(dualsense, { all: true, compare: false, recognise }, controllers)
    ).toBeUndefined();
    const linked = { details: true, twinOf: () => pad(0x054c, 0x0ce6) };
    const comparing = { all: false, compare: true, recognise };
    expect(playstationStage(dualsense, comparing, linked)).toBeUndefined();
    // Compare asked for, but no other reading to draw: the stage stays.
    expect(playstationStage(dualsense, comparing, controllers)).toBe('dualsense');
  });
});
