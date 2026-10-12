import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fromHex } from '../hex';
import type { DeviceInfo, HidDescription, HidItem, RawReport } from '../contract';
import {
  captureFile,
  captureFileName,
  captureSteps,
  type CaptureFile,
  changedFromRest,
  controlBits,
  controlsFrom,
  KEPT_PER_ID,
  restTest,
  sample,
  settledReports
} from './capture';

/** GP2040-CE's descriptor at v0.7.12, as WebHID gives it: 32 buttons, a hat and its padding, then
 * X, Y, Z and Rz. */
const BOARD: HidDescription = {
  productName: 'GP2040-CE (Generic)',
  collections: [
    {
      usagePage: 1,
      usage: 5,
      inputReports: [[0, 9]],
      items: [
        [1, 32, { usageMinimum: 0x9_0001, usageMaximum: 0x9_0020 }],
        [4, 1, { usages: [0x1_0039], logicalMaximum: 7, hasNull: true }],
        [4, 1, { isConstant: true, isArray: true }],
        [8, 4, { usages: [0x1_0030, 0x1_0031, 0x1_0032, 0x1_0035], logicalMaximum: 255 }]
      ].map(([size, count, rest]) => ({
        reportId: 0,
        reportSize: size as number,
        reportCount: count as number,
        logicalMinimum: 0,
        logicalMaximum: 1,
        isConstant: false,
        isArray: false,
        isAbsolute: true,
        hasNull: false,
        ...(rest as Partial<HidItem>)
      }))
    }
  ]
};

/** An item of `reportCount` fields of `reportSize` bits in report `reportId`, a plain variable
 * one where `rest` says nothing else. */
const item = (
  reportId: number,
  reportSize: number,
  reportCount: number,
  rest: Partial<HidItem>
): HidItem => ({
  reportId,
  reportSize,
  reportCount,
  logicalMinimum: 0,
  logicalMaximum: 1,
  isConstant: false,
  isArray: false,
  isAbsolute: true,
  hasNull: false,
  ...rest
});

/** The Switch 2's GameCube controller's descriptor over USB, which padbench has no decoder for, as
 * ndeadly's switch2_controller_research gives it, in WebHID's items: report 0x05, 63
 * vendor-defined bytes; report 0x0A, two vendor-defined bytes, 21 buttons and their padding, X, Y,
 * Rx and Rz of 12 bits each, then 52 vendor-defined bytes. */
