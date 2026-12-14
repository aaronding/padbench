import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeviceInfo, DeviceState, InputBatch, InputSink } from '../contract';
import { FEATURE_SEED, INPUT_SEED, OUTPUT_SEED, sonyCrc } from './crc32';
import type { OutputFixture } from './fixtures';
import { toHex } from '../hex';
import { HidReader, declaredReports } from './reader';
import type { SetupState } from './switch2-setup';
// Loaded here, so the reader's own load of it, as a Switch 2 Pro Controller opens, settles with
// its other promises.
import './switch2-usb';
import type {
  HID,
  HIDCollectionInfo,
  HIDDevice,
  HIDDeviceFilter,
  HIDReportItem
} from './webhid-types';
import type { USB } from './webusb-types';

// WebHID faked in Node: devices that open, close and send input reports at page times the test
// chooses, and a clock and timers the test moves.

class FakeDevice extends EventTarget {
  opened = false;
  forgotten = false;
  featureReads: number[] = [];
  /** The output reports written, by id, and whether to refuse them; and the firmware's update
   * version its feature report 0x20 gives, none to refuse the read, or 'empty' to give no bytes. */
  sent: [number, Uint8Array][] = [];
  /** The feature reports written, by id. */
  featuresSent: [number, Uint8Array][] = [];
  refuseWrites = false;
  updateVersion: number | 'empty' | undefined = 0x0224;
  /** What other feature reports give, by id: their bytes, or 'never' for a read that never ends;
   * an id not here gives 41 zeros. And what reading one does to the pad, as switching it. */
  features = new Map<number, DataView | 'never'>();
  onFeatureRead: ((id: number) => void) | undefined;
  onSend: ((id: number) => void) | undefined;
  constructor(
    readonly vendorId: number,
    readonly productId: number,
    readonly productName: string,
    readonly collections: HIDCollectionInfo[]
  ) {
    super();
  }
  async open() {
    this.opened = true;
  }
  async close() {
    this.opened = false;
  }
  async forget() {
    this.forgotten = true;
    this.opened = false;
  }
  async receiveFeatureReport(id: number) {
    this.featureReads.push(id);
    this.onFeatureRead?.(id);
    const given = this.features.get(id);
    if (given === 'never') return new Promise<DataView>(() => {});
    if (given) return given;
    if (id !== 0x20) return new DataView(new ArrayBuffer(41));
    if (this.updateVersion === undefined) throw new DOMException('Failed', 'NotAllowedError');
    if (this.updateVersion === 'empty') return new DataView(new ArrayBuffer(0));
    // As Chrome gives it, the report id first.
    const view = new DataView(new ArrayBuffer(64));
    view.setUint8(0, 0x20);
    view.setUint16(44, this.updateVersion, true);
    return view;
  }
  async sendReport(id: number, data: BufferSource) {
    // As WebHID does, once the device is closed or forgotten.
    if (!this.opened)
      throw new DOMException('The device must be opened first.', 'InvalidStateError');
    if (this.refuseWrites) throw new DOMException('Failed to write the report.', 'NotAllowedError');
    this.sent.push([id, new Uint8Array(data as ArrayBuffer)]);
    this.onSend?.(id);
  }
  async sendFeatureReport(id: number, data: BufferSource) {
    if (!this.opened)
      throw new DOMException('The device must be opened first.', 'InvalidStateError');
    this.featuresSent.push([id, new Uint8Array(data as ArrayBuffer)]);
  }
  /** Sends an input report, which the page's WebHID handled at `timeMs`. */
  report(id: number, bytes: Uint8Array, timeMs: number) {
    const event = new Event('inputreport');
    Object.defineProperties(event, {
      device: { value: this },
      reportId: { value: id },
      data: { value: new DataView(bytes.slice().buffer) },
      timeStamp: { value: timeMs }
    });
    this.dispatchEvent(event);
  }
}

class FakeHid extends EventTarget {
  devices: FakeDevice[] = [];
  refuse = false;
  async getDevices() {
    if (this.refuse) throw new DOMException('Blocked', 'SecurityError');
    return this.devices as unknown as HIDDevice[];
  }
  async requestDevice(options: { filters: HIDDeviceFilter[] }) {
    void options;
    return [] as HIDDevice[];
  }
  plug(device: FakeDevice) {
    this.devices.push(device);
    const event = new Event('connect');
    Object.defineProperty(event, 'device', { value: device });
    this.dispatchEvent(event);
  }
  unplug(device: FakeDevice) {
    this.devices = this.devices.filter((d) => d !== device);
    const event = new Event('disconnect');
    Object.defineProperty(event, 'device', { value: device });
    this.dispatchEvent(event);
  }
}

type Declared = [id: number, bytes: number][];
const items = (declared: Declared) =>
  declared.map(([reportId, bytes]) => ({
    reportId,
    items: [{ reportSize: 8, reportCount: bytes }]
  }));
const reports = (...declared: Declared): HIDCollectionInfo[] => [
  { usagePage: 0x01, usage: 0x05, inputReports: items(declared) }
];
/** A gamepad collection with output reports too, as a DualSense's descriptor declares. */
const withOutputs = (inputs: Declared, outputs: Declared): HIDCollectionInfo[] => [
  { usagePage: 0x01, usage: 0x05, inputReports: items(inputs), outputReports: items(outputs) }
];

/** The Steam Controller through its Puck: the vendor-defined collection a player's Puck declared,
 * whose input reports, its state and battery among them, are each 53 bytes, with its rumble and
 * the feature report that sets its settings. */
const steamPuck = () =>
  new FakeDevice(0x28de, 0x1304, 'Steam Controller Puck', [
    {
      usagePage: 0xff00,
      usage: 0x01,
      inputReports: items([
        [0x42, 53],
        [0x43, 53],
        [0x44, 53],
        [0x45, 53],
        [0x79, 53],
        [0x7b, 53]
      ]),
      outputReports: items([[0x80, 9]]),
      featureReports: items([[0x01, 63]])
    }
  ]);

const dualSenseUsb = () =>
  new FakeDevice(
    0x054c,
    0x0ce6,
    'DualSense Wireless Controller',
    withOutputs([[0x01, 63]], [[0x02, 47]])
  );
const dualSenseBluetooth = () =>
  new FakeDevice(
    0x054c,
    0x0ce6,
    'DualSense Wireless Controller',
    withOutputs(
      [
        [0x01, 9],
        [0x31, 77]
      ],
      [[0x31, 77]]
    )
  );

/** A report's item as Chromium gives it, a button by default. */
const item = (size: number, count: number, rest: Partial<HIDReportItem> = {}): HIDReportItem => ({
  reportSize: size,
  reportCount: count,
  logicalMinimum: 0,
  logicalMaximum: 1,
  isConstant: false,
  isArray: false,
  isAbsolute: true,
  hasNull: false,
  ...rest
});

/** GP2040-CE's Generic HID descriptor at v0.7.12: 32 buttons, a hat and its padding, then X, Y, Z
 * and Rz, with no report id. */
const gp2040 = () =>
  new FakeDevice(0x10c4, 0x82c0, 'GP2040-CE (Generic)', [
    {
      usagePage: 0x01,
      usage: 0x05,
      inputReports: [
        {
          reportId: 0,
          items: [
            item(1, 32, { usageMinimum: 0x9_0001, usageMaximum: 0x9_0020 }),
            item(4, 1, { usages: [0x1_0039], logicalMaximum: 7, hasNull: true }),
            item(4, 1, { isConstant: true, isArray: true }),
            item(8, 4, { usages: [0x1_0030, 0x1_0031, 0x1_0032, 0x1_0035], logicalMaximum: 255 })
          ]
        }
      ]
    }
  ]);

/** A DualSense's full body at rest: sticks and hat centred, no finger on the touchpad, still
 * sensors, and the battery at 0 and discharging; then `change`. */
function body(change: (bytes: Uint8Array) => void = () => {}): Uint8Array {
  const bytes = new Uint8Array(63);
  bytes.set([128, 128, 128, 128, 0, 0]);
  bytes[7] = 0x08;
  bytes[32] = 0x80;
  bytes[36] = 0x80;
  change(bytes);
  return bytes;
}

function fullBluetooth(inner: Uint8Array, crc = true): Uint8Array {
  const bytes = new Uint8Array(77);
  bytes.set(inner, 1);
  const view = new DataView(bytes.buffer);
  view.setUint32(73, crc ? sonyCrc(INPUT_SEED, 0x31, view, 73) : 0, true);
  return bytes;
}

let hid: FakeHid;
let clock: number;
let calls: [string, ...unknown[]][];

const sink: InputSink = {
  connected: (device, state) => calls.push(['connected', device, state]),
  changed: (device, state) => calls.push(['changed', device, state]),
  input: (batch) => calls.push(['input', batch]),
  rate: (measurement) => calls.push(['rate', measurement]),
  gap: (gap) => calls.push(['gap', gap]),
  disconnected: (device, t, next) =>
    calls.push(['disconnected', device, t, ...(next === undefined ? [] : [next])]),
  status: (kind, status) => calls.push(['status', kind, status])
};

function of(kind: string) {
  return calls.filter((call) => call[0] === kind);
}
const batches = () => of('input').map((call) => call[1] as InputBatch);

/** Lets the reader's promises settle: getDevices, then each open. */
const settle = () => vi.advanceTimersByTimeAsync(0);

/** Moves the clock and the timers on by `ms`, in steps of `step`, so a timer that fires within it
 * reads a clock no more than a step past its time. */
async function waitInSteps(ms: number, step = 5) {
  for (let waited = 0; waited < ms; waited += step) await wait(Math.min(step, ms - waited));
}

/** Moves the clock and the timers on by `ms`. */
async function wait(ms: number) {
  clock += ms;
  await vi.advanceTimersByTimeAsync(ms);
}

