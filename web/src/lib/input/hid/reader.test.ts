import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeviceInfo, DeviceState, InputBatch, InputSink } from '../contract';
import { INPUT_SEED, sonyCrc } from './crc32';
import { HidReader, declaredReports } from './reader';
import type {
  HID,
  HIDCollectionInfo,
  HIDDevice,
  HIDDeviceFilter,
  HIDReportItem
} from './webhid-types';

// WebHID faked in Node: devices that open, close and send input reports at page times the test
// chooses, and a clock and timers the test moves.

class FakeDevice extends EventTarget {
  opened = false;
  forgotten = false;
  featureReads: number[] = [];
  /** The output reports written, by id, and whether to refuse them; and the firmware's update
   * version its feature report 0x20 gives, none to refuse the read, or 'empty' to give no bytes. */
  sent: [number, Uint8Array][] = [];
  refuseWrites = false;
  updateVersion: number | 'empty' | undefined = 0x0224;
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
  disconnected: (device, t) => calls.push(['disconnected', device, t]),
  status: (kind, status) => calls.push(['status', kind, status])
};

function of(kind: string) {
  return calls.filter((call) => call[0] === kind);
}
const batches = () => of('input').map((call) => call[1] as InputBatch);

/** Lets the reader's promises settle: getDevices, then each open. */
const settle = () => vi.advanceTimersByTimeAsync(0);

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
    // disconnect, as Windows keeps a paired Bluetooth pad's device.
    const reduced = new Uint8Array(77);
    reduced.set([128, 128, 128, 128, 0x08, 0, 0x01, 0, 0]);
    pad.report(0x01, reduced, 1000);
    await wait(1000);
    expect(of('disconnected')).toEqual([['disconnected', 'webhid:0', 2_000_000]]);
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

    await reader.enhance('webhid:0');
    expect(pad.featureReads).toEqual([0x05]);

    pad.report(0x31, fullBluetooth(body((b) => (b[9] = 0x04))), 1010);
    const [[, full, state]] = of('changed') as [string, DeviceInfo, DeviceState][];
    expect(full.id).toBe('webhid:0');
    expect(full.capabilities).toMatchObject({ touch: 'read', motion: 'read', battery: 'read' });
    expect(full.touch?.raw).toBe('[33]-[40]');
    expect(state.touch).toEqual([-1, 0, 0, -1, 0, 0]);
    const mute = full.buttons.findIndex((b) => b.id === 'misc1');
    expect(mute).toBeGreaterThanOrEqual(0);
    expect(state.held).toEqual([mute]);

    // A full pad is never asked to switch again.
    await reader.enhance('webhid:0');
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
      rumble: 'none',
      light: 'none',
      players: 'none',
      triggers: 'none'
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
    const pro = new FakeDevice(0x057e, 0x2009, 'Pro Controller', [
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
    await started(pro);
    expect(of('connected')).toEqual([
      ['connected', expect.objectContaining({ buttons: [], axes: [] }), expect.anything()]
    ]);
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
    // Its firmware is asked once, which says it takes the newer rumble.
    expect(pad.featureReads).toEqual([0x20]);
    expect(pad.sent.map(([id, bytes]) => [id, hex(bytes)])).toEqual([
      [0x02, usbReport(0x02, 204, 204, 0x04)]
    ]);
    await wait(499);
    expect(pad.sent).toHaveLength(1);
    await wait(1);
    expect(hex(pad.sent[1][1])).toBe(usbReport(0x02, 0, 0, 0x04));
    await wait(1000);
    expect(pad.sent).toHaveLength(2);
    expect(pad.featureReads).toEqual([0x20]);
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
    expect(pad.featureReads).toEqual([0x20]);
    await wait(300);
    expect(pad.sent).toHaveLength(2);
    await wait(200);
    expect(pad.sent.map(([, bytes]) => bytes[3])).toEqual([204, 102, 0]);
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

  it('puts the lights out and the triggers off when it lets the pad go', async () => {
    const pad = dualSenseUsb();
    const reader = await started(pad);
    pad.report(0x01, body(), 1000);
    await reader.setLights('webhid:0', { light: [10, 20, 30], players: 0b11111 });
    await reader.setTriggers('webhid:0', { left: feedback, right: feedback });
    pad.sent.length = 0;
    await reader.stop();
    const [[, back]] = pad.sent;
    expect(pad.sent).toHaveLength(1);
    // Both triggers off, and the light bar and player lights out.
    expect([back[0], back[1]]).toEqual([0x0c, 0x14]);
    expect([back[10], back[21]]).toEqual([0x05, 0x05]);
    expect([back[43], ...back.subarray(44, 47)]).toEqual([0, 0, 0, 0]);
    expect(pad.opened).toBe(false);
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
