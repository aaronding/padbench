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
    column: { width: 136, under: 52, least: 120 },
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

  it('under the drawing where its row is shorter than a meter needs, however wide the stage', () => {
    // 110 high, short of the meter's 120: beside it, the meters would spill out of their row.
    const short = { ...space, below: 590 };
    expect(drawingWidthsWithColumns(short).beside).toBe(0);
    expect(columnsBeside(short)).toBe(false);
    // At the meter's least, they stand beside it again.
    expect(columnsBeside({ ...short, below: 580 })).toBe(true);
  });

  it('under the drawing where neither leaves it any room, so nothing spills', () => {
    expect(columnsBeside({ ...space, below: 690 })).toBe(false);
  });

  it('beside the drawing where they fit there, and under it the row would be short of a meter', () => {
    // 170 high and 416 wide: beside it, the drawing's row keeps all 170. Under it, the drawing
    // would be wider, but its row would keep only 108, short of the meter's 124 that the grid
    // holds it to, so the stage would scroll, which it does only as a last resort.
    const narrow = {
      ...space,
      width: 416,
      height: 170,
      below: 0,
      column: { width: 136, under: 52, least: 124 },
      aspect: 600 / 424
    };
    const { beside, under } = drawingWidthsWithColumns(narrow);
    expect(beside).toBe(416 - 2 * (136 + 14));
    expect(under).toBeGreaterThan(beside + 1);
    expect(columnsBeside(narrow)).toBe(true);
    // Once the row under it keeps the meter's height, the larger drawing wins again.
    expect(columnsBeside({ ...narrow, height: 190 })).toBe(false);
  });
});
