import { describe, expect, it, vi } from 'vitest';
import type { DeviceInfo, DeviceState } from '$lib/input/contract';
import { Controller, Controllers } from '$lib/input/controllers.svelte';
import { Recorder } from '$lib/input/recorder.svelte';
import type { CheckReport } from '$lib/input/seen-checks';
import { PadCheck } from '$lib/model/pad-check';
import { settleCheck, viewOf } from './check';
import { PadNames } from './pad-names.svelte';

function makePad(): { controller: Controller; recorder: Recorder; names: PadNames } {
  const info: DeviceInfo = {
    id: 'gamepad:0',
    source: 'gamepad',
    key: '054c:0ce6',
    name: 'DualSense Wireless Controller',
    vendor: 0x054c,
    product: 0x0ce6,
    bus: 'usb',
    reported: {
      id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
      mapping: 'standard',
      xinput: false,
      buttons: 17,
      axes: 4
    },
    buttons: [{ id: 'south', raw: 'B0' }],
    axes: [],
    capabilities: {
      buttonChanges: { kind: 'sampled', intervalUs: 16_000 },
      reportRate: 'none',
      rumble: 'none',
      triggerRumble: 'none',
      tones: 'none',
      light: 'none',
      players: 'none',
      home: 'none',
      triggers: 'none',
      touch: 'none',
      motion: 'none',
      battery: 'none',
      capsense: 'none'
    }
  };
  const state: DeviceState = { t: 0, held: [], axes: [], changeCount: 0 };
  const controllers = new Controllers();
  const recorder = new Recorder(controllers);
  recorder.connected(info, state);
  return { controller: controllers.devices[0], recorder, names: new PadNames() };
}

describe('settleCheck upload lifecycle', () => {
  it('transitions upload state from sending to sent and bumps controller version', async () => {
    const { controller, recorder, names } = makePad();
    controller.check = new PadCheck(
      [{ control: { id: 'south', raw: 'B0' }, kind: 'button', index: 0 }],
      []
    );
    controller.check.press('south');

    let resolveUpload!: (ok: boolean) => void;
    const sent: CheckReport[] = [];
    const send = vi.fn(
      (report: CheckReport) =>
        new Promise<boolean>((resolve) => {
          sent.push(report);
          resolveUpload = resolve;
        })
    );

    settleCheck(controller, recorder, names, {
      describe: () => 'Controller: DualSense\nCheck of every control: 1 of 1 done',
      send
    });

    expect(viewOf(controller.check)?.upload).toBe('sending');
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      kind: 'check',
      done: 1,
      total: 1,
      details: 'Controller: DualSense\nCheck of every control: 1 of 1 done'
    });

    const versionBefore = controller.version;
    resolveUpload(true);
    await Promise.resolve();
    expect(viewOf(controller.check)?.upload).toBe('sent');
    expect(controller.version).toBeGreaterThan(versionBefore);
  });

  it('marks upload as failed when send resolves to false', async () => {
    const { controller, recorder, names } = makePad();
    controller.check = new PadCheck(
      [{ control: { id: 'south', raw: 'B0' }, kind: 'button', index: 0 }],
      []
    );
    controller.check.stop();

    settleCheck(controller, recorder, names, {
      describe: () => 'details',
      send: async () => false
    });
    expect(viewOf(controller.check)?.upload).toBe('sending');
    await Promise.resolve();
    expect(viewOf(controller.check)?.upload).toBe('failed');
  });

  it('leaves upload undefined when send is omitted (off padbench.com)', () => {
    const { controller, recorder, names } = makePad();
    controller.check = new PadCheck(
      [{ control: { id: 'south', raw: 'B0' }, kind: 'button', index: 0 }],
      []
    );
    controller.check.stop();

    settleCheck(controller, recorder, names);
    expect(viewOf(controller.check)?.upload).toBeUndefined();
  });
});
