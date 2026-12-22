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

  it('is for one pad that presents as a DualSense or a DualShock 4', () => {
    const screen = { all: false, recognise };
    expect(playstationStage(dualsense, screen)).toBe('dualsense');
    expect(playstationStage(pad(0x054c, 0x09cc), screen)).toBe('dualshock-4');
    expect(playstationStage(pad(0x045e, 0x028e), screen)).toBeUndefined();
    expect(playstationStage(undefined, screen)).toBeUndefined();
  });

  it('is not in All', () => {
    expect(playstationStage(dualsense, { all: true, recognise })).toBeUndefined();
  });

  it('uses knownBy when an id-less Gamepad API reading is linked to a WebHID twin with copied ids', () => {
    const idLess = pad(0, 0, {
      vendor: undefined,
      product: undefined,
      name: 'Wireless Controller'
    });
    const twin = { ...idLess.info, source: 'webhid' as const, vendor: 0x054c, product: 0x09cc };
    const screen = {
      all: false,
      recognise: (): Recognition => ({ presentsAs: 'Sony DualShock 4', candidates: [] }),
      knownBy: () => twin
    };
    expect(playstationStage(idLess, screen)).toBe('dualshock-4');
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
