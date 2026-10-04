import { describe, expect, it } from 'vitest';
import type { DeviceInfo, DeviceState } from '$lib/input/contract';
import { Controller } from '$lib/input/controllers.svelte';
import type { Recognition } from '$lib/model/models';
import { motorsShow, panelsShow, playstationStage } from './playstation';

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

describe('the PlayStation stage’s panels', () => {
  it('show where WebHID or the engine reads the pad, and never for a recording', () => {
    for (const source of ['webhid', 'engine'] as const) {
      expect(panelsShow({ source, recording: undefined })).toBe(true);
      expect(motorsShow({ source, recording: undefined }, false)).toBe(true);
      expect(panelsShow({ source, recording: 'pad.jsonl' })).toBe(false);
      expect(motorsShow({ source, recording: 'pad.jsonl' }, true)).toBe(false);
    }
  });

  it('take the motor test through the Gamepad API only where the browser rumbles the pad', () => {
    expect(panelsShow({ source: 'gamepad', recording: undefined })).toBe(false);
    expect(motorsShow({ source: 'gamepad', recording: undefined }, true)).toBe(true);
    expect(motorsShow({ source: 'gamepad', recording: undefined }, false)).toBe(false);
    expect(motorsShow({ source: 'gamepad', recording: 'pad.jsonl' }, true)).toBe(false);
  });
});
