import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fromHex } from '../hex';
import type { DeviceInfo, RawReport } from '../contract';
import {
  captureFile,
  captureFileName,
  captureSteps,
  type CaptureFile,
  changedFromRest,
  controlBits,
  KEPT_PER_ID,
  restTest,
  sample,
  settledReports
} from './capture';

const report = (id: number, bytes: number[], t = 0): RawReport => ({
  t,
  id,
  data: new DataView(Uint8Array.from(bytes).buffer)
});

describe('the steps', () => {
  it('start at rest, work round a gamepad, and end with the model’s own buttons', () => {
    const keys = captureSteps({ vendor: 0x054c, product: 0x0ce6 }).map((step) => step.key);
    expect(keys[0]).toBe('rest');
    expect(keys.slice(1, 5)).toEqual(['south', 'east', 'west', 'north']);
    expect(keys).toContain('left_trigger_max');
    expect(keys).toContain('lefty_min');
    // A DualSense's touchpad and Mute, from its decoder, Mute though Bluetooth's reduced report
    // leaves it out; and each control once.
    expect(keys.slice(-2)).toEqual(['touchpad', 'misc1']);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('are a gamepad’s for a pad padbench cannot decode yet', () => {
    const steps = captureSteps({ vendor: 0x10c4, product: 0x82c0 });
    expect(steps.map((step) => step.key)).not.toContain('touchpad');
    expect(steps.at(-1)?.key).toBe('guide');
    expect(captureSteps({})).toEqual(steps);
  });

  it('say what is held: one button, or one axis at one end', () => {
    const steps = captureSteps({});
    expect(steps.find((step) => step.key === 'east')).toEqual({
      key: 'east',
      buttons: ['east'],
      axes: {}
    });
    expect(steps.find((step) => step.key === 'rightx_min')).toEqual({
      key: 'rightx_min',
      buttons: [],
      axes: { rightx: 'min' }
    });
  });
});

describe('settledReports', () => {
  it("keeps a held step's reports from the second half of its second", () => {
    // A stick on its way to its end, at a report every 100 ms: the first ones are short of it.
    const reports = Array.from({ length: 10 }, (_, i) => report(1, [i], i * 100_000));
    expect(settledReports(reports).map((r) => r.t)).toEqual(
      [5, 6, 7, 8, 9].map((i) => i * 100_000)
    );
  });

  it('keeps them all when none are that late', () => {
    const one = [report(1, [0], 0)];
    expect(settledReports(one)).toEqual(one);
    expect(settledReports([])).toEqual([]);
  });
});

describe('sample', () => {
  it('keeps a few of each id, from the first to the last, in order', () => {
    const many = Array.from({ length: 10 }, (_, t) => report(1, [t], t));
    const other = report(2, [0], 4.5);
    const kept = sample([...many.slice(0, 5), other, ...many.slice(5)]);
    expect(kept.filter((r) => r.id === 1).map((r) => r.t)).toEqual([0, 3, 6, 9]);
    expect(kept.filter((r) => r.id === 1)).toHaveLength(KEPT_PER_ID);
    expect(kept).toContain(other);
    expect(kept.map((r) => r.t)).toEqual([0, 3, 4.5, 6, 9]);
  });
});

describe('changedFromRest', () => {
  // Byte 0 is a button byte; byte 1 a counter, which moves at rest.
  const rest = [report(1, [0x00, 0x10]), report(1, [0x00, 0x11]), report(1, [0x00, 0x13])];

  it('sees a bit that was still at rest move', () => {
    expect(changedFromRest(rest, [report(1, [0x20, 0x12])])).toBe(true);
  });

  it('ignores the bits that move on their own', () => {
    expect(changedFromRest(rest, [report(1, [0x00, 0x12]), report(1, [0x00, 0x10])])).toBe(false);
  });

  it('sees a still bit move in a byte whose other bits move, such as a counter beside a button', () => {
    const shared = [report(1, [0x04]), report(1, [0x08]), report(1, [0x0c])];
    expect(changedFromRest(shared, [report(1, [0x05])])).toBe(true);
    expect(changedFromRest(shared, [report(1, [0x0c])])).toBe(false);
  });

  it('counts a report id the rest step never saw as a change', () => {
    expect(changedFromRest(rest, [report(0x31, [0x00, 0x10])])).toBe(true);
  });
});

describe('controlBits', () => {
  it('watches the bytes and bits a DualSense keeps its controls in, and nothing else', () => {
    const usb = controlBits({ vendor: 0x054c, product: 0x0ce6, bus: 'usb' })!;
    expect([...usb.keys()]).toEqual([1]);
    const { bits, axes } = usb.get(1)!;
    // Sticks and triggers as axes; byte 6, a counter, not at all; the hat and face buttons; L1
    // R1, Create, Options, L3 R3 but not L2 and R2's bits; PS, the touchpad's click and Mute.
    expect([...axes].sort()).toEqual([0, 1, 2, 3, 4, 5]);
    expect([...bits.slice(0, 10)]).toEqual([0, 0, 0, 0, 0, 0, 0, 0xff, 0xf3, 0x07]);
    // Motion, touch and battery, from byte 15, are left alone.
    expect(bits.slice(10).every((byte) => byte === 0)).toBe(true);
  });

  it('watches both Bluetooth reports over Bluetooth, the full one a byte later', () => {
    const bluetooth = controlBits({ vendor: 0x054c, product: 0x0ce6, bus: 'bluetooth' })!;
    expect([...bluetooth.keys()].sort()).toEqual([0x01, 0x31]);
    expect(bluetooth.get(0x31)!.bits[8]).toBe(0xff);
    expect(bluetooth.get(0x01)!.bits[6]).toBe(0x03);
    expect([...bluetooth.get(0x01)!.axes].sort()).toEqual([0, 1, 2, 3, 7, 8]);
  });

  it('watches everything for a pad padbench cannot decode', () => {
    expect(controlBits({ vendor: 0x10c4, product: 0x82c0, bus: 'usb' })).toBeUndefined();
    expect(controlBits({ bus: 'usb' })).toBeUndefined();
  });

  it('keeps moving motion bytes and a drifting stick from counting as a held control', () => {
    const watched = controlBits({ vendor: 0x054c, product: 0x0ce6, bus: 'usb' });
    const at = (set: Record<number, number>) => {
      const bytes = new Array<number>(63).fill(0);
      bytes.splice(0, 4, 128, 128, 128, 128);
      bytes[7] = 0x08;
      for (const [i, v] of Object.entries(set)) bytes[Number(i)] = v;
      return report(1, bytes);
    };
    const held = restTest([at({}), at({ 0: 129 })], watched);
    expect(held(at({ 20: 0x7f }))).toBe(false); // the pad tilted
    expect(held(at({ 6: 9 }))).toBe(false); // the counter moved on
    expect(held(at({ 0: 128 }))).toBe(false); // drift within rest
    expect(held(at({ 0: 135 }))).toBe(false); // drift past it, as a DualSense's did over Bluetooth
    expect(held(at({ 4: 60 }))).toBe(false); // a trigger brushed
    expect(held(at({ 4: 255 }))).toBe(true); // a trigger pulled
    expect(held(at({ 7: 0x28 }))).toBe(true); // ✕
    expect(held(at({ 1: 0 }))).toBe(true); // the left stick up
    // Without the watched bits, the tilt counts.
    expect(restTest([at({})])(at({ 20: 0x7f }))).toBe(true);
  });
});

describe('noticing a hold on a real DualSense', () => {
  const capture = (name: string): CaptureFile =>
    JSON.parse(
      readFileSync(new URL(`../../../../../shared/fixtures/hid/${name}`, import.meta.url), 'utf8')
    );

  /** Whether each step's reports would have been noticed as held, against the capture's rest. */
  function noticed(file: CaptureFile): Record<string, boolean> {
    const toReport = ({ id, data }: { id: number; data: string }) => ({
      t: 0,
      id,
      data: fromHex(data)
    });
    const [rest, ...steps] = file.steps;
    const held = restTest(
      rest.reports.map(toReport),
      controlBits({
        vendor: parseInt(file.device.vendor, 16),
        product: parseInt(file.device.product, 16),
        bus: file.device.bus
      })
    );
    return Object.fromEntries(
      [rest, ...steps].map((step) => [step.key, step.reports.map(toReport).every(held)])
    );
  }

  it('notices every step over USB, and not the pad at rest', () => {
    const steps = noticed(capture('054c-0ce6-usb/054c-0ce6-usb-2026-09-27.json'));
    expect(steps.rest).toBe(false);
    expect(Object.entries(steps).filter(([key, held]) => key !== 'rest' && !held)).toEqual([]);
  });

  it('notices every step over Bluetooth but Mute, which its report lacks and drift once faked', () => {
    const steps = noticed(capture('054c-0ce6-bluetooth/054c-0ce6-bluetooth-2026-09-27.json'));
    expect(
      Object.entries(steps)
        .filter(([, held]) => !held)
        .map(([key]) => key)
    ).toEqual(['rest', 'misc1']);
  });
});

describe('the file', () => {
  const info: DeviceInfo = {
    id: 'webhid:0',
    source: 'webhid',
    key: '054c:0ce6',
    name: 'DualSense Wireless Controller',
    vendor: 0x054c,
    product: 0x0ce6,
    bus: 'usb',
    buttons: [],
    axes: [],
    capabilities: { buttonChanges: { kind: 'complete' }, reportRate: 'reports' },
    hid: {
      productName: 'DualSense Wireless Controller',
      collections: [{ usagePage: 1, usage: 5, inputReports: [[1, 63]] }]
    }
  };
  const date = new Date(2026, 8, 7);

  it('keeps each step with its reports in hexadecimal, and the device as WebHID described it', () => {
    const [rest, south] = captureSteps(info);
    const file = captureFile(
      info,
      [
        { step: rest, reports: [report(1, [0x80, 0x0a])] },
        { step: south, reports: [report(1, [0x80, 0xff])] }
      ],
      date
    );
    expect(file).toEqual({
      padbench_capture: 1,
      date: '2026-09-07',
      device: {
        vendor: '054c',
        product: '0ce6',
        name: 'DualSense Wireless Controller',
        bus: 'usb',
        collections: [{ usagePage: 1, usage: 5, inputReports: [[1, 63]] }]
      },
      steps: [
        { key: 'rest', buttons: [], axes: {}, reports: [{ id: 1, data: '800a' }] },
        { key: 'south', buttons: ['south'], axes: {}, reports: [{ id: 1, data: '80ff' }] }
      ]
    });
    // It survives JSON as it is.
    expect(JSON.parse(JSON.stringify(file))).toEqual(file);
  });

  it('is named for the folder it goes into, and its day', () => {
    expect(captureFileName(info, date)).toBe('054c-0ce6-usb-2026-09-07.json');
  });
});