const GAMECUBE_2: HidDescription = {
  productName: 'If_Hid',
  collections: [
    {
      usagePage: 1,
      usage: 5,
      inputReports: [
        [5, 63],
        [10, 63]
      ],
      items: [
        item(5, 8, 63, { usages: [0xff_0001], logicalMaximum: 255 }),
        item(10, 8, 2, { usages: [0xff_0001], logicalMaximum: 255 }),
        item(10, 1, 21, { usageMinimum: 0x9_0001, usageMaximum: 0x9_0015 }),
        item(10, 3, 1, { isConstant: true, isArray: true, logicalMaximum: 0 }),
        ...[0x1_0030, 0x1_0031, 0x1_0033, 0x1_0035].map((usage) =>
          item(10, 12, 1, { usages: [usage], logicalMaximum: 4095 })
        ),
        item(10, 8, 52, { usages: [0xff_0002], logicalMaximum: 255 })
      ]
    }
  ]
};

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

  it('add the named buttons a generic pad has, but none it only numbers', () => {
    const buttons = [{ id: 'button13' as const }, { id: 'misc1' as const }];
    const steps = captureSteps({ vendor: 0x10c4, product: 0x82c0, buttons, hid: BOARD });
    expect(steps.map((step) => step.key).slice(-2)).toEqual(['guide', 'misc1']);
  });

  it('add the buttons its record lists, which a generic pad may only number', () => {
    const steps = captureSteps({ vendor: 0x10c4, product: 0x82c0, hid: BOARD }, [
      'touchpad',
      'misc1'
    ]);
    expect(steps.map((step) => step.key).slice(-3)).toEqual(['guide', 'touchpad', 'misc1']);
    // A button the pad names already is asked for once.
    const named = [{ id: 'misc1' as const }];
    const once = captureSteps({ vendor: 0x10c4, product: 0x82c0, buttons: named, hid: BOARD }, [
      'misc1'
    ]);
    expect(once.filter((step) => step.key === 'misc1')).toHaveLength(1);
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
    expect(axes.map(({ bit, size, travel }) => [bit / 8, size, travel])).toEqual(
      [0, 1, 2, 3, 4, 5].map((byte) => [byte, 8, 64])
    );
    expect([...bits.slice(0, 10)]).toEqual([0, 0, 0, 0, 0, 0, 0, 0xff, 0xf3, 0x07]);
    // Motion, touch and battery, from byte 15, are left alone.
    expect(bits.slice(10).every((byte) => byte === 0)).toBe(true);
  });

  it('watches both Bluetooth reports over Bluetooth, the full one a byte later', () => {
    const bluetooth = controlBits({ vendor: 0x054c, product: 0x0ce6, bus: 'bluetooth' })!;
    expect([...bluetooth.keys()].sort()).toEqual([0x01, 0x31]);
    expect(bluetooth.get(0x31)!.bits[8]).toBe(0xff);
    expect(bluetooth.get(0x01)!.bits[6]).toBe(0x03);
    expect(bluetooth.get(0x01)!.axes.map(({ bit }) => bit / 8)).toEqual([0, 1, 2, 3, 7, 8]);
  });

  it("watches a generic pad's controls, from its descriptor", () => {
    const watched = controlBits({ vendor: 0x10c4, product: 0x82c0, bus: 'unknown', hid: BOARD })!;
    expect([...watched.keys()]).toEqual([0]);
    const { bits, axes } = watched.get(0)!;
    // 32 buttons, the hat, and not the padding beside it; X, Y, Z and Rz.
    expect([...bits]).toEqual([0xff, 0xff, 0xff, 0xff, 0x0f, 0, 0, 0, 0]);
    expect(axes.map(({ bit, travel }) => [bit / 8, travel])).toEqual([
      [5, 64],
      [6, 64],
      [7, 64],
      [8, 64]
    ]);
  });

  it('watches where the descriptor of a pad padbench decodes nothing of puts controls', () => {
    const watched = controlBits({
      vendor: 0x057e,
      product: 0x2073,
      bus: 'usb',
      hid: GAMECUBE_2
    })!;
    expect([...watched.keys()].sort((a, b) => a - b)).toEqual([5, 10]);
    // Report 0x0A's 21 buttons, and its sticks as axes, not the bytes around them.
    const ten = watched.get(10)!;
    expect([...ten.bits]).toEqual([0, 0, 0xff, 0xff, 0x1f, 0, 0, 0, 0, 0, 0]);
    expect(ten.axes.map(({ bit, size, travel }) => [bit, size, travel])).toEqual(
      [40, 52, 64, 76].map((bit) => [bit, 12, 1024])
    );
    // Report 0x05 declares no control, so every bit of it.
    const five = watched.get(5)!;
    expect([five.bits.length, five.bits.every((byte) => byte === 0xff), five.axes]).toEqual([
      63,
      true,
      []
    ]);
  });

  it('watches everything for a pad with no decoder and no control its descriptor declares', () => {
    expect(controlBits({ vendor: 0x10c4, product: 0x82c0, bus: 'usb' })).toBeUndefined();
    expect(controlBits({ bus: 'usb' })).toBeUndefined();
    const vendorOnly: HidDescription = {
      productName: 'If_Hid',
      collections: [
        {
          usagePage: 1,
          usage: 5,
          inputReports: [[5, 63]],
          items: [item(5, 8, 63, { usages: [0xff_0001], logicalMaximum: 255 })]
        }
      ]
    };
    expect(
      controlBits({ vendor: 0x057e, product: 0x2073, bus: 'usb', hid: vendorOnly })
    ).toBeUndefined();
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

/** A capture in shared/fixtures/hid/, by its path there. */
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

describe('noticing a hold on a real DualSense', () => {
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

describe('noticing a hold on a real Switch 2 Pro Controller', () => {
  it('notices every step, and not the pad at rest', () => {
    const steps = noticed(capture('057e-2069-usb/057e-2069-usb-2026-10-09.json'));
    expect(steps.rest).toBe(false);
    expect(Object.entries(steps).filter(([key, held]) => key !== 'rest' && !held)).toEqual([]);
  });

  /** A report 0x09 of the pad's, from an earlier capture of it, whose left stick came to rest a
   * little off where it rested at first, by its first 12 bytes, the rest all zeros: a counter, its
   * power, three bytes of buttons, then the left stick's X and Y, 12 bits each, packed in three
   * bytes, and the right's. */
  const nine = (head: string): RawReport => ({
    t: 0,
    id: 9,
    data: fromHex(head.padEnd(126, '0'))
  });
  const rest = [
    'e620000000c0278ac9e88130',
    '3920000000bf178acae88130',
    '8b20000000bf178ac9e88130',
    'de20000000c0178acae88130'
  ].map(nine);
  // The left stick resting at Y 0x89a to 0x89e, a few counts from the 0x8a1 and 0x8a2 it rested
  // at first, which flips bits that stayed still then, across a byte's boundary.
  const off = [
    '8120000000cbe789cae88130',
    'f820000000c2a789c9e88130',
    '2220000000c3b789c9e88130'
  ].map(nine);
  const held = [
    '5320010000c0178acae88130', // B
    'd420000800cbf789cae88130', // up
    'e020002000cbf789c9e88130', // ZL
    '28200000009d97ebc9d88130', // the left stick up
    'cf20000000814e87c9e88130', // the left stick right
    'be20000000290722cae88130', // the left stick down
    '0020000000c0178ac998eb30' // the right stick up, made as the left stick's went up
  ].map(nine);

  it('notices every control held, and not a stick resting a little off', () => {
    const isHeld = restTest(rest, controlBits({ vendor: 0x057e, product: 0x2069, bus: 'usb' }));
    expect(off.map(isHeld)).toEqual(off.map(() => false));
    expect(held.map(isHeld)).toEqual(held.map(() => true));
  });

  it('takes the stick resting a little off for a held control, watching every bit', () => {
    const isHeld = restTest(rest);
    expect(off.map(isHeld)).toEqual(off.map(() => true));
  });
});

describe('controlsFrom', () => {
  const steps = captureSteps({});
  const at = (key: string) => steps.find((step) => step.key === key)!;
  /** A GP2040-CE report: the Buttons held, by their bit, the hat, and X, Y, Z and Rz. */
  const board = (held: number[] = [], hat = 8, axes = [128, 128, 128, 128]) => {
    const bytes = [0, 0, 0, 0, hat, ...axes];
    for (const bit of held) bytes[bit >> 3] |= 1 << (bit & 7);
    return [report(0, bytes)];
  };
  const pad = { vendor: 0x10c4, product: 0x82c0, hid: BOARD };

  it("names a generic pad's numbered controls from what each step held", () => {
    const map = controlsFrom(pad, [
      { step: at('rest'), reports: board([], 8, [130, 126, 128, 128]) },
      { step: at('south'), reports: board([1]) },
      // Up on the hat, which names the d-pad, and Button 17, which repeats it.
      { step: at('dpad_up'), reports: board([16], 0) },
      // L2, a trigger that only clicks.
      { step: at('left_trigger_max'), reports: board([6]) },
      { step: at('lefty_min'), reports: board([], 8, [128, 0, 128, 128]) },
      { step: at('lefty_max'), reports: board([], 8, [128, 255, 128, 128]) },
      { step: at('righty_min'), reports: board([], 8, [128, 128, 128, 2]) },
      { step: at('guide'), reports: board([12]) }
    ]);
    expect(map).toEqual({
      map: {
        south: 'button1',
        left_trigger: 'button6',
        lefty: 'axis1',
        righty: 'axis5',
        guide: 'button12'
      },
      repeats: ['button16']
    });
  });

  it('turns an axis that moved the other way, and leaves a control two steps disagree on', () => {
    const map = controlsFrom(pad, [
      { step: at('rest'), reports: board() },
      // Up reads high, as on a pad whose y grows upward.
      { step: at('lefty_min'), reports: board([], 8, [128, 255, 128, 128]) },
      { step: at('leftx_min'), reports: board([], 8, [0, 128, 128, 128]) },
      { step: at('leftx_max'), reports: board([], 8, [128, 128, 255, 128]) }
    ]);
    expect(map).toEqual({ map: { lefty: 'axis1~' } });
  });

  it("names a button its record lists by the numbered one its step held, as a stick's touchpad's", () => {
    const listed = captureSteps(pad, ['touchpad']);
    const step = (key: string) => listed.find((each) => each.key === key)!;
    const map = controlsFrom(pad, [
      { step: step('rest'), reports: board() },
      { step: step('touchpad'), reports: board([13]) }
    ]);
    expect(map).toEqual({ map: { touchpad: 'button13' } });
  });

  it('names a trigger by its axis where a button beside it repeats it', () => {
    // A DualShock 4's report 1 over USB, in short, as GP2040-CE's PS4 mode sends it at the Razer
    // Panthera's ids: Rx is L2's axis, and Button 7 its click.
    const ds4: HidDescription = {
      productName: 'GP2040-CE (PS4)',
      collections: [
        {
          usagePage: 1,
          usage: 5,
          inputReports: [[1, 2]],
          items: [
            { size: 1, count: 8, rest: { usageMinimum: 0x9_0001, usageMaximum: 0x9_0008 } },
            { size: 8, count: 1, rest: { usages: [0x1_0033], logicalMaximum: 255 } }
          ].map(({ size, count, rest }) => ({
            reportId: 1,
            reportSize: size,
            reportCount: count,
            logicalMinimum: 0,
            logicalMaximum: 1,
            isConstant: false,
            isArray: false,
            isAbsolute: true,
            hasNull: false,
            ...rest
          }))
        }
      ]
    };
    const map = controlsFrom({ vendor: 0x1532, product: 0x0401, hid: ds4 }, [
      { step: at('rest'), reports: [report(1, [0, 0])] },
      { step: at('left_trigger_max'), reports: [report(1, [0x40, 255])] }
    ]);
    expect(map).toEqual({ map: { left_trigger: 'axis3' }, repeats: ['button6'] });
  });

  it('names nothing for a pad with a model decoder, or a capture that holds nothing', () => {
    const dualsense = { vendor: 0x054c, product: 0x0ce6, hid: BOARD };
    expect(controlsFrom(dualsense, [{ step: at('rest'), reports: board() }])).toBeUndefined();
    expect(controlsFrom(pad, [{ step: at('rest'), reports: board() }])).toBeUndefined();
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
      padbench_capture: 2,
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

  it('keeps the descriptor’s items, and the connection the pad’s record gives where its own says none', () => {
    const board: DeviceInfo = {
      ...info,
      key: '10c4:82c0',
      name: 'GP2040-CE (Generic)',
      vendor: 0x10c4,
      product: 0x82c0,
      bus: 'unknown',
      hid: BOARD
    };
    const file = captureFile(board, [], date, 'usb');
    expect(file.device.bus).toBe('usb');
    expect(file.device.collections[0].items).toEqual(BOARD.collections[0].items);
    expect(captureFileName(board, date, 'usb')).toBe('10c4-82c0-usb-2026-09-07.json');
    expect(captureFile(board, [], date).device.bus).toBe('unknown');
  });

  it('is named for the folder it goes into, and its day', () => {
    expect(captureFileName(info, date)).toBe('054c-0ce6-usb-2026-09-07.json');
  });
});
