import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeviceId } from '../contract';
import { fromHex, toHex } from '../hex';
import type { SetupState } from './switch2-setup';
import { Switch2Usb } from './switch2-usb';
import type { USB, USBConfiguration, USBDevice, USBInTransferResult } from './webusb-types';

// The setup through WebUSB faked in Node: pads of the model WebUSB has approved, which open, are
// claimed and answer the setup's requests as a genuine one does, a clock and timers the test
// moves, and the reports through WebHID the test says each pad sent.

const { requests, lights } = JSON.parse(
  readFileSync(
    new URL('../../../../../shared/fixtures/hid/switch2-setup.json', import.meta.url),
    'utf8'
  )
) as { requests: string[]; lights: { lit: number; request: string }[] };

/** The command that sets the player lights `lit`, as the fixture gives it. */
const lightsOf = (lit: number) => lights.find((entry) => entry.lit === lit)!.request;

/** The pad's configuration as Chrome gives it: interface 0, HID, with its interrupt endpoints, and
 * interface 1, a vendor class, with its bulk endpoints, each numbered 2. */
const CONFIGURATION: USBConfiguration = {
  configurationValue: 1,
  interfaces: [
    {
      interfaceNumber: 0,
      claimed: false,
      alternate: {
        alternateSetting: 0,
        interfaceClass: 0x03,
        endpoints: [
          { endpointNumber: 1, direction: 'in', type: 'interrupt', packetSize: 64 },
          { endpointNumber: 1, direction: 'out', type: 'interrupt', packetSize: 64 }
        ]
      }
    },
    {
      interfaceNumber: 1,
      claimed: false,
      alternate: {
        alternateSetting: 0,
        interfaceClass: 0xff,
        endpoints: [
          { endpointNumber: 2, direction: 'out', type: 'bulk', packetSize: 64 },
          { endpointNumber: 2, direction: 'in', type: 'bulk', packetSize: 64 }
        ]
      }
    }
  ]
};

const aborted = () => new DOMException('The transfer was cancelled.', 'AbortError');

/** A Switch 2 Pro Controller through WebUSB: it answers each request 2 ms after it, unless told
 * not to, a read from its memory, blank where nothing is put in it, and calls `onStart` as the
 * command that starts its reports is written. */
class FakeUsbDevice {
  readonly vendorId = 0x057e;
  readonly productId = 0x2069;
  readonly productName = 'Switch 2 Pro Controller';
  opened = false;
  configuration: USBConfiguration | null = CONFIGURATION;
  claimed: number[] = [];
  /** How many times interface 1 was asked for, refused or not. */
  claims = 0;
  written: string[] = [];
  answers = true;
  refuseClaim = false;
  onStart: (() => void) | undefined;
  /** Its memory, byte by byte, by address. */
  readonly memory = new Map<number, number>();
  readonly #queue: Uint8Array[] = [];
  readonly #waiting: { resolve: (r: USBInTransferResult) => void; reject: (e: unknown) => void }[] =
    [];

