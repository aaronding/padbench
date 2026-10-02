import { describe, expect, it } from 'vitest';
import type { DeviceInfo, DeviceState } from '$lib/input/contract';
import { Controller } from '$lib/input/controllers.svelte';
import type { Recognition } from '$lib/model/models';
import { columnsBeside, drawingWidthsWithColumns, playstationStage } from './playstation';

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

describe('where the trigger columns stand', () => {
  const space = {
    width: 1000,
    height: 700,
    columnGap: 14,
    rowGap: 10,
    below: 300,
    column: { width: 136, under: 52 },
    aspect: 600 / 430,
    widest: 1000
  };

  it('beside the drawing on a wide stage, where the drawing is as large either way', () => {
    // 400 high, so 558 wide either way; beside it has 700 across.
    expect(drawingWidthsWithColumns(space).beside).toBeCloseTo(400 * (600 / 430));
    expect(columnsBeside(space)).toBe(true);
  });

  it('under the drawing on a narrow, tall stage, where that leaves it larger', () => {
    const narrow = { ...space, width: 560, height: 1000 };
    const { beside, under } = drawingWidthsWithColumns(narrow);
    expect(beside).toBe(560 - 2 * (136 + 14));
    expect(under).toBe(560);
    expect(columnsBeside(narrow)).toBe(false);
  });
});