beforeEach(() => {
  hid = new FakeHid();
  clock = 1000;
  calls = [];
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function started(...devices: FakeDevice[]): Promise<HidReader> {
  hid.devices.push(...devices);
  const reader = new HidReader(hid as unknown as HID, sink);
  reader.start();
  await settle();
  return reader;
}

describe('HidReader', () => {
  it('opens the approved devices, and declares a DualSense on its first report', async () => {
    const pad = dualSenseUsb();
    await started(pad);
    expect(of('status')).toEqual([
      ['status', 'webhid', 'starting'],
      ['status', 'webhid', 'live']
    ]);
    expect(pad.opened).toBe(true);
    expect(of('connected')).toEqual([]);

    pad.report(
      0x01,
      body((b) => (b[7] = 0x20 | 0x08)),
      1000.25
    );
    const [[, info, state]] = of('connected') as [string, Record<string, unknown>, unknown][];
    expect(info).toMatchObject({
      id: 'webhid:0',
      source: 'webhid',
      key: '054c:0ce6',
      name: 'DualSense Wireless Controller',
      vendor: 0x054c,
      product: 0x0ce6,
      bus: 'usb',
      capabilities: {
        buttonChanges: { kind: 'complete' },
        reportRate: 'reports',
        touch: 'read',
        motion: 'read',
        battery: 'read'
      },
      touch: { raw: '[32]-[39]', contacts: 2, width: 1920, height: 1080 },
      motion: { raw: '[15]-[30]', gyroRange: 2000, accelRange: 4 },
      battery: { raw: '[52]', max: 10 },
      hid: {
        productName: 'DualSense Wireless Controller',
        collections: [{ usagePage: 1, usage: 5, inputReports: [[1, 63]] }]
      }
    });
    const south = (info.buttons as { id: string }[]).findIndex((b) => b.id === 'south');
    expect(state).toEqual({
      t: 1_000_250,
      held: [south],
      axes: [128, 128, 128, 128, 0, 0],
      changeCount: 0,
      touch: [-1, 0, 0, -1, 0, 0],
      motion: [0, 0, 0, 0, 0, 0, 0],
      battery: { level: 0, status: 'discharging' }
    });
  });

  it('declares a pad from a report that carries no touch with no finger down', async () => {
    // A Steam Controller's battery report, which comes before its state: nothing yet says a finger
    // is on either trackpad.
    const pad = steamPuck();
    await started(pad);
    expect(pad.featuresSent.map(([id, data]) => [id, data[0]])).toEqual([[0x01, 0x87]]);
    pad.report(0x43, Uint8Array.of(1, 64, ...new Array(51).fill(0)), 1000);
    const [[, info, state]] = of('connected') as [string, DeviceInfo, DeviceState][];
    expect(info.touch).toMatchObject({ contacts: 2, surfaces: 2 });
    expect(state.touch).toEqual([-1, 0, 0, -1, 0, 0]);
    expect(state.battery).toEqual({ level: 64, status: 'discharging' });

    // Its state, with a finger on the left trackpad, then reads as it comes.
    const touched = new Uint8Array(53);
    const view = new DataView(touched.buffer);
    view.setUint32(1, 2 ** 25, true);
    view.setInt16(17, -32768, true);
    view.setInt16(19, 32767, true);
    pad.report(0x42, touched, 1004);
    await wait(16);
    expect(batches()[0].touch).toEqual([[1_004_000, 0, 0, 0, -1, 32768, 32767]]);
  });

  it('declares a pad from a report that carries no battery with its battery unknown', async () => {
    // A Steam Controller's state first: its battery, which report 0x43 carries, is not known, rather
    // than empty and discharging, until that comes.
    const pad = steamPuck();
    await started(pad);
    pad.report(0x42, new Uint8Array(53), 1000);
    const [[, , state]] = of('connected') as [string, DeviceInfo, DeviceState][];
    expect(state.battery).toEqual({ level: 0, status: 'unknown' });
    pad.report(0x43, Uint8Array.of(2, 30, ...new Array(51).fill(0)), 1004);
    await wait(16);
    expect(batches()[0].battery).toEqual({ t: 1_004_000, level: 30, status: 'charging' });
  });

  it('declares a Steam Controller’s touch sensors, and sends a row each time those touched change', async () => {
    const pad = steamPuck();
    await started(pad);
    // Its left grip held as its first state comes.
    const report = (buttons: number) => {
      const data = new Uint8Array(53);
      new DataView(data.buffer).setUint32(1, buttons, true);
      return data;
    };
    pad.report(0x42, report(2 ** 29), 1000);
    const [[, info, state]] = of('connected') as [string, DeviceInfo, DeviceState][];
    expect(info.capabilities.capsense).toBe('read');
    expect(info.capsense?.sensors).toEqual([
      'left_stick',
      'right_stick',
      'left_grip',
      'right_grip'
    ]);
    expect(state.capsense).toBe(0b0100);
    // The same again: no row. The right stick's top touched, then the battery, which leaves them
    // as they were, then the grip let go.
    pad.report(0x42, report(2 ** 29), 1004);
    pad.report(0x42, report(2 ** 29 + 2 ** 20), 1008);
    pad.report(0x43, Uint8Array.of(1, 64, ...new Array(51).fill(0)), 1010);
    pad.report(0x42, report(2 ** 20), 1012);
    await wait(16);
    expect(batches().flatMap((batch) => batch.capsense ?? [])).toEqual([
      [1_008_000, 0b0110],
      [1_012_000, 0b0010]
    ]);
  });

  it('sends touch and motion rows as they change, and the battery when it does', async () => {
    const pad = dualSenseUsb();
    await started(pad);
    pad.report(0x01, body(), 1000);
    // The same report again: no rows.
    pad.report(0x01, body(), 1004);
    // A finger lands as number 5 at 960, 540, the pad tilts, and it starts charging at 7.
    const touched = body((b) => {
      b.set([0x05, 0xc0, 0xc3, 0x21], 32);
      new DataView(b.buffer).setInt16(21, -8192, true);
      new DataView(b.buffer).setUint32(27, 0xfffffff0, true);
      b[52] = 0x17;
    });
    pad.report(0x01, touched, 1008);
    await wait(16);
    const [batch] = batches();
    expect(batch.touch).toEqual([[1_008_000, 5, 960, 540, -1, 0, 0]]);
    expect(batch.motion).toEqual([[1_008_000, 0, 0, 0, -8192, 0, 0, 0xfffffff0]]);
    expect(batch.battery).toEqual({ t: 1_008_000, level: 7, status: 'charging' });
    expect(batch.axes).toEqual([]);

    // Nothing changed since: the next batch carries none of them.
    pad.report(0x01, touched, 1012);
    await wait(16);
    const next = batches()[1];
    expect(next).not.toHaveProperty('touch');
    expect(next).not.toHaveProperty('motion');
    expect(next).not.toHaveProperty('battery');
  });

  it('sends a press at once, at its report’s time, with every raw report', async () => {
    const pad = dualSenseUsb();
    await started(pad);
    pad.report(0x01, body(), 1000);
    pad.report(
      0x01,
      body((b) => (b[0] = 200)),
      1001
    );
    expect(batches()).toEqual([]);

    pad.report(
      0x01,
      body((b) => ((b[0] = 200), (b[7] = 0x40 | 0x08))),
      1002
    );
    const [batch] = batches();
    const east = (of('connected')[0][1] as { buttons: { id: string }[] }).buttons.findIndex(
      (b) => b.id === 'east'
    );
    expect(batch.device).toBe('webhid:0');
    expect(batch.firstChange).toBe(0);
    expect(batch.buttons).toEqual([[1_002_000, east, 1]]);
    expect(batch.axes).toEqual([[1_001_000, 200, 128, 128, 128, 0, 0]]);
    // Every report, the one that declared the pad included, at the declared state's time.
    expect(batch.reports?.map((r) => [r.t, r.id, r.data.byteLength])).toEqual([
      [1_000_000, 1, 63],
      [1_001_000, 1, 63],
      [1_002_000, 1, 63]
    ]);
  });

  it('times input after a declared state later than it, whatever Chrome rounded', async () => {
    const pad = dualSenseUsb();
    await started(pad);
    // Two reports handled within one of Chrome's 100 µs steps carry the same time.
    pad.report(0x01, body(), 1000.1);
    pad.report(
      0x01,
      body((b) => (b[7] = 0x28)),
      1000.1
    );
    const state = of('connected')[0][2] as { t: number };
    expect(state.t).toBe(1_000_100);
    expect(batches()[0].buttons[0][0]).toBe(1_000_101);
  });

  it('sends axis rows once a batch spans 16 ms, or when no report comes for 16 ms', async () => {
    const pad = dualSenseUsb();
    await started(pad);
    // The declaring report at 1000 ms starts the first batch, and those at 1004 to 1012 ms join
    // it; the one at 1016 ms is 16 ms after it, and sends it.
    pad.report(0x01, body(), 1000);
    for (let i = 1; i <= 3; i++)
      pad.report(
        0x01,
        body((b) => (b[4] = i)),
        1000 + i * 4
      );
    expect(batches()).toEqual([]);
    pad.report(
      0x01,
      body((b) => (b[4] = 4)),
      1016
    );
    expect(batches().map((b) => [b.axes.length, b.reports?.length])).toEqual([[4, 5]]);

    pad.report(
      0x01,
      body((b) => (b[4] = 6)),
      1020
    );
    await wait(15);
    expect(batches()).toHaveLength(1);
    await wait(1);
    expect(batches().map((b) => b.axes)).toEqual([
      expect.any(Array),
      [[1_020_000, 128, 128, 128, 128, 6, 0]]
    ]);
  });

  it('counts every report for the rate, sent once a second', async () => {
    const pad = dualSenseUsb();
    await started(pad);
    // 250 reports in the second from 1000 ms, the first of them the one that declared the pad.
    for (let i = 0; i < 250; i++) pad.report(0x01, body(), 1000 + i * 4);
    await wait(1000);
    expect(of('rate')).toEqual([
      ['rate', { device: 'webhid:0', t: 2_000_000, hz: 250, kind: 'reports', windowUs: 1_000_000 }]
    ]);
  });

  it('sends no rate for a window shorter than half a second, and counts it into the next', async () => {
    const pad = dualSenseUsb();
    await started(pad);
    // Declared 100 ms before the rate's timer fires, at 2000 ms.
    for (let i = 0; i < 25; i++) pad.report(0x01, body(), 1900 + i * 4);
    await wait(1000);
    expect(of('rate')).toEqual([]);
    for (let i = 0; i < 250; i++) pad.report(0x01, body(), 2000 + i * 4);
    await wait(1000);
    expect(of('rate')).toEqual([
      ['rate', { device: 'webhid:0', t: 3_000_000, hz: 250, kind: 'reports', windowUs: 1_100_000 }]
    ]);
  });

  it('takes a DualSense that stops reporting as gone, and one reporting again as new', async () => {
    const pad = dualSenseBluetooth();
    await started(pad);
    // Turned off by holding PS: its last report holds it, and then nothing comes, with no
    // disconnect, as Windows keeps a paired Bluetooth pad's device. The disconnect names the id
    // the pad comes back under.
    const reduced = new Uint8Array(77);
    reduced.set([128, 128, 128, 128, 0x08, 0, 0x01, 0, 0]);
    pad.report(0x01, reduced, 1000);
    await wait(1000);
    expect(of('disconnected')).toEqual([['disconnected', 'webhid:0', 2_000_000, 'webhid:1']]);
    expect(of('rate')).toEqual([]);

    // Turned on again: the same device reports, and is a new pad, holding nothing.
    reduced[6] = 0;
    pad.report(0x01, reduced, 2500);
    const connected = of('connected') as [string, DeviceInfo, DeviceState][];
    expect(connected.map(([, info, state]) => [info.id, state.held, state.changeCount])).toEqual([
      ['webhid:0', [connected[0][1].buttons.findIndex((b) => b.id === 'guide')], 0],
      ['webhid:1', [], 0]
    ]);
  });

  it('keeps a DualSense that reports, however still it is', async () => {
    const pad = dualSenseUsb();
    await started(pad);
    for (let i = 0; i < 750; i++) pad.report(0x01, body(), 1000 + i * 4);
    await wait(2000);
    expect(of('disconnected')).toEqual([]);
  });

  it('reads a Bluetooth DualSense reduced, even padded, then full once it switches', async () => {
    const pad = dualSenseBluetooth();
    const reader = await started(pad);
    // Windows pads the reduced report to the longest report's length.
    const reduced = new Uint8Array(77);
    reduced.set([128, 128, 128, 128, 0x08, 0, 0, 0, 0]);
    pad.report(0x01, reduced, 1000);
    const [[, first]] = of('connected') as [string, DeviceInfo][];
    expect(first.bus).toBe('bluetooth');
    expect(first.buttons.some((b) => b.id === 'misc1')).toBe(false);
    // The reduced report carries no touch, motion or battery, which the full one would.
    expect(first.capabilities).toMatchObject({
      touch: 'after_switch',
      motion: 'after_switch',
      battery: 'after_switch'
    });
    expect(first).not.toHaveProperty('touch');

    // The calibration's read switches it.
    pad.onFeatureRead = (id) => {
      if (id === 0x05) pad.report(0x31, fullBluetooth(body((b) => (b[9] = 0x04))), 1010);
    };
    expect(await reader.enhance('webhid:0')).toEqual({
      full: true,
      after: { kind: 'feature', id: 0x05 }
    });
    expect(pad.featureReads).toEqual([0x05]);
    const [[, full, state]] = of('changed') as [string, DeviceInfo, DeviceState][];
    expect(full.id).toBe('webhid:0');
    expect(full.capabilities).toMatchObject({ touch: 'read', motion: 'read', battery: 'read' });
    expect(full.touch?.raw).toBe('[33]-[40]');
    expect(state.touch).toEqual([-1, 0, 0, -1, 0, 0]);
    const mute = full.buttons.findIndex((b) => b.id === 'misc1');
    expect(mute).toBeGreaterThanOrEqual(0);
    expect(state.held).toEqual([mute]);

    // A full pad is never asked to switch again.
    expect(await reader.enhance('webhid:0')).toEqual({ full: true });
    expect(pad.featureReads).toEqual([0x05]);
  });

  it('passes a report whose checksum fails on raw, and reads nothing from it', async () => {
    const pad = dualSenseBluetooth();
    await started(pad);
    pad.report(0x31, fullBluetooth(body()), 1000);
    pad.report(
      0x31,
      fullBluetooth(
        body((b) => (b[7] = 0x28)),
        false
      ),
      1004
    );
    await wait(16);
    const [batch] = batches();
    expect(batch.buttons).toEqual([]);
    // The report that declared the pad, and the damaged one.
    expect(batch.reports).toHaveLength(2);
  });

  it('passes a damaged full report on raw while the pad is still reduced', async () => {
    const pad = dualSenseBluetooth();
    await started(pad);
    pad.report(0x01, new Uint8Array([128, 128, 128, 128, 0x08, 0, 0, 0, 0]), 1000);
    pad.report(0x31, fullBluetooth(body(), false), 1004);
    await wait(16);
    expect(of('changed')).toEqual([]);
    expect(batches()[0].reports?.map((r) => r.id)).toEqual([0x01, 0x31]);
  });

  it('declares a device whose descriptor gives it nothing to read when it opens, and passes its reports on raw', async () => {
    // Items with no usages: the descriptor numbers no button and no axis.
    const stick = new FakeDevice(0x1234, 0x0001, 'Pad', reports([0x00, 8]));
    await started(stick);
    expect(of('connected')).toEqual([
      [
        'connected',
        expect.objectContaining({
          id: 'webhid:0',
          name: 'Pad',
          bus: 'unknown',
          buttons: [],
          axes: []
        }),
        { t: 1_000_000, held: [], axes: [], changeCount: 0 }
      ]
    ]);
    stick.report(0x00, new Uint8Array(8), 1001);
    await wait(16);
    expect(batches().map((b) => [b.buttons, b.axes, b.reports?.length])).toEqual([[[], [], 1]]);
  });

  it('puts back the byte an Xbox 360 report comes without on a Mac, for the decoder and raw', async () => {
    const wide = { logicalMinimum: -32768, logicalMaximum: 32767 };
    const pad = new FakeDevice(0x045e, 0x028e, 'BEITONG A1N2 XINPUT GAMEPAD ', [
      {
        usagePage: 0x01,
        usage: 0x05,
        inputReports: [
          {
            reportId: 0,
            items: [
              item(8, 2, { usages: [0x1_003f, 0x1_003b], isConstant: true, isArray: true }),
              item(1, 4, { usageMinimum: 0x9_000c, usageMaximum: 0x9_000f }),
              item(1, 4, { usages: [0x9_0009, 0x9_000a, 0x9_0007, 0x9_0008] }),
              item(1, 3, { usages: [0x9_0005, 0x9_0006, 0x9_000b] }),
              item(1, 1, { isConstant: true, isArray: true }),
              item(1, 4, { usageMinimum: 0x9_0001, usageMaximum: 0x9_0004 }),
              item(8, 2, { usages: [0x1_0032, 0x1_0035], logicalMaximum: 255 }),
              item(16, 2, { usages: [0x1_0030, 0x1_0031], ...wide }),
              item(16, 2, { usages: [0x1_0033, 0x1_0034], ...wide }),
              item(8, 6, { ...wide, isConstant: true, isArray: true })
            ]
          }
        ]
      }
    ]);
    await started(pad);
    // At rest, as Chrome on a Mac gave it: 19 bytes, the report's length first.
    const rest = new Uint8Array(19);
    rest[0] = 0x14;
    pad.report(0x00, rest, 1000);
    const [[, info, state]] = of('connected') as [string, DeviceInfo, DeviceState][];
    expect(info.hid?.collections[0].inputReports).toEqual([[0, 20]]);
    expect(info.buttons).toHaveLength(15);
    expect(info.axes.map(({ id }) => id)).toEqual([
      'axis0',
      'axis1',
      'axis2',
      'axis3',
      'axis4',
      'axis5'
    ]);
    expect(state).toMatchObject({ held: [], axes: [0, 0, 0, 0, 0, 0] });
    // The left trigger pulled all the way: its axis alone, and no button.
    const pulled = rest.slice();
    pulled[3] = 0xff;
    pad.report(0x00, pulled, 1001);
    await wait(16);
    const [batch] = batches();
    expect(batch.buttons).toEqual([]);
    expect(batch.axes).toEqual([[1_001_000, 0, 0, 255, 0, 0, 0]]);
    // Raw, each report, the one that declared the pad too, is the 20 bytes its descriptor declares.
    const raw = (batch.reports ?? []).map(({ data }) => [data.byteLength, data.getUint8(1)]);
    expect(raw).toEqual([
      [20, 0x14],
      [20, 0x14]
    ]);
    // One that comes whole, as the descriptor declares it, is read as it came.
    const whole = new Uint8Array(20);
    whole.set(rest, 1);
    whole[5] = 0xff;
    pad.report(0x00, whole, 1040);
    await wait(16);
    expect(batches()[1].axes).toEqual([[1_040_000, 0, 0, 0, 0, 0, 255]]);
  });

  it('reads a pad with no model decoder through its descriptor, its controls numbered', async () => {
    const board = gp2040();
    await started(board);
    expect(of('connected')).toEqual([]);
    // Button 2 held, the hat centred, the sticks at rest.
    board.report(0x00, new Uint8Array([0x02, 0, 0, 0, 0x08, 128, 128, 128, 128]), 1000);
    const [[, info, state]] = of('connected') as [string, DeviceInfo, DeviceState][];
    expect(info).toMatchObject({ bus: 'unknown', name: 'GP2040-CE (Generic)' });
    expect(info.buttons.map(({ id }) => id).slice(0, 3)).toEqual(['button0', 'button1', 'button2']);
    expect(info.buttons.slice(-4).map(({ id }) => id)).toEqual([
      'dpad_up',
      'dpad_right',
      'dpad_down',
      'dpad_left'
    ]);
    expect(info.axes.map(({ id }) => id)).toEqual(['axis0', 'axis1', 'axis2', 'axis5']);
    expect(info.capabilities).toEqual({
      buttonChanges: { kind: 'complete' },
      reportRate: 'reports',
      touch: 'none',
      motion: 'none',
      battery: 'none',
      playerLights: 'none',
      rumble: 'none',
      light: 'none',
      players: 'none',
      triggers: 'none',
      home: 'none',
      tones: 'none'
    });
    // What WebHID gave of the descriptor, its items with it, for the details and the capture.
    expect(info.hid?.collections[0].inputReports).toEqual([[0, 9]]);
    expect(info.hid?.collections[0].items).toHaveLength(4);
    expect(info.hid?.collections[0].items?.[1]).toEqual({
      reportId: 0,
      reportSize: 4,
      reportCount: 1,
      usages: [0x1_0039],
      logicalMinimum: 0,
      logicalMaximum: 7,
      isConstant: false,
      isArray: false,
      isAbsolute: true,
      hasNull: true
    });
    expect(state).toEqual({
      t: 1_000_000,
      held: [1],
      axes: [128, 128, 128, 128],
      changeCount: 0
    });
    // Let go, up on the hat, and the left stick pushed right.
    board.report(0x00, new Uint8Array([0, 0, 0, 0, 0x00, 255, 128, 128, 128]), 1001);
    await wait(16);
    const up = info.buttons.findIndex(({ id }) => id === 'dpad_up');
    expect(batches()[0].buttons).toEqual([
      [1_001_000, 1, 0],
      [1_001_000, up, 1]
    ]);
    expect(batches()[0].axes).toEqual([[1_001_000, 255, 128, 128, 128]]);
  });

  it("reads each of a generic pad's reports into its one declaration", async () => {
    const pad = new FakeDevice(0x1234, 0x0002, 'Two Reports', [
      {
        usagePage: 0x01,
        usage: 0x05,
        inputReports: [
          {
            reportId: 1,
            items: [
              item(1, 8, { usageMinimum: 0x9_0001, usageMaximum: 0x9_0008 }),
              item(8, 1, { usages: [0x1_0030], logicalMaximum: 255 })
            ]
          },
          { reportId: 2, items: [item(8, 1, { usages: [0x1_0035], logicalMaximum: 255 })] }
        ]
      }
    ]);
    await started(pad);
    pad.report(0x01, new Uint8Array([0x01, 200]), 1000);
    // The axis report 2 carries rests at its centre until that report comes.
    expect(of('connected')[0][2]).toEqual({
      t: 1_000_000,
      held: [0],
      axes: [200, 128],
      changeCount: 0
    });
    pad.report(0x02, new Uint8Array([40]), 1001);
    pad.report(0x01, new Uint8Array([0x00, 200]), 1002);
    await wait(16);
    expect(of('changed')).toEqual([]);
    expect(batches()[0].buttons).toEqual([[1_002_000, 0, 0]]);
    expect(batches()[0].axes).toEqual([[1_001_000, 200, 40]]);
  });

  it("leaves Nintendo's pads, whose descriptors do not say what they send, to their own decoder", async () => {
    // A Joy-Con, which has none yet: opened, with no controls.
    const joyCon = new FakeDevice(0x057e, 0x2006, 'Joy-Con (L)', [
      {
        usagePage: 0x01,
        usage: 0x04,
        inputReports: [
          {
            reportId: 0x30,
            items: [item(1, 10, { usageMinimum: 0x9_0001, usageMaximum: 0x9_000a })]
          }
        ]
      }
    ]);
    await started(joyCon);
    expect(of('connected')).toEqual([
      ['connected', expect.objectContaining({ buttons: [], axes: [] }), expect.anything()]
    ]);
  });

  describe('a Switch Pro Controller', () => {
    /** Over USB, its descriptor declaring its USB reports, as GP2040-CE's copy of it does. */
    const proUsb = () =>
      new FakeDevice(
        0x057e,
        0x2009,
        'Pro Controller',
        withOutputs(
          [
            [0x21, 63],
            [0x30, 63],
            [0x81, 63]
          ],
          [
            [0x01, 63],
            [0x10, 63],
            [0x80, 63]
          ]
        )
      );
    /** The controls a report starts with: nothing held, the sticks at 2048, charging. */
    const HEAD = [0x00, 0x91, 0, 0, 0, 0x00, 0x08, 0x80, 0x00, 0x08, 0x80, 0x0c];
    /** A motion sample of the pad lying still: the accelerometer at 1 g on the sensors' z. */
    const STILL = [0, 0, 0, 0, 0x00, 0x10, 5, 0, 0, 0, 0, 0];
    const fullReport = (sample = STILL) => {
      const bytes = new Uint8Array(63);
      bytes.set([...HEAD, ...sample, ...sample, ...sample]);
      return bytes;
    };
    /** Its factory calibration and its colours, as shared/fixtures/hid/switch-pro-handshake.json
     * gives them. */
    const MEMORY = new Map<number, string>([
      [0x603d, '18265dbc9783bea55fdae779dc855cf08561'],
      [0x6020, 'e2ff32000a000040004000400c00f8ff05003b343b343b34'],
      [0x6050, '323232e6e6e61e1e1e282828'],
      [0x601b, '02']
    ]);

    /** Has the pad answer what it is written at once, as a genuine one does, from MEMORY, its
     * player lights first showing `lights`. */
    function answers(pad: FakeDevice, lights = 0x01): void {
      const memory = new Map<number, number>();
      for (const [address, hex] of MEMORY) {
        hex.match(/../g)!.forEach((byte, i) => memory.set(address + i, parseInt(byte, 16)));
      }
      pad.onSend = (id) => {
        const [, data] = pad.sent[pad.sent.length - 1];
        const reply = (replyId: number, bytes: number[]) => {
          const out = new Uint8Array(63);
          out.set(bytes);
          pad.report(replyId, out, clock);
        };
        if (id === 0x80) {
          if (data[0] !== 0x04) reply(0x81, [data[0]]);
          return;
        }
        if (id !== 0x01) return;
        const subcommand = data[9];
        if (subcommand === 0x30) lights = data[10];
        if (subcommand === 0x31) return reply(0x21, [...HEAD, 0xb0, 0x31, lights]);
        if (subcommand !== 0x10) return reply(0x21, [...HEAD, 0x80, subcommand]);
        const address = data[10] | (data[11] << 8);
        const length = data[14];
        const bytes = Array.from({ length }, (_, i) => memory.get(address + i) ?? 0xff);
        reply(0x21, [...HEAD, 0x90, 0x10, ...data.subarray(10, 15), ...bytes]);
      };
    }

    /** What the pad was written from `from` on: each report's id, and for a subcommand its
     * number, as hexadecimal. */
    const sentSince = (pad: FakeDevice, from = 0) =>
      pad.sent
        .slice(from)
        .map(([id, data]) =>
          id === 0x01 ? `01 ${data[9].toString(16)}` : `${id.toString(16)} ${data[0]}`
        );

    /** Opens the pad, and lets its handshake run to its end. */
    async function shaken(pad: FakeDevice): Promise<HidReader> {
      const reader = await started(pad);
      await wait(100);
      for (let i = 0; i < 20; i++) await settle();
      return reader;
    }

    it('shakes hands with it as it opens, and declares it on its first full report after', async () => {
      const pad = proUsb();
      answers(pad);
      await shaken(pad);
      // The USB commands, then the four reads, motion on and the full report, then vibration on,
      // the colours' two reads and the player lights' read.
      expect(sentSince(pad)).toEqual([
        '80 2',
        '80 3',
        '80 2',
        '80 4',
        '01 10',
        '01 10',
        '01 10',
        '01 10',
        '01 40',
        '01 3',
        '01 48',
        '01 10',
        '01 10',
        '01 31'
      ]);
      expect(pad.sent.every(([, data]) => data.length === 63)).toBe(true);
      // Its replies counted nothing, and declared nothing.
      expect(of('connected')).toEqual([]);

      pad.report(0x30, fullReport(), clock);
      const [[, info, state]] = of('connected') as [string, Record<string, unknown>, DeviceState][];
      expect(info).toMatchObject({
        source: 'webhid',
        key: '057e:2009',
        name: 'Pro Controller',
        bus: 'usb',
        capabilities: {
          motion: 'read',
          battery: 'read',
          touch: 'none',
          playerLights: 'read',
          rumble: 'write',
          players: 'write',
          home: 'write',
          tones: 'write',
          light: 'none',
          triggers: 'none'
        },
        motion: { raw: '[12]-[47]', gyroRange: 2294, accelRange: 8, calibrated: true },
        battery: { raw: '[1]', max: 4 },
        playerLights: { count: 4 },
        colours: {
          body: [0x32, 0x32, 0x32],
          buttons: [0xe6, 0xe6, 0xe6],
          grips: [
            [0x1e, 0x1e, 0x1e],
            [0x28, 0x28, 0x28]
          ]
        }
      });
      // Its sticks declared by its factory calibration.
      const axes = info.axes as { id: string; min: number; center: number; max: number }[];
      expect(axes.slice(0, 4).map(({ id, min, center, max }) => [id, min, center, max])).toEqual([
        ['leftx', 510, 1980, 3540],
        ['lefty', 575, 2105, 3595],
        ['rightx', 510, 2010, 3530],
        ['righty', 470, 1950, 3510]
      ]);
      expect(state.battery).toEqual({ level: 4, status: 'charging' });
      expect(state.playerLights).toEqual({ lit: 1, flashing: 0 });
      // 1 g on the sensors' z is 1 g up out of its face, the DualSense's y, calibrated.
      expect(state.motion?.[4]).toBe(Math.round(4096 * (16384 / (16384 - 10))));
    });

    it('turns its motion on again when something turns it off', async () => {
      const pad = proUsb();
      answers(pad);
      await shaken(pad);
      pad.report(0x30, fullReport(), clock);
      const before = pad.sent.length;
      pad.report(0x30, fullReport(new Array<number>(12).fill(0)), clock + 8);
      // Thirty milliseconds after the handshake's last write.
      await wait(30);
      expect(pad.sent.length).toBe(before + 1);
      expect(pad.sent[before][1].subarray(9, 11)).toEqual(new Uint8Array([0x40, 0x01]));
    });

    it('rumbles it through HD rumble, refreshed while it plays and stopped twice', async () => {
      const pad = proUsb();
      answers(pad);
      const reader = await shaken(pad);
      pad.report(0x30, fullReport(), clock);
      const [[, info]] = of('connected') as [string, DeviceInfo][];
      await wait(30);
      const before = pad.sent.length;
      const taken = reader.rumble(info.id, 0.8, 0, 500);
      await settle();
      await expect(taken).resolves.toBe(true);
      // The left actuator at 0.8 on both bands, the right at rest, counted on from the handshake.
      expect(toHex(new DataView(pad.sent[before][1].buffer, 0, 9))).toBe('0a00b5406d00014040');
      expect(pad.sent[before][0]).toBe(0x10);
      // Written again every 50 ms, then its rest twice, 50 ms apart.
      await waitInSteps(600);
      const after = pad.sent
        .slice(before)
        .map(([, data]) => toHex(new DataView(data.buffer, 1, 8)));
      expect(after.filter((bytes) => bytes === '00b5406d00014040').length).toBe(10);
      expect(after.slice(-2)).toEqual(['0001404000014040', '0001404000014040']);
    });

    it('plays a tone on one side, and stops it after its time', async () => {
      const pad = proUsb();
      answers(pad);
      const reader = await shaken(pad);
      pad.report(0x30, fullReport(), clock);
      const [[, info]] = of('connected') as [string, DeviceInfo][];
      await wait(30);
      const before = pad.sent.length;
      await expect(reader.tone(info.id, 'right', 1253, 500, 100)).resolves.toBe(true);
      expect(toHex(new DataView(pad.sent[before][1].buffer, 1, 8))).toBe('00014040fc894040');
      await waitInSteps(200);
      expect(toHex(new DataView(pad.sent.at(-1)![1].buffer, 1, 8))).toBe('0001404000014040');
    });

    it('sets its player lights and its Home ring, and passes on what the pad then says', async () => {
      const pad = proUsb();
      answers(pad);
      const reader = await shaken(pad);
      pad.report(0x30, fullReport(), clock);
      const [[, info]] = of('connected') as [string, DeviceInfo][];
      await wait(30);
      const before = pad.sent.length;
      const taken = reader.setLights(info.id, { players: 0b0011, home: 8 });
      await wait(30);
      await wait(30);
      await expect(taken).resolves.toBe(true);
      expect(sentSince(pad, before)).toEqual(['01 30', '01 38', '01 31']);
      expect(pad.sent[before][1][10]).toBe(0x03);
      expect([...pad.sent[before + 1][1].subarray(10, 14)]).toEqual([0x01, 0x80, 0x80, 0x00]);
      pad.report(0x30, fullReport(), clock);
      await wait(16);
      expect(batches().at(-1)?.playerLights).toEqual({
        t: clock * 1000 - 16_000,
        lit: 3,
        flashing: 0
      });
    });

    it('puts back what it set as it lets the pad go, and closes it after', async () => {
      const pad = proUsb();
      answers(pad, 0x02);
      const reader = await shaken(pad);
      pad.report(0x30, fullReport(), clock);
      const [[, info]] = of('connected') as [string, DeviceInfo][];
      await wait(30);
      void reader.setLights(info.id, { players: 0b1000, home: 15 });
      void reader.rumble(info.id, 0.5, 0.5, 5000);
      await waitInSteps(200);
      const before = pad.sent.length;
      const stopped = reader.stop();
      await waitInSteps(200);
      await stopped;
      // The rumble's rest, the player lights back as the pad said they were before, and the read
      // that follows them; the Home ring, which no pad reports, stays lit.
      expect(sentSince(pad, before)).toEqual([`10 ${pad.sent[before][1][0]}`, '01 30', '01 31']);
      expect(toHex(new DataView(pad.sent[before][1].buffer, 1, 8))).toBe('0001404000014040');
      expect(pad.sent[before + 1][1][10]).toBe(0x02);
      expect(pad.opened).toBe(false);
    });

    it('declares one that answered nothing with no controls, once its handshake ends', async () => {
      const pad = proUsb();
      await shaken(pad);
      expect(of('connected')).toEqual([]);
      // Each USB command written three times, a tenth of a second apart, and two unanswered end it.
      for (let i = 0; i < 6; i++) await wait(100);
      expect(pad.sent.map(([id, data]) => [id, data[0]])).toEqual([
        [0x80, 2],
        [0x80, 2],
        [0x80, 2],
        [0x80, 3],
        [0x80, 3],
        [0x80, 3]
      ]);
      expect(of('connected')).toEqual([
        ['connected', expect.objectContaining({ buttons: [], axes: [] }), expect.anything()]
      ]);
      // Its first report later declares it anew, with its controls.
      pad.report(0x30, fullReport(), clock);
      expect(of('changed')).toEqual([
        ['changed', expect.objectContaining({ bus: 'usb' }), expect.anything()]
      ]);
    });

    it('stops shaking hands with one unplugged meanwhile', async () => {
      const pad = proUsb();
      hid.devices.push(pad);
      const reader = new HidReader(hid as unknown as HID, sink);
      reader.start();
      await settle();
      hid.unplug(pad);
      await wait(1000);
      expect(pad.sent).toEqual([]);
      expect(of('connected')).toEqual([]);
    });
  });

  it('follows devices plugged in and unplugged, sending what was pending first', async () => {
    await started();
    const pad = dualSenseUsb();
    hid.plug(pad);
    await settle();
    expect(pad.opened).toBe(true);
    pad.report(0x01, body(), 1000);
    pad.report(
      0x01,
      body((b) => (b[2] = 0)),
      1001
    );
    hid.unplug(pad);
    expect(calls.slice(-2).map((call) => call[0])).toEqual(['input', 'disconnected']);
    expect(of('disconnected')).toEqual([['disconnected', 'webhid:0', 1_000_000]]);
  });

  it('opens a device approved since, when asked to look again, and only once', async () => {
    const reader = await started();
    const pad = dualSenseUsb();
    hid.devices.push(pad);
    reader.rescan();
    await settle();
    expect(pad.opened).toBe(true);
    pad.report(0x01, body(), 1000);
    // Approving another pad looks again; this one is already read, and stays as it is.
    reader.rescan();
    await settle();
    pad.report(0x01, body(), 1004);
    expect(of('connected').map((call) => (call[1] as { id: string }).id)).toEqual(['webhid:0']);
    expect(of('disconnected')).toEqual([]);
  });

  it('opens a device once when it is plugged in while the reader looks again', async () => {
    const reader = await started();
    const pad = dualSenseUsb();
    hid.plug(pad);
    reader.rescan();
    await settle();
    pad.report(0x01, body(), 1000);
    expect(of('connected')).toHaveLength(1);
  });

  it('opens only controllers, not the other interfaces an approval covers', async () => {
    // A keyboard with a gamepad mode: its gamepad interface, and a vendor-defined one.
    const gamepad = new FakeDevice(0x1234, 0x5678, 'Analog Keyboard', reports([0x00, 8]));
    const vendor = new FakeDevice(0x1234, 0x5678, 'Analog Keyboard', [
      { usagePage: 0xff00, usage: 0x01, inputReports: [{ reportId: 5, items: [] }] }
    ]);
    await started(gamepad, vendor);
    expect(gamepad.opened).toBe(true);
    expect(vendor.opened).toBe(false);
    expect(of('connected')).toHaveLength(1);
  });

  it('numbers its devices from the first id it is given', async () => {
    hid.devices.push(dualSenseUsb());
    const reader = new HidReader(hid as unknown as HID, sink, { firstId: 7 });
    reader.start();
    await settle();
    hid.devices[0].report(0x01, body(), 1000);
    expect((of('connected')[0][1] as { id: string }).id).toBe('webhid:7');
  });

  it('forgets a device, which disconnects it', async () => {
    const pad = dualSenseUsb();
    const reader = await started(pad);
    pad.report(0x01, body(), 1000);
    await reader.forget('webhid:0');
    expect(pad.forgotten).toBe(true);
    expect(of('disconnected')).toEqual([['disconnected', 'webhid:0', 1_000_000]]);
    // Its reports no longer reach the sink.
    const sent = batches().length;
    pad.report(
      0x01,
      body((b) => (b[7] = 0x28)),
      1001
    );
    await wait(16);
    expect(batches()).toHaveLength(sent);
  });

  it('disconnects any other pad a forgotten approval also covered', async () => {
    // Two interfaces of one device under one approval, which Chrome closes together.
    const first = dualSenseUsb();
    const second = new FakeDevice(0x1234, 0x5678, 'Twin Stick', reports([0x00, 8]));
    const other = new FakeDevice(0x2345, 0x6789, 'Other Pad', reports([0x00, 8]));
    const reader = await started(first, second, other);
    first.report(0x01, body(), 1000);
    hid.devices = [other];
    await reader.forget('webhid:0');
    expect(of('disconnected').map((call) => call[1])).toEqual(['webhid:0', 'webhid:1']);
  });

  it('closes and disconnects every device when stopped', async () => {
    const pad = dualSenseUsb();
    const reader = await started(pad);
    pad.report(0x01, body(), 1000);
    reader.stop();
    await settle();
    expect(pad.opened).toBe(false);
    expect(of('disconnected')).toEqual([['disconnected', 'webhid:0', 1_000_000]]);
  });

  it('gives page times from a worker’s clock through the two time origins', async () => {
    const pad = dualSenseUsb();
    hid.devices.push(pad);
    const reader = new HidReader(hid as unknown as HID, sink, { offsetMs: 250 });
    reader.start();
    await settle();
    pad.report(0x01, body(), 1000);
    expect((of('connected')[0][2] as { t: number }).t).toBe(1_250_000);
    // Still reporting as the second ends, so it is not taken as gone.
    pad.report(0x01, body(), 1996);
    // Times from the worker's own clock move by the same offset: the rate's, and a disconnect's.
    await wait(1000);
    expect((of('rate')[0][1] as { t: number }).t).toBe(2_250_000);
    reader.stop();
    expect(of('disconnected')).toEqual([['disconnected', 'webhid:0', 2_250_000]]);
  });

  it('is unavailable when the page may not use WebHID', async () => {
    hid.refuse = true;
    await started();
    expect(of('status')).toEqual([
      ['status', 'webhid', 'starting'],
      ['status', 'webhid', 'unavailable']
    ]);
  });
});

describe('HidReader, rumbling', () => {
  /** The bytes as hex, for comparing reports. */
  const hex = (bytes: Uint8Array) =>
    Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  /** A USB report's 47 bytes: the flags, the motors, and the newer flag at 38. */
  const usbReport = (flag0: number, weak: number, strong: number, flag2: number) => {
    const bytes = new Uint8Array(47);
    bytes.set([flag0, 0, weak, strong]);
    bytes[38] = flag2;
    return hex(bytes);
  };

  it('rumbles a USB DualSense with its output report, and stops it after the time', async () => {
    const pad = dualSenseUsb();
    const reader = await started(pad);
    pad.report(0x01, body(), 1000);
    const [[, info]] = of('connected') as [string, DeviceInfo][];
    expect(info.capabilities.rumble).toBe('write');

    expect(await reader.rumble('webhid:0', 0.8, 0.8, 500)).toBe(true);
    // Its firmware is asked once, after its calibration as it opened, and says it takes the newer
    // rumble.
    expect(pad.featureReads).toEqual([0x05, 0x20]);
    expect(pad.sent.map(([id, bytes]) => [id, hex(bytes)])).toEqual([
      [0x02, usbReport(0x02, 204, 204, 0x04)]
    ]);
    await wait(499);
    expect(pad.sent).toHaveLength(1);
    await wait(1);
    expect(hex(pad.sent[1][1])).toBe(usbReport(0x02, 0, 0, 0x04));
    await wait(1000);
    expect(pad.sent).toHaveLength(2);
    expect(pad.featureReads).toEqual([0x05, 0x20]);
  });

  it('rumbles each motor alone, the strong on the left and the weak on the right', async () => {
    const pad = dualSenseUsb();
    const reader = await started(pad);
    pad.report(0x01, body(), 1000);
    // The vibration test's steps: the left motor, its stop, then the right, and its stop.
    expect(await reader.rumble('webhid:0', 0.8, 0, 500)).toBe(true);
    await wait(500);
    expect(await reader.rumble('webhid:0', 0, 0.8, 500)).toBe(true);
    await wait(500);
    expect(pad.sent.map(([id, bytes]) => [id, hex(bytes)])).toEqual([
      [0x02, usbReport(0x02, 0, 204, 0x04)],
      [0x02, usbReport(0x02, 0, 0, 0x04)],
      [0x02, usbReport(0x02, 204, 0, 0x04)],
      [0x02, usbReport(0x02, 0, 0, 0x04)]
    ]);
  });

  it("writes each strength as the engine does, its 16-bit magnitude's top byte, as shared/fixtures/hid/ has it", async () => {
    // The page gives a strength from 0 to 1, which the engine gets as a 16-bit magnitude; both
    // write its top byte, so they write the same report, at the motor test's strengths too.
    const file = new URL(
      '../../../../../shared/fixtures/hid/dualsense-output.json',
      import.meta.url
    );
    const { reports } = JSON.parse(readFileSync(file, 'utf8')) as { reports: OutputFixture[] };
    const usb = reports.filter((entry) => entry.bus === 'usb' && entry.vibration2 !== false);
    expect(usb.length).toBeGreaterThan(4);
    for (const entry of usb) {
      const pad = dualSenseUsb();
      const reader = await started(pad);
      pad.report(0x01, body(), 1000);
      expect(await reader.rumble('webhid:0', entry.strong! / 65535, entry.weak! / 65535, 500)).toBe(
        true
      );
      expect(hex(pad.sent[0][1])).toBe(entry.report.slice(2));
      await reader.stop();
      hid.devices.length = 0;
    }
  });

  it('takes the older rumble on older firmware, and the newer where the firmware cannot say', async () => {
    const old = dualSenseUsb();
    old.updateVersion = 0x0223;
    const quiet = dualSenseUsb();
    quiet.updateVersion = undefined;
    const empty = dualSenseUsb();
    empty.updateVersion = 'empty';
    const reader = await started(old, quiet, empty);
    for (const pad of [old, quiet, empty]) pad.report(0x01, body(), 1000);
    expect(await reader.rumble('webhid:0', 1, 0.5, 500)).toBe(true);
    expect(await reader.rumble('webhid:1', 1, 0.5, 500)).toBe(true);
    expect(await reader.rumble('webhid:2', 1, 0.5, 500)).toBe(true);
    expect(hex(old.sent[0][1])).toBe(usbReport(0x03, 128, 255, 0));
    expect(hex(quiet.sent[0][1])).toBe(usbReport(0x02, 128, 255, 0x04));
    expect(hex(empty.sent[0][1])).toBe(usbReport(0x02, 128, 255, 0x04));
  });

  it('replaces a rumble going on, with one stop at the new end', async () => {
    const pad = dualSenseUsb();
    const reader = await started(pad);
    pad.report(0x01, body(), 1000);
    await reader.rumble('webhid:0', 0.8, 0.8, 500);
    await wait(300);
    await reader.rumble('webhid:0', 0.4, 0.4, 500);
    // Its firmware was asked only before the first.
    expect(pad.featureReads).toEqual([0x05, 0x20]);
    await wait(300);
    expect(pad.sent).toHaveLength(2);
    await wait(200);
    expect(pad.sent.map(([, bytes]) => bytes[3])).toEqual([204, 102, 0]);
  });

  it("hands a DualSense's actuators back to its audio once after each rumble, which then ends there", async () => {
    const pad = dualSenseUsb();
    const reader = await started(pad);
    pad.report(0x01, body(), 1000);
    // Before any rumble of padbench's, another program's may have given them to the rumble.
    expect(await reader.handBack('webhid:0')).toBe(true);
    expect(pad.sent.map(([id, bytes]) => [id, hex(bytes)])).toEqual([
      [0x02, hex(new Uint8Array(47))]
    ]);
    // Handed back already: nothing more is written.
    expect(await reader.handBack('webhid:0')).toBe(true);
    expect(pad.sent).toHaveLength(1);

    // A rumble gives them to the rumble again; the hand-back ends it there, and its stop, which
    // would give them back to the rumble, is not written.
    await reader.rumble('webhid:0', 0.8, 0.8, 500);
    await wait(100);
    expect(await reader.handBack('webhid:0')).toBe(true);
    await wait(1000);
    expect(pad.sent.map(([, bytes]) => hex(bytes))).toEqual([
      hex(new Uint8Array(47)),
      usbReport(0x02, 204, 204, 0x04),
      hex(new Uint8Array(47))
    ]);
  });

  it('hands back nothing on a pad it cannot rumble, or one declaring no output report', async () => {
    const generic = new FakeDevice(0x10c4, 0x82c0, 'GP2040-CE (Generic)', reports([0, 8]));
    const silent = new FakeDevice(
      0x054c,
      0x0ce6,
      'DualSense Wireless Controller',
      reports([1, 63])
    );
    const reader = await started(generic, silent);
    silent.report(0x01, body(), 1000);
    expect(await reader.handBack('webhid:0')).toBe(false);
    expect(await reader.handBack('webhid:1')).toBe(false);
    expect(await reader.handBack('webhid:9')).toBe(false);
    expect([...generic.sent, ...silent.sent]).toEqual([]);
  });

  it('still stops a rumble going on when the one replacing it is refused', async () => {
    const pad = dualSenseUsb();
    const reader = await started(pad);
    pad.report(0x01, body(), 1000);
    await reader.rumble('webhid:0', 0.8, 0.8, 500);
    await wait(200);
    pad.refuseWrites = true;
    expect(await reader.rumble('webhid:0', 0.4, 0.4, 500)).toBe(false);
    pad.refuseWrites = false;
    await wait(500);
    expect(pad.sent.map(([, bytes]) => bytes[3])).toEqual([204, 0]);
  });

  it('stops a rumble whose write is still under way before the pad is forgotten or closed', async () => {
    const forgotten = dualSenseUsb();
    const closed = dualSenseUsb();
    const reader = await started(forgotten, closed);
    for (const pad of [forgotten, closed]) pad.report(0x01, body(), 1000);
    // A first, short rumble, so the firmware is known and the next write starts at once.
    await reader.rumble('webhid:0', 0.8, 0.8, 1);
    await reader.rumble('webhid:1', 0.8, 0.8, 1);
    await wait(10);
    const rumbles = [
      reader.rumble('webhid:0', 0.4, 0.4, 500),
      reader.rumble('webhid:1', 0.4, 0.4, 500)
    ];
    await reader.forget('webhid:0');
    await reader.stop();
    expect(await Promise.all(rumbles)).toEqual([true, true]);
    for (const pad of [forgotten, closed]) {
      expect(pad.sent.map(([, bytes]) => bytes[3])).toEqual([204, 0, 102, 0]);
    }
    expect(forgotten.forgotten).toBe(true);
    expect(closed.opened).toBe(false);
  });

  it('rumbles a Bluetooth DualSense with its signed report, counting the reports it writes', async () => {
    const pad = dualSenseBluetooth();
    const reader = await started(pad);
    pad.report(0x01, new Uint8Array([128, 128, 128, 128, 0x08, 0, 0, 0, 0]), 1000);
    const [[, info]] = of('connected') as [string, DeviceInfo][];
    // Writing to it switches it out of its reduced mode, which the page warns of first.
    expect(info.capabilities.rumble).toBe('after_switch');

    expect(await reader.rumble('webhid:0', 0.8, 0.8, 500)).toBe(true);
    await wait(500);
    const [[id, start], [, stop]] = pad.sent;
    expect(id).toBe(0x31);
    expect(start).toHaveLength(77);
    // The sequence number, the tag, the flags, then the high- and low-frequency motors.
    expect(hex(start.subarray(0, 8))).toBe('00100200cccc0000');
    expect(start[40]).toBe(0x04);
    // The CRC-32 over the seed 0xA2 and the report, as zlib gives it.
    expect(hex(start.subarray(73))).toBe('67f1a418');
    expect(hex(stop.subarray(0, 6))).toBe('101002000000');
    expect(hex(stop.subarray(73))).toBe('410de1eb');

    // Once switched, it rumbles with nothing to warn of.
    pad.report(0x31, fullBluetooth(body()), 1600);
    const [[, full]] = of('changed') as [string, DeviceInfo][];
    expect(full.capabilities.rumble).toBe('write');
  });

  it('cannot rumble a pad it has no rumble for, or one declaring no output report', async () => {
    const generic = new FakeDevice(0x10c4, 0x82c0, 'GP2040-CE (Generic)', reports([0, 8]));
    const silent = new FakeDevice(
      0x054c,
      0x0ce6,
      'DualSense Wireless Controller',
      reports([1, 63])
    );
    const reader = await started(generic, silent);
    silent.report(0x01, body(), 1000);
    const declared = of('connected').map((call) => (call[1] as DeviceInfo).capabilities.rumble);
    expect(declared).toEqual(['none', 'none']);
    expect(await reader.rumble('webhid:0', 1, 1, 500)).toBe(false);
    expect(await reader.rumble('webhid:1', 1, 1, 500)).toBe(false);
    expect(await reader.rumble('webhid:9', 1, 1, 500)).toBe(false);
    expect([...generic.sent, ...silent.sent]).toEqual([]);
  });

  it('says so when the pad refuses the report, and sends the stop at its end all the same', async () => {
    const pad = dualSenseUsb();
    pad.refuseWrites = true;
    const reader = await started(pad);
    pad.report(0x01, body(), 1000);
    expect(await reader.rumble('webhid:0', 0.8, 0.8, 500)).toBe(false);
    pad.refuseWrites = false;
    await wait(1000);
    expect(pad.sent.map(([, bytes]) => bytes[3])).toEqual([0]);
  });

  it('stops a rumble going on when the pad goes, or the reader stops', async () => {
    const pad = dualSenseUsb();
    const other = dualSenseUsb();
    const reader = await started(pad, other);
    pad.report(0x01, body(), 1000);
    other.report(0x01, body(), 1000);
    await reader.rumble('webhid:0', 0.8, 0.8, 500);
    await reader.rumble('webhid:1', 0.8, 0.8, 500);
    hid.unplug(pad);
    reader.stop();
    await settle();
    expect(pad.sent.map(([, bytes]) => bytes[3])).toEqual([204, 0]);
    expect(other.sent.map(([, bytes]) => bytes[3])).toEqual([204, 0]);
    expect(other.opened).toBe(false);
    await wait(1000);
    expect(pad.sent).toHaveLength(2);
  });
});

describe('HidReader, lights and triggers', () => {
  const feedback = Uint8Array.of(0x21, 0xf8, 0x03, 0x00, 0x48, 0x92, 0x24, 0, 0, 0, 0);
  const ds4Usb = () =>
    new FakeDevice(0x054c, 0x09cc, 'Wireless Controller', withOutputs([[0x01, 63]], [[0x05, 31]]));

  it('declares what it can set: every part of a DualSense, and a DualShock 4’s light bar', async () => {
    const dualsense = dualSenseUsb();
    const ds4 = ds4Usb();
    await started(dualsense, ds4);
    dualsense.report(0x01, body(), 1000);
    ds4.report(0x01, new Uint8Array(63).fill(128, 0, 4), 1000);
    const caps = of('connected').map((call) => (call[1] as DeviceInfo).capabilities);
    expect(
      caps.map(({ rumble, light, players, triggers }) => [rumble, light, players, triggers])
    ).toEqual([
      ['write', 'write', 'write', 'write'],
      ['write', 'write', 'none', 'none']
    ]);
  });

  it('hands a DualSense’s light bar over once, then sets the colour and the player lights', async () => {
    const pad = dualSenseUsb();
    const reader = await started(pad);
    pad.report(0x01, body(), 1000);
    expect(await reader.setLights('webhid:0', { light: [255, 0, 64] })).toBe(true);
    expect(await reader.setLights('webhid:0', { players: 0b00100 })).toBe(true);
    const [setup, light, players] = pad.sent.map(([, bytes]) => bytes);
    expect([setup[38], setup[41], setup[1]]).toEqual([0x02, 0x02, 0]);
    expect([light[1], ...light.subarray(44, 47)]).toEqual([0x04, 255, 0, 64]);
    expect([players[1], players[43]]).toEqual([0x10, 0x24]);
    // No rumble set, so no write touches the motors.
    expect(pad.sent.every(([, bytes]) => bytes[0] === 0)).toBe(true);
  });

  it('sets a DualSense’s player lights alone with nothing before them, over USB and Bluetooth', async () => {
    const usb = dualSenseUsb();
    const bluetooth = dualSenseBluetooth();
    const reader = await started(usb, bluetooth);
    usb.report(0x01, body(), 1000);
    bluetooth.report(0x01, new Uint8Array([128, 128, 128, 128, 0x08, 0, 0, 0, 0]), 1000);
    const flags = (bytes: Uint8Array) => [bytes[1], bytes[38], bytes[41], bytes[43]];
    // The player lights alone, with no report before them that would put the light bar out:
    // neither the hand-over nor SDL's release of the lights (0x08 in byte 1).
    expect(await reader.setLights('webhid:0', { players: 0b00100 })).toBe(true);
    expect(usb.sent.map(([, bytes]) => flags(bytes))).toEqual([[0x10, 0, 0, 0x24]]);
    // Over Bluetooth, the body two bytes in.
    expect(await reader.setLights('webhid:1', { players: 0b00100 })).toBe(true);
    expect(await reader.setLights('webhid:1', { players: 0b01110 })).toBe(true);
    expect(bluetooth.sent.map(([, bytes]) => flags(bytes.subarray(2)))).toEqual([
      [0x10, 0, 0, 0x24],
      [0x10, 0, 0, 0x2e]
    ]);
    // A colour after them still hands the light bar over first, and the colour lights it.
    expect(await reader.setLights('webhid:0', { light: [1, 2, 3] })).toBe(true);
    const [, setup, light] = usb.sent.map(([, bytes]) => bytes);
    expect([setup[38], setup[41]]).toEqual([0x02, 0x02]);
    expect([light[1], ...light.subarray(44, 47)]).toEqual([0x04, 1, 2, 3]);
  });

  it('sets a trigger effect on either trigger, leaving the other as it is', async () => {
    const pad = dualSenseUsb();
    const reader = await started(pad);
    pad.report(0x01, body(), 1000);
    expect(await reader.setTriggers('webhid:0', { right: feedback })).toBe(true);
    const [[id, bytes]] = pad.sent;
    expect(id).toBe(0x02);
    expect(bytes[0]).toBe(0x04);
    expect([...bytes.subarray(10, 21)]).toEqual([...feedback]);
    expect([...bytes.subarray(21, 32)]).toEqual(new Array(11).fill(0));
    // An effect of the wrong length sets nothing.
    expect(await reader.setTriggers('webhid:0', { left: new Uint8Array(3) })).toBe(false);
    expect(pad.sent).toHaveLength(1);
  });

  it('sets the triggers off when it lets the pad go, and leaves the lights as set', async () => {
    const pad = dualSenseUsb();
    const reader = await started(pad);
    pad.report(0x01, body(), 1000);
    await reader.setLights('webhid:0', { light: [10, 20, 30], players: 0b11111 });
    await reader.setTriggers('webhid:0', { left: feedback, right: feedback });
    pad.sent.length = 0;
    await reader.stop();
    const [[, back]] = pad.sent;
    expect(pad.sent).toHaveLength(1);
    // Both triggers off, and nothing of the lights, which no Sony pad says how it showed before.
    expect([back[0], back[1]]).toEqual([0x0c, 0]);
    expect([back[10], back[21]]).toEqual([0x05, 0x05]);
    expect(pad.opened).toBe(false);
  });

  it('writes nothing as it lets a pad go whose lights alone it set', async () => {
    const pad = dualSenseBluetooth();
    const reader = await started(pad);
    pad.report(0x01, new Uint8Array([128, 128, 128, 128, 0x08, 0, 0, 0, 0]), 1000);
    await reader.setLights('webhid:0', { light: [10, 20, 30], players: 0b00100 });
    pad.sent.length = 0;
    await reader.stop();
    expect(pad.sent).toEqual([]);
  });

  it('sends a DualShock 4 its motors and its light bar together once both are set', async () => {
    const pad = ds4Usb();
    const reader = await started(pad);
    pad.report(0x01, new Uint8Array(63).fill(128, 0, 4), 1000);
    await reader.setLights('webhid:0', { light: [255, 96, 0], players: 0b1 });
    await reader.rumble('webhid:0', 1, 0.2, 500);
    const [light, rumble] = pad.sent;
    expect(light[0]).toBe(0x05);
    // The light alone first, no rumble yet; no player lights, which it has none of.
    expect([...light[1].subarray(0, 8)]).toEqual([0x02, 0, 0, 0, 0, 255, 96, 0]);
    expect([...rumble[1].subarray(0, 8)]).toEqual([0x03, 0, 0, 51, 255, 255, 96, 0]);
    expect(await reader.setTriggers('webhid:0', { right: feedback })).toBe(false);
  });

  it('switches a Bluetooth pad in its reduced mode with any write, so the page warns first', async () => {
    const pad = dualSenseBluetooth();
    const reader = await started(pad);
    pad.report(0x01, new Uint8Array([128, 128, 128, 128, 0x08, 0, 0, 0, 0]), 1000);
    const [[, info]] = of('connected') as [string, DeviceInfo][];
    expect([info.capabilities.light, info.capabilities.triggers]).toEqual([
      'after_switch',
      'after_switch'
    ]);
    expect(await reader.setTriggers('webhid:0', { left: feedback })).toBe(true);
    const [[id, bytes]] = pad.sent;
    expect([id, bytes.length, bytes[2]]).toEqual([0x31, 77, 0x08]);
  });

  it('signs a Bluetooth DualSense’s writes where 0x31 ends, at the longer length Windows gives', async () => {
    // As Windows gives a Bluetooth DualSense: each input report at 0x31's length, and each output
    // report at 0x39's.
    const pad = new FakeDevice(
      0x054c,
      0x0ce6,
      'DualSense Wireless Controller',
      withOutputs(
        [
          [0x01, 77],
          [0x31, 77]
        ],
        [0x31, 0x32, 0x33, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39].map((id) => [id, 546])
      )
    );
    const reader = await started(pad);
    const reduced = new Uint8Array(77);
    reduced.set([128, 128, 128, 128, 0x08]);
    pad.report(0x01, reduced, 1000);
    pad.report(0x31, fullBluetooth(body()), 1004);
    const [[, info]] = of('changed') as [string, DeviceInfo][];
    expect(info.capabilities.light).toBe('write');
    expect(await reader.setLights('webhid:0', { light: [0, 255, 0] })).toBe(true);
    // The light bar's hand-over, then the light: each as long as Windows says, and signed where
    // the pad checks it, with zeros after.
    expect(pad.sent).toHaveLength(2);
    for (const [id, bytes] of pad.sent) {
      expect([id, bytes.length]).toEqual([0x31, 546]);
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      expect(view.getUint32(73, true)).toBe(sonyCrc(OUTPUT_SEED, 0x31, view, 73));
      expect(bytes.subarray(77).every((byte) => byte === 0)).toBe(true);
    }
  });
});

describe('HidReader, switching and calibration', () => {
  /** The words a genuine DualShock 4's calibration report holds, which GP2040-CE's PS4 mode
   * answers with too: the gyroscope's biases, its limits axis by axis, the speed they stand for,
   * the accelerometer's limits, and a last word. */
  const WORDS = [
    -2, 14, 4, 8916, -8918, 8891, -8866, 8833, -8828, 540, 540, 8069, -8016, 8390, -8011, 8369,
    -8317, 12
  ];
  /** What they make of the gyroscope's x and the accelerometer's x, by the DualSense's and the
   * DualShock 4's nominal full scales (2000 °/s and 4 g): each axis's span between its limits.
   * Calibrated values are rounded to whole units. */
  const gyroX = (raw: number) => ((raw * 1080) / (8918 + 8916)) * (32768 / 2000);
  const accelX = (raw: number) => (raw - 27) * (2 / (8069 + 8016)) * (32768 / 4);

  /** A calibration report as Chrome gives it, its id first, ending over Bluetooth in its
   * checksum. */
  function calibrationReport(id: number, words: number[], bluetooth: boolean): DataView {
    const view = new DataView(new ArrayBuffer(41));
    view.setUint8(0, id);
    words.forEach((word, i) => view.setInt16(1 + 2 * i, word, true));
    if (bluetooth)
      view.setUint32(37, sonyCrc(FEATURE_SEED, id, new DataView(view.buffer, 1), 36), true);
    return view;
  }

  /** A DualSense's full body with the gyroscope's x and the accelerometer's x at these. */
  const moving = (gyro: number, accel: number) =>
    body((b) => {
      const view = new DataView(b.buffer);
      view.setInt16(15, gyro, true);
      view.setInt16(21, accel, true);
    });

  const reducedReport = () => Uint8Array.of(128, 128, 128, 128, 0x08, 0, 0, 0, 0);

  /** Waits `ms`, the pad sending its reduced report every 100 ms, as a DualSense does all the
   * time: one silent for a second is taken as gone. */
  async function reporting(pad: FakeDevice, ms: number) {
    for (let waited = 0; waited < ms; waited += 100) {
      pad.report(0x01, reducedReport(), clock);
      await wait(100);
    }
  }

  const dualShock4Bluetooth = () =>
    new FakeDevice(
      0x054c,
      0x05c4,
      'Wireless Controller',
      withOutputs(
        [
          [0x01, 9],
          [0x11, 77]
        ],
        [[0x11, 77]]
      )
    );
  /** A DualShock 4's full Bluetooth report at rest: its flags, the body, its checksum. */
  const fullDualShock4 = () => {
    const bytes = new Uint8Array(77);
    bytes[0] = 0xc0;
    bytes.set(reducedReport(), 2);
    const view = new DataView(bytes.buffer);
    view.setUint32(73, sonyCrc(INPUT_SEED, 0x11, view, 73), true);
    return bytes;
  };

  it('reads a USB DualSense’s calibration as it opens, and declares its motion calibrated', async () => {
    const pad = dualSenseUsb();
    pad.features.set(0x05, calibrationReport(0x05, WORDS, false));
    await started(pad);
    expect(pad.featureReads).toEqual([0x05]);
    pad.report(0x01, moving(1000, 8069), 1000);
    const [[, info, state]] = of('connected') as [string, DeviceInfo, DeviceState][];
    expect(info.motion).toMatchObject({ calibrated: true, gyroRange: 2000, accelRange: 4 });
    expect(state.motion![0]).toBe(Math.round(gyroX(1000)));
    // Its plus limit is about 1 g, a quarter of the full scale.
    expect(state.motion![3]).toBe(Math.round(accelX(8069)));
    expect(state.motion![3] / 8192).toBeCloseTo(1, 3);

    pad.report(0x01, moving(-500, 0), 1004);
    await wait(16);
    const [row] = batches().flatMap((batch) => batch.motion ?? []);
    expect(row[0]).toBe(1004_000);
    expect(row[1]).toBe(Math.round(gyroX(-500)));
    expect(row[4]).toBe(Math.round(accelX(0)));
  });

  it('opens a USB pad whose calibration does not come within a second, uncalibrated', async () => {
    const pad = dualSenseUsb();
    pad.features.set(0x05, 'never');
    await started(pad);
    pad.report(0x01, body(), 1000);
    expect(of('connected')).toHaveLength(0);
    await wait(1000);
    pad.report(0x01, body(), 2000);
    const [[, info]] = of('connected') as [string, DeviceInfo][];
    expect(info.motion).not.toHaveProperty('calibrated');
  });

  it('switches a Bluetooth DualSense by its firmware report when the calibration did not', async () => {
    const pad = dualSenseBluetooth();
    const reader = await started(pad);
    pad.report(0x01, reducedReport(), 1000);
    const switching = reader.enhance('webhid:0');
    // The calibration's read, then a second with no full report.
    await reporting(pad, 1000);
    expect(pad.featureReads).toEqual([0x05, 0x20]);
    pad.report(0x31, fullBluetooth(body()), clock);
    expect(await switching).toEqual({ full: true, after: { kind: 'feature', id: 0x20 } });
    expect(pad.sent).toEqual([]);
    // The firmware's report also said which rumble it takes, so a rumble asks nothing more.
    await reader.rumble('webhid:0', 1, 1, 100);
    expect(pad.featureReads).toEqual([0x05, 0x20]);
  });

  it('writes an output report that sets nothing last, and says so when nothing switched the pad', async () => {
    const pad = dualSenseBluetooth();
    const reader = await started(pad);
    pad.report(0x01, reducedReport(), 1000);
    const switching = reader.enhance('webhid:0');
    await reporting(pad, 2000);
    expect(pad.featureReads).toEqual([0x05, 0x20]);
    expect(pad.sent).toHaveLength(1);
    const [id, bytes] = pad.sent[0];
    expect(id).toBe(0x31);
    // Its sequence number and tag, a body with no flag set, and its checksum.
    expect([...bytes.slice(0, 2)]).toEqual([0x00, 0x10]);
    expect(bytes.slice(2, 73).every((byte) => byte === 0)).toBe(true);
    const view = new DataView(bytes.buffer);
    expect(view.getUint32(73, true)).toBe(sonyCrc(OUTPUT_SEED, 0x31, view, 73));
    let result: unknown;
    void switching.then((r) => (result = r));
    await reporting(pad, 900);
    expect(result).toBeUndefined();
    await reporting(pad, 100);
    expect(result).toEqual({ full: false });
    expect(of('changed')).toHaveLength(0);
    expect(of('disconnected')).toHaveLength(0);
  });

  it('switches a Bluetooth DualShock 4 by its USB calibration report, or last by its output report', async () => {
    const byRead = dualShock4Bluetooth();
    const byWrite = dualShock4Bluetooth();
    const reader = await started(byRead, byWrite);
    byRead.report(0x01, reducedReport(), 1000);
    byWrite.report(0x01, reducedReport(), 1000);
    byRead.onFeatureRead = (id) => {
      if (id === 0x02) byRead.report(0x11, fullDualShock4(), 2000);
    };
    byWrite.onSend = (id) => {
      if (id === 0x11) byWrite.report(0x11, fullDualShock4(), 3000);
    };
    const [read, written] = [reader.enhance('webhid:0'), reader.enhance('webhid:1')];
    await wait(2000);
    expect(await read).toEqual({ full: true, after: { kind: 'feature', id: 0x02 } });
    expect(await written).toEqual({ full: true, after: { kind: 'output', id: 0x11 } });
    expect(byRead.featureReads).toEqual([0x05, 0x02]);
    expect(byWrite.featureReads).toEqual([0x05, 0x02]);
    // An output report that sets nothing: its interval and flags, an empty body, its checksum.
    const [[, bytes]] = byWrite.sent;
    expect(bytes[0]).toBe(0xc4);
    expect(bytes.slice(1, 73).every((byte) => byte === 0)).toBe(true);
  });

  it('takes a Bluetooth DualShock 4 silent in its full report as gone, but not in its reduced one', async () => {
    // Sony's own sends its full report all the time; a pad presenting its ids may send its
    // reduced one only on a change, as 8BitDo's Zero 2 does.
    const reduced = dualShock4Bluetooth();
    const full = dualShock4Bluetooth();
    await started(reduced, full);
    reduced.report(0x01, reducedReport(), 1000);
    // Switched by something else before padbench opened it, then turned off.
    full.report(0x11, fullDualShock4(), 1000);
    await wait(1000);
    expect(of('disconnected')).toEqual([['disconnected', 'webhid:1', 2_000_000, 'webhid:2']]);
    await wait(1000);
    await wait(1000);
    expect(of('disconnected')).toHaveLength(1);
  });

  it('reads the calibration of a pad something else switched, and declares it again calibrated', async () => {
    const pad = dualSenseBluetooth();
    pad.features.set(0x05, calibrationReport(0x05, WORDS, true));
    await started(pad);
    // Switched before padbench opened it: its calibration is read once its full report comes.
    pad.report(0x31, fullBluetooth(moving(1000, 8069)), 1000);
    const [[, first]] = of('connected') as [string, DeviceInfo][];
    expect(first.motion).not.toHaveProperty('calibrated');
    await settle();
    expect(pad.featureReads).toEqual([0x05]);
    pad.report(0x31, fullBluetooth(moving(1000, 8069)), 1004);
    const [[, again, state]] = of('changed') as [string, DeviceInfo, DeviceState][];
    expect(again.id).toBe('webhid:0');
    expect(again.motion).toMatchObject({ calibrated: true });
    expect(state.motion![0]).toBe(Math.round(gyroX(1000)));
    expect(state.motion![3]).toBe(Math.round(accelX(8069)));
    // Only once.
    pad.report(0x31, fullBluetooth(moving(1000, 8069)), 1008);
    await settle();
    expect(of('changed')).toHaveLength(1);
    expect(pad.featureReads).toEqual([0x05]);
  });

  it('keeps a calibration whose checksum fails over Bluetooth out', async () => {
    const pad = dualSenseBluetooth();
    const report = calibrationReport(0x05, WORDS, true);
    report.setUint8(10, report.getUint8(10) ^ 1);
    pad.features.set(0x05, report);
    await started(pad);
    pad.report(0x31, fullBluetooth(body()), 1000);
    await settle();
    pad.report(0x31, fullBluetooth(body()), 1004);
    expect(pad.featureReads).toEqual([0x05]);
    expect(of('changed')).toHaveLength(0);
  });

  it('gives up a switch when the pad goes, or one it has nothing to switch', async () => {
    const pad = dualSenseBluetooth();
    const reader = await started(pad);
    expect(await reader.enhance('webhid:0')).toEqual({ full: false });
    pad.report(0x01, reducedReport(), 1000);
    const switching = reader.enhance('webhid:0');
    hid.unplug(pad);
    expect(await switching).toEqual({ full: false });
    expect(pad.sent).toEqual([]);
  });
});

describe('HidReader, setting up a Switch 2 Pro Controller', () => {
  /** A Switch 2 Pro Controller's HID interface, as WebHID on Windows names it, its descriptor's
   * reports 0x05 and 0x09, and its output report 0x02, which rumbles it. */
  const switch2 = () =>
    new FakeDevice(
      0x057e,
      0x2069,
      'If_Hid',
      withOutputs(
        [
          [0x05, 63],
          [0x09, 63]
        ],
        [[0x02, 63]]
      )
    );
  /** A WebUSB with no pad approved, which counts how often it is asked. */
  const noneApproved = () =>
    Object.assign(new EventTarget(), {
      asked: 0,
      async getDevices() {
        this.asked++;
        return [];
      },
      async requestDevice(): Promise<never> {
        throw new DOMException('No device selected.', 'NotFoundError');
      }
    });

  it('declares it as it opens, and says its setup waits for WebUSB’s approval', async () => {
    const pad = switch2();
    hid.devices.push(pad);
    const usb = noneApproved();
    const told: [string, SetupState | undefined][] = [];
    const reader = new HidReader(hid as unknown as HID, sink, {
      usb: usb as unknown as USB,
      onSetup: (device, state) => told.push([device, state])
    });
    reader.start();
    await settle();
    const [[, info]] = of('connected') as [string, DeviceInfo][];
    expect(info).toMatchObject({ id: 'webhid:0', key: '057e:2069', buttons: [], axes: [] });
    expect(told).toEqual([['webhid:0', { phase: 'looking' }]]);
    await wait(100);
    expect(told.at(-1)).toEqual(['webhid:0', { phase: 'approval' }]);
    // The page's picker approved one: the reader looks again.
    reader.setUp();
    await settle();
    expect(usb.asked).toBe(2);
    // Gone, it is forgotten.
    hid.unplug(pad);
    expect(told.at(-1)).toEqual(['webhid:0', undefined]);
  });

  it('sets up none that reports as it opens, set up already', async () => {
    const pad = switch2();
    hid.devices.push(pad);
    const usb = noneApproved();
    const told: SetupState[] = [];
    const reader = new HidReader(hid as unknown as HID, sink, {
      usb: usb as unknown as USB,
      onSetup: (_, state) => state && told.push(state)
    });
    reader.start();
    await settle();
    pad.report(0x05, new Uint8Array(63), 1001);
    await wait(200);
    expect(told).toEqual([{ phase: 'looking' }, { phase: 'reporting' }]);
    // WebUSB is asked once for a pad to read its memory through, and has none.
    expect(usb.asked).toBe(1);
    // Its first report declares its controls, its sticks with no calibration of its own, their
    // range assumed.
    const [[, info]] = of('changed') as [string, DeviceInfo][];
    expect(info.buttons.map(({ id }) => id)).toContain('south');
    expect(info.axes[0]).toMatchObject({
      id: 'leftx',
      min: 615,
      center: 2048,
      max: 3481,
      assumed: true
    });
    expect(info.axes[0].calibrated).toBeUndefined();
    expect(batches().flatMap((batch) => batch.reports ?? [])).toHaveLength(1);
    // Nor its player lights, with no pad through WebUSB to set them through.
    expect(info.capabilities.players).toBe('none');
    expect(await reader.setLights('webhid:0', { players: 0b0001 })).toBe(false);
  });

  it('rumbles it through its link once it reports, again every 12 ms, and its rest twice', async () => {
    const pad = switch2();
    hid.devices.push(pad);
    const reader = new HidReader(hid as unknown as HID, sink, {
      usb: noneApproved() as unknown as USB
    });
    reader.start();
    await settle();
    // Declared with no controls as it opens, nothing rumbles it before it reports.
    expect(await reader.rumble('webhid:0', 0.8, 0, 30)).toBe(false);
    pad.report(0x09, new Uint8Array(63), 1001);
    await settle();
    const [[, info]] = of('changed') as [string, DeviceInfo][];
    expect(info.capabilities.rumble).toBe('write');
    const taken = reader.rumble('webhid:0', 0.8, 0, 30);
    await settle();
    expect(await taken).toBe(true);
    await waitInSteps(60, 1);
    /** Report 0x02 as the link writes it: each actuator's header, with the count, and its five
     * bytes, the left's at 0 and the right's at 0x10, in 63 bytes. */
    const report = (count: number, left: string, right: string) =>
      `5${count}${left}${'00'.repeat(10)}5${count}${right}`.padEnd(126, '0');
    // The left actuator at 0.8 as SDL scales it, the right at rest; then both at rest.
    const [moving, resting] = ['87a925915a', '8701201100'];
    expect(pad.sent.map(([id, data]) => [id, toHex(new DataView(data.buffer))])).toEqual([
      [0x02, report(0, moving, resting)],
      [0x02, report(1, moving, resting)],
      [0x02, report(2, moving, resting)],
      [0x02, report(3, resting, resting)],
      [0x02, report(4, resting, resting)]
    ]);
  });

  /** A WebUSB with the pad approved, which answers its setup as a genuine pad does, its memory
   * holding the factory's calibrations of its sticks from ndeadly's notes, and has `pad` send
   * report 0x09 through WebHID, its sticks at their centres, once the command that starts its
   * reports is written; and which keeps what was written, in hexadecimal. */
  function approvedWith(pad: FakeDevice) {
    const written: string[] = [];
    const bytes = (hex: string) => hex.match(/../g)!.map((byte) => parseInt(byte, 16));
    const memory: Record<number, number[]> = {
      0x13080: [...new Array<number>(0x28).fill(0), ...bytes('b367832e665e3a065f')],
      0x130c0: [...new Array<number>(0x28).fill(0), ...bytes('2c0884d165632a2662')]
    };
    const centred = Uint8Array.from([0, 0, 0, 0, 0, ...bytes('b367832c0884'), ...new Array(52)]);
    const queue: DataView[] = [];
    const waiting: { resolve: (result: unknown) => void; reject: (error: unknown) => void }[] = [];
    const send = (reply: number[]) => {
      const data = new DataView(Uint8Array.from(reply).buffer);
      const next = waiting.shift();
      if (next) next.resolve({ status: 'ok', data });
      else queue.push(data);
    };
    const bulk = (direction: 'in' | 'out') => ({
      endpointNumber: 2,
      direction,
      type: 'bulk',
      packetSize: 64
    });
    const device = {
      vendorId: 0x057e,
      productId: 0x2069,
      opened: false,
      configuration: {
        configurationValue: 1,
        interfaces: [
          {
            interfaceNumber: 1,
            claimed: false,
            alternate: {
              alternateSetting: 0,
              interfaceClass: 0xff,
              endpoints: [bulk('out'), bulk('in')]
            }
          }
        ]
      },
      async open() {
        device.opened = true;
      },
      async close() {
        device.opened = false;
        for (const { reject } of waiting.splice(0)) reject(new DOMException('', 'AbortError'));
      },
      async selectConfiguration() {},
      async claimInterface() {},
      async transferOut(_: number, data: Uint8Array) {
        written.push(toHex(new DataView(data.buffer, data.byteOffset, data.byteLength)));
        const header = [data[0], 0x01, data[2], data[3], 0x00, 0xf8, 0x00, 0x00];
        const read = (address: number) =>
          Array.from({ length: 64 }, (_, i) => memory[address]?.[i] ?? 0xff);
        const reply =
          data[0] === 0x02
            ? [
                ...header,
                0x40,
                0,
                0,
                0,
                ...data.subarray(12, 16),
                ...read(new DataView(data.buffer, data.byteOffset).getUint32(12, true))
              ]
            : [...header, 0, 0, 0, 0];
        setTimeout(() => {
          for (let i = 0; i < reply.length; i += 64) send(reply.slice(i, i + 64));
          if (data[0] === 0x03 && data[3] === 0x0d) pad.report(0x09, centred, clock);
        }, 2);
        return { status: 'ok', bytesWritten: data.length };
      },
      transferIn() {
        const next = queue.shift();
        if (next) return Promise.resolve({ status: 'ok', data: next });
        return new Promise((resolve, reject) => waiting.push({ resolve, reject }));
      }
    };
    return Object.assign(new EventTarget(), {
      written,
      async getDevices() {
        return [device];
      },
      async requestDevice() {
        return device;
      }
    });
  }

  it('reads the memory alone of the one that reports as it opens, and declares its sticks by it', async () => {
    const pad = switch2();
    hid.devices.push(pad);
    const told: SetupState[] = [];
    const reader = new HidReader(hid as unknown as HID, sink, {
      usb: approvedWith(pad) as unknown as USB,
      onSetup: (_, state) => state && told.push(state)
    });
    reader.start();
    await settle();
    pad.report(0x05, new Uint8Array(63), 1001);
    await waitInSteps(400, 1);
    // Set up already, it is written the reads alone, which the one pad approved answers.
    expect(told.slice(1)).toEqual([
      { phase: 'reporting' },
      { phase: 'reporting', read: { phase: 'running' } },
      {
        phase: 'reporting',
        read: {
          phase: 'done',
          outcome: { answered: 7, requests: 7, unanswered: [], reported: true }
        }
      }
    ]);
    // Declared by its first report with its sticks assumed, and again by its next with the
    // calibration the reads gave.
    pad.report(0x05, new Uint8Array(63), 400_000);
    await settle();
    const declared = of('changed') as [string, DeviceInfo][];
    expect(declared[0][1].axes[0].assumed).toBe(true);
    const last = declared.at(-1)![1];
    expect(last.axes.slice(0, 4).map(({ id, min, center, max }) => [id, min, center, max])).toEqual(
      [
        ['leftx', 377, 1971, 3553],
        ['lefty', 582, 2102, 3612],
        ['rightx', 514, 2092, 3581],
        ['righty', 542, 2112, 3702]
      ]
    );
    expect(last.axes.some((axis) => axis.assumed)).toBe(false);
    expect(last.axes.slice(0, 4).every((axis) => axis.calibrated)).toBe(true);
    // And with its player lights, which it now sets through the pad its reads went through.
    expect(declared[0][1].capabilities.players).toBe('none');
    expect(last.capabilities.players).toBe('write');
  });

  it('sets the player lights of one it set up through WebUSB, by their command alone', async () => {
    const pad = switch2();
    hid.devices.push(pad);
    const usb = approvedWith(pad);
    const reader = new HidReader(hid as unknown as HID, sink, { usb: usb as unknown as USB });
    reader.start();
    await settle();
    await waitInSteps(400, 1);
    const [[, info]] = of('changed') as [string, DeviceInfo][];
    expect(info.capabilities.players).toBe('write');
    const written = usb.written.length;
    const taken = reader.setLights('webhid:0', { players: 0b0011 });
    await waitInSteps(20, 1);
    expect(await taken).toBe(true);
    expect(usb.written.slice(written)).toEqual(['09910007000800000300000000000000']);
    // Nothing through WebHID, where its link writes only its rumble.
    expect(pad.sent).toEqual([]);
  });

  it('declares its sticks with the calibration its setup read, from its first report', async () => {
    const pad = switch2();
    hid.devices.push(pad);
    const reader = new HidReader(hid as unknown as HID, sink, {
      usb: approvedWith(pad) as unknown as USB
    });
    reader.start();
    await settle();
    await waitInSteps(400, 1);
    // Declared once with its controls, calibrated from the first.
    const declared = of('changed') as [string, DeviceInfo][];
    expect(declared).toHaveLength(1);
    expect(
      declared[0][1].axes.slice(0, 4).map(({ id, min, center, max }) => [id, min, center, max])
    ).toEqual([
      ['leftx', 377, 1971, 3553],
      ['lefty', 582, 2102, 3612],
      ['rightx', 514, 2092, 3581],
      ['righty', 542, 2112, 3702]
    ]);
    // Its own calibration, so no range is assumed, and each stick axis is calibrated.
    expect(declared[0][1].axes.some((axis) => axis.assumed)).toBe(false);
    expect(declared[0][1].axes.slice(0, 4).every((axis) => axis.calibrated)).toBe(true);
  });
});

describe('declaredReports', () => {
  it('sums each report’s items across the top-level collections, in bytes', () => {
    // As Chromium gives them: a child collection's items in its parent's reports too.
    expect(
      declaredReports([
        {
          inputReports: [
            {
              reportId: 1,
              items: [
                { reportSize: 8, reportCount: 4 },
                { reportSize: 16, reportCount: 2 },
                { reportSize: 1, reportCount: 14 }
              ]
            }
          ],
          children: [
            { inputReports: [{ reportId: 1, items: [{ reportSize: 16, reportCount: 2 }] }] }
          ]
        },
        { inputReports: [{ reportId: 0x31, items: [{ reportSize: 8, reportCount: 77 }] }] }
      ])
    ).toEqual(
      new Map([
        [1, 10],
        [0x31, 77]
      ])
    );
  });
});