  async open() {
    this.opened = true;
  }
  async close() {
    this.opened = false;
    this.claimed = [];
    for (const { reject } of this.#waiting.splice(0)) reject(aborted());
  }
  async selectConfiguration() {}
  async claimInterface(n: number) {
    this.claims++;
    if (this.refuseClaim) throw new DOMException('Unable to claim interface.', 'NetworkError');
    this.claimed.push(n);
  }
  async releaseInterface(n: number) {
    this.claimed = this.claimed.filter((c) => c !== n);
  }
  async transferOut(endpoint: number, data: BufferSource) {
    if (!this.opened || endpoint !== 2 || !this.claimed.includes(1)) {
      throw new DOMException('The device must be opened first.', 'InvalidStateError');
    }
    const bytes = new Uint8Array(data as ArrayBuffer);
    this.written.push(toHex(new DataView(bytes.buffer)));
    if (bytes[0] === 0x03 && bytes[3] === 0x0d) this.onStart?.();
    if (this.answers) setTimeout(() => this.#answer(bytes), 2);
    return { bytesWritten: bytes.length, status: 'ok' as const };
  }
  transferIn(endpoint: number, length: number): Promise<USBInTransferResult> {
    if (!this.opened || endpoint !== 2 || length !== 64) return Promise.reject(aborted());
    const next = this.#queue.shift();
    if (next) return Promise.resolve({ status: 'ok', data: new DataView(next.buffer) });
    return new Promise((resolve, reject) => this.#waiting.push({ resolve, reject }));
  }
  /** Puts `hex` in its memory at `address`. */
  put(address: number, hex: string) {
    const bytes = fromHex(hex);
    for (let i = 0; i < bytes.byteLength; i++) this.memory.set(address + i, bytes.getUint8(i));
  }
  /** Answers as a genuine pad does: the request's header with 0x01 in place of 0x91, and for a
   * read its address and 64 bytes of its memory from there, in two transfers. */
  #answer(request: Uint8Array) {
    if (!this.opened) return;
    const header = [request[0], 0x01, request[2], request[3], 0x00, 0xf8, 0x00, 0x00];
    const read = (address: number) =>
      Array.from({ length: 64 }, (_, i) => this.memory.get(address + i) ?? 0xff);
    const reply =
      request[0] === 0x02
        ? [
            ...header,
            0x40,
            0,
            0,
            0,
            ...request.subarray(12, 16),
            ...read(new DataView(request.buffer, request.byteOffset).getUint32(12, true))
          ]
        : [...header, 0, 0, 0, 0];
    for (let i = 0; i < reply.length; i += 64) this.#send(Uint8Array.from(reply.slice(i, i + 64)));
  }
  #send(bytes: Uint8Array) {
    const waiting = this.#waiting.shift();
    if (waiting) waiting.resolve({ status: 'ok', data: new DataView(bytes.buffer) });
    else this.#queue.push(bytes);
  }
}

class FakeUsb extends EventTarget {
  devices: FakeUsbDevice[] = [];
  asked = 0;
  refuse = false;
  async getDevices() {
    this.asked++;
    if (this.refuse) throw new DOMException('Blocked', 'SecurityError');
    return [...this.devices] as unknown as USBDevice[];
  }
  async requestDevice(): Promise<USBDevice> {
    throw new DOMException('No device selected.', 'NotFoundError');
  }
  connect(device: FakeUsbDevice) {
    this.devices.push(device);
    const event = new Event('connect');
    Object.defineProperty(event, 'device', { value: device });
    this.dispatchEvent(event);
  }
}

let clock: number;
let usb: FakeUsb;
let told: [DeviceId, SetupState | undefined][];
/** The sticks' calibrations given to the reader, each to its pad, as minimum, centre and maximum
 * by axis; and the pads the reader was told it can set the player lights of. */
let calibrated: [DeviceId, number[][]][];
let reached: DeviceId[];

/** The latest each pad was told, by id. */
const latest = (id: DeviceId) => told.filter(([device]) => device === id).at(-1)?.[1];
const phases = (id: DeviceId) =>
  told.filter(([device]) => device === id).map(([, state]) => state?.phase);

/** The setups, through the fake WebUSB, or `{}` for a scope with none. */
function setups({ usb: withUsb }: { usb?: USB } = { usb: usb as unknown as USB }): Switch2Usb {
  const setups = new Switch2Usb(withUsb, {
    now: () => clock * 1000,
    tell: (device, state) => told.push([device, state]),
    calibrate: (device, sticks) =>
      calibrated.push([device, sticks.map(({ min, center, max }) => [min, center, max])]),
    reach: (device) => reached.push(device)
  });
  setups.start();
  return setups;
}

/** Moves the clock and the timers on by `ms`, a millisecond at a time. */
async function wait(ms: number) {
  for (let i = 0; i < ms; i++) {
    clock += 1;
    await vi.advanceTimersByTimeAsync(1);
  }
}

/** A pad through WebUSB whose reports start through WebHID, as `id`, 1 ms after its setup's last
 * command. */
function reporting(on: Switch2Usb, id: DeviceId): FakeUsbDevice {
  const device = new FakeUsbDevice();
  device.onStart = () => setTimeout(() => on.heard(id, clock * 1000), 1);
  return device;
}

beforeEach(() => {
  clock = 1000;
  usb = new FakeUsb();
  told = [];
  calibrated = [];
  reached = [];
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Switch2Usb', () => {
  it('sets a silent pad up through the pad WebUSB approved, and says how it went', async () => {
    const on = setups();
    const device = reporting(on, 'webhid:0');
    usb.devices.push(device);
    on.opened('webhid:0');
    expect(latest('webhid:0')).toEqual({ phase: 'looking' });
    // Watched a tenth of a second first.
    await wait(99);
    expect(usb.asked).toBe(0);
    await wait(1);
    expect(latest('webhid:0')).toEqual({ phase: 'running' });
    await wait(100);
    expect(device.written).toEqual(requests);
    expect(latest('webhid:0')).toEqual({
      phase: 'done',
      outcome: { answered: 17, requests: 17, unanswered: [], reported: true, after: '0x03 0x0D' }
    });
    expect(phases('webhid:0')).toEqual(['looking', 'running', 'done']);
    // Closed, which releases interface 1, so another program can reach it.
    expect(device.opened).toBe(false);
    expect(device.claimed).toEqual([]);
  });

  it('gives the pad that reports the sticks’ calibration its reads gave, as its first report comes', async () => {
    const on = setups();
    const device = reporting(on, 'webhid:0');
    // The factory's calibrations of a pad's sticks, from ndeadly's notes.
    device.put(0x130a8, 'b367832e665e3a065f');
    device.put(0x130e8, '2c0884d165632a2662');
    let first: [DeviceId, number[][]][] | undefined;
    device.onStart = () =>
      setTimeout(() => {
        on.heard('webhid:0', clock * 1000);
        first = [...calibrated];
      }, 1);
    usb.devices.push(device);
    on.opened('webhid:0');
    await wait(300);
    const sticks = [
      [377, 1971, 3553],
      [582, 2102, 3612],
      [514, 2092, 3581],
      [542, 2112, 3702]
    ];
    expect(first).toEqual([['webhid:0', sticks]]);
    // Once, with nothing read since.
    expect(calibrated).toEqual([['webhid:0', sticks]]);
  });

  it('gives no calibration where its memory holds none', async () => {
    const on = setups();
    usb.devices.push(reporting(on, 'webhid:0'));
    on.opened('webhid:0');
    await wait(300);
    expect(latest('webhid:0')).toMatchObject({ phase: 'done', outcome: { reported: true } });
    expect(calibrated).toEqual([]);
  });

  it('sets up no pad that reports while it is watched, but reads its memory alone', async () => {
    const on = setups();
    const device = new FakeUsbDevice();
    device.put(0x130a8, 'b367832e665e3a065f');
    device.put(0x130e8, '2c0884d165632a2662');
    usb.devices.push(device);
    on.opened('webhid:0');
    await wait(5);
    on.heard('webhid:0', clock * 1000);
    await wait(200);
    expect(phases('webhid:0')).toEqual(['looking', 'reporting', 'reporting', 'reporting']);
    expect(latest('webhid:0')).toEqual({
      phase: 'reporting',
      read: {
        phase: 'done',
        outcome: { answered: 7, requests: 7, unanswered: [], reported: true }
      }
    });
    // The reads alone, the requests whose command is 0x02, which set nothing; then closed.
    expect(device.written).toEqual(requests.filter((request) => request.startsWith('02')));
    expect(device.opened).toBe(false);
    expect(calibrated).toEqual([
      [
        'webhid:0',
        [
          [377, 1971, 3553],
          [582, 2102, 3612],
          [514, 2092, 3581],
          [542, 2112, 3702]
        ]
      ]
    ]);
    // Once is enough.
    on.retry();
    await wait(50);
    expect(device.written).toHaveLength(7);
  });

  it('reads the memory of a pad set up already once WebUSB approves it', async () => {
    const on = setups();
    on.opened('webhid:0');
    await wait(5);
    on.heard('webhid:0', clock * 1000);
    await wait(200);
    expect(latest('webhid:0')).toEqual({ phase: 'reporting' });
    const device = new FakeUsbDevice();
    usb.devices.push(device);
    on.retry();
    await wait(100);
    expect(device.written).toHaveLength(7);
    expect(latest('webhid:0')).toMatchObject({ phase: 'reporting', read: { phase: 'done' } });
  });

  it('reads no memory where it cannot tell which pad through WebUSB is the one reporting', async () => {
    // Two approved through WebUSB, and one open through WebHID.
    const on = setups();
    usb.devices.push(new FakeUsbDevice(), new FakeUsbDevice());
    on.opened('webhid:0');
    await wait(5);
    on.heard('webhid:0', clock * 1000);
    await wait(200);
    expect(phases('webhid:0')).toEqual(['looking', 'reporting']);
    // One approved, and two open through WebHID, both reporting.
    usb.devices.splice(1);
    on.opened('webhid:1');
    await wait(5);
    on.heard('webhid:1', clock * 1000);
    await wait(200);
    expect(phases('webhid:1')).toEqual(['looking', 'reporting']);
    expect(usb.devices.flatMap((device) => device.written)).toEqual([]);
  });

  it('says where the reads alone failed, leaves the pad reporting, and reads it again when asked', async () => {
    const on = setups();
    const device = new FakeUsbDevice();
    device.refuseClaim = true;
    usb.devices.push(device);
    on.opened('webhid:0');
    await wait(5);
    on.heard('webhid:0', clock * 1000);
    // Refused, and written once more a second later before the failure is said, the pad being
    // read meanwhile.
    await wait(50);
    expect(device.claims).toBe(1);
    expect(latest('webhid:0')).toEqual({ phase: 'reporting', read: { phase: 'running' } });
    await wait(940);
    expect(device.claims).toBe(1);
    await wait(60);
    expect(device.claims).toBe(2);
    expect(latest('webhid:0')).toEqual({
      phase: 'reporting',
      read: {
        phase: 'failed',
        at: 'claim',
        call: 'claimInterface(1)',
        error: 'NetworkError: Unable to claim interface.'
      }
    });
    expect(calibrated).toEqual([]);
    expect(on.reaches('webhid:0')).toBe(false);
    // Let go by whatever held it, and asked again: read, and known through WebUSB from then on.
    device.refuseClaim = false;
    on.retry();
    await wait(100);
    expect(latest('webhid:0')).toMatchObject({ phase: 'reporting', read: { phase: 'done' } });
    expect(device.written).toHaveLength(7);
    expect(on.reaches('webhid:0')).toBe(true);
  });

  it('writes reads alone that failed once more a second later, saying nothing of the failure where they are answered', async () => {
    const on = setups();
    const device = new FakeUsbDevice();
    device.put(0x130a8, 'b367832e665e3a065f');
    device.refuseClaim = true;
    usb.devices.push(device);
    on.opened('webhid:0');
    await wait(5);
    on.heard('webhid:0', clock * 1000);
    await wait(50);
    // Let go meanwhile by whatever held it, as another tab setting the pad's lights does.
    device.refuseClaim = false;
    await wait(1000);
    expect(device.claims).toBe(2);
    // Reporting, its reads under way as each run starts, then read.
    expect(told.filter(([id]) => id === 'webhid:0').map(([, state]) => state)).toEqual([
      { phase: 'looking' },
      { phase: 'reporting' },
      { phase: 'reporting', read: { phase: 'running' } },
      { phase: 'reporting', read: { phase: 'running' } },
      {
        phase: 'reporting',
        read: {
          phase: 'done',
          outcome: { answered: 7, requests: 7, unanswered: [], reported: true }
        }
      }
    ]);
    expect(calibrated).toHaveLength(1);
    expect(on.reaches('webhid:0')).toBe(true);
    // A failure later gets its own second try: asked again, refused twice, then said.
    device.refuseClaim = true;
    on.closed('webhid:0');
    on.opened('webhid:1');
    await wait(5);
    on.heard('webhid:1', clock * 1000);
    await wait(50);
    expect(latest('webhid:1')).toEqual({ phase: 'reporting', read: { phase: 'running' } });
    await wait(1000);
    expect(latest('webhid:1')).toMatchObject({ phase: 'reporting', read: { phase: 'failed' } });
    expect(device.claims).toBe(4);
  });

  it('says at once that reads alone failed where interface 1 has no bulk endpoints', async () => {
    const on = setups();
    const device = new FakeUsbDevice();
    const [hid, setup] = CONFIGURATION.interfaces;
    device.configuration = {
      ...CONFIGURATION,
      interfaces: [hid, { ...setup, alternate: { ...setup.alternate, endpoints: [] } }]
    };
    usb.devices.push(device);
    on.opened('webhid:0');
    await wait(5);
    on.heard('webhid:0', clock * 1000);
    await wait(50);
    expect(latest('webhid:0')).toEqual({
      phase: 'reporting',
      read: { phase: 'failed', at: 'endpoints', call: '', error: '' }
    });
    await wait(1100);
    expect(device.claims).toBe(1);
  });

  it('reads no memory again for a pad gone while its reads wait to be written once more', async () => {
    const on = setups();
    const device = new FakeUsbDevice();
    device.refuseClaim = true;
    usb.devices.push(device);
    on.opened('webhid:0');
    await wait(5);
    on.heard('webhid:0', clock * 1000);
    await wait(50);
    on.closed('webhid:0');
    device.refuseClaim = false;
    await wait(1100);
    expect(device.claims).toBe(1);
    expect(device.written).toEqual([]);
    expect(latest('webhid:0')).toBeUndefined();
  });

  it('waits for WebUSB’s approval, and sets the pad up once the page says one came', async () => {
    const on = setups();
    on.opened('webhid:0');
    await wait(100);
    expect(latest('webhid:0')).toEqual({ phase: 'approval' });
    usb.devices.push(reporting(on, 'webhid:0'));
    on.retry();
    await wait(100);
    expect(latest('webhid:0')).toMatchObject({ phase: 'done', outcome: { reported: true } });
  });

  it('sets up a pad WebUSB connects with an approval it kept', async () => {
    const on = setups();
    on.opened('webhid:0');
    await wait(100);
    expect(latest('webhid:0')).toEqual({ phase: 'approval' });
    usb.connect(reporting(on, 'webhid:0'));
    await wait(100);
    expect(latest('webhid:0')).toMatchObject({ phase: 'done', outcome: { reported: true } });
  });

  it('says where a setup failed, closes the pad, and tries it again only when asked', async () => {
    const on = setups();
    const device = reporting(on, 'webhid:0');
    device.refuseClaim = true;
    usb.devices.push(device);
    on.opened('webhid:0');
    await wait(100);
    expect(latest('webhid:0')).toEqual({
      phase: 'failed',
      at: 'claim',
      call: 'claimInterface(1)',
      error: 'NetworkError: Unable to claim interface.'
    });
    expect(device.opened).toBe(false);
    // Another pad of the model connecting tries none of those tried.
    usb.dispatchEvent(new Event('connect'));
    await wait(10);
    expect(phases('webhid:0').at(-1)).toBe('failed');
    expect(device.written).toEqual([]);
    // Asked again, once whatever held it let go.
    device.refuseClaim = false;
    on.retry();
    await wait(100);
    expect(latest('webhid:0')).toMatchObject({ phase: 'done', outcome: { reported: true } });
  });

  it('says a pad still sends nothing a second after its setup, and sets it up again when asked', async () => {
    const on = setups();
    const device = new FakeUsbDevice();
    usb.devices.push(device);
    on.opened('webhid:0');
    await wait(150);
    expect(latest('webhid:0')).toEqual({ phase: 'running' });
    await wait(1000);
    expect(latest('webhid:0')).toEqual({
      phase: 'done',
      outcome: { answered: 17, requests: 17, unanswered: [], reported: false }
    });
    expect(device.opened).toBe(false);
    on.retry();
    await wait(10);
    expect(latest('webhid:0')).toEqual({ phase: 'running' });
    expect(device.written[17]).toBe(requests[0]);
  });

  it('gives a request no reply waits for past a tenth of a second, and goes on', async () => {
    const on = setups();
    const device = reporting(on, 'webhid:0');
    device.answers = false;
    usb.devices.push(device);
    on.opened('webhid:0');
    await wait(100 + 17 * 100 + 5);
    expect(device.written).toEqual(requests);
    expect(latest('webhid:0')).toMatchObject({
      phase: 'done',
      outcome: { answered: 0, requests: 17, reported: true, after: '0x03 0x0D' }
    });
  });

  it('cannot set a pad up where there is no WebUSB, or where it refuses', async () => {
    const without = setups({});
    without.opened('webhid:0');
    await wait(100);
    expect(latest('webhid:0')).toEqual({ phase: 'unavailable' });

    usb.refuse = true;
    const refused = setups();
    refused.opened('webhid:1');
    await wait(100);
    expect(latest('webhid:1')).toEqual({ phase: 'unavailable' });
  });

  it('gives the setup’s outcome to the pad that reported, and has the other wait for its own', async () => {
    const on = setups();
    usb.devices.push(reporting(on, 'webhid:1'));
    on.opened('webhid:0');
    on.opened('webhid:1');
    await wait(100);
    expect(latest('webhid:0')).toEqual({ phase: 'running' });
    expect(latest('webhid:1')).toEqual({ phase: 'running' });
    await wait(100);
    expect(latest('webhid:1')).toMatchObject({ phase: 'done', outcome: { reported: true } });
    expect(latest('webhid:0')).toEqual({ phase: 'approval' });
    // A second pad approved sets the other up.
    usb.connect(reporting(on, 'webhid:0'));
    await wait(100);
    expect(latest('webhid:0')).toMatchObject({ phase: 'done', outcome: { reported: true } });
  });

  it('sets the player lights of a pad it set up through the same pad, by their command alone', async () => {
    const on = setups();
    const device = reporting(on, 'webhid:0');
    usb.devices.push(device);
    on.opened('webhid:0');
    // Not known through WebUSB before its setup: nothing sets them.
    expect(on.reaches('webhid:0')).toBe(false);
    expect(await on.lights('webhid:0', 0b0001)).toBe(false);
    await wait(200);
    expect(latest('webhid:0')).toMatchObject({ phase: 'done' });
    // Known from its first report, as the reader declares it.
    expect(reached).toEqual(['webhid:0']);
    expect(on.reaches('webhid:0')).toBe(true);
    const took = on.lights('webhid:0', 0b1010);
    await wait(10);
    expect(await took).toBe(true);
    expect(device.written.slice(requests.length)).toEqual([lightsOf(0b1010)]);
    // Closed again, so another program can reach it; and its setup's state left as it was.
    expect(device.opened).toBe(false);
    expect(latest('webhid:0')).toMatchObject({ phase: 'done' });
  });

  it('sets the lights of a pad whose memory it read alone, and of none it cannot tell apart', async () => {
    const on = setups();
    const device = new FakeUsbDevice();
    usb.devices.push(device);
    on.opened('webhid:0');
    await wait(5);
    on.heard('webhid:0', clock * 1000);
    await wait(200);
    expect(reached).toEqual(['webhid:0']);
    const took = on.lights('webhid:0', 0b1111);
    await wait(10);
    expect(await took).toBe(true);
    expect(device.written.at(-1)).toBe(lightsOf(0b1111));
    // A second pad of the model, which no reads were written to, since the two cannot be told
    // apart through WebHID.
    on.opened('webhid:1');
    await wait(5);
    on.heard('webhid:1', clock * 1000);
    await wait(200);
    expect(on.reaches('webhid:1')).toBe(false);
    expect(await on.lights('webhid:1', 0b0001)).toBe(false);
    expect(device.written).toHaveLength(8);
  });

  it('writes the latest lights asked while a write is under way, after it, and says so to each ask', async () => {
    const on = setups();
    const device = reporting(on, 'webhid:0');
    usb.devices.push(device);
    on.opened('webhid:0');
    await wait(200);
    const first = on.lights('webhid:0', 0b0001);
    await wait(1);
    const [second, third] = [on.lights('webhid:0', 0b1010), on.lights('webhid:0', 0)];
    await wait(20);
    expect(await Promise.all([first, second, third])).toEqual([true, true, true]);
    expect(device.written.slice(requests.length)).toEqual([lightsOf(0b0001), lightsOf(0)]);
  });

  it('says a pad that did not answer, or could not be reached, did not take its lights', async () => {
    const on = setups();
    const device = reporting(on, 'webhid:0');
    usb.devices.push(device);
    on.opened('webhid:0');
    await wait(200);
    device.answers = false;
    const unanswered = on.lights('webhid:0', 0b0001);
    await wait(99);
    expect(device.opened).toBe(true);
    await wait(2);
    expect(await unanswered).toBe(false);
    expect(device.opened).toBe(false);
    device.refuseClaim = true;
    const refused = on.lights('webhid:0', 0b0001);
    await wait(10);
    expect(await refused).toBe(false);
    // Gone, it is forgotten.
    on.closed('webhid:0');
    expect(on.reaches('webhid:0')).toBe(false);
    expect(await on.lights('webhid:0', 0b0001)).toBe(false);
  });

  it('forgets a pad that goes, and stops with the pad its setup had open closed', async () => {
    const on = setups();
    const device = new FakeUsbDevice();
    usb.devices.push(device);
    on.opened('webhid:0');
    on.opened('webhid:1');
    on.closed('webhid:1');
    expect(latest('webhid:1')).toBeUndefined();
    expect(phases('webhid:1')).toEqual(['looking', undefined]);
    await wait(105);
    expect(device.opened).toBe(true);
    await on.stop();
    expect(device.opened).toBe(false);
    const before = told.length;
    await wait(2000);
    expect(told).toHaveLength(before);
  });
});
