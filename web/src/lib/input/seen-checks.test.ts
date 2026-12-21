import { describe, expect, it, vi } from 'vitest';
import type { DeviceInfo } from './contract';
import { PadCheck, type CheckStep } from '$lib/model/pad-check';
import { captureReportOf, checkReportOf, sendCheck } from './seen-checks';

const CHROME_WIN =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';
const CHROME_LINUX =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';

function pad(overrides: Partial<DeviceInfo> = {}): DeviceInfo {
  return {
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
    buttons: [
      { id: 'south', raw: 'B0' },
      { id: 'east', raw: 'B1' }
    ],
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
    },
    ...overrides
  };
}

const keyOf = (step: CheckStep) =>
  step.kind === 'control'
    ? step.control.control.id
    : step.kind === 'find'
      ? step.control
      : step.kind === 'stick'
        ? `roll_${step.side}`
        : `push_${step.side}_${step.way}`;

describe('checkReportOf', () => {
  it('builds a report for a standard check with skipped controls and details', () => {
    const info = pad();
    const check = new PadCheck(
      [
        { control: { id: 'south', raw: 'B0' }, kind: 'button', index: 0 },
        { control: { id: 'east', raw: 'B1' }, kind: 'button', index: 1 }
      ],
      ['left']
    );
    check.press('south');
    check.skip();
    check.stop();

    const report = checkReportOf(info, check, {
      details: 'Controller: DualSense\nCheck of every control: 1 of 3 done',
      stepKey: keyOf,
      agent: CHROME_WIN
    });
    expect(report).toEqual({
      source: 'gamepad',
      ids: '054c:0ce6',
      name: 'DualSense Wireless Controller',
      xinput: false,
      mapping: 'standard',
      buttons: 17,
      axes: 4,
      named: 'source',
      kind: 'check',
      done: 1,
      total: 3,
      skipped: ['east'],
      absent: [],
      details: 'Controller: DualSense\nCheck of every control: 1 of 3 done'
    });
  });

  it('includes map and numbering for a mapping check, omitting ranges', () => {
    const info = pad({
      vendor: 0x1234,
      product: 0x5678,
      name: 'Generic Pad',
      reported: {
        id: 'Generic Pad (Vendor: 1234 Product: 5678)',
        mapping: '',
        xinput: false,
        buttons: 12,
        axes: 6
      },
      buttons: [{ id: 'button0', raw: 'B0' }]
    });
    const check = new PadCheck(['south', 'east'], [], {
      buttons: ['button0'],
      axes: []
    });
    check.press('button0');
    check.stop();

    const report = checkReportOf(info, check, {
      map: { map: { south: 'button0' }, repeats: ['button5'], ranges: { leftx: [0.1, 0.5, 0.9] } },
      details: 'Controller: Generic Pad',
      stepKey: keyOf,
      agent: CHROME_WIN
    });
    expect(report).toMatchObject({
      kind: 'map',
      named: 'capture',
      done: 1,
      total: 2,
      skipped: [],
      absent: ['east'],
      map: { map: { south: 'button0' }, repeats: ['button5'] },
      numbering: 'hid'
    });

    const linux = checkReportOf(info, check, {
      map: { map: { south: 'button0' } },
      details: null,
      stepKey: keyOf,
      agent: CHROME_LINUX
    });
    expect(linux?.numbering).toBeNull();
  });

  it('omits engine and recorded playback sources', () => {
    const check = new PadCheck([], []);
    expect(checkReportOf(pad({ source: 'engine' }), check, { stepKey: keyOf })).toBeUndefined();
    expect(
      checkReportOf(pad({ recording: 'sample.jsonl' }), check, { stepKey: keyOf })
    ).toBeUndefined();
  });
});

describe('captureReportOf and sendCheck', () => {
  it('builds a capture report for WebHID with hid numbering', () => {
    const info = pad({
      source: 'webhid',
      reported: undefined,
      buttons: [
        { id: 'button0', raw: 'B0' },
        { id: 'button1', raw: 'B1' }
      ],
      axes: []
    });
    const report = captureReportOf(info, { map: { south: 'button1' } }, { agent: CHROME_LINUX });
    expect(report).toMatchObject({
      source: 'webhid',
      kind: 'capture',
      named: 'capture',
      done: 0,
      total: 0,
      buttons: 2,
      axes: 0,
      map: { map: { south: 'button1' } },
      numbering: 'hid',
      details: null
    });
  });

  it('posts JSON to /api/checks and reports success or failure', async () => {
    const okFetch = vi.fn(async () => new Response(null, { status: 204 }));
    const report = captureReportOf(pad({ source: 'webhid', reported: undefined }), {
      map: { south: 'button0' }
    })!;
    expect(await sendCheck(report, okFetch)).toBe(true);
    expect(okFetch).toHaveBeenCalledWith(
      '/api/checks',
      expect.objectContaining({
        method: 'POST',
        keepalive: true
      })
    );

    const badFetch = vi.fn(async () => new Response(null, { status: 500 }));
    expect(await sendCheck(report, badFetch)).toBe(false);

    const errFetch = vi.fn(async () => {
      throw new Error('offline');
    });
    expect(await sendCheck(report, errFetch)).toBe(false);
  });
});
