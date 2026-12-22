import { readFileSync } from 'node:fs';
import { crc32 } from 'node:zlib';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { HELP } from './help-words';

// WebHID beside the Gamepad API, chosen pad by pad: each pad shows once, through the source chosen
// for it, its two readings linked by their ids or by a press seen through both. One test uses Chromium's own WebHID, with no device, to check the worker loads
// from the built site and reads there. The others fake WebHID in the page, with devices that send
// reports when the test says, and take workers away, since a worker would see the browser's real
// WebHID rather than the fake: the page then reads with the same code, as it does in a browser
// whose workers lack WebHID.

interface FakeHid {
  /** The filters each picker was opened with. */
  filters: Record<string, number>[][];
  /** Whether the next picker is cancelled, approving nothing. */
  cancel: boolean;
  /** The one device the fake user picks in the next picker, by its product name, where the picker
   * lists it: a real picker approves one device, which matters where it lists every gamepad. */
  only: string | undefined;
  /** The output reports written to the fake device of that product name, as id and bytes. */
  sent(name: string): [number, number[]][];
  /** Sends an input report from the fake device of that product name. */
  report(name: string, id: number, bytes: number[]): void;
  forgotten(name: string): boolean;
  /** Has the fake DualSense declare Bluetooth's reports, before it is opened. */
  bluetooth(): void;
  /** Plugs in an Xbox pad on Windows' Xbox driver, so the pickers offer the device Windows makes
   * for it. */
  xbox(): void;
  /** Plugs in a pad in its XInput mode on Windows' Xbox 360 driver, so the pickers offer the
   * device Windows makes for it, at the pad's own ids. */
  xbox360(): void;
  /** Plugs in a pad that speaks the Xbox 360 protocol at Microsoft's ids, as a Mac presents it:
   * with the pad's own report. */
  xbox360Mac(): void;
  /** The feature reports read from the fake device of that product name, by id. */
  featureReads(name: string): number[];
  /** Has the fake device of that product name start sending a report once a feature report is
   * read, as a Bluetooth pad switching to its full report does. */
  switchOn(name: string, feature: number, id: number, bytes: number[]): void;
  /** Has the fake device of that product name refuse every output report from now on, as a pad
   * whose link fails does. */
  refuse(name: string): void;
  /** Takes the fake device of that product name away, or brings it back, as a Bluetooth pad whose
   * link drops for a moment goes and comes. */
  unplug(name: string): void;
  plug(name: string): void;
  /** Has the fake device of that product name send nothing until its next report, with no
   * disconnect, as a DualSense on a Mac can pause. */
  quiet(name: string): void;
}

type Fakes = {
  fakeHid: FakeHid;
  fakePad: {
    /** Plugs in a standard pad at `slot`, named `id`, the DualSense unless another is named,
     * with four axes and 18 buttons, or as many as given. */
    connect(slot?: number, id?: string, axes?: number, buttons?: number): void;
    press(slot: number, index: number, down: boolean): void;
  };
};

const DUALSENSE = 'DualSense Wireless Controller';
const BOARD = 'GP2040-CE (Generic)';
const MAYFLASH = 'Mayflash Magic NS';
const GENERIC = 'Generic Pad';
const DINPUT = 'DirectInput Pad';
const VENDOR = 'Vendor Pad';
const DS4 = 'Wireless Controller';
const PANTHERA = 'GP2040-CE (PS4)';
const PRO = 'Pro Controller';
const XBOX = 'Controller (Xbox One For Windows)';
/** How Chrome on Windows lists a wired Xbox pad through the Gamepad API. */
const XINPUT = 'Xbox 360 Controller (XInput STANDARD GAMEPAD)';
/** The device Windows makes for a GameSir G7 Pro 8K in its XInput mode, on its Xbox 360 driver,
 * as its maker named it. */
const XBOX_360 = 'Controller (Xbox 360 Controller for Windows)';

/** A report of a generic pad's descriptor below: the buttons held, by their bit, then the hat,
 * centred at 8, in a byte of its own, then its axes, each a byte. */
function generic(buttonBytes: number, held: number[] = [], hat = 8, axes = [128, 128, 128, 128]) {
  const bytes = [...new Array<number>(buttonBytes).fill(0), hat, ...axes];
  for (const bit of held) bytes[bit >> 3] |= 1 << (bit & 7);
  return bytes;
}
/** GP2040-CE's report: 32 buttons, the hat, then X, Y, Z and Rz. */
const board = (held?: number[], hat?: number, axes?: number[]) => generic(4, held, hat, axes);

/** The report of the device Windows makes for every Xbox pad on its driver, as the fake below
 * declares it: 10 buttons in two bytes, the hat, then X, Y, Z, Rx and Ry, both triggers on Z, at
 * rest in its middle, the left trigger pulling it up and the right down. */
const xbox = (held?: number[], hat?: number, z = 128) =>
  generic(2, held, hat, [128, 128, z, 128, 128]);

/** The report Windows writes for a pad on its Xbox 360 driver, as WebHID gave it for three pads:
 * X, Y, Rx, Ry and Z at 16 bits, both triggers on Z, at rest in its middle, the left trigger
 * pulling it up; then ten buttons, the hat, centred at 0, and padding, in 14 bytes. */
function xbox360(held: number[] = [], z = 0x8000): number[] {
  const bytes = new Array<number>(14).fill(0);
  [0x8000, 0x8000, 0x8000, 0x8000, z].forEach((value, i) => {
    bytes[2 * i] = value & 0xff;
    bytes[2 * i + 1] = value >> 8;
  });
  for (const button of held) bytes[(80 + button) >> 3] |= 1 << ((80 + button) & 7);
  return bytes;
}

/** The device a Mac presents for a Beitong A1N2 in its XInput mode, at Microsoft's ids. */
const XBOX_360_MAC = 'BEITONG A1N2 XINPUT GAMEPAD ';

/** The Xbox 360 controller's own report as Chrome on a Mac passes it on, without the 0 it opens
 * with, in 19 bytes: its length, the buttons held, by their bit in its two bytes of them, the
 * triggers, and the sticks at rest but for the left stick's y. */
function xbox360Mac(held: number[] = [], lt = 0, rt = 0, leftY = 0): number[] {
  const bytes = new Array<number>(19).fill(0);
  bytes[0] = 0x14;
  for (const bit of held) bytes[1 + (bit >> 3)] |= 1 << (bit & 7);
  [bytes[3], bytes[4]] = [lt, rt];
  [bytes[7], bytes[8]] = [leftY & 0xff, (leftY >> 8) & 0xff];
  return bytes;
}

/** A DualShock 4's report 0x01 over USB, as its descriptor declares it: X, Y, Z and Rz, the hat,
 * then 14 buttons from bit 36, a counter, Rx and Ry, and 54 bytes of its own, which its decoder
 * reads as the motion sensors, the battery and the touchpad. Here lying flat, 1 g on the
 * accelerometer's y, the battery at 6 and discharging, and no finger on the touchpad, or `finger`
 * as its first contact's four bytes. */
function ds4(held: number[] = [], hat = 8, triggers = [0, 0], finger = [0x80, 0, 0, 0]): number[] {
  const bytes = [128, 128, 128, 128, hat, 0, 0, ...triggers, ...new Array<number>(54).fill(0)];
  for (const button of held) bytes[(36 + button) >> 3] |= 1 << ((36 + button) & 7);
  bytes[21] = 0x20;
  bytes[29] = 0x06;
  bytes[32] = 1;
  bytes.splice(34, 4, ...finger);
  bytes[38] = 0x80;
  return bytes;
}

/** A Switch Pro Controller's full report 0x30 over USB: the timer, the battery charging on its
 * cable, its three button bytes, `buttons`, both sticks at 2048, the rumble's byte, and three
 * motion samples of the pad lying flat, 1 g on the sensors' z, up out of its face. */
function pro(buttons = [0, 0, 0]): number[] {
  const sample = [0, 0, 0, 0, 0x00, 0x10, 0, 0, 0, 0, 0, 0];
  const bytes = [0, 0x91, ...buttons, 0x00, 0x08, 0x80, 0x00, 0x08, 0x80, 0x0c];
  return [...bytes, ...sample, ...sample, ...sample, ...new Array<number>(15).fill(0)];
}

/** A DualSense's USB report: sticks centred, the hat centred, and `set` applied on top. */
function usbReport(set: Record<number, number> = {}): number[] {
  const bytes = new Array<number>(63).fill(0);
  bytes.splice(0, 4, 128, 128, 128, 128);
  bytes[7] = 0x08;
  for (const [at, value] of Object.entries(set)) bytes[Number(at)] = value;
  return bytes;
}

/** A Bluetooth DualSense's reduced report, at rest. */
const REDUCED = [128, 128, 128, 128, 0x08, 0, 0, 0, 0];

/** A Bluetooth DualSense's full report 0x31: a byte, the USB report's body with no finger on the
 * touchpad and `set` on top, and the CRC-32 its decoder checks, over 0xA1, the id and the rest. */
function fullReport(set: Record<number, number> = {}): number[] {
  const bytes = new Array<number>(77).fill(0);
  bytes.splice(1, 63, ...usbReport({ 32: 0x80, 36: 0x80, ...set }));
  const crc = crc32(Uint8Array.from([0xa1, 0x31, ...bytes.slice(0, 73)]));
  bytes.splice(73, 4, crc & 0xff, (crc >>> 8) & 0xff, (crc >>> 16) & 0xff, crc >>> 24);
  return bytes;
}

/** Fakes WebHID with devices the pickers can offer: a DualSense over USB; generic pads read through
 * their descriptors, a GP2040-CE board in its Generic HID mode, which its record names, Mayflash's
 * Magic NS, which SDL_GameControllerDB names, and a pad nothing names; and a pad whose descriptor
 * gives padbench nothing to read. And a Gamepad API that shows the DualSense as Chrome does. */
async function fakeWebHid(page: Page): Promise<void> {
  await page.addInitScript(() => {
    type Collection = {
      usagePage: number;
      usage: number;
      inputReports: unknown[];
      outputReports?: unknown[];
    };
    class FakeDevice extends EventTarget {
      opened = false;
      forgotten = false;
      sent: [number, number[]][] = [];
      featureReads: number[] = [];
      onFeature: ((id: number) => void) | undefined;
      refusing = false;
      /** The latest report sent, which a DualSense sends again every 4 ms while it is open, as a
       * real one reports all the time, even at rest. */
      latest: [id: number, bytes: number[]] | undefined;
      repeat: ReturnType<typeof setInterval> | undefined;
      constructor(
        readonly vendorId: number,
        readonly productId: number,
        readonly productName: string,
        readonly collections: Collection[]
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
        approved.splice(approved.indexOf(this), 1);
      }
      async receiveFeatureReport(id: number) {
        this.featureReads.push(id);
        this.onFeature?.(id);
        return new DataView(new ArrayBuffer(41));
      }
      async sendReport(id: number, data: Uint8Array) {
        if (this.refusing) throw new DOMException('Failed to write the report.', 'NotAllowedError');
        this.sent.push([id, Array.from(data)]);
        if (this.productName === 'Pro Controller') this.answer(id, data);
      }
      /** What a Pro Controller's player lights show, as the byte it answers their read with:
       * the first lit, as Chrome's handshake leaves it. */
      lights = 0x01;
      /** Answers a Pro Controller as a genuine one does, a moment after each write: each USB
       * command but no timeout in report 0x81, and each subcommand in report 0x21: a read of its
       * memory with blank bytes but its colours, a black pad's with its grips'; its player
       * lights, which setting them sets; and the rest taken. */
      answer(id: number, data: Uint8Array) {
        const head = [0, 0x91, 0, 0, 0, 0x00, 0x08, 0x80, 0x00, 0x08, 0x80, 0x0c];
        const memory: Record<number, number[]> = {
          0x6050: [50, 50, 50, 230, 230, 230, 30, 30, 30, 40, 40, 40],
          0x601b: [2]
        };
        let reply: [number, number[]] | undefined;
        if (id === 0x80 && data[0] !== 0x04) reply = [0x81, [data[0]]];
        else if (id === 0x01 && data[9] === 0x10) {
          const address = data[10] | (data[11] << 8);
          const bytes = memory[address] ?? new Array<number>(data[14]).fill(0xff);
          reply = [0x21, [...head, 0x90, 0x10, ...data.subarray(10, 15), ...bytes]];
        } else if (id === 0x01 && data[9] === 0x31) {
          reply = [0x21, [...head, 0xb0, 0x31, this.lights]];
        } else if (id === 0x01) {
          if (data[9] === 0x30) this.lights = data[10];
          reply = [0x21, [...head, 0x80, data[9]]];
        }
        if (!reply) return;
        const [replyId, bytes] = reply;
        setTimeout(() => {
          const event = new Event('inputreport');
          const padded = Uint8Array.from([
            ...bytes,
            ...new Array<number>(63 - bytes.length).fill(0)
          ]);
          Object.defineProperties(event, {
            device: { value: this },
            reportId: { value: replyId },
            data: { value: new DataView(padded.buffer) }
          });
          this.dispatchEvent(event);
        }, 2);
      }
    }
    const report = (id: number, bytes: number) => ({
      reportId: id,
      items: [{ reportSize: 8, reportCount: bytes }]
    });
    const gamepad = (bytes: number, id = 1, output?: [id: number, bytes: number]) => [
      {
        usagePage: 1,
        usage: 5,
        inputReports: [report(id, bytes)],
        ...(output && { outputReports: [report(...output)] })
      }
    ];
    // Items as Chromium gives them, with their usages, for the generic pads.
    const field = (size: number, count: number, rest: object) => ({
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
    const buttons = (count: number) =>
      field(1, count, { usageMinimum: 0x9_0001, usageMaximum: 0x9_0000 + count });
    const hat = [
      field(4, 1, { usages: [0x1_0039], logicalMaximum: 7, hasNull: true }),
      field(4, 1, { isConstant: true, isArray: true })
    ];
    const axes = (usages: number[]) => field(8, usages.length, { usages, logicalMaximum: 255 });
    const descriptor = (...items: object[]) => [
      { usagePage: 1, usage: 5, inputReports: [{ reportId: 0, items }] }
    ];
    const [x, y, z, rz] = [0x1_0030, 0x1_0031, 0x1_0032, 0x1_0035];
    const [rx, ry] = [0x1_0033, 0x1_0034];
    // A DualShock 4's descriptor, which every pad presenting its ids or the Razer Panthera's
    // copies.
    const ds4 = [
      {
        usagePage: 1,
        usage: 5,
        inputReports: [
          {
            reportId: 1,
            items: [
              axes([x, y, z, rz]),
              hat[0],
              buttons(14),
              field(6, 1, { usages: [0xff00_0020], logicalMaximum: 127 }),
              axes([0x1_0033, 0x1_0034]),
              field(8, 54, { usages: [0xff00_0021], logicalMaximum: 255 })
            ].map((item) => ({ ...item, reportId: 1 }))
          }
        ],
        outputReports: [report(0x05, 31)]
      }
    ];
    const available = [
      new FakeDevice(0x054c, 0x0ce6, 'DualSense Wireless Controller', gamepad(63, 1, [2, 47])),
      // GP2040-CE's Generic HID descriptor at its release v0.7.12.
      new FakeDevice(
        0x10c4,
        0x82c0,
        'GP2040-CE (Generic)',
        descriptor(buttons(32), ...hat, axes([x, y, z, rz]))
      ),
      new FakeDevice(
        0x0079,
        0x18d2,
        'Mayflash Magic NS',
        descriptor(buttons(16), ...hat, axes([x, y, z, rz]))
      ),
      new FakeDevice(0x1234, 0x0001, 'Generic Pad', descriptor(buttons(8), ...hat, axes([x, y]))),
      // Twelve buttons, padded to two bytes, a hat, and X, Y, Z and Rz, as many cheap pads are.
      new FakeDevice(
        0x1234,
        0x0003,
        'DirectInput Pad',
        descriptor(buttons(12), field(1, 4, { isConstant: true }), ...hat, axes([x, y, z, rz]))
      ),
      new FakeDevice(0x054c, 0x09cc, 'Wireless Controller', ds4),
      new FakeDevice(0x1532, 0x0401, 'GP2040-CE (PS4)', ds4),
      // A Pro Controller over USB, whose descriptor GP2040-CE's Switch Pro mode copies.
      new FakeDevice(0x057e, 0x2009, 'Pro Controller', [
        {
          usagePage: 1,
          usage: 4,
          inputReports: [report(0x21, 63), report(0x30, 63), report(0x81, 63)],
          outputReports: [report(0x01, 63), report(0x10, 63), report(0x80, 63)]
        }
      ]),
      new FakeDevice(0x1234, 0x5678, 'Vendor Pad', [
        {
          usagePage: 1,
          usage: 5,
          inputReports: [{ reportId: 0, items: [field(8, 8, { usages: [0xff00_0001] })] }]
        }
      ]),
      // HORI's Fighting Stick α at the ids SDL's lists give its PS4 mode, with the DualShock 4's
      // descriptor, which that mode copies.
      new FakeDevice(0x0f0d, 0x011c, 'HORI FIGHTING STICK α', ds4)
    ];
    // The device Windows makes for every Xbox pad on its driver, as WebHID opens it there, which
    // the pickers offer once a test plugs in an Xbox pad (see FakeHid.xbox).
    const xbox = new FakeDevice(
      0x045e,
      0x02ff,
      'Controller (Xbox One For Windows)',
      descriptor(buttons(10), field(1, 6, { isConstant: true }), ...hat, axes([x, y, z, rx, ry]))
    );
    // The device Windows makes for a pad on its Xbox 360 driver, as Chrome on Windows gave a
    // GameSir G7 Pro 8K's in its XInput mode: at the pad's own ids, with Windows' own report.
    const wide = (usage: number) => field(16, 1, { usages: [usage], logicalMaximum: -1 });
    const xbox360 = new FakeDevice(
      0x3537,
      0x10b7,
      'Controller (Xbox 360 Controller for Windows)',
      descriptor(
        ...[x, y, rx, ry, z].map(wide),
        field(1, 10, { usageMinimum: 0x9_0001, usageMaximum: 0x9_000a, logicalMaximum: 0 }),
        field(4, 1, { usages: [0x1_0039], logicalMinimum: 1, logicalMaximum: 8, hasNull: true }),
        field(18, 1, { logicalMaximum: 0, isConstant: true, isArray: true })
      )
    );
    // The device Chrome on a Mac gave for a Beitong A1N2 in its XInput mode: the Xbox 360
    // controller's own report, declared in 20 bytes.
    const signed = { logicalMinimum: -32768, logicalMaximum: 32767 };
    const xbox360Mac = new FakeDevice(
      0x045e,
      0x028e,
      'BEITONG A1N2 XINPUT GAMEPAD ',
      descriptor(
        field(8, 2, { usages: [0x1_003f, 0x1_003b], isConstant: true, isArray: true }),
        field(1, 4, { usageMinimum: 0x9_000c, usageMaximum: 0x9_000f }),
        field(1, 4, { usages: [0x9_0009, 0x9_000a, 0x9_0007, 0x9_0008] }),
        field(1, 3, { usages: [0x9_0005, 0x9_0006, 0x9_000b] }),
        field(1, 1, { isConstant: true, isArray: true }),
        field(1, 4, { usageMinimum: 0x9_0001, usageMaximum: 0x9_0004 }),
        field(8, 2, { usages: [z, rz], logicalMaximum: 255 }),
        field(16, 2, { usages: [x, y], ...signed }),
        field(16, 2, { usages: [rx, ry], ...signed }),
        field(8, 6, { ...signed, isConstant: true, isArray: true })
      )
    );
    const approved: FakeDevice[] = [];
    const filters: Record<string, number>[][] = [];
    const matches = (device: FakeDevice, filter: Record<string, number>) =>
      (filter.vendorId === undefined || filter.vendorId === device.vendorId) &&
      (filter.productId === undefined || filter.productId === device.productId) &&
      (filter.usagePage === undefined ||
        device.collections.some(
          (c) => c.usagePage === filter.usagePage && c.usage === filter.usage
        ));

    const hid = Object.assign(new EventTarget(), {
      getDevices: async () => [...approved],
      // The fake user picks every device the picker lists, unless told to cancel it.
      requestDevice: async (options: { filters: Record<string, number>[] }) => {
        filters.push(options.filters);
        const fake = (window as unknown as Fakes).fakeHid;
        if (fake.cancel) {
          fake.cancel = false;
          return [];
        }
        const only = fake.only;
        fake.only = undefined;
        const picked = available.filter(
          (d) =>
            options.filters.some((f) => matches(d, f)) &&
            (only === undefined || d.productName === only)
        );
        for (const device of picked) if (!approved.includes(device)) approved.push(device);
        return picked;
      }
    });
    Object.defineProperty(Navigator.prototype, 'hid', { configurable: true, get: () => hid });
    // A worker would see the browser's own WebHID, not this one.
    Object.defineProperty(window, 'Worker', { configurable: true, value: undefined });

    const byName = (name: string) => available.find((d) => d.productName === name)!;
    const withDevice = (type: string, device: FakeDevice) => {
      const event = new Event(type);
      Object.defineProperty(event, 'device', { value: device });
      return event;
    };
    (window as unknown as Fakes).fakeHid = {
      filters,
      cancel: false,
      only: undefined,
      report(name, id, bytes) {
        const device = byName(name);
        const send = (reportId: number, data: number[]) => {
          const event = new Event('inputreport');
          Object.defineProperties(event, {
            device: { value: device },
            reportId: { value: reportId },
            data: { value: new DataView(Uint8Array.from(data).buffer) }
          });
          device.dispatchEvent(event);
        };
        send(id, bytes);
        if (device.vendorId !== 0x054c) return;
        device.latest = [id, bytes];
        device.repeat ??= setInterval(() => {
          if (device.opened && device.latest) send(...device.latest);
        }, 4);
      },
      forgotten: (name) => byName(name).forgotten,
      sent: (name) => byName(name).sent,
      featureReads: (name) => byName(name).featureReads,
      refuse: (name) => void (byName(name).refusing = true),
      unplug: (name) => hid.dispatchEvent(withDevice('disconnect', byName(name))),
      plug: (name) => hid.dispatchEvent(withDevice('connect', byName(name))),
      quiet: (name) => void (byName(name).latest = undefined),
      switchOn(name, feature, id, bytes) {
        byName(name).onFeature = (read) => {
          if (read === feature) (window as unknown as Fakes).fakeHid.report(name, id, bytes);
        };
      },
      xbox() {
        if (!available.includes(xbox)) available.push(xbox);
      },
      xbox360() {
        if (!available.includes(xbox360)) available.push(xbox360);
      },
      xbox360Mac() {
        if (!available.includes(xbox360Mac)) available.push(xbox360Mac);
      },
      bluetooth() {
        const device = byName('DualSense Wireless Controller');
        Object.defineProperty(device, 'collections', {
          value: [
            {
              usagePage: 1,
              usage: 5,
              inputReports: [report(1, 9), report(0x31, 77)],
              outputReports: [report(0x31, 77)]
            }
          ]
        });
      }
    };

    // The Gamepad API's view of the same DualSense, as Chrome names it.
    const slots: unknown[] = [null, null, null, null];
    Object.defineProperty(Navigator.prototype, 'getGamepads', {
      configurable: true,
      // A new array each call, as every browser gives.
      value: () => [...slots]
    });
    (window as unknown as Fakes).fakePad = {
      connect(
        slot = 0,
        id = 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
        axes = 4,
        buttons = 18
      ) {
        const pad = {
          id,
          index: slot,
          connected: true,
          mapping: 'standard',
          timestamp: 0,
          axes: new Array<number>(axes).fill(0),
          buttons: Array.from({ length: buttons }, () => ({
            pressed: false,
            touched: false,
            value: 0
          }))
        };
        // The actuator a test gave the page, where it gave one, as a browser gives a pad it can
        // rumble one from the start.
        const actuator = (window as unknown as { actuator?: unknown }).actuator;
        if (actuator) Object.assign(pad, { vibrationActuator: actuator });
        slots[slot] = pad;
        const event = new Event('gamepadconnected');
        Object.defineProperty(event, 'gamepad', { value: pad });
        window.dispatchEvent(event);
      },
      press(slot, index, down) {
        const pad = slots[slot] as { buttons: unknown[]; timestamp: number };
        pad.buttons[index] = { pressed: down, touched: down, value: down ? 1 : 0 };
        pad.timestamp = performance.now();
      }
    };
  });
}

function fakeHid(page: Page) {
  return {
    report: (name: string, id: number, bytes: number[]) =>
      page.evaluate(
        ([name, id, bytes]) => (window as unknown as Fakes).fakeHid.report(name, id, bytes),
        [name, id, bytes] as const
      ),
    filters: () => page.evaluate(() => (window as unknown as Fakes).fakeHid.filters),
    forgotten: (name: string) =>
      page.evaluate((name) => (window as unknown as Fakes).fakeHid.forgotten(name), name),
    sent: (name: string) =>
      page.evaluate((name) => (window as unknown as Fakes).fakeHid.sent(name), name),
    bluetooth: () => page.evaluate(() => (window as unknown as Fakes).fakeHid.bluetooth()),
    featureReads: (name: string) =>
      page.evaluate((name) => (window as unknown as Fakes).fakeHid.featureReads(name), name),
    switchOn: (name: string, feature: number, id: number, bytes: number[]) =>
      page.evaluate(
        ([name, feature, id, bytes]) =>
          (window as unknown as Fakes).fakeHid.switchOn(name, feature, id, bytes),
        [name, feature, id, bytes] as const
      ),
    refuse: (name: string) =>
      page.evaluate((name) => (window as unknown as Fakes).fakeHid.refuse(name), name),
    unplug: (name: string) =>
      page.evaluate((name) => (window as unknown as Fakes).fakeHid.unplug(name), name),
    plug: (name: string) =>
      page.evaluate((name) => (window as unknown as Fakes).fakeHid.plug(name), name),
    quiet: (name: string) =>
      page.evaluate((name) => (window as unknown as Fakes).fakeHid.quiet(name), name),
    cancelNext: () =>
      page.evaluate(() => {
        (window as unknown as Fakes).fakeHid.cancel = true;
      })
  };
}

/** A pad's source, in its pad tools: the Gamepad API or WebHID. */
function source(page: Page, name: 'Gamepad API' | 'WebHID') {
  return page
    .locator('#stage .pad-tools')
    .getByRole('group', { name: 'Read through' })
    .getByRole('button', { name, exact: true });
}

/** "+", after the controller tabs, which adds a controller through WebHID. */
function add(page: Page) {
  return page.getByRole('banner').getByRole('button', { name: 'Add a controller through WebHID…' });
}

/** The filters for any controller: decoded models by their ids, and the controller usages. */
const ANY = [
  { vendorId: 0x054c, productId: 0x0ce6 },
  { vendorId: 0x054c, productId: 0x05c4 },
  { vendorId: 0x054c, productId: 0x09cc },
  { vendorId: 0x057e, productId: 0x2009 },
  { vendorId: 0x057e, productId: 0x2069 },
  { vendorId: 0x28de, productId: 0x1302 },
  { vendorId: 0x28de, productId: 0x1303 },
  { vendorId: 0x28de, productId: 0x1304 },
  { vendorId: 0x28de, productId: 0x1305 },
  { usagePage: 1, usage: 4 },
  { usagePage: 1, usage: 5 },
  { usagePage: 1, usage: 8 }
];

/** The filters for the DualSense's model alone. */
const MODEL = [{ vendorId: 0x054c, productId: 0x0ce6 }];

/** The status bar, which carries every source's status as a data attribute. */
function status(page: Page) {
  return page.locator('footer.status');
}

/** The chosen controller's details. */
function card(page: Page) {
  return page.locator('article.controller');
}

/** Opens a tab of the chosen controller's details. */
async function openTab(page: Page, name: string): Promise<void> {
  await page.getByRole('tab', { name, exact: true }).click();
}

/** The chosen controller's heading in its details, which names the source it is read through. */
function reading(page: Page, via: 'Gamepad API' | 'WebHID') {
  const source = via === 'WebHID' ? 'WebHID' : 'the Gamepad API';
  return page.getByRole('heading', { name: `${DUALSENSE}, through ${source}`, exact: true });
}

/** The chosen pad's name at the stage's head, which takes a keyboard user's focus when the control
 * they were on goes away. */
function padName(page: Page) {
  return page.locator('#stage [data-pad-name] .name');
}

/** A controller's tab, read through WebHID or not, by the full name in its tooltip. Tabs show
 * only while more than one controller does. */
function tab(page: Page, name: string, via: 'Gamepad API' | 'WebHID') {
  const tabs = page.getByRole('navigation', { name: 'Controllers' }).getByRole('button');
  const webhid = 'read through WebHID';
  return (
    via === 'WebHID' ? tabs.filter({ hasText: webhid }) : tabs.filter({ hasNotText: webhid })
  ).and(page.locator(`[title^="${name}"]`));
}

test('WebHID is offered where the browser has it, and reads in a worker', async ({
  page,
  browserName
}) => {
  test.skip(browserName !== 'chromium', "Needs Chromium's own WebHID.");
  // Records what the page hears from its workers, without changing them.
  await page.addInitScript(() => {
    const heard: string[] = [];
    (window as unknown as { heard: string[] }).heard = heard;
    const Real = window.Worker;
    window.Worker = class extends Real {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        this.addEventListener('message', (event) => heard.push(event.data.kind));
      }
    };
  });
  await page.goto('/');
  await expect(status(page)).toHaveAttribute('data-webhid', 'live');
  // "+" opens the browser's picker here, so it promises no dialog.
  await expect(add(page)).toBeVisible();
  await expect(add(page)).not.toHaveAttribute('aria-haspopup');
  const heard = await page.evaluate(() => (window as unknown as { heard: string[] }).heard);
  expect(heard).toEqual(['status', 'status']);
});

test('where the browser has no WebHID, WebHID on a pad says what it measures and where it runs', async ({
  page
}) => {
  await fakeWebHid(page);
  await page.addInitScript(() => {
    delete (Navigator.prototype as { hid?: unknown }).hid;
  });
  await page.goto('/');
  await expect(status(page)).toHaveAttribute('data-gamepad', 'live');
  await expect(status(page)).not.toHaveAttribute('data-webhid');
  await expect(add(page)).toHaveCount(0);
  await page.evaluate(() => (window as unknown as Fakes).fakePad.connect());

  const webhid = source(page, 'WebHID');
  await expect(webhid).toHaveAttribute('aria-haspopup', 'dialog');
  await webhid.click();
  const dialog = page.getByRole('dialog', { name: 'WebHID' });
  await expect(dialog).toContainText('The true polling rate, from every report');
  await expect(dialog).toContainText('Open PadBench in Chrome or Edge on a computer');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();
  // The pad stays with the Gamepad API.
  await expect(source(page, 'Gamepad API')).toHaveAttribute('aria-pressed', 'true');
  await expect(webhid).toHaveAttribute('aria-pressed', 'false');

  // Light and Triggers open the same dialog, which says WebHID sets what their panels set, and
  // stay unpressed, with no panel.
  for (const name of ['Light', 'Triggers'] as const) {
    await expect(tool(page, name)).toHaveAttribute('aria-haspopup', 'dialog');
    await tool(page, name).click();
    await expect(dialog).toContainText(
      "Setting a DualSense's or a DualShock 4's lights, and a DualSense's trigger effects"
    );
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toBeHidden();
    await expect(tool(page, name)).toHaveAttribute('aria-pressed', 'false');
  }
  await expect(
    page.locator('[data-light-panel], #stage [data-trigger-test], #stage [data-trigger-card]')
  ).toHaveCount(0);
});

test('WebHID on a pad opens the picker for its model, then switches, and is remembered', async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await expect(status(page)).toHaveAttribute('data-webhid', 'live');
  await page.evaluate(() => (window as unknown as Fakes).fakePad.connect());
  const gamepad = source(page, 'Gamepad API');
  const webhid = source(page, 'WebHID');
  await expect(gamepad).toHaveAttribute('aria-pressed', 'true');
  await expect(reading(page, 'Gamepad API')).toBeAttached();

  // Not approved yet: WebHID opens the picker for this pad's model alone, and with it cancelled,
  // the pad stays with the Gamepad API.
  await hid.cancelNext();
  await webhid.click();
  expect(await hid.filters()).toEqual([MODEL]);
  await expect(gamepad).toHaveAttribute('aria-pressed', 'true');
  await expect(reading(page, 'Gamepad API')).toBeAttached();

  // Approved, it is read through WebHID once its first report declares it: one pad, so no tabs.
  await webhid.click();
  expect(await hid.filters()).toEqual([MODEL, MODEL]);
  await hid.report(DUALSENSE, 1, usbReport());
  await expect(reading(page, 'WebHID')).toBeAttached();
  await expect(webhid).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('navigation', { name: 'Controllers' })).toHaveCount(0);

  // Back to the Gamepad API, and to WebHID again: each just switches, with no picker, and the
  // choice is kept for the pad's ids.
  await gamepad.click();
  await expect(reading(page, 'Gamepad API')).toBeAttached();
  expect(await page.evaluate(() => localStorage.getItem('padbench.sources'))).toBe(
    '{"054c:0ce6":"gamepad"}'
  );
  await webhid.click();
  await expect(reading(page, 'WebHID')).toBeAttached();
  expect(await hid.filters()).toHaveLength(2);
});

test('Light and Triggers on a pad the Gamepad API reads choose WebHID on it, then open their panels', async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await expect(status(page)).toHaveAttribute('data-webhid', 'live');
  await page.evaluate(() => (window as unknown as Fakes).fakePad.connect());
  const gamepad = source(page, 'Gamepad API');
  const light = tool(page, 'Light');
  const triggers = tool(page, 'Triggers');
  const panel = page.locator('[data-light-panel]');
  const l2 = page.getByRole('group', { name: 'L2', exact: true });

  // Through the Gamepad API, neither is pressed, and neither opens anything there.
  await expect(reading(page, 'Gamepad API')).toBeAttached();
  await expect(light).toHaveAttribute('aria-pressed', 'false');
  await expect(light).not.toHaveAttribute('aria-haspopup');
  await expect(triggers).toHaveAttribute('aria-pressed', 'false');

  // Not approved yet: Light opens the picker for the pad's model alone, and with it cancelled,
  // everything stays as it was, so WebHID chosen afterwards opens no panel.
  await hid.cancelNext();
  await light.click();
  expect(await hid.filters()).toEqual([MODEL]);
  await expect(gamepad).toHaveAttribute('aria-pressed', 'true');
  await expect(light).toHaveAttribute('aria-pressed', 'false');
  await expect(panel).toHaveCount(0);
  await source(page, 'WebHID').click();
  await hid.report(DUALSENSE, 1, usbReport());
  await expect(reading(page, 'WebHID')).toBeAttached();
  await expect(light).toHaveAttribute('aria-pressed', 'false');
  await expect(panel).toHaveCount(0);
  await gamepad.click();
  await expect(reading(page, 'Gamepad API')).toBeAttached();

  // WebHID reads the pad already: Light switches to that reading, with no picker, and the light
  // panel opens on it.
  await light.click();
  await expect(reading(page, 'WebHID')).toBeAttached();
  expect(await hid.filters()).toEqual([MODEL, MODEL]);
  await expect(light).toHaveAttribute('aria-pressed', 'true');
  await expect(panel.getByLabel('Light bar colour')).toBeVisible();
  await expect(page.locator('#stage [data-panel-source]')).toHaveCount(0);

  // Back to the Gamepad API: the panel goes, and neither is pressed.
  await gamepad.click();
  await expect(reading(page, 'Gamepad API')).toBeAttached();
  await expect(panel).toHaveCount(0);
  await expect(light).toHaveAttribute('aria-pressed', 'false');
  await expect(triggers).toHaveAttribute('aria-pressed', 'false');

  // Triggers switches the same way, and the trigger test opens, the light card back beside it,
  // since it stayed open for the visit.
  await triggers.click();
  await expect(reading(page, 'WebHID')).toBeAttached();
  await expect(triggers).toHaveAttribute('aria-pressed', 'true');
  await expect(l2.getByLabel('Effect')).toBeVisible();
  await expect(light).toHaveAttribute('aria-pressed', 'true');
  await expect(panel).toBeVisible();

  // Back to the Gamepad API with both open: both panels go, and neither is pressed; the stick
  // circles stay in the Sticks card.
  await gamepad.click();
  await expect(reading(page, 'Gamepad API')).toBeAttached();
  await expect(triggers).toHaveAttribute('aria-pressed', 'false');
  await expect(light).toHaveAttribute('aria-pressed', 'false');
  await expect(
    page.locator('[data-light-panel], #stage [data-trigger-test], #stage [data-trigger-card]')
  ).toHaveCount(0);
  await expect(page.locator('#stage [data-stick-circle]')).toHaveCount(2);

  // Light, through the Gamepad API, opens its panel even where it was open already, rather than
  // closing it.
  await light.click();
  await expect(reading(page, 'WebHID')).toBeAttached();
  await expect(light).toHaveAttribute('aria-pressed', 'true');
  await expect(panel).toBeVisible();
  expect(await hid.filters()).toHaveLength(2);

  // Through WebHID, each is a toggle again.
  await triggers.click();
  await expect(triggers).toHaveAttribute('aria-pressed', 'false');
  await expect(l2).toHaveCount(0);
  await expect(reading(page, 'WebHID')).toBeAttached();
});

test('"+" adds a controller the Gamepad API does not list, saying so in words', async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await expect(status(page)).toHaveAttribute('data-webhid', 'live');
  await expect(add(page)).toHaveText('Add a controller');
  await expect(add(page)).toHaveAttribute('title', 'Add a controller through WebHID…');
  await add(page).click();
  expect(await hid.filters()).toEqual([ANY]);
  // The pad with nothing padbench can read is declared as it opens, and shown on its own, since
  // the Gamepad API reads no pad with its ids; "+" still says what it does, since alone it goes
  // unnoticed.
  await expect(card(page)).toContainText(VENDOR);
  await expect(add(page)).toHaveText('Add a controller');
});

test('Polling rate and Motion show where WebHID reads the pad, and the drawing makes room for them', async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await expect(status(page)).toHaveAttribute('data-gamepad', 'live');
  await page.evaluate(() => (window as unknown as Fakes).fakePad.connect());

  // Through the Gamepad API, which counts no rate and reads no motion, neither card shows, and the
  // Buttons card says nothing of what WebHID would add. No notice on the stage says it.
  const rate = page.locator('[data-tile="rate"]');
  const motion = page.locator('[data-tile="motion"]');
  const buttons = page.locator('[data-tile="buttons"]');
  await expect(buttons).toBeVisible();
  await expect(buttons).not.toContainText('WebHID');
  await expect(rate).toHaveCount(0);
  await expect(motion).toHaveCount(0);
  await expect(page.locator('[data-notice]')).toHaveCount(0);
  const frame = page.locator('.stage .frame');
  const box = async () => {
    const { x, y, width, height } = (await frame.boundingBox())!;
    return [x, y, width, height].map(Math.round);
  };
  const before = await box();
  // Nothing approved yet, so WebHID's segment in the pad tools opens the picker, for this pad's
  // model alone.
  await source(page, 'WebHID').click();
  expect(await hid.filters()).toEqual([MODEL]);

  // Read through WebHID, both show, and stand out. The drawing makes room for them under it, and
  // grows no larger.
  await hid.report(DUALSENSE, 1, usbReport());
  await expect(reading(page, 'WebHID')).toBeAttached();
  await expect(source(page, 'WebHID')).toHaveAttribute('aria-pressed', 'true');
  await expect(rate).toContainText(/Hz/);
  await expect(rate).toHaveClass(/\bfeatured\b/);
  await expect(motion).toHaveClass(/\bfeatured\b/);
  await expect(buttons).not.toHaveClass(/\bfeatured\b/);
  await expect.poll(async () => (await box())[3]).toBeLessThan(before[3]);

  // Back with the Gamepad API they go, the drawing as it was, and WebHID's segment now only
  // switches.
  await source(page, 'Gamepad API').click();
  await expect(rate).toHaveCount(0);
  await expect(motion).toHaveCount(0);
  await expect.poll(box).toEqual(before);
  await source(page, 'WebHID').click();
  await expect(reading(page, 'WebHID')).toBeAttached();
  expect(await hid.filters()).toHaveLength(1);
});

test('a DualSense read through WebHID shows its presses, its rate and its reports', async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await expect(status(page)).toHaveAttribute('data-gamepad', 'live');
  await page.evaluate(() => (window as unknown as Fakes).fakePad.connect());

  // The Gamepad API leaves the DualSense's Mute out, and its Controller tab says where to read it.
  await openTab(page, 'Controller');
  await expect(card(page)).toContainText(
    "The browser's Gamepad API cannot report Mute on this controller. WebHID can, over USB."
  );

  // The pad the Gamepad API shows can be read through WebHID, whose picker lists that pad alone.
  // The button goes once WebHID reads it, and a keyboard user is taken to that reading's heading
  // rather than to the page's start.
  const offer = card(page).locator('[data-source="gamepad"]').getByRole('button', {
    name: 'Use WebHID'
  });
  await offer.focus();
  await page.keyboard.press('Enter');
  expect(await hid.filters()).toEqual([MODEL]);

  // It is declared on its first report, read through WebHID as its tools' toggle and What it is
  // say, never its name, and chosen in place of the Gamepad API's reading.
  const webhid = reading(page, 'WebHID');
  const polled = reading(page, 'Gamepad API');
  await expect(webhid).toHaveCount(0);
  await hid.report(DUALSENSE, 1, usbReport());
  await expect(webhid).toBeAttached();
  await expect(padName(page)).toBeFocused();
  await expect(polled).toHaveCount(0);
  await expect(source(page, 'WebHID')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#stage [data-pad-name]')).not.toContainText('WebHID');
  await expect(card(page).locator('[data-source="webhid"]')).toHaveText(/^WebHID\s*Forget$/);
  await expect(page.getByText(`${DUALSENSE} connected through WebHID.`)).toBeAttached();
  await expect(card(page)).toContainText('USB');

  // ✕ and Mute, which the Gamepad API does not report.
  await openTab(page, 'Controller');
  await hid.report(DUALSENSE, 1, usbReport({ 7: 0x28, 9: 0x04 }));
  await expect(page.locator('#stage ul.buttons li[data-control="south"]')).toHaveAttribute(
    'data-pressed',
    'true'
  );
  await expect(page.locator('#stage ul.buttons li[data-control="misc1"]')).toHaveAttribute(
    'data-pressed',
    'true'
  );
  // Mute has its own name, and so does the touchpad's click, which has nothing printed on it, among
  // the controls not pressed yet.
  await expect(page.locator('#stage ul.buttons li[data-control="misc1"] .name')).toHaveText('Mute');
  await expect(page.locator('#stage ul.buttons')).toContainText('Touchpad');
  await hid.report(DUALSENSE, 1, usbReport());
  await expect(page.locator('#stage ul.buttons li[data-control="south"]')).toHaveAttribute(
    'data-pressed',
    'false'
  );

  // The report rate, counted once a second.
  await openTab(page, 'Controller');
  for (let i = 0; i < 20; i++) await hid.report(DUALSENSE, 1, usbReport({ 0: 100 + i }));
  await expect(card(page).locator('[data-rate]')).toHaveText(/^\d+ Hz$/, { timeout: 3000 });
  // The Polling rate card shows it with its highest and no words on what it counts: counting every
  // report, it is the pad's polling rate.
  await expect(page.locator('#stage [data-tile="rate"] .line')).toHaveText(
    /^\d+ Hz\s*Highest \d+ Hz\s*$/
  );

  // The latest report, byte by byte, in its Raw tab.
  await openTab(page, 'Raw');
  await card(page).getByText('Raw reports').click();
  const table = card(page).locator('.raw-reports table');
  await expect(table.locator('caption')).toHaveText('Report 0x01: 63 bytes');
  await hid.report(DUALSENSE, 1, usbReport({ 0: 0xab }));
  await expect(table.locator('td').first()).toHaveText('ab');
  await expect(table.locator('tr').first().locator('th')).toHaveText('0');
  await expect(table.locator('tr')).toHaveCount(4);

  // Forgetting it drops the approval, and the same pad's Gamepad API reading is chosen again,
  // with a keyboard user taken to its name.
  await openTab(page, 'Controller');
  await card(page).getByRole('button', { name: 'Forget', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(webhid).toHaveCount(0);
  await expect(source(page, 'Gamepad API')).toHaveAttribute('aria-pressed', 'true');
  await expect(polled).toBeAttached();
  await expect(padName(page)).toBeFocused();
  expect(await hid.forgotten(DUALSENSE)).toBe(true);
  await expect(page.getByText(`${DUALSENSE} disconnected from WebHID.`)).toBeAttached();
  await expect(
    card(page).locator('[data-source="gamepad"]').getByRole('button', { name: 'Use WebHID' })
  ).toBeVisible();

  // Nothing approved any more, so WebHID asks again.
  await source(page, 'WebHID').click();
  expect(await hid.filters()).toHaveLength(2);
});

/** The pad tools' Vibrate, which opens the motor test on the PlayStation and Nintendo stages. */
function vibrateTool(page: Page) {
  return page.locator('#stage .pad-tools').getByRole('button', { name: 'Vibrate', exact: true });
}

/** What was written to a DualSense from `from` on: each USB report's flags, then its weak motor at
 * 2 and its strong one at 3. */
async function dualSenseMotors(hid: ReturnType<typeof fakeHid>, from = 0): Promise<string[]> {
  return (await hid.sent(DUALSENSE)).slice(from).map(([, bytes]) => bytes.slice(0, 4).join());
}

test('on the PlayStation stage, Vibrate opens the motor test, choosing WebHID on a DualSense the browser cannot rumble', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await expect(status(page)).toHaveAttribute('data-gamepad', 'live');
  await page.evaluate(() => (window as unknown as Fakes).fakePad.connect());

  // Chrome gives a DualSense no actuator, and WebHID can rumble it: Vibrate is there, not pressed,
  // and chooses WebHID on the pad as Light does, and the Controller tab lists it through WebHID.
  const vibrate = vibrateTool(page);
  await openTab(page, 'Controller');
  await expect(vibrate).toHaveAttribute('aria-pressed', 'false');
  const feature = card(page).locator('[data-feature="vibrate"]');
  await expect(feature).toHaveText('A voice coil in each grip, through WebHID');
  await vibrate.click();
  await hid.report(DUALSENSE, 1, usbReport());
  await expect(reading(page, 'WebHID')).toBeAttached();
  await expect(vibrate).toHaveAttribute('aria-pressed', 'true');
  // Through WebHID, the tab lists all three as reached, with no Use WebHID.
  await expect(feature).toHaveText('A voice coil in each grip');
  await expect(card(page).locator('[data-reach="here"]')).toHaveCount(3);
  await expect(card(page).getByRole('button', { name: 'Use WebHID' })).toHaveCount(0);

  // One card, a row for each grip's motor, by the strength the card's slider sets, the stick
  // circles staying in the Sticks card; nothing is written until the player asks.
  const motors = page.locator('[data-motor-test]');
  const left = motors.locator('[data-motor-row="left"]');
  const right = motors.locator('[data-motor-row="right"]');
  await expect(left).toBeVisible();
  await expect(right).toBeVisible();
  await expect(page.locator('#stage [data-stick-circle]')).toHaveCount(2);
  await expect(page.locator('#stage [data-frequency]')).toHaveCount(0);
  expect(await hid.sent(DUALSENSE)).toEqual([]);

  // Play: the left motor alone, the strong one, at half its strength, the top byte of 32768, drawn
  // playing in its grip and asked for again while it plays; played again, it stops.
  const drawing = page.locator('#stage .pad-drawing');
  await left.locator('[data-play]').click();
  await expect(left.locator('[data-play]')).toHaveAttribute('aria-pressed', 'true');
  await expect(drawing).toHaveAttribute('data-motors', 'left');
  await expect.poll(async () => (await dualSenseMotors(hid)).length).toBeGreaterThan(1);
  expect(new Set(await dualSenseMotors(hid))).toEqual(new Set(['2,0,0,128']));
  await left.locator('[data-play]').click();
  await expect.poll(async () => (await dualSenseMotors(hid)).at(-1)).toBe('2,0,0,0');
  await expect(drawing).not.toHaveAttribute('data-motors');

  // The right alone, the weak one, at the strength the slider sets: nineteen twentieths, 243.
  await motors.getByLabel('Strength').fill('95');
  let from = (await hid.sent(DUALSENSE)).length;
  await right.locator('[data-play]').click();
  await expect.poll(async () => (await dualSenseMotors(hid, from))[0]).toBe('2,0,243,0');
  await expect(drawing).toHaveAttribute('data-motors', 'right');
  // One motor plays at a time: the left's Play takes over at the same strength, the right resting.
  from = (await hid.sent(DUALSENSE)).length;
  await left.locator('[data-play]').click();
  await expect.poll(async () => (await dualSenseMotors(hid, from))[0]).toBe('2,0,0,243');
  await expect(right.locator('[data-play]')).toHaveAttribute('aria-pressed', 'false');
  await expect(drawing).toHaveAttribute('data-motors', 'left');

  // Closing the test stops it, and takes its card away.
  await vibrate.click();
  await expect.poll(async () => (await dualSenseMotors(hid)).at(-1)).toBe('2,0,0,0');
  await expect(page.locator('[data-motor-test]')).toHaveCount(0);
});

test("the motor test's Sweep climbs a motor's strength, its button showing how far", async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await dualSenseThroughWebHid(page);
  await vibrateTool(page).click();
  const motors = page.locator('[data-motor-test]');
  const strength = motors.locator('[data-strength]');

  // It climbs from nothing, its button showing the strength reached, and the slider waits.
  const left = motors.locator('[data-motor-row="left"] [data-sweep]');
  await left.click();
  await expect(left).toHaveAttribute('aria-pressed', 'true');
  await expect(left).toHaveText(/^\d+%$/);
  await expect(strength).toBeDisabled();
  await expect.poll(async () => (await dualSenseMotors(hid)).length).toBeGreaterThan(4);
  // Pressed again, it stops there.
  await left.click();
  await expect(left).toHaveText('Sweep');
  await expect.poll(async () => (await dualSenseMotors(hid)).at(-1)).toBe('2,0,0,0');
  // The strong motor's byte only ever rose.
  const climbed = (await dualSenseMotors(hid)).slice(0, -1).map((r) => Number(r.split(',')[3]));
  expect(climbed).toEqual([...climbed].sort((a, b) => a - b));
  expect(climbed[0]).toBeGreaterThan(0);

  // Left to climb, the right's ends at full by itself, and the slider is back.
  const right = motors.locator('[data-motor-row="right"] [data-sweep]');
  const from = (await hid.sent(DUALSENSE)).length;
  await right.click();
  await expect(right).toHaveText('Sweep', { timeout: 8000 });
  await expect(strength).toBeEnabled();
  const weak = (await dualSenseMotors(hid, from)).map((r) => Number(r.split(',')[2]));
  expect(Math.max(...weak)).toBe(255);
  expect(weak.at(-1)).toBe(0);
});

test("the motor test plays a DualShock 4's motors by its own report, each alone", async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await addThroughPlus(page, DS4, ds4(), 1);
  await expect(page.locator('.stage .live-pad [data-skin="dualshock-4"]')).toBeVisible();
  await vibrateTool(page).click();
  // Its report 0x05: the motors' flag, then the weak motor at 3 and the strong one at 4.
  const motors = async () =>
    (await hid.sent(DS4)).map(([id, bytes]) => [id, ...bytes.slice(0, 5)].join());
  const card = page.locator('[data-motor-test]');
  await card.getByLabel('Strength').fill('5');
  await card.locator('[data-motor-row="right"] [data-play]').click();
  await expect.poll(async () => (await motors())[0]).toBe('5,1,0,0,12,0');
  await card.locator('[data-motor-row="right"] [data-play]').click();
  await expect.poll(async () => (await motors()).at(-1)).toBe('5,1,0,0,0,0');
  // A DualShock 4's triggers have no motors, so it has no Triggers to take their place in turn.
  await expect(tool(page, 'Triggers')).toHaveCount(0);
});

test('Triggers and Vibrate show their cards in turn, each closing the other', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fakeWebHid(page);
  await page.goto('/');
  await dualSenseThroughWebHid(page);
  const vibrate = vibrateTool(page);
  const triggers = tool(page, 'Triggers');
  await triggers.click();
  await expect(page.getByRole('group', { name: 'L2', exact: true })).toBeVisible();
  await vibrate.click();
  await expect(vibrate).toHaveAttribute('aria-pressed', 'true');
  await expect(triggers).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('[data-motor-test]')).toBeVisible();
  await expect(page.getByRole('group', { name: 'L2', exact: true })).toHaveCount(0);
  await triggers.click();
  await expect(vibrate).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('[data-motor-test]')).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'L2', exact: true })).toBeVisible();
});

test("on a phone, the PlayStation stage's motor test is the same card, first under the drawing", async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await dualSenseThroughWebHid(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await vibrateTool(page).click();
  const card = page.locator('[data-motor-test]');
  await expect(card).toBeVisible();
  await expect(page.locator('#stage [data-stick-circle]')).toHaveCount(2);
  const top = async (locator: Locator) => (await locator.boundingBox())!.y;
  expect(await top(card)).toBeLessThan(await top(page.locator('#stage [data-tile="buttons"]')));
  await card.locator('[data-motor-row="right"] [data-play]').click();
  await expect.poll(async () => (await dualSenseMotors(hid))[0]).toBe('2,0,128,0');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

/** What the fake microphone, outputs and Web Audio saw: the microphone asked for and its tracks
 * stopped; each context's output, its destination's channels, and whether it plays; and every
 * frequency the oscillator was set to, where each side's level was last set, and which merger
 * input each side feeds. */
interface FakeAudio {
  asked: number;
  stopped: number;
  sinks: string[];
  channels: { count: number; mode: string; interpretation: string };
  state: string;
  hz: number[];
  left: number;
  right: number;
  inputs: Record<'left' | 'right', number>;
}

/** Fakes the microphone, the outputs Chrome lists, which it names only once the page may use the
 * microphone, and Web Audio, for a DualSense's speakers mixed in `channels`. */
async function fakeAudio(
  page: Page,
  { allow = true, channels = 4, outputs = ['Speakers (DualSense Wireless Controller)'] } = {}
): Promise<void> {
  await page.addInitScript(
    ({ allow, channels, outputs }) => {
      const seen = {
        asked: 0,
        stopped: 0,
        sinks: [] as string[],
        channels: { count: 2, mode: 'max', interpretation: 'speakers' },
        state: 'running',
        hz: [] as number[],
        left: 0,
        right: 0,
        inputs: { left: -1, right: -1 }
      };
      (window as unknown as { fakeAudio: typeof seen }).fakeAudio = seen;
      let named = false;
      const devices = [
        { kind: 'audiooutput', deviceId: 'default', label: `Default - ${outputs[0] ?? ''}` },
        ...outputs.map((label, i) => ({ kind: 'audiooutput', deviceId: `pad-${i}`, label })),
        { kind: 'audiooutput', deviceId: 'desk', label: 'Speakers (Realtek(R) Audio)' }
      ];
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: {
          async getUserMedia() {
            seen.asked++;
            if (!allow) throw new DOMException('Permission denied', 'NotAllowedError');
            named = true;
            return { getTracks: () => [{ stop: () => seen.stopped++ }] };
          },
          async enumerateDevices() {
            return devices.map((d) => ({ ...d, label: named ? d.label : '', groupId: '' }));
          }
        }
      });
      const node = (connect: (target: unknown, input?: number) => void) => ({
        connect(target: unknown, _output?: number, input?: number) {
          connect(target, input);
          return target;
        }
      });
      class FakeContext {
        currentTime = 0;
        state = 'running';
        destination = {
          maxChannelCount: channels,
          set channelCount(count: number) {
            seen.channels.count = count;
          },
          set channelCountMode(mode: string) {
            seen.channels.mode = mode;
          },
          set channelInterpretation(interpretation: string) {
            seen.channels.interpretation = interpretation;
          }
        };
        // A plain field: the page runs this as it is written, with no helpers for private ones.
        gains: unknown[] = [];
        constructor(options: { sinkId?: string } = {}) {
          seen.sinks.push(options.sinkId ?? '');
        }
        createOscillator() {
          return {
            ...node(() => {}),
            frequency: {
              value: 440,
              setValueAtTime: (hz: number) => seen.hz.push(hz)
            },
            start() {}
          };
        }
        createGain() {
          const side = this.gains.length === 0 ? 'left' : 'right';
          const gain = {
            ...node((_, input) => (seen.inputs[side] = input ?? 0)),
            gain: {
              value: 1,
              setTargetAtTime: (level: number) => (seen[side] = level)
            }
          };
          this.gains.push(gain);
          return gain;
        }
        createChannelMerger() {
          return node(() => {});
        }
        async resume() {
          this.state = seen.state = 'running';
        }
        async suspend() {
          this.state = seen.state = 'suspended';
        }
        async close() {
          this.state = seen.state = 'closed';
        }
        setSinkId() {
          return Promise.resolve();
        }
      }
      Object.defineProperty(window, 'AudioContext', { configurable: true, value: FakeContext });
    },
    { allow, channels, outputs }
  );
}

test("in Chrome, a DualSense's frequencies over USB play through Web Audio once the player lets it find the pad's audio", async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fakeWebHid(page);
  await fakeAudio(page);
  const hid = fakeHid(page);
  const seen = () => page.evaluate(() => (window as unknown as { fakeAudio: FakeAudio }).fakeAudio);
  await page.goto('/');
  await dualSenseThroughWebHid(page);
  await vibrateTool(page).click();

  // Strengths first, through its output report, and at the card's foot why the frequencies need
  // the microphone: nothing is asked for until the player asks.
  const motors = page.locator('[data-motor-test]');
  const left = motors.locator('[data-motor-row="left"]');
  await expect(motors.locator('[data-strength]')).toBeVisible();
  await expect(motors.locator('[data-frequency]')).toHaveCount(0);
  const note = page.locator('#stage [data-motor-hint]');
  await expect(note).toHaveAttribute('data-motor-hint', 'ask');
  await expect(note).toContainText('uses it only for a moment, and records nothing');
  expect((await seen()).asked).toBe(0);
  await left.locator('[data-play]').click();
  await expect.poll(async () => (await dualSenseMotors(hid))[0]).toBe('2,0,0,128');
  await left.locator('[data-play]').click();
  await expect.poll(async () => (await dualSenseMotors(hid)).at(-1)).toBe('2,0,0,0');

  // Asked, the microphone opens and closes at once, the pad's output is found by its name, and
  // its four channels are played as they are, the tones on the third and fourth.
  await note.getByRole('button', { name: 'Find its audio' }).click();
  await expect(motors.locator('[data-frequency]')).toHaveText('160 Hz');
  await expect(note).toHaveCount(0);
  let audio = await seen();
  expect([audio.asked, audio.stopped]).toEqual([1, 1]);
  expect(audio.sinks).toEqual(['pad-0']);
  expect(audio.channels).toEqual({ count: 4, mode: 'explicit', interpretation: 'discrete' });
  expect(audio.inputs).toEqual({ left: 2, right: 3 });

  // Play: after the report that hands the actuators back from the rumble, 160 Hz on the left alone
  // at half of full scale.
  const before = (await hid.sent(DUALSENSE)).length;
  await left.locator('[data-play]').click();
  await expect.poll(async () => (await seen()).left).toBe(0.5);
  audio = await seen();
  expect([audio.hz, audio.right, audio.state]).toEqual([[160], 0, 'running']);
  expect(await dualSenseMotors(hid, before)).toEqual(['0,0,0,0']);

  // Played again, it falls silent, and nothing more is written to the pad.
  await left.locator('[data-play]').click();
  await expect.poll(async () => (await seen()).left).toBe(0);
  expect(await dualSenseMotors(hid, before)).toEqual(['0,0,0,0']);

  // The right's Sweep climbs from the lowest step to the last under 1000 Hz.
  const sweep = motors.locator('[data-motor-row="right"] [data-sweep]');
  await sweep.click();
  await expect(sweep).toHaveText(/^\d+ Hz$/);
  await expect(sweep).toHaveText('Sweep', { timeout: 8000 });
  const swept = (await seen()).hz.slice(1);
  expect(swept[0]).toBe(41);
  expect(Math.max(...swept)).toBe(987);
  expect((await seen()).right).toBe(0);
});

test('in Chrome, the motor test says why it found no audio for a DualSense, and looks again when asked', async ({
  page,
  context
}) => {
  const open = async (on: Page) => {
    await on.setViewportSize({ width: 1440, height: 900 });
    await fakeWebHid(on);
    fakeHid(on);
    await on.goto('/');
    await dualSenseThroughWebHid(on);
    await vibrateTool(on).click();
    return on.locator('#stage [data-motor-hint]');
  };

  // The microphone refused: Chrome cannot name the outputs.
  await fakeAudio(page, { allow: false });
  const refused = await open(page);
  await refused.getByRole('button', { name: 'Find its audio' }).click();
  await expect(refused).toHaveAttribute('data-motor-hint', 'denied');
  await expect(refused.getByRole('button', { name: 'Look again' })).toBeVisible();

  // Mixed in stereo: how to set its speakers to Quadraphonic, then look again.
  const stereo = await context.newPage();
  await fakeAudio(stereo, { channels: 2 });
  const two = await open(stereo);
  await two.getByRole('button', { name: 'Find its audio' }).click();
  await expect(two).toHaveAttribute('data-motor-hint', 'stereo');
  await expect(two).toContainText("set the pad's speakers to Quadraphonic");
  expect(
    await stereo.evaluate(() => (window as unknown as { fakeAudio: FakeAudio }).fakeAudio.state)
  ).toBe('closed');

  // Two outputs named as a DualSense, or none: it cannot tell which is the pad's.
  const several = await context.newPage();
  await fakeAudio(several, {
    outputs: [
      'Speakers (DualSense Wireless Controller)',
      'Speakers (2- DualSense Wireless Controller)'
    ]
  });
  const both = await open(several);
  await both.getByRole('button', { name: 'Find its audio' }).click();
  await expect(both).toHaveAttribute('data-motor-hint', 'several');

  const none = await context.newPage();
  await fakeAudio(none, { outputs: [] });
  const missing = await open(none);
  await missing.getByRole('button', { name: 'Find its audio' }).click();
  await expect(missing).toHaveAttribute('data-motor-hint', 'missing');
  await missing.getByRole('button', { name: 'Look again' }).click();
  await expect(missing).toHaveAttribute('data-motor-hint', 'missing');
});

/** Reads the DualSense through WebHID, as its pad tools' WebHID does, from its first report. */
async function dualSenseThroughWebHid(page: Page, first = usbReport()): Promise<void> {
  const hid = fakeHid(page);
  await expect(status(page)).toHaveAttribute('data-gamepad', 'live');
  await page.evaluate(() => (window as unknown as Fakes).fakePad.connect());
  await source(page, 'WebHID').click();
  await hid.report(DUALSENSE, 1, first);
  await expect(reading(page, 'WebHID')).toBeVisible();
}

/** A box's vertical middle, to say two controls stand level. */
function middle(box: { y: number; height: number }): number {
  return box.y + box.height / 2;
}

/** The pad tools' Light or Triggers. */
function tool(page: Page, name: 'Light' | 'Triggers') {
  return page.locator('#stage .pad-tools').getByRole('button', { name, exact: true });
}

test('Light sets a DualSense’s light bar and player lights through WebHID, and keeps them as it closes', async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await dualSenseThroughWebHid(page);
  await tool(page, 'Light').click();
  const panel = page.locator('[data-light-panel]');

  // A colour: the light bar is handed over first, by fading it out, then set.
  await panel.getByLabel('Light bar colour').fill('#ff0040');
  await expect.poll(async () => (await hid.sent(DUALSENSE)).length).toBe(2);
  const [[id, setup], [, light]] = await hid.sent(DUALSENSE);
  expect(id).toBe(0x02);
  expect([setup[38], setup[41]]).toEqual([0x02, 0x02]);
  expect([light[1], ...light.slice(44, 47)]).toEqual([0x04, 255, 0, 64]);
  // The drawing shows it, glowing while it is lit, and so does the picker.
  const drawing = page.locator('#stage .live-pad .pad-drawing');
  const bar = drawing.locator('[data-light]').first();
  await expect(bar).toHaveCSS('stroke', 'rgb(255, 0, 64)');
  await expect(drawing).toHaveAttribute('data-lit');
  await expect(panel.getByLabel('Light bar colour')).toHaveValue('#ff0040');

  // The player lights in the groups the pad lights together, each a button that draws its group
  // among the five lights.
  const middle = panel.getByRole('button', { name: 'Middle player light' });
  const inner = panel.getByRole('button', { name: 'Inner player lights' });
  const outer = panel.getByRole('button', { name: 'Outer player lights' });
  const glyph = (button: typeof middle) =>
    button
      .locator('i')
      .evaluateAll((lights) =>
        lights.map((i) => (i.classList.contains('on') ? 'x' : '-')).join('')
      );
  expect([await glyph(middle), await glyph(inner), await glyph(outer)]).toEqual([
    '--x--',
    '-x-x-',
    'x---x'
  ]);
  const drawn = (i: number) => drawing.locator(`[data-player="${i}"]`);
  const lit = async (players: number) => {
    for (let i = 0; i < 5; i++) {
      if ((players >> i) & 1) await expect(drawn(i)).toHaveClass(/\bon\b/);
      else await expect(drawn(i)).not.toHaveClass(/\bon\b/);
    }
  };

  // The middle light, lit at once, and plain to tell from the unlit ones beside it.
  await middle.click();
  await expect.poll(async () => (await hid.sent(DUALSENSE)).length).toBe(3);
  const players = (await hid.sent(DUALSENSE))[2][1];
  expect([players[1], players[43]]).toEqual([0x10, 0x24]);
  await expect(middle).toHaveAttribute('aria-pressed', 'true');
  await lit(0b00100);
  expect((await litContrast(page)).unlit).toBeGreaterThanOrEqual(3);

  // The outer pair with it, then the middle put out, the outer pair kept.
  await outer.click();
  await expect.poll(async () => (await hid.sent(DUALSENSE)).length).toBe(4);
  expect((await hid.sent(DUALSENSE))[3][1][43]).toBe(0x35);
  await lit(0b10101);
  await expect(middle).toHaveAttribute('aria-pressed', 'true');
  await expect(outer).toHaveAttribute('aria-pressed', 'true');
  await expect(inner).toHaveAttribute('aria-pressed', 'false');
  await middle.click();
  await expect.poll(async () => (await hid.sent(DUALSENSE)).length).toBe(5);
  expect((await hid.sent(DUALSENSE))[4][1][43]).toBe(0x31);
  await lit(0b10001);
  await expect(middle).toHaveAttribute('aria-pressed', 'false');

  // Closing the card leaves both as set, since the pad never said what they showed before, and
  // the drawing goes on showing them.
  await tool(page, 'Light').click();
  await expect(panel).toHaveCount(0);
  await page.waitForTimeout(200);
  expect(await hid.sent(DUALSENSE)).toHaveLength(5);
  await lit(0b10001);
  await expect(bar).toHaveCSS('stroke', 'rgb(255, 0, 64)');
});

test('a Bluetooth DualSense keeps its lights as the card closes and the page hides, and shows them still', async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await hid.bluetooth();
  await dualSenseThroughWebHid(page, REDUCED);
  await tool(page, 'Light').click();
  const panel = page.locator('[data-light-panel]');
  const drawing = page.locator('#stage .live-pad .pad-drawing');
  const sent = async () => (await hid.sent(DUALSENSE)).map(([, bytes]) => bytes);
  await panel.getByLabel('Light bar colour').fill('#ff0040');
  await page.getByRole('dialog').getByRole('button', { name: 'Switch and set the light' }).click();
  await expect.poll(async () => (await sent()).length).toBe(2);
  // Switched, the pad sends its full report from then on.
  await hid.report(DUALSENSE, 0x31, fullReport());
  await panel.getByRole('button', { name: 'Middle player light' }).click();
  await expect.poll(async () => (await sent()).length).toBe(3);

  // Closed, nothing is written: the pad keeps what was set, and the drawing shows it.
  await tool(page, 'Light').click();
  await page.waitForTimeout(200);
  expect(await sent()).toHaveLength(3);
  await expect(drawing).toHaveAttribute('data-lit');
  await expect(drawing.locator('[data-player="2"]')).toHaveClass(/\bon\b/);

  // Opened again, it shows what was set, as the pad does.
  await tool(page, 'Light').click();
  await expect(panel.getByLabel('Light bar colour')).toHaveValue('#ff0040');
  await expect(panel.getByRole('button', { name: 'Middle player light' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );

  // Hidden and shown again, the page writes nothing either.
  const visibility = (state: 'hidden' | 'visible') =>
    page.evaluate((state) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
      document.dispatchEvent(new Event('visibilitychange'));
    }, state);
  await visibility('hidden');
  await visibility('visible');
  await page.waitForTimeout(200);
  expect(await sent()).toHaveLength(3);
  await expect(drawing).toHaveAttribute('data-lit');
});

test('a USB DualSense’s player lights set alone leave its light bar as it is', async ({ page }) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await dualSenseThroughWebHid(page);
  await tool(page, 'Light').click();
  const panel = page.locator('[data-light-panel]');
  // Over USB, the player lights alone, with no hand-over that would fade the light bar out.
  await panel.getByRole('button', { name: 'Middle player light' }).click();
  await expect.poll(async () => (await hid.sent(DUALSENSE)).length).toBe(1);
  const [[, usb]] = await hid.sent(DUALSENSE);
  expect([usb[1], usb[38], usb[41], usb[43]]).toEqual([0x10, 0, 0, 0x24]);
});

test('a Bluetooth DualSense’s player lights set alone leave its light bar as it is', async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await hid.bluetooth();
  await dualSenseThroughWebHid(page, REDUCED);
  await tool(page, 'Light').click();
  await page
    .locator('[data-light-panel]')
    .getByRole('button', { name: 'Middle player light' })
    .click();
  await page.getByRole('dialog').getByRole('button', { name: 'Switch and set the light' }).click();
  // The player lights alone, the body two bytes in, with nothing before them: SDL's release of
  // the lights (0x08 in byte 1) would put the light bar out, as the hand-over would.
  await expect.poll(async () => (await hid.sent(DUALSENSE)).length).toBe(1);
  const [[, bluetooth]] = await hid.sent(DUALSENSE);
  const body = bluetooth.slice(2);
  expect([body[1], body[38], body[41], body[43]]).toEqual([0x10, 0, 0, 0x24]);
});

test('Light sets a DualShock 4’s light bar, and keeps it as it closes', async ({ page }) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await addThroughPlus(page, DS4, ds4(), 1);
  await expect(page.locator('.stage .live-pad [data-skin="dualshock-4"]')).toBeVisible();
  await tool(page, 'Light').click();
  const panel = page.locator('[data-light-panel]');
  const drawing = page.locator('#stage .live-pad .pad-drawing');

  // Its report sets the light bar alone, with no hand-over first.
  await panel.getByLabel('Light bar colour').fill('#ff6000');
  await expect.poll(async () => (await hid.sent(DS4)).length).toBe(1);
  const [[id, light]] = await hid.sent(DS4);
  expect([id, ...light.slice(0, 8)]).toEqual([0x05, 0x02, 0, 0, 0, 0, 255, 96, 0]);
  await expect(drawing.locator('[data-light]').first()).toHaveCSS('stroke', 'rgb(255, 96, 0)');

  // Closed, it stays as set, and so does the drawing's.
  await tool(page, 'Light').click();
  await page.waitForTimeout(200);
  expect(await hid.sent(DS4)).toHaveLength(1);
  await expect(drawing.locator('[data-light]').first()).toHaveCSS('stroke', 'rgb(255, 96, 0)');
});

/** The contrast of the stage's lit player light, as the browser paints it, read back through a
 * canvas: against an unlit one, where one is left, and against the bezel it sits on. Against the
 * bezel, either its fill stands out, or the ring round it does and its fill stands out from the
 * ring. */
function litContrast(page: Page): Promise<{ unlit: number | undefined; bezel: number }> {
  return page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const g = canvas.getContext('2d', { willReadFrequently: true })!;
    const luminance = (colour: string) => {
      g.clearRect(0, 0, 1, 1);
      g.fillStyle = colour;
      g.fillRect(0, 0, 1, 1);
      const [r, gr, b] = [...g.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((v) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * gr + 0.0722 * b;
    };
    const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const style = (selector: string) => {
      const el = document.querySelector(selector);
      return el ? getComputedStyle(el) : undefined;
    };
    const lit = style('#stage .live-pad .player.on')!;
    const unlit = style('#stage .live-pad .player:not(.on)');
    const [fill, bezel] = [luminance(lit.fill), luminance(style('#stage .live-pad .bezel')!.fill)];
    const ring = lit.stroke === 'none' ? undefined : luminance(lit.stroke);
    return {
      unlit: unlit && ratio(fill, luminance(unlit.fill)),
      bezel: Math.max(
        ratio(fill, bezel),
        ring === undefined ? 0 : Math.min(ratio(ring, bezel), ratio(fill, ring))
      )
    };
  });
}

// Readable in every skin and mode (docs/plan.md, Mode and skins): a lit player light keeps 3:1
// against the bezel round it, even with all five lit and none unlit to tell it by.
for (const skin of ['default', 'contrast'] as const) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`a lit player light stands out from the bezel and an unlit one, in the ${skin} skin in ${colorScheme} mode`, async ({
      page
    }) => {
      await page.emulateMedia({ colorScheme });
      if (skin === 'contrast') {
        await page.addInitScript(() => localStorage.setItem('padbench.skin', 'contrast'));
      }
      await fakeWebHid(page);
      await page.goto('/');
      await dualSenseThroughWebHid(page);
      await tool(page, 'Light').click();
      const panel = page.locator('[data-light-panel]');
      const drawn = (i: number) => page.locator(`#stage .live-pad [data-player="${i}"]`);

      await panel.getByRole('button', { name: 'Middle player light' }).click();
      await expect(drawn(2)).toHaveClass(/\bon\b/);
      const middle = await litContrast(page);
      expect(middle.unlit).toBeGreaterThanOrEqual(3);
      expect(middle.bezel).toBeGreaterThanOrEqual(3);

      await panel.getByRole('button', { name: 'Inner player lights' }).click();
      await panel.getByRole('button', { name: 'Outer player lights' }).click();
      for (let i = 0; i < 5; i++) await expect(drawn(i)).toHaveClass(/\bon\b/);
      const all = await litContrast(page);
      expect(all.unlit).toBeUndefined();
      expect(all.bezel).toBeGreaterThanOrEqual(3);
    });
  }
}

test('in forced colours, a lit light bar and player light differ from unlit ones by shape too', async ({
  page
}) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await fakeWebHid(page);
  await page.goto('/');
  await dualSenseThroughWebHid(page);
  const drawing = page.locator('#stage .live-pad .pad-drawing');
  const bar = drawing.locator('[data-light]').first();
  const player = (i: number) => drawing.locator(`[data-player="${i}"]`);
  const paint = (locator: typeof bar) =>
    locator.evaluate((el) => {
      const style = getComputedStyle(el);
      return { fill: style.fill, stroke: style.stroke, width: parseFloat(style.strokeWidth) };
    });
  await expect(drawing).not.toHaveAttribute('data-lit');
  const unlitBar = await paint(bar);
  const unlitPlayer = await paint(player(2));

  await tool(page, 'Light').click();
  const panel = page.locator('[data-light-panel]');
  await panel.getByLabel('Light bar colour').fill('#ff0040');
  await panel.getByRole('button', { name: 'Middle player light' }).click();
  await expect(drawing).toHaveAttribute('data-lit');
  await expect(player(2)).toHaveClass(/\bon\b/);
  // The light bar: in the system's text colour either way, a thin line unlit and a full bar lit.
  const litBar = await paint(bar);
  expect(litBar.stroke).toBe(unlitBar.stroke);
  expect(litBar.width).toBeGreaterThanOrEqual(3 * unlitBar.width);
  // A player light: an outline unlit, filled lit.
  const litPlayer = await paint(player(2));
  expect(unlitPlayer.fill).not.toBe(unlitPlayer.stroke);
  expect(litPlayer.fill).toBe(litPlayer.stroke);
});

test('the light test steps the light bar through its colours, its button counting down', async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await dualSenseThroughWebHid(page);
  await tool(page, 'Light').click();
  const panel = page.locator('[data-light-panel]');
  const test = panel.getByRole('button', { name: 'Test the light bar' });
  // Each light's Test stands at the end of the row of what sets it, level with the picker, and
  // with the player lights' buttons.
  const [picker, off, bar, group, players] = await Promise.all(
    [
      panel.getByLabel('Light bar colour'),
      panel.getByRole('button', { name: 'Off', exact: true }),
      test,
      panel.locator('button.group').first(),
      panel.getByRole('button', { name: 'Test the player lights' })
    ].map(async (part) => (await part.boundingBox())!)
  );
  expect(Math.abs(middle(bar) - middle(picker))).toBeLessThanOrEqual(1);
  expect(bar.x).toBeGreaterThan(off.x + off.width);
  expect(Math.abs(middle(players) - middle(group))).toBeLessThanOrEqual(1);
  expect(players.x).toBeGreaterThan(group.x + group.width);
  await test.click();
  // While it runs, its button reads Stop with the seconds left, and the other light's waits.
  const running = panel.locator('[data-light-test="light"]');
  await expect(running).toHaveAttribute('aria-pressed', 'true');
  await expect(running).toHaveText(/^Stop [1-4]s$/);
  await expect(panel.locator('[data-light-test="players"]')).toBeDisabled();
  // The hand-over, then red, green, blue and white, where it stays: the player had set no colour,
  // and the pad never said what it showed before.
  await expect(running).toHaveText('Test', { timeout: 6000 });
  await expect(running).toHaveAttribute('aria-pressed', 'false');
  const colours = (await hid.sent(DUALSENSE)).slice(1).map(([, bytes]) => bytes.slice(44, 47));
  expect(colours).toEqual([
    [255, 0, 0],
    [0, 255, 0],
    [0, 0, 255],
    [255, 255, 255]
  ]);

  // Pressed again while it runs, it stops, and the light bar goes back to the player's colour.
  await panel.getByLabel('Light bar colour').fill('#00ff40');
  await expect.poll(async () => (await hid.sent(DUALSENSE)).length).toBe(6);
  await running.click();
  await expect(running).toHaveText(/^Stop/);
  await running.click();
  await expect(running).toHaveText('Test');
  await expect
    .poll(async () => (await hid.sent(DUALSENSE)).at(-1)![1].slice(44, 47))
    .toEqual([0, 255, 64]);
});

test('the light test counts the player lights through a lens on the drawing, larger, in their groups', async ({
  page
}) => {
  await fakeWebHid(page);
  await page.goto('/');
  await dualSenseThroughWebHid(page);
  const drawing = page.locator('#stage .live-pad .pad-drawing');
  const lens = drawing.locator('[data-lens]');
  const magnified = (i: number) => drawing.locator(`[data-lens-player="${i}"]`);
  await tool(page, 'Light').click();
  const panel = page.locator('[data-light-panel]');
  await expect(lens).toHaveCount(0);
  await panel.getByRole('button', { name: 'Test the player lights' }).click();
  const running = panel.locator('[data-light-test="players"]');
  await expect(running).toHaveText(/^Stop [1-5]s$/);
  // Player one, the middle light, lit in the lens as in the row under the touchpad.
  await expect(lens).toBeVisible();
  await expect(magnified(2)).toHaveClass(/\bon\b/);
  await expect(magnified(1)).not.toHaveClass(/\bon\b/);
  await expect(drawing.locator('[data-player="2"]')).toHaveClass(/\bon\b/);
  // An unlit light's box, which no outline widens: larger in the lens.
  const small = (await drawing.locator('[data-player="0"]').boundingBox())!;
  const large = (await magnified(0).boundingBox())!;
  expect(large.width).toBeGreaterThan(small.width);
  expect(large.height / small.height).toBeGreaterThan(3);
  // In the lens as on the pad, the outer pair stands far out from the middle three.
  const middles = await Promise.all(
    [0, 1, 2].map(async (i) => {
      const box = (await magnified(i).boundingBox())!;
      return box.x + box.width / 2;
    })
  );
  expect(middles[1] - middles[0]).toBeGreaterThan(2 * (middles[2] - middles[1]));
  // Up to all five, then it goes as the test ends.
  await expect(magnified(0)).toHaveClass(/\bon\b/, { timeout: 6000 });
  await expect(running).toHaveText('Test', { timeout: 6000 });
  await expect(lens).toHaveCount(0);
});

test('Triggers set a DualSense’s effects through WebHID, drawn over the zones, and set them off as it closes', async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await dualSenseThroughWebHid(page);
  await tool(page, 'Triggers').click();
  // Each trigger's part of the test's card, and its meter beside the trigger.
  const l2 = page.getByRole('group', { name: 'L2', exact: true });
  const r2 = page.getByRole('group', { name: 'R2', exact: true });
  const l2Meter = page.locator('#stage [data-meter="left_trigger"]');
  const r2Meter = page.locator('#stage [data-meter="right_trigger"]');

  // Nothing is written until an effect is picked: Feedback on L2, from 30% at strength 6.
  expect(await hid.sent(DUALSENSE)).toEqual([]);
  await l2.getByLabel('Effect').selectOption('feedback');
  await expect.poll(async () => (await hid.sent(DUALSENSE)).length).toBe(1);
  let [, bytes] = (await hid.sent(DUALSENSE))[0];
  expect([bytes[0], bytes[21], bytes[22], bytes[23]]).toEqual([0x08, 0x21, 0xf8, 0x03]);
  await expect(l2Meter.locator('[data-effect="feedback"]')).toBeAttached();
  await expect(r2Meter.locator('[data-effect]')).toHaveCount(0);

  // A slider writes as it moves: strength 8 from 30%, three bits a zone, shown over its scale.
  await l2.getByLabel('Strength').fill('8');
  await expect.poll(async () => (await hid.sent(DUALSENSE)).length).toBe(2);
  [, bytes] = (await hid.sent(DUALSENSE))[1];
  expect(bytes.slice(24, 28)).toEqual([0x00, 0xfe, 0xff, 0x3f]);
  await expect(l2.getByText('8 / 8', { exact: true })).toBeVisible();

  // Same as L2, on R2's part, gives R2 L2's effect at once, and R2 follows L2 while it is on:
  // its own settings give way to a line saying so.
  await r2.getByLabel('Same as L2').check();
  await expect.poll(async () => (await hid.sent(DUALSENSE)).length).toBe(3);
  [, bytes] = (await hid.sent(DUALSENSE))[2];
  expect(bytes[0]).toBe(0x0c);
  expect(bytes.slice(10, 21)).toEqual(bytes.slice(21, 32));
  await expect(r2Meter.locator('[data-effect="feedback"]')).toBeAttached();
  await expect(r2.getByLabel('Effect')).toHaveCount(0);
  await expect(r2).toContainText('Follows L2, whose settings set both triggers.');
  // L2's settings set both.
  await l2.getByLabel('Strength').fill('4');
  await expect.poll(async () => (await hid.sent(DUALSENSE)).length).toBe(4);
  [, bytes] = (await hid.sent(DUALSENSE))[3];
  expect(bytes[0]).toBe(0x0c);
  expect(bytes.slice(10, 21)).toEqual(bytes.slice(21, 32));
  // Off again, R2 keeps the effect, to change on its own.
  await r2.getByLabel('Same as L2').uncheck();
  await expect(r2.getByLabel('Effect')).toHaveValue('feedback');
  await expect(r2.getByText('4 / 8', { exact: true })).toBeVisible();

  // Closing the test sets both off.
  await tool(page, 'Triggers').click();
  await expect.poll(async () => (await hid.sent(DUALSENSE)).length).toBe(5);
  [, bytes] = (await hid.sent(DUALSENSE))[4];
  expect([bytes[0], bytes[10], bytes[21]]).toEqual([0x0c, 0x05, 0x05]);
  await expect(page.locator('[data-effect]')).toHaveCount(0);
});

test('a pad whose WebHID reading drops keeps its cards and their effects through a pause, and closes them when unplugged', async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  // As Chrome on a Mac lists a DualSense through the Gamepad API: its name, and no ids, which link
  // it to WebHID's reading by that name.
  await expect(status(page)).toHaveAttribute('data-gamepad', 'live');
  await page.evaluate(() =>
    (window as unknown as Fakes).fakePad.connect(
      0,
      'DualSense Wireless Controller (STANDARD GAMEPAD)'
    )
  );
  await source(page, 'WebHID').click();
  await hid.report(DUALSENSE, 1, usbReport());
  await expect(reading(page, 'WebHID')).toBeVisible();
  await tool(page, 'Light').click();
  await tool(page, 'Triggers').click();
  const effect = page.getByRole('group', { name: 'L2', exact: true }).getByLabel('Effect');
  await effect.selectOption('weapon');
  await expect.poll(async () => (await hid.sent(DUALSENSE)).length).toBe(1);
  const [set] = await hid.sent(DUALSENSE);
  // Marks the cards open now, so one opened afresh would show.
  const cards = page.locator('[data-trigger-card], [data-light-panel]');
  await expect(cards).toHaveCount(2);
  await cards.evaluateAll((all) => all.forEach((card) => card.setAttribute('data-kept', '')));

  // It sends nothing for over a second, with no disconnect, as a DualSense on a Mac can: WebHID
  // takes it as gone, setting its effect off, and its next report as a new reading. That one takes
  // the old one's place: the stage stays on the pad through WebHID, its cards open as they were,
  // and the effect is set again through it.
  await hid.quiet(DUALSENSE);
  await expect.poll(async () => (await hid.sent(DUALSENSE)).length, { timeout: 5000 }).toBe(2);
  await expect(reading(page, 'WebHID')).toBeVisible();
  await hid.report(DUALSENSE, 1, usbReport());
  await expect.poll(async () => (await hid.sent(DUALSENSE)).length).toBe(3);
  expect((await hid.sent(DUALSENSE))[2]).toEqual(set);
  await expect(reading(page, 'WebHID')).toBeVisible();
  await expect(page.locator('[data-kept]')).toHaveCount(2);
  await expect(effect).toHaveValue('weapon');

  // Unplugged, it goes at once: the stage shows the pad through the Gamepad API, and the cards
  // close with the WebHID reading.
  await hid.unplug(DUALSENSE);
  await expect(reading(page, 'Gamepad API')).toBeVisible();
  await expect(page.locator('#stage .live-pad')).toBeVisible();
  await expect(cards).toHaveCount(0);
  // It comes back as a new reading, and the stage shows the pad through WebHID again, as the
  // details do, rather than the empty pad it once showed, its cards open afresh.
  await hid.plug(DUALSENSE);
  await expect(reading(page, 'WebHID')).toBeVisible();
  await expect(page.locator('#stage .live-pad')).toBeVisible();
  await expect(page.locator('#stage [data-empty-pad]')).toHaveCount(0);
  await expect(source(page, 'WebHID')).toHaveAttribute('aria-pressed', 'true');
  await expect(cards).toHaveCount(2);
  await expect(page.locator('[data-kept]')).toHaveCount(0);
  await expect(effect).toHaveValue('off');
});

test('Triggers puts the trigger test’s card under the drawing, and closing it takes it away', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fakeWebHid(page);
  await page.goto('/');
  await dualSenseThroughWebHid(page);
  const circles = page.locator('#stage [data-stick-circle]');
  await expect(circles).toHaveCount(2);
  await tool(page, 'Triggers').click();

  // One card under the drawing, in Motion's place, L2's part on the drawing's left and R2's on its
  // right, with the meters beside the triggers, a third of the drawing's height; the stick circles
  // stay in the Sticks card.
  await expect(circles).toHaveCount(2);
  const [pad, left, right, meter] = await Promise.all(
    [
      page.locator('#stage .frame'),
      page.getByRole('group', { name: 'L2', exact: true }),
      page.getByRole('group', { name: 'R2', exact: true }),
      page.locator('#stage [data-meter="left_trigger"]')
    ].map(async (part) => (await part.boundingBox())!)
  );
  const middle = pad.x + pad.width / 2;
  expect(left.y).toBeGreaterThanOrEqual(pad.y + pad.height - 1);
  expect(right.y).toBeGreaterThanOrEqual(pad.y + pad.height - 1);
  expect(left.x + left.width).toBeLessThanOrEqual(middle);
  expect(right.x).toBeGreaterThanOrEqual(middle);
  expect(meter.y + meter.height).toBeLessThanOrEqual(left.y);
  // In the margin the drawing's box leaves empty beside the pad, 8% of its width (sony.ts).
  expect(meter.x + meter.width).toBeLessThanOrEqual(pad.x + 0.08 * pad.width + 1);
  expect(Math.abs(meter.height - pad.height / 3)).toBeLessThan(2);

  // Closing it takes the card away.
  await tool(page, 'Triggers').click();
  await expect(page.getByRole('group', { name: 'L2', exact: true })).toHaveCount(0);
  await expect(circles).toHaveCount(2);
});

test('the trigger test’s parts and the light card are reached in the order they stand in', async ({
  page
}) => {
  await page.setViewportSize({ width: 1300, height: 1300 });
  await fakeWebHid(page);
  await page.goto('/');
  await dualSenseThroughWebHid(page);
  await tool(page, 'Light').click();
  await tool(page, 'Triggers').click();
  const l2 = page.getByRole('group', { name: 'L2', exact: true });
  const r2 = page.getByRole('group', { name: 'R2', exact: true });
  const panel = page.locator('[data-light-panel]');
  const boxes = () => Promise.all([l2, panel, r2].map(async (part) => (await part.boundingBox())!));
  /** The parts Tab reaches from L2's first control, in turn, until it leaves them. */
  const tabbed = async () => {
    await l2.getByLabel('Effect').focus();
    const reached: string[] = [];
    for (let presses = 0; presses < 40; presses++) {
      const part = await page.evaluate(() => {
        const at = document.activeElement;
        if (at?.closest('[data-trigger-test="left"]')) return 'L2';
        if (at?.closest('[data-light-panel]')) return 'light card';
        if (at?.closest('[data-trigger-test="right"]')) return 'R2';
        return 'past them';
      });
      if (part === 'past them') break;
      if (reached.at(-1) !== part) reached.push(part);
      await page.keyboard.press('Tab');
    }
    return reached;
  };

  // Two to a row, under one another, over Sticks and Buttons; beside the drawing, the trigger
  // test's card under it and the light card beside that, under Buttons; and in one row on a very
  // wide stage, side by side, in a row of their own. L2's part stands left of R2's, and the light card after
  // them, and Tab goes through them in that order, as a screen reader reads them.
  for (const viewport of [
    { width: 1300, height: 1300 },
    { width: 1440, height: 900 },
    { width: 1910, height: 1314 }
  ]) {
    await page.setViewportSize(viewport);
    await expect
      .poll(async () => {
        const [left, , right] = await boxes();
        return left.x + left.width <= right.x && Math.abs(left.y - right.y) <= 1;
      })
      .toBe(true);
    const [left, light, right] = await boxes();
    expect(light.y >= left.y + left.height - 1 || light.x >= right.x + right.width - 1).toBe(true);
    expect(await tabbed()).toEqual(['L2', 'R2', 'light card']);
  }
});

test('on a phone, the trigger test’s parts stand one over the other, the light card under them', async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await dualSenseThroughWebHid(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await tool(page, 'Triggers').click();
  await tool(page, 'Light').click();
  const l2 = page.getByRole('group', { name: 'L2', exact: true });
  const r2 = page.getByRole('group', { name: 'R2', exact: true });
  const [card, left, right, light, buttons] = await Promise.all(
    [
      page.locator('[data-trigger-card]'),
      l2,
      r2,
      page.locator('[data-light-panel]'),
      page.locator('#stage [data-tile="buttons"]')
    ].map(async (part) => (await part.boundingBox())!)
  );
  // First under the drawing, over the other cards: R2's part under L2's, the light card under both.
  expect(right.y).toBeGreaterThanOrEqual(left.y + left.height);
  expect(light.y).toBeGreaterThanOrEqual(card.y + card.height);
  expect(buttons.y).toBeGreaterThanOrEqual(light.y + light.height);
  // Same as L2 sets both from L2's part, as it does on a wider stage.
  await l2.getByLabel('Effect').selectOption('weapon');
  await expect.poll(async () => (await hid.sent(DUALSENSE)).length).toBe(1);
  await r2.getByLabel('Same as L2').check();
  await expect.poll(async () => (await hid.sent(DUALSENSE)).length).toBe(2);
  const [, bytes] = (await hid.sent(DUALSENSE))[1];
  expect(bytes[0]).toBe(0x0c);
  expect(bytes.slice(10, 21)).toEqual(bytes.slice(21, 32));
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test('the trigger test’s parts are named by the pad’s labels', async ({ page }) => {
  await fakeWebHid(page);
  await page.goto('/');
  await dualSenseThroughWebHid(page);
  // Answered as none of the models, the pad gets Layout back on the same stage, and its label sets
  // on the drawing, and with Xbox's labels its triggers are LT and RT.
  await openTab(page, 'Controller');
  await card(page).getByRole('button', { name: 'Not this pad?' }).click();
  await page
    .locator('[data-question="which-pad"]')
    .getByRole('button', { name: 'None of these' })
    .click();
  await page
    .locator('#stage .frame')
    .getByRole('group', { name: 'Labels' })
    .getByRole('button', { name: 'Xbox', exact: true })
    .click();
  await expect(page.locator('#stage .pad-drawing [data-control="left_trigger"]')).toContainText(
    'LT'
  );
  await tool(page, 'Triggers').click();
  const triggers = page.locator('[data-trigger-card]');
  await expect(triggers.getByRole('group', { name: 'LT', exact: true })).toBeVisible();
  await expect(triggers.getByRole('group', { name: 'RT', exact: true })).toBeVisible();
  await expect(triggers.getByLabel('Same as LT')).toBeVisible();
});

test('a write the pad did not take is said once for the pad, by a status that is always there', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await dualSenseThroughWebHid(page);
  const takesNoRoom = async (part: ReturnType<Page['locator']>) => {
    const box = (await part.boundingBox())!;
    expect(box.width).toBeLessThanOrEqual(1);
    expect(box.height).toBeLessThanOrEqual(1);
  };

  // Vibrate's status, beside it, is there for screen readers before it has anything to say, and
  // takes no room until it does.
  const rumble = page.locator('#stage .pad-tools').getByRole('status').and(page.locator('.said'));
  await expect(rumble).toHaveCount(1);
  await expect(rumble).toBeEmpty();
  await takesNoRoom(rumble);

  // So is the trigger test's, once for the pad rather than in each trigger's part.
  await tool(page, 'Triggers').click();
  const said = page.locator('[data-trigger-card]').getByRole('status');
  await expect(said).toHaveCount(1);
  await expect(said).toBeEmpty();
  await takesNoRoom(said);

  // A write the pad refuses is said there, once, whichever trigger it was for.
  await hid.refuse(DUALSENSE);
  await page
    .getByRole('group', { name: 'R2', exact: true })
    .getByLabel('Effect')
    .selectOption('bow');
  await expect(said).toHaveText('The pad did not take the effect.');
  await expect(said).toBeVisible();
  await expect(page.locator('#stage').getByText('The pad did not take the effect.')).toHaveCount(1);
});

test('the stage measures itself as its parts change size, not again at every write', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // Counts the size observers the page makes.
  await page.addInitScript(() => {
    const counted = window as unknown as { observers: number };
    counted.observers = 0;
    window.ResizeObserver = class extends window.ResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        super(callback);
        counted.observers++;
      }
    };
  });
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await dualSenseThroughWebHid(page);
  await tool(page, 'Triggers').click();
  const l2 = page.getByRole('group', { name: 'L2', exact: true });
  await l2.getByLabel('Effect').selectOption('feedback');
  await expect.poll(async () => (await hid.sent(DUALSENSE)).length).toBe(1);
  const observers = () =>
    page.evaluate(() => (window as unknown as { observers: number }).observers);
  const before = await observers();

  // A slider writes as it moves, and the stage keeps the observer it has.
  for (const [i, strength] of ['3', '5', '7', '8'].entries()) {
    await l2.getByLabel('Strength').fill(strength);
    await expect.poll(async () => (await hid.sent(DUALSENSE)).length).toBe(i + 2);
  }
  expect(await observers()).toBe(before);
});

/** The parts of the PlayStation stage that must never cover one another, by name. */
const STAGE_PARTS = {
  drawing: '#stage .live-pad',
  'L2 meter': '#stage [data-meter="left_trigger"]',
  'R2 meter': '#stage [data-meter="right_trigger"]',
  'L2 test': '#stage [data-trigger-test="left"]',
  'R2 test': '#stage [data-trigger-test="right"]',
  'light card': '#stage [data-light-panel]',
  'Buttons card': '#stage [data-tile="buttons"]',
  'Sticks card': '#stage [data-tile="sticks"]',
  'Polling rate card': '#stage [data-tile="rate"]',
  'Motion card': '#stage [data-tile="motion"]'
};

/** The parts of the stage, of STAGE_PARTS, whose boxes cross, and the controls in the trigger
 * test and the light card that something else is over at their centre. */
async function covered(page: Page): Promise<{ crossing: string[]; under: string[] }> {
  return page.evaluate((parts) => {
    const boxes = Object.entries(parts).flatMap(([name, selector]) => {
      const element = document.querySelector(selector);
      return element ? [{ name, box: element.getBoundingClientRect() }] : [];
    });
    // The meters stand inside the drawing's box, in the margin it leaves empty beside the pad,
    // which the drawings' own tests check, so they are not taken to cross the drawing.
    const apart = (a: string, b: string) => a === 'drawing' && b.endsWith('meter');
    const crossing = boxes.flatMap((a, i) =>
      boxes.slice(i + 1).flatMap((b) => {
        if (apart(a.name, b.name) || apart(b.name, a.name)) return [];
        const across = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
        const down = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
        return across > 0.5 && down > 0.5 ? [`${a.name} and ${b.name}`] : [];
      })
    );
    const controls = document.querySelectorAll<HTMLElement>(
      '#stage :is([data-trigger-test], [data-light-panel]) :is(select, input, button)'
    );
    const under = [...controls].flatMap((control) => {
      // Where the stage scrolls, as its last resort, the control is scrolled to first.
      control.scrollIntoView({ block: 'nearest' });
      const box = control.getBoundingClientRect();
      const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      if (top && (top === control || control.contains(top))) return [];
      const label = control.closest('label');
      const name =
        control.getAttribute('aria-label') ??
        (label?.querySelector('span') ?? label ?? control).textContent?.trim();
      return [`${name || control.tagName} under ${top?.className ?? 'nothing'}`];
    });
    return { crossing, under };
  }, STAGE_PARTS);
}

for (const { width, height, scale } of [
  { width: 1280, height: 720, scale: 1 },
  { width: 1316, height: 842, scale: 1 },
  { width: 1366, height: 768, scale: 1 },
  { width: 1218, height: 700, scale: 1.5 }
]) {
  test.describe(`at ${width}x${height}, ${scale * 100}%`, () => {
    test.use({ viewport: { width, height }, deviceScaleFactor: scale });

    test('the trigger test and the light card never cover each other or the rest of the stage', async ({
      page
    }) => {
      await fakeWebHid(page);
      await page.goto('/');
      await dualSenseThroughWebHid(page);
      const l2 = page.getByRole('group', { name: 'L2', exact: true });
      const r2 = page.getByRole('group', { name: 'R2', exact: true });

      // The light card, then the trigger test with it, at Off and then at two of its longest
      // effects, the stick circles in the Sticks card all the while.
      await tool(page, 'Light').click();
      await expect(page.locator('#stage [data-stick-circle]')).toHaveCount(2);
      expect(await covered(page)).toEqual({ crossing: [], under: [] });
      await tool(page, 'Triggers').click();
      await expect(l2.getByLabel('Effect')).toBeVisible();
      expect(await covered(page)).toEqual({ crossing: [], under: [] });
      await l2.getByLabel('Effect').selectOption('vibration');
      await r2.getByLabel('Effect').selectOption('machine');
      await expect(r2.getByLabel('Swaps every')).toBeVisible();
      await expect.poll(() => covered(page)).toEqual({ crossing: [], under: [] });

      // A click lands on each Effect dropdown, rather than on whatever is over it.
      for (const trigger of [l2, r2]) {
        await trigger.getByLabel('Effect').click();
        await page.keyboard.press('Escape');
      }
    });
  });
}

/** The window sizes the stage is fitted to, for the tests below: laptops', desktops', a 27-inch
 * monitor's, a tall window's and a tablet's either way up. */
const FITTED = [
  [1280, 720],
  [1366, 768],
  [1440, 900],
  [1536, 864],
  [1920, 1080],
  [2560, 1440],
  [1300, 1300],
  [1024, 768],
  [768, 1024]
] as const;

/** The details panel hidden, docked, or docked and widened by its edge. */
type PanelState = 'hidden' | 'docked' | 'widened';

/** Plugs in a pad the Gamepad API reads, named `id`, with `axes` and `buttons`, once the page
 * reads pads and knows the models. */
async function gamepadPad(page: Page, id: string, axes = 4, buttons = 17): Promise<void> {
  await page.goto('/');
  await expect(status(page)).toHaveAttribute('data-gamepad', 'live');
  await expect(page.locator('.screen')).toHaveAttribute('data-models', 'read');
  await page.evaluate(
    ([id, axes, buttons]) =>
      (window as unknown as Fakes).fakePad.connect(
        0,
        id as string,
        axes as number,
        buttons as number
      ),
    [id, axes, buttons] as const
  );
  await expect(page.locator('#stage .live-pad')).toBeVisible();
}

/** Each pad the stage is fitted to, as it is shown, and how its cards stand at each of FITTED's
 * sizes, the details panel hidden, docked, and docked and widened: in one row (l), beside the
 * drawing (b), two to a row (p) or one under another (c). */
const FITS: {
  pad: string;
  arranged: Record<PanelState, string>;
  show: (page: Page) => Promise<void>;
}[] = [
  {
    pad: 'a DualSense through WebHID',
    arranged: { hidden: 'bblllllbp', docked: 'bbbbllppc', widened: 'ppppllpcc' },
    show: async (page) => {
      await page.goto('/');
      await dualSenseThroughWebHid(page);
    }
  },
  {
    pad: 'a DualSense through WebHID with its trigger test open',
    arranged: { hidden: 'bblllllbp', docked: 'bbbbllppc', widened: 'ppppllpcc' },
    show: async (page) => {
      await page.goto('/');
      await dualSenseThroughWebHid(page);
      await tool(page, 'Triggers').click();
      await expect(page.locator('[data-trigger-card]')).toBeVisible();
    }
  },
  {
    pad: 'a DualSense through WebHID with its motor test open',
    arranged: { hidden: 'bblllllbp', docked: 'bbbbllppc', widened: 'ppppllpcc' },
    show: async (page) => {
      await page.goto('/');
      await dualSenseThroughWebHid(page);
      await vibrateTool(page).click();
      await expect(page.locator('[data-motor-test]')).toBeVisible();
    }
  },
  {
    pad: 'a DualSense through the Gamepad API',
    arranged: { hidden: 'ppppppppp', docked: 'ppppppppc', widened: 'pppppppcc' },
    show: (page) =>
      gamepadPad(
        page,
        'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'
      )
  },
  {
    pad: 'an Xbox Wireless Controller',
    arranged: { hidden: 'ppppppppp', docked: 'ppppppppc', widened: 'pppppppcc' },
    show: (page) =>
      gamepadPad(page, 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)')
  },
  {
    pad: 'a Switch Pro Controller through WebHID',
    arranged: { hidden: 'bblllllbp', docked: 'bbbbllppc', widened: 'ppbbllpcc' },
    show: async (page) => {
      await proThroughWebHid(page);
      await expect(page.locator('#stage [data-tile="motion"]')).toBeVisible();
    }
  },
  {
    pad: 'a leverless board through WebHID',
    arranged: { hidden: 'bbllllllp', docked: 'bllllllpc', widened: 'ppplllpcc' },
    show: async (page) => {
      await page.goto('/');
      await addThroughPlus(page, BOARD, board());
      await page.locator('#stage').getByRole('button', { name: 'Layout', exact: true }).click();
      await page
        .locator('.menu:visible')
        .getByRole('button', { name: 'Leverless', exact: true })
        .click();
      await expect(page.locator('#stage [data-tile="socd"]')).toBeVisible();
    }
  },
  {
    pad: 'a pad with no sticks',
    arranged: { hidden: 'ppppppppp', docked: 'ppppppppc', widened: 'pppppppcc' },
    show: (page) =>
      gamepadPad(page, 'USB Gamepad (STANDARD GAMEPAD Vendor: abcd Product: 1234)', 0, 17)
  }
];

/** How the stage stands, as laid out: how its cards stand, how far it scrolls down and across,
 * the scale the cards stand at, the drawing's height and the least it keeps, and the boxes of the
 * stage, its heading, the drawing with its meters, the drawing's cell and the cards. */
function fitOf(page: Page) {
  return page.evaluate(() => {
    const stage = document.querySelector<HTMLElement>('#stage')!;
    const style = getComputedStyle(stage);
    const around = (parts: Element[]) => {
      const boxes = parts.map((part) => part.getBoundingClientRect()).filter((box) => box.width);
      return {
        left: Math.min(...boxes.map((box) => box.left)),
        right: Math.max(...boxes.map((box) => box.right)),
        top: Math.min(...boxes.map((box) => box.top)),
        bottom: Math.max(...boxes.map((box) => box.bottom))
      };
    };
    const one = (selector: string) => around([stage.querySelector(selector)!]);
    const cards = stage.querySelectorAll(
      '[data-tile], [data-trigger-card], [data-motor-test], [data-light-panel]'
    );
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    return {
      arranged: (['lined', 'beside', 'paired'].find((name) => stage.classList.contains(name)) ??
        'column')[0],
      down: stage.scrollHeight - stage.clientHeight,
      across: stage.scrollWidth - stage.clientWidth,
      scale: Number(style.getPropertyValue('--scale')) || 1,
      drawn: stage.querySelector('.drawing')!.getBoundingClientRect().height,
      least: (stage.matches('.ns, .xs') ? 17 : 12) * rem,
      stage: around([stage]),
      head: one(':scope > .head'),
      drawing: around([stage.querySelector('.frame')!, ...stage.querySelectorAll('[data-meter]')]),
      cell: one(':scope > .drawing'),
      cards: around([...cards])
    };
  });
}

for (const { pad, arranged, show } of FITS) {
  for (const panel of ['hidden', 'docked', 'widened'] as const) {
    test(`the stage fits ${pad} at every window size, the details panel ${panel}`, async ({
      page
    }) => {
      test.setTimeout(90_000);
      // Shown at a size of its own, so the stage lays itself out afresh at each of FITTED's: a
      // panel's card that opens on a stage already laid out keeps the drawing where it stood,
      // and the room under the cards takes what it changes (controllers.test.ts).
      await page.setViewportSize({ width: 1200, height: 800 });
      if (panel === 'widened') {
        await page.addInitScript(() =>
          localStorage.setItem('padbench.panel', JSON.stringify({ width: 576 }))
        );
      }
      await fakeWebHid(page);
      await show(page);
      await page.locator('[data-focus-toggle]').click();
      if (panel === 'hidden') {
        await page.locator('header.top').getByRole('button', { name: 'Details panel' }).click();
      }
      for (const [i, [width, height]] of FITTED.entries()) {
        await page.setViewportSize({ width, height });
        // Laid out once the stage has measured its parts and stands still.
        let last = '';
        await expect
          .poll(async () => {
            const now = JSON.stringify(await fitOf(page));
            const still = now === last;
            last = now;
            return still;
          })
          .toBe(true);
        const fit: Awaited<ReturnType<typeof fitOf>> = JSON.parse(last);
        const at = `at ${width}x${height}`;
        // The cards stand as the stage's size and the pad's cards have them.
        expect(fit.arranged, at).toBe(arranged[panel][i]);
        // Nothing runs past the stage's sides; and the stage scrolls only where even the drawing at
        // its least and the cards scaled down as far as they go leave the cards too little room.
        expect(fit.across, at).toBeLessThanOrEqual(0);
        if (fit.down > 0) {
          expect(fit.scale, at).toBe(0.85);
          if (fit.arranged !== 'b') expect(Math.abs(fit.drawn - fit.least), at).toBeLessThan(1);
        }
        if (fit.arranged === 'b') {
          // Beside the drawing, the drawing and the cards together in the stage's middle, as much
          // room at either side of them, and over them, under the heading, as under them.
          const block = {
            left: Math.min(fit.cell.left, fit.cards.left),
            right: Math.max(fit.cell.right, fit.cards.right),
            top: Math.min(fit.cell.top, fit.cards.top),
            bottom: Math.max(fit.cell.bottom, fit.cards.bottom)
          };
          const left = block.left - fit.stage.left;
          const right = fit.stage.right - block.right;
          expect(Math.abs(left - right), at).toBeLessThanOrEqual(2);
          if (fit.down <= 0) {
            const over = block.top - fit.head.bottom;
            const under = fit.stage.bottom - block.bottom;
            expect(Math.abs(over - under), at).toBeLessThanOrEqual(2);
          }
        } else {
          // Over the cards, the drawing with its meters no wider than they are.
          const drawing = fit.drawing.right - fit.drawing.left;
          expect(drawing, at).toBeLessThanOrEqual(fit.cards.right - fit.cards.left + 1);
        }
      }
    });
  }
}

test('every card keeps its frame as the cards go from one row to two to a row and back', async ({
  page
}) => {
  // A card's frame is drawn on its ::before and ::after, which Chrome can drop from a size
  // container as the cards change arrangement (ButtonsFrame.svelte).
  const unframed = () =>
    page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('#stage .cut')]
        .filter((box) => box.offsetParent !== null)
        .filter((box) =>
          ['::before', '::after'].some((part) => getComputedStyle(box, part).width === 'auto')
        )
        .map((box) => box.dataset.tile ?? box.className)
    );
  await page.setViewportSize({ width: 2400, height: 1300 });
  await fakeWebHid(page);
  await page.goto('/');
  await dualSenseThroughWebHid(page);
  await page.locator('[data-focus-toggle]').click();
  for (const [width, arranged] of [
    [2400, 'lined'],
    [1200, 'paired'],
    [2400, 'lined']
  ] as const) {
    await page.setViewportSize({ width, height: 1300 });
    await expect(page.locator('#stage')).toHaveClass(new RegExp(`\\b${arranged}\\b`));
    expect(await unframed(), `${arranged} at ${width}x1300`).toEqual([]);
  }
});

test('a Bluetooth DualSense in its reduced mode gets the warning before Light writes to it', async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await hid.bluetooth();
  await dualSenseThroughWebHid(page, REDUCED);
  await tool(page, 'Light').click();
  await page.locator('[data-light-panel]').getByLabel('Light bar colour').fill('#00ff00');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Setting its light switches it to its full report');
  expect(await hid.sent(DUALSENSE)).toEqual([]);
  await dialog.getByRole('button', { name: 'Switch and set the light' }).click();
  await expect.poll(async () => (await hid.sent(DUALSENSE)).length).toBe(2);
  const [[id, setup], [, light]] = await hid.sent(DUALSENSE);
  expect([id, setup.length, light.length]).toEqual([0x31, 77, 77]);
  expect(light.slice(46, 49)).toEqual([0, 255, 0]);
});

test('a Bluetooth DualSense switches to its full report from its Controller tab, after the warning', async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await hid.bluetooth();
  await dualSenseThroughWebHid(page, REDUCED);
  await openTab(page, 'Controller');
  const offer = card(page).locator('[data-switch]');
  await expect(offer).toContainText('its touchpad, motion and battery come only with its full one');
  // Reading its calibration switches it, as it may a real one. Its battery is at 7 of 10,
  // discharging.
  await expect(page.locator('.stage .pad-status')).not.toContainText('%');
  await hid.switchOn(DUALSENSE, 0x05, 0x31, fullReport({ 52: 0x07 }));
  await offer.getByRole('button', { name: 'Switch to its full report' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText(
    'Switching it to its full report adds its touchpad, motion and battery'
  );
  expect(await hid.featureReads(DUALSENSE)).toEqual([]);
  await dialog.getByRole('button', { name: 'Switch', exact: true }).click();
  await expect(offer).toHaveCount(0);
  expect(await hid.featureReads(DUALSENSE)).toEqual([0x05]);
  expect(await hid.sent(DUALSENSE)).toEqual([]);
  // The battery the full report carries, on the stage, and its lowest step as under the first,
  // never empty.
  await expect(page.locator('.stage .pad-status')).toHaveText(/Bluetooth\s*70%/);
  await hid.report(DUALSENSE, 0x31, fullReport({ 52: 0x00 }));
  await expect(page.locator('.stage .pad-status')).toHaveText(/Bluetooth\s*<10%/);

  // The comparison says whether the Gamepad API still follows it, from the switch on.
  await openTab(page, 'Raw');
  const following = card(page).locator('[data-compare] [data-following]');
  await expect(following).toContainText('Press a few buttons to see whether');
  await hid.report(DUALSENSE, 0x31, fullReport({ 7: 0x28, 52: 0x07 }));
  await page.evaluate(() => (window as unknown as Fakes).fakePad.press(0, 0, true));
  await expect(following).toContainText(
    '1 through WebHID, 1 of them through the Gamepad API too, which still follows it.'
  );

  // And the test details say what switched it, for the hardware check.
  await page.getByRole('contentinfo').getByRole('button', { name: 'Feedback' }).click();
  const feedback = page.getByRole('dialog', { name: 'Feedback' });
  await feedback.getByRole('button', { name: 'test details' }).click();
  await expect(feedback.locator('[data-test-details]')).toContainText(
    'Switch to the full report: after reading feature report 0x05'
  );
});

test('the Controller tab says so when a Bluetooth DualSense did not switch', async ({ page }) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await hid.bluetooth();
  await dualSenseThroughWebHid(page, REDUCED);
  await openTab(page, 'Controller');
  const offer = card(page).locator('[data-switch]');
  await offer.getByRole('button', { name: 'Switch to its full report' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Switch', exact: true }).click();
  await expect(offer.getByRole('status')).toHaveText('Switching to its full report…');
  // Its calibration, then its firmware, then an output report that sets nothing, a second each.
  await expect(offer.getByRole('status')).toHaveText('It did not switch to its full report.', {
    timeout: 6000
  });
  expect(await hid.featureReads(DUALSENSE)).toEqual([0x05, 0x20]);
  const sent = await hid.sent(DUALSENSE);
  expect(sent).toHaveLength(1);
  const [id, bytes] = sent[0];
  expect([id, bytes.length, bytes[1], ...bytes.slice(2, 5)]).toEqual([0x31, 77, 0x10, 0, 0, 0]);
});

test('two pads of one model are linked by a press through both, and Forget goes back', async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await expect(status(page)).toHaveAttribute('data-gamepad', 'live');
  await page.evaluate(() => (window as unknown as Fakes).fakePad.connect(0));
  await page.evaluate(() => (window as unknown as Fakes).fakePad.connect(1));
  // Chrome lists pads once a button on one is pressed, and a pad that has not changed since it
  // was listed waits unseen beside one of its model that has: each is used here, as a player does.
  const use = (down: boolean) =>
    page.evaluate((down) => {
      const { fakePad } = window as unknown as Fakes;
      for (const slot of [0, 1]) fakePad.press(slot, 3, down);
    }, down);
  await use(true);
  await page.waitForTimeout(100);
  await use(false);
  const pads = tab(page, DUALSENSE, 'Gamepad API');
  await expect(pads).toHaveCount(2);
  await pads.nth(1).click();

  // WebHID on the second: the picker approves the model, but nothing says which of the two pads
  // it is, so this one asks for a press, and its WebHID reading waits unseen.
  await source(page, 'WebHID').click();
  const ask = page
    .locator('#stage .pad-tools')
    .getByText('Two pads match. Press a button on this one.');
  await expect(ask).toBeVisible();
  await hid.report(DUALSENSE, 1, usbReport());
  await expect(pads).toHaveCount(2);
  await expect(tab(page, DUALSENSE, 'WebHID')).toHaveCount(0);

  // ✕ through both at once links them: the second pad is read through WebHID, the first as it
  // was.
  await page.evaluate(
    ([name, bytes]) => {
      const fakes = window as unknown as Fakes;
      fakes.fakeHid.report(name, 1, bytes);
      fakes.fakePad.press(1, 0, true);
    },
    [DUALSENSE, usbReport({ 7: 0x28 })] as const
  );
  await expect(reading(page, 'WebHID')).toBeVisible();
  await expect(ask).toHaveCount(0);
  await expect(pads).toHaveCount(1);
  await expect(tab(page, DUALSENSE, 'WebHID')).toHaveCount(1);

  // Forgetting it goes back to the same pad's Gamepad API reading, which the link knows.
  await card(page).getByRole('button', { name: 'Forget', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(pads).toHaveCount(2);
  await expect(page.getByRole('heading', { name: /through the Gamepad API$/ })).toBeAttached();
  await expect(padName(page)).toBeFocused();
});

test('a controller with nothing padbench can read shows its rate and raw reports only', async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await expect(status(page)).toHaveAttribute('data-webhid', 'live');
  await add(page).click();

  // The picker for any controller: decoded models by their ids, and the controller usages.
  expect(await hid.filters()).toEqual([ANY]);
  // Declared as it opens, with no controls, where the others wait for their first report, it is
  // the first to connect, so it is chosen.
  const pad = card(page).filter({ hasText: VENDOR });
  await openTab(page, 'Controller');
  await expect(page.locator('#stage .message')).toHaveText(
    /^PadBench finds no control it can read in this controller's reports/
  );
  await expect(pad.locator('[data-rate]')).toBeVisible();
  await expect(page.locator('#stage ul.buttons li[data-control]')).toHaveCount(0);
  await expect(pad.locator('.live-pad')).toHaveCount(0);

  // Its bytes, in its Raw tab.
  await hid.report(VENDOR, 0, [1, 2, 3, 4, 5, 6, 7, 8]);
  await openTab(page, 'Raw');
  await pad.getByText('Raw reports').click();
  await expect(pad.locator('.raw-reports caption')).toHaveText('Report 0x00: 8 bytes');
  await expect(pad.locator('.raw-reports td')).toHaveText([
    '01',
    '02',
    '03',
    '04',
    '05',
    '06',
    '07',
    '08'
  ]);

  // A device that interleaves report ids shows each in a table of its own, both kept current.
  for (let i = 0; i < 6; i++) {
    await hid.report(VENDOR, 0, [i, 2, 3, 4, 5, 6, 7, 8]);
    await hid.report(VENDOR, 3, [0xf0 + i, 0]);
  }
  await hid.report(VENDOR, 5, [7]);
  await expect(pad.locator('.raw-reports caption')).toHaveText([
    'Report 0x00: 8 bytes',
    'Report 0x03: 2 bytes',
    'Report 0x05: 1 byte'
  ]);
  await expect(pad.locator('.raw-reports table[data-report="0"] td').first()).toHaveText('05');
  await expect(pad.locator('.raw-reports table[data-report="3"] td').first()).toHaveText('f5');
});

/** Adds every fake controller through WebHID, once the models are read, and chooses `name`'s,
 * once its first report, of report id `id`, declares it. */
/** Adds the pads through "+", and shows the one named `name` once `first` declares it. */
async function addThroughPlus(page: Page, name: string, first: number[], id = 0): Promise<void> {
  await expect(page.locator('.screen[data-models="read"]')).toBeAttached();
  await expect(status(page)).toHaveAttribute('data-webhid', 'live');
  await add(page).click();
  await fakeHid(page).report(name, id, first);
  await tab(page, name, 'WebHID').click();
}

test('a generic pad is read through its descriptor, and named and drawn as its record says', async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await addThroughPlus(page, BOARD, board());
  const drawn = (selector: string) => page.locator(`.stage .live-pad ${selector}`);

  // Its record says Button 2 is GP2040-CE's B1, the bottom face button.
  await openTab(page, 'Controller');
  await hid.report(BOARD, 0, board([1]));
  await expect(page.locator('#stage ul.buttons li[data-control="south"]')).toHaveAttribute(
    'data-pressed',
    'true'
  );
  await expect(drawn('[data-control="south"]')).toHaveClass(/pressed/);
  // L2 only clicks, and pulls its trigger all the way; up on the hat is the d-pad's up, and
  // Button 17, which repeats it, is left out; the left stick, X, pushed right.
  await hid.report(BOARD, 0, board([6, 16], 0, [255, 128, 128, 128]));
  await expect(drawn('[data-control="left_trigger"]')).toHaveClass(/pressed/);
  await expect(page.locator('#stage ul.buttons li[data-control="dpad_up"]')).toHaveAttribute(
    'data-pressed',
    'true'
  );
  await expect(page.locator('#stage ul.buttons li[data-control="button16"]')).toHaveCount(0);
  await expect(drawn('[data-stick="left"]')).toHaveClass(/moved/);
  // A button its record leaves numbered keeps its number, as Chrome numbers it.
  await expect(page.locator('#stage ul.buttons')).toContainText('B14');
  await expect(page.locator('[data-notice="unnamed"]')).toHaveCount(0);

  // Its guided capture keeps the descriptor's items, and the connection its record gives, which
  // the descriptor cannot.
  await hid.report(BOARD, 0, board());
  await openTab(page, 'Raw');
  // Its Raw tab lays its collection out to be read: its usage, named, and its input report, then
  // its items, folded away until opened, a row each, with their usages in hexadecimal, a list's
  // page written once, and the flags that set an item apart.
  const collections = card(page).locator('[data-collections]');
  await expect(collections.locator('p')).toHaveText('Usage 0001:0005 (gamepad)');
  await expect(collections).toContainText('Report 0x00: 9 bytes');
  await expect(collections.locator('table')).toBeHidden();
  await collections.getByText('4 items').click();
  const items = collections.locator('tbody tr');
  await expect(items).toHaveCount(4);
  await expect(items.nth(0).locator('td')).toHaveText([
    '0x00',
    '1',
    '32',
    '0009:0001–0020',
    '0',
    '1',
    ''
  ]);
  await expect(items.nth(1).locator('td')).toHaveText([
    '0x00',
    '4',
    '1',
    '0001:0039',
    '0',
    '7',
    'Null state'
  ]);
  await expect(items.nth(2).locator('td')).toHaveText([
    '0x00',
    '4',
    '1',
    '—',
    '0',
    '1',
    'Constant, Array'
  ]);
  await expect(items.nth(3).locator('td')).toHaveText([
    '0x00',
    '8',
    '4',
    '0001:0030, 0031, 0032, 0035',
    '0',
    '255',
    ''
  ]);
  await card(page).getByText('Raw reports').click();
  await card(page).getByRole('button', { name: 'Start a guided capture' }).click();
  await expect(card(page).locator('.capture .prompt')).toHaveText(/^Hold the bottom face button/, {
    timeout: 3000
  });
  const skip = card(page).getByRole('button', { name: 'Skip' });
  while ((await skip.count()) > 0) await skip.click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    card(page).getByRole('button', { name: 'Save the capture' }).click()
  ]);
  expect(download.suggestedFilename()).toMatch(/^10c4-82c0-usb-\d{4}-\d\d-\d\d\.json$/);
  const file = JSON.parse(readFileSync(await download.path(), 'utf8'));
  expect(file.padbench_capture).toBe(2);
  expect(file.device.bus).toBe('usb');
  expect(file.device.collections[0].inputReports).toEqual([[0, 9]]);
  expect(file.device.collections[0].items[1]).toMatchObject({
    reportSize: 4,
    usages: [0x1_0039],
    logicalMaximum: 7,
    hasNull: true
  });
});

test("on Xbox's stage through the device Windows makes, Vibrate chooses the Gamepad API, where the test plays", async ({
  page
}) => {
  await fakeWebHid(page);
  await page.addInitScript(() => {
    // Chrome gives a wired Xbox pad an actuator that plays the dual rumble and the trigger
    // motors, and records each effect.
    const played: unknown[] = [];
    (window as unknown as { played: unknown[] }).played = played;
    (window as unknown as { actuator: unknown }).actuator = {
      effects: ['dual-rumble', 'trigger-rumble'],
      playEffect: (type: string, params: unknown) => {
        played.push([type, params]);
        return new Promise((resolve) => setTimeout(() => resolve('preempted'), 50));
      },
      reset: () => Promise.resolve('complete')
    };
  });
  const hid = fakeHid(page);
  await page.goto('/');
  await expect(page.locator('.screen[data-models="read"]')).toBeAttached();
  await expect(status(page)).toHaveAttribute('data-webhid', 'live');
  await page.evaluate((id) => {
    (window as unknown as Fakes).fakeHid.xbox();
    (window as unknown as Fakes).fakePad.connect(0, id);
  }, XINPUT);
  const through = (via: string) =>
    page.getByRole('heading', { name: new RegExp(`, through ${via}$`) });
  await source(page, 'WebHID').click();
  await hid.report(XBOX, 0, xbox());
  await expect(through('WebHID')).toBeAttached();

  // Read through the device, which padbench writes nothing to, the pad keeps Xbox's stage, with no
  // light card; Vibrate chooses its Gamepad API reading, which plays the motor test.
  const tools = page.locator('#stage .pad-tools');
  await expect(tools.getByRole('button', { name: 'Light' })).toHaveCount(0);
  const vibrate = tools.getByRole('button', { name: 'Vibrate', exact: true });
  await expect(vibrate).toHaveAttribute('aria-pressed', 'false');
  await vibrate.click();
  await expect(through('the Gamepad API')).toBeAttached();
  await expect(vibrate).toHaveAttribute('aria-pressed', 'true');
  const trigger = page.locator('[data-motor-test] [data-motor-row="left-trigger"]');
  await trigger.locator('[data-play]').click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { played: unknown[] }).played[0]))
    .toEqual([
      'trigger-rumble',
      {
        duration: 1000,
        startDelay: 0,
        strongMagnitude: 0,
        weakMagnitude: 0,
        leftTrigger: 0.5,
        rightTrigger: 0
      }
    ]);
  // Back on the device, the test is not there, and Vibrate is not pressed.
  await source(page, 'WebHID').click();
  await expect(through('WebHID')).toBeAttached();
  await expect(page.locator('[data-motor-test]')).toHaveCount(0);
  await expect(vibrate).toHaveAttribute('aria-pressed', 'false');
});

test('an XInput pad is read through the device Windows makes for it, linked, and known by it', async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await expect(page.locator('.screen[data-models="read"]')).toBeAttached();
  await expect(status(page)).toHaveAttribute('data-webhid', 'live');
  await page.evaluate(
    ([id, only]) => {
      const fakes = window as unknown as Fakes;
      fakes.fakeHid.xbox();
      fakes.fakeHid.only = only;
      fakes.fakePad.connect(0, id);
    },
    [XINPUT, XBOX]
  );
  const through = (via: string) =>
    page.getByRole('heading', { name: new RegExp(`, through ${via}$`) });
  await expect(through('the Gamepad API')).toBeAttached();

  // Where the browser has WebHID, an XInput pad can be read through it: the picker offers the
  // device Windows makes for every Xbox pad, and the two readings link, one of each, so the pad
  // shows once, through WebHID.
  await source(page, 'WebHID').click();
  expect(await hid.filters()).toEqual([
    [
      { vendorId: 0x045e, productId: 0x02ff },
      { usagePage: 1, usage: 5 }
    ]
  ]);
  await hid.report(XBOX, 0, xbox());
  await expect(through('WebHID')).toBeAttached();
  await expect(source(page, 'WebHID')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('navigation', { name: 'Controllers' })).toHaveCount(0);

  // Its controls are named by the map for Windows' report: Button 1 is A, the bottom face button,
  // and each trigger is half of Z, let go at its middle, and resting while the other is pulled.
  const drawn = (selector: string) => page.locator(`.stage .live-pad ${selector}`);
  await hid.report(XBOX, 0, xbox([0]));
  await expect(drawn('[data-control="south"]')).toHaveClass(/pressed/);
  await hid.report(XBOX, 0, xbox());
  await openTab(page, 'Raw');
  const pulled = (trigger: string) => page.locator(`[data-axis="${trigger}"] .value`);
  await expect(pulled('left_trigger')).toHaveText('0% (128)');
  await expect(pulled('right_trigger')).toHaveText('0% (128)');
  await hid.report(XBOX, 0, xbox([], 8, 255));
  await expect(pulled('left_trigger')).toHaveText('100% (255)');
  await expect(pulled('right_trigger')).toHaveText('0% (128)');
  await hid.report(XBOX, 0, xbox([], 8, 0));
  await expect(pulled('left_trigger')).toHaveText('0% (128)');
  await expect(pulled('right_trigger')).toHaveText('100% (0)');
  await hid.report(XBOX, 0, xbox());

  // Which pad it is, the device cannot say: it is drawn as the One, which it presents as, and
  // through either source the Xbox pads that present it are offered, with "None of these"; the
  // answer draws the pad as itself through both.
  await expect(drawn('.pad-drawing')).toHaveAttribute('data-skin', 'xbox-one');
  await openTab(page, 'Controller');
  const offered = card(page).locator('button[data-model]');
  await expect(offered).toHaveCount(4);
  await source(page, 'Gamepad API').click();
  await expect(through('the Gamepad API')).toBeAttached();
  await expect(offered).toHaveCount(4);
  await expect(drawn('.pad-drawing')).toHaveAttribute('data-skin', 'xbox-one');
  // The pad keeps the device's name through either source.
  const named = page.locator('[data-pad-name] .name');
  await expect(named).toHaveText(XBOX);
  await expect(
    page.getByRole('heading', { name: `${XBOX}, through the Gamepad API` })
  ).toBeAttached();
  await card(page).locator('button[data-model="microsoft-xbox-wireless-controller"]').click();
  await expect(drawn('.pad-drawing')).toHaveAttribute('data-skin', 'xbox-series');
  await source(page, 'WebHID').click();
  await expect(through('WebHID')).toBeAttached();
  await expect(drawn('.pad-drawing')).toHaveAttribute('data-skin', 'xbox-series');
  // Windows runs an Xbox pad's light, so through either source the tab lists none.
  await expect(card(page).locator('[data-feature="light"]')).toHaveCount(0);
});

test("an XInput pad on Windows' Xbox 360 driver is offered by the picker, linked, and named with no guess or check", async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await expect(page.locator('.screen[data-models="read"]')).toBeAttached();
  await expect(status(page)).toHaveAttribute('data-webhid', 'live');
  await page.evaluate(
    ([id, only]) => {
      const fakes = window as unknown as Fakes;
      fakes.fakeHid.xbox360();
      fakes.fakeHid.only = only;
      fakes.fakePad.connect(0, id);
    },
    [XINPUT, XBOX_360]
  );
  const through = (via: string) =>
    page.getByRole('heading', { name: new RegExp(`, through ${via}$`) });
  await expect(through('the Gamepad API')).toBeAttached();

  // The device has the pad's own ids, which the Gamepad API does not give, so the picker lists
  // every gamepad beside the Xbox One driver's device; the two readings link, one of each, and
  // the pad shows once, through WebHID.
  await source(page, 'WebHID').click();
  expect(await hid.filters()).toEqual([
    [
      { vendorId: 0x045e, productId: 0x02ff },
      { usagePage: 1, usage: 5 }
    ]
  ]);
  await hid.report(XBOX_360, 0, xbox360());
  await expect(through('WebHID')).toBeAttached();
  await expect(source(page, 'WebHID')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('navigation', { name: 'Controllers' })).toHaveCount(0);

  // Its report is Windows' own, so the map for it names every control: nothing is left numbered,
  // and no notice offers a guess or a check.
  const drawn = (selector: string) => page.locator(`.stage .live-pad ${selector}`);
  await hid.report(XBOX_360, 0, xbox360([0]));
  await expect(drawn('[data-control="south"]')).toHaveClass(/pressed/);
  await hid.report(XBOX_360, 0, xbox360([7]));
  await expect(drawn('[data-control="start"]')).toHaveClass(/pressed/);
  await hid.report(XBOX_360, 0, xbox360());
  await expect(page.locator('[data-notice="unnamed"]')).toHaveCount(0);
  await expect(page.locator('[data-notice="guessed"]')).toHaveCount(0);
  await openTab(page, 'Raw');
  await expect(page.locator('#stage ul.buttons li[data-control^="button"]')).toHaveCount(0);
  const pulled = (trigger: string) => page.locator(`[data-axis="${trigger}"] .value`);
  await expect(pulled('left_trigger')).toHaveText(/^0% /);
  await hid.report(XBOX_360, 0, xbox360([], 0xffff));
  await expect(pulled('left_trigger')).toHaveText(/^100% /);
  await expect(pulled('right_trigger')).toHaveText(/^0% /);
  await hid.report(XBOX_360, 0, xbox360([], 0));
  await expect(pulled('right_trigger')).toHaveText(/^100% /);
  await hid.report(XBOX_360, 0, xbox360());

  // The pad keeps the device's name through either source.
  await source(page, 'Gamepad API').click();
  await expect(
    page.getByRole('heading', { name: `${XBOX_360}, through the Gamepad API` })
  ).toBeAttached();
});

test("a pad a Mac presents with the Xbox 360 controller's own report is read a byte along, and named with no guess or check", async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await expect(page.locator('.screen[data-models="read"]')).toBeAttached();
  await expect(status(page)).toHaveAttribute('data-webhid', 'live');
  await page.evaluate((only) => {
    const fakes = window as unknown as Fakes;
    fakes.fakeHid.xbox360Mac();
    fakes.fakeHid.only = only;
  }, XBOX_360_MAC);
  await add(page).click();
  await hid.report(XBOX_360_MAC, 0, xbox360Mac());
  await expect(page.getByRole('heading', { name: /, through WebHID$/ })).toBeAttached();

  // The report came without its first byte, so each control is read a byte along from where it
  // came: a trigger pulled all the way holds no button, and moves no other axis.
  const drawn = (selector: string) => page.locator(`.stage .live-pad ${selector}`);
  const pulled = (trigger: string) => page.locator(`[data-axis="${trigger}"] .value`);
  await hid.report(XBOX_360_MAC, 0, xbox360Mac([12]));
  await expect(drawn('[data-control="south"]')).toHaveClass(/pressed/);
  await hid.report(XBOX_360_MAC, 0, xbox360Mac([4]));
  await expect(drawn('[data-control="start"]')).toHaveClass(/pressed/);
  await expect(drawn('[data-control="south"]')).not.toHaveClass(/pressed/);
  await hid.report(XBOX_360_MAC, 0, xbox360Mac([0]));
  await expect(drawn('[data-control="dpad_up"]')).toHaveClass(/pressed/);
  await hid.report(XBOX_360_MAC, 0, xbox360Mac());

  // One map names every control of the report: nothing is left numbered, and no notice offers a
  // guess or a check.
  await expect(page.locator('[data-notice="unnamed"]')).toHaveCount(0);
  await expect(page.locator('[data-notice="guessed"]')).toHaveCount(0);
  await openTab(page, 'Raw');
  await expect(page.locator('#stage ul.buttons li[data-control^="button"]')).toHaveCount(0);
  await expect(pulled('left_trigger')).toHaveText(/^0% /);
  await hid.report(XBOX_360_MAC, 0, xbox360Mac([], 0xff));
  await expect(pulled('left_trigger')).toHaveText(/^100% /);
  await expect(pulled('right_trigger')).toHaveText(/^0% /);
  for (const button of ['south', 'east', 'west', 'north', 'left_shoulder', 'guide']) {
    await expect(drawn(`[data-control="${button}"]`)).not.toHaveClass(/pressed/);
  }
  await hid.report(XBOX_360_MAC, 0, xbox360Mac([], 0, 0xff));
  await expect(pulled('right_trigger')).toHaveText(/^100% /);
  await expect(pulled('left_trigger')).toHaveText(/^0% /);
  await hid.report(XBOX_360_MAC, 0, xbox360Mac());
});

test('an XInput pad and the device Windows makes for it, added through "+", show as one pad', async ({
  page
}) => {
  await fakeWebHid(page);
  await page.goto('/');
  await expect(page.locator('.screen[data-models="read"]')).toBeAttached();
  await expect(status(page)).toHaveAttribute('data-webhid', 'live');
  await page.evaluate((id) => {
    (window as unknown as Fakes).fakeHid.xbox();
    (window as unknown as Fakes).fakePad.connect(0, id);
  }, XINPUT);
  await add(page).click();
  await fakeHid(page).report(XBOX, 0, xbox());
  // Linked, one of each: one pad, read through WebHID once it is approved, with no tab of its
  // own for the XInput reading. ("+" approves every fake device the picker lists, so the one
  // padbench can read nothing of shows beside it.)
  const tabs = page.getByRole('navigation', { name: 'Controllers' }).getByRole('button');
  await expect(tabs.filter({ hasText: XBOX })).toHaveCount(1);
  await expect(tabs.filter({ hasText: 'XInput' })).toHaveCount(0);
  await tabs.filter({ hasText: XBOX }).click();
  await expect(source(page, 'WebHID')).toHaveAttribute('aria-pressed', 'true');
  // Its tab is first, in the place of its first reading, the XInput one, through either source.
  await expect(tabs.first()).toContainText(XBOX);
  await source(page, 'Gamepad API').click();
  await expect(source(page, 'Gamepad API')).toHaveAttribute('aria-pressed', 'true');
  await expect(tabs.first()).toContainText(XBOX);
  await expect(tabs.filter({ hasText: XBOX })).toHaveCount(1);
});

test('a generic pad its record does not name is named by SDL_GameControllerDB', async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  // Its mapping in SDL_GameControllerDB: a:b2, and rightx and righty DirectInput's third and
  // fourth axes, which are its Z and Rz.
  await addThroughPlus(page, MAYFLASH, generic(2));
  await openTab(page, 'Controller');
  await hid.report(MAYFLASH, 0, generic(2, [2], 8, [128, 128, 128, 0]));
  await expect(page.locator('#stage ul.buttons li[data-control="south"]')).toHaveAttribute(
    'data-pressed',
    'true'
  );
  await expect(page.locator('.stage .live-pad [data-stick="right"]')).toHaveClass(/moved/);
  await expect(page.locator('[data-notice="unnamed"]')).toHaveCount(0);
});

/** HORI's Fighting Stick α at 0f0d:011c, which its record lists for its PS4 mode with no map. */
const HORI = 'HORI FIGHTING STICK α';

test("a stick at ids its record maps nothing under is named by its mode's map, which it fits", async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  // Its record maps its PS4 mode under 0f0d:01fa, the ids the stick on hand presents, and its
  // descriptor declares every control that map names, as the DualShock 4's report does.
  await addThroughPlus(page, HORI, ds4(), 1);
  await expect(padName(page)).toHaveText('HORI Fighting Stick α');
  await expect(page.locator('.stage .pad-drawing')).toHaveAttribute('data-layout', 'arcade');
  await openTab(page, 'Controller');
  // Cross, Button 2, is the bottom face button, and the touchpad's click is Button 14.
  await hid.report(HORI, 1, ds4([1, 13]));
  for (const control of ['south', 'touchpad']) {
    await expect(page.locator(`#stage ul.buttons li[data-control="${control}"]`)).toHaveAttribute(
      'data-pressed',
      'true'
    );
  }
  await expect(page.locator('#stage ul.buttons li[data-control^="button"]')).toHaveCount(0);
  await expect(page.locator('[data-notice="unnamed"]')).toHaveCount(0);
});

test('a DualShock 4 is read by its own decoder, with its touchpad, motion and battery', async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  // "Wireless Controller" at Sony's second ids, as the Tarantula Pro presents them in its PS4
  // mode: its decoder names every control, and it is drawn as a DualShock 4.
  await addThroughPlus(page, DS4, ds4(), 1);
  await expect(page.locator('.stage .live-pad [data-skin="dualshock-4"]')).toBeVisible();
  await openTab(page, 'Controller');
  await expect(card(page)).toContainText('USB');
  await hid.report(DS4, 1, ds4([1, 13]));
  for (const control of ['south', 'touchpad']) {
    await expect(page.locator(`#stage ul.buttons li[data-control="${control}"]`)).toHaveAttribute(
      'data-pressed',
      'true'
    );
  }
  // L2 pulls its trigger; its button is left out, as the trigger's own pull says when it is
  // pressed.
  await hid.report(DS4, 1, ds4([6], 8, [255, 0]));
  await expect(page.locator('.stage .live-pad [data-control="left_trigger"]')).toHaveClass(
    /pressed/
  );
  await expect(page.locator('#stage ul.buttons li[data-control^="button"]')).toHaveCount(0);
  await expect(page.locator('[data-notice="unnamed"]')).toHaveCount(0);

  // Its touchpad, motion sensors and battery, in its Raw tab: finger 5 down at 960, 540.
  await openTab(page, 'Raw');
  const pad = card(page);
  await expect(pad.locator('[data-touch]')).toHaveText('No finger');
  await expect(pad.locator('[data-battery]')).toHaveText('Level 6 of 10, discharging');
  await expect(pad.locator('[data-motion-accel] dd')).toHaveText(['0.00', '1.00', '0.00']);
  await hid.report(DS4, 1, ds4([], 8, [0, 0], [0x05, 0xc0, 0xc3, 0x21]));
  await expect(pad.locator('[data-touch]')).toHaveText('Finger 5 at 960, 540');
});

test('a Switch Pro Controller is shaken hands with, then read with its motion and battery', async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await expect(page.locator('.screen[data-models="read"]')).toBeAttached();
  await expect(status(page)).toHaveAttribute('data-webhid', 'live');
  await add(page).click();
  // Its handshake, before anything shows: the USB commands, then the reads of its memory, motion
  // on and the full report, then vibration on, the reads of its colours and the read of its player
  // lights, each answered.
  await expect
    .poll(async () =>
      (await hid.sent(PRO)).map(([id, data]) => [id, id === 0x80 ? data[0] : data[9]])
    )
    .toEqual([
      [0x80, 2],
      [0x80, 3],
      [0x80, 2],
      [0x80, 4],
      [0x01, 0x10],
      [0x01, 0x10],
      [0x01, 0x10],
      [0x01, 0x10],
      [0x01, 0x40],
      [0x01, 0x03],
      [0x01, 0x48],
      [0x01, 0x10],
      [0x01, 0x10],
      [0x01, 0x31]
    ]);
  await hid.report(PRO, 0x30, pro());
  await tab(page, PRO, 'WebHID').click();
  await openTab(page, 'Controller');
  await expect(card(page)).toContainText('USB');
  // B, its bottom face button, and ZR, a trigger fully pulled.
  await hid.report(PRO, 0x30, pro([0x04 | 0x80, 0, 0]));
  await expect(page.locator('#stage ul.buttons li[data-control="south"]')).toHaveAttribute(
    'data-pressed',
    'true'
  );
  await expect(page.locator('.stage .live-pad [data-control="right_trigger"]')).toHaveClass(
    /pressed/
  );
  // What its player lights show, as it said, and the colours it stores, grips' included.
  await expect(card(page).locator('[data-player-lights]')).toHaveText('1 lit');
  await expect(card(page).locator('[data-colours]')).toHaveText(
    'Body #323232, buttons #e6e6e6, grips #1e1e1e and #282828'
  );
  // Its memory holds no calibration of its sticks, so they are measured against a range assumed.
  await expect(card(page).locator('[data-calibration]')).toHaveText(
    "None read, so the sticks' figures are estimates"
  );
  // On Nintendo's stage, Vibrate opens the motor test, whose writes the tests below check, in
  // place of the vibration test.
  await expect(page.locator('.pad-tools [data-vibrate]')).toHaveCount(0);
  await expect(page.locator('.pad-tools [data-tool="vibrate"]')).toHaveAttribute(
    'aria-pressed',
    'false'
  );

  await openTab(page, 'Raw');
  const pad = card(page);
  await expect(pad.locator('[data-battery]')).toHaveText('Level 4 of 4, charging');
  await expect(pad.locator('[data-motion-accel] dd')).toHaveText(['0.00', '1.00', '0.00']);
});

/** Adds the Pro Controller through "+", lets its handshake run, and reads it through WebHID. */
async function proThroughWebHid(page: Page): Promise<ReturnType<typeof fakeHid>> {
  const hid = fakeHid(page);
  await page.goto('/');
  await expect(page.locator('.screen[data-models="read"]')).toBeAttached();
  await expect(status(page)).toHaveAttribute('data-webhid', 'live');
  await add(page).click();
  await expect
    .poll(async () => (await hid.sent(PRO)).some(([id, data]) => id === 0x01 && data[9] === 0x31))
    .toBe(true);
  // A pad keeps sending its reports, so one sent before the handshake is through is sent again.
  await expect(async () => {
    await hid.report(PRO, 0x30, pro());
    await expect(tab(page, PRO, 'WebHID')).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await tab(page, PRO, 'WebHID').click();
  return hid;
}

/** The subcommands written to the Pro Controller from `from` on, each its number and the
 * arguments that follow it, as hexadecimal. */
async function subcommands(hid: ReturnType<typeof fakeHid>, from: number): Promise<string[]> {
  return (await hid.sent(PRO))
    .slice(from)
    .filter(([id]) => id === 0x01)
    .map(([, data]) =>
      data
        .slice(9, 14)
        .map((byte) => byte.toString(16).padStart(2, '0'))
        .join(' ')
    );
}

test("Nintendo's stage sets a Switch Pro Controller's player lights and Home ring, shows what it says, and puts back what it reported", async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fakeWebHid(page);
  const hid = await proThroughWebHid(page);
  const drawing = page.locator('#stage .live-pad .pad-drawing');
  await expect(drawing).toHaveAttribute('data-skin', 'switch-pro');
  // As it said: its first player light lit, as Chrome's handshake leaves it.
  await expect(drawing.locator('[data-player="0"]')).toHaveClass(/\bon\b/);
  await expect(drawing.locator('[data-player="2"]')).not.toHaveClass(/\bon\b/);
  const tools = page.locator('#stage .pad-tools');
  await tools.getByRole('button', { name: 'Light', exact: true }).click();
  const panel = page.locator('[data-light-panel="switch-pro"]');
  await expect(panel.locator('[data-reported]')).toHaveText('The pad says: 1 lit');
  // Each light's Test stands at the end of its buttons' row, level with them, what the pad
  // reports under it.
  const [light, lights, ring, home, reported] = await Promise.all(
    [
      panel.getByRole('button', { name: 'Player 4', exact: true }),
      panel.getByRole('button', { name: 'Test the player lights' }),
      panel.getByRole('button', { name: 'Bright', exact: true }),
      panel.getByRole('button', { name: 'Test the Home ring' }),
      panel.locator('[data-reported]')
    ].map(async (part) => (await part.boundingBox())!)
  );
  expect(Math.abs(middle(lights) - middle(light))).toBeLessThanOrEqual(1);
  expect(lights.x).toBeGreaterThan(light.x + light.width);
  expect(Math.abs(middle(home) - middle(ring))).toBeLessThanOrEqual(1);
  expect(home.x).toBeGreaterThan(ring.x + ring.width);
  expect(reported.y).toBeGreaterThanOrEqual(lights.y + lights.height);
  // The pad cannot say how its Home ring is lit, so none of its settings is pressed, and the
  // drawing shows the ring as unknown, until padbench has set it.
  await expect(panel.locator('[data-home-reported]')).toHaveText('The pad cannot report it');
  await expect(panel.locator('[data-home][aria-pressed="true"]')).toHaveCount(0);
  await expect(drawing.locator('[data-ring]')).toHaveAttribute('data-ring', 'unknown');

  // The third player light, beside the first as the pad says it is, then read back.
  const before = (await hid.sent(PRO)).length;
  await panel.getByRole('button', { name: 'Player 3', exact: true }).click();
  await expect.poll(() => subcommands(hid, before)).toEqual(['30 05 00 00 00', '31 05 00 00 00']);
  await expect(panel.locator('[data-reported]')).toHaveText('The pad says: 1 and 3 lit');
  await expect(drawing.locator('[data-player="2"]')).toHaveClass(/\bon\b/);
  await expect(panel.getByRole('button', { name: 'Player 3', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true'
  );

  // The Home ring, dimly lit: one cycle held at 8 of 15, as SDL sets it.
  const dim = (await hid.sent(PRO)).length;
  await panel.getByRole('button', { name: 'Dim', exact: true }).click();
  await expect.poll(() => subcommands(hid, dim)).toEqual(['38 01 80 80 00']);
  await expect(panel.getByRole('button', { name: 'Dim', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(drawing.locator('[data-ring]')).toHaveAttribute('data-ring', 'dim');

  // Closing the panel puts the player lights back as the pad said they were, and reads them,
  // the read carrying what was just written; the Home ring, which no pad reports, stays dim.
  const close = (await hid.sent(PRO)).length;
  await tools.getByRole('button', { name: 'Light', exact: true }).click();
  await expect.poll(() => subcommands(hid, close)).toEqual(['30 01 00 00 00', '31 01 00 00 00']);
  await expect(drawing.locator('[data-player="2"]')).not.toHaveClass(/\bon\b/);
  await expect(drawing.locator('[data-ring]')).toHaveAttribute('data-ring', 'dim');
});

test("Nintendo's motor test plays a tone on one actuator, the other resting, and stops it", async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fakeWebHid(page);
  const hid = await proThroughWebHid(page);
  await page
    .locator('#stage .pad-tools')
    .getByRole('button', { name: 'Vibrate', exact: true })
    .click();
  // One card, a row for each actuator, the stick circles staying in the Sticks card.
  const motors = page.locator('[data-motor-test]');
  const left = motors.locator('[data-motor-row="left"]');
  await expect(left).toBeVisible();
  await expect(motors.locator('[data-motor-row="right"]')).toBeVisible();
  await expect(page.locator('#stage [data-stick-circle]')).toHaveCount(2);
  await expect(motors.locator('[data-frequency]')).toHaveText('160 Hz');

  // Play: 160 Hz on the left's low band at half the most, the right at rest.
  const before = (await hid.sent(PRO)).length;
  await left.locator('[data-play]').click();
  await expect(left.locator('[data-play]')).toHaveAttribute('aria-pressed', 'true');
  const rumble = async (from: number) =>
    (await hid.sent(PRO))
      .slice(from)
      .filter(([id]) => id === 0x10)
      .map(([, data]) => data.slice(1, 9).join());
  await expect.poll(async () => (await rumble(before))[0]).toBe('0,1,64,98,0,1,64,64');
  // Played again, it stops: its rest written to the pad.
  await left.locator('[data-play]').click();
  await expect(left.locator('[data-play]')).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(async () => (await rumble(before)).at(-1)).toBe('0,1,64,64,0,1,64,64');
});

test("on a phone, Nintendo's motor test is the same card, its tone on the right actuator alone", async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fakeWebHid(page);
  const hid = await proThroughWebHid(page);
  await page
    .locator('#stage .pad-tools')
    .getByRole('button', { name: 'Vibrate', exact: true })
    .click();
  // The card first under the drawing, the stick circles in the Sticks card under it.
  const motors = page.locator('[data-motor-test]');
  await expect(motors).toBeVisible();
  await expect(page.locator('#stage [data-stick-circle]')).toHaveCount(2);
  const before = (await hid.sent(PRO)).length;
  await motors.locator('[data-motor-row="right"] [data-play]').click();
  await expect
    .poll(async () =>
      (await hid.sent(PRO))
        .slice(before)
        .some(([id, data]) => id === 0x10 && data.slice(1, 9).join() === '0,1,64,64,0,1,64,98')
    )
    .toBe(true);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("a pad presenting the Razer Panthera's ids is named by them, whichever pad it is", async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  // GP2040-CE's PS4 mode presents them, with a DualShock 4's report and descriptor, which the
  // generic decoder reads; the ids' map names its numbered controls, since every pad presenting
  // them sends that report.
  await addThroughPlus(page, PANTHERA, ds4(), 1);
  await openTab(page, 'Controller');
  // Cross, Button 2, is the bottom face button, and the touchpad's click is Button 14.
  await hid.report(PANTHERA, 1, ds4([1, 13]));
  for (const control of ['south', 'touchpad']) {
    await expect(page.locator(`#stage ul.buttons li[data-control="${control}"]`)).toHaveAttribute(
      'data-pressed',
      'true'
    );
  }
  // L2 pulls its trigger, Rx; its button, Button 7, repeats it and is left out.
  await hid.report(PANTHERA, 1, ds4([6], 8, [255, 0]));
  await expect(page.locator('.stage .live-pad [data-control="left_trigger"]')).toHaveClass(
    /pressed/
  );
  await expect(page.locator('#stage ul.buttons li[data-control="button6"]')).toHaveCount(0);
  await expect(page.locator('[data-notice="unnamed"]')).toHaveCount(0);
});

test('a generic pad nothing names keeps its buttons numbered, until its guided capture names them', async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await addThroughPlus(page, GENERIC, generic(1, [], 8, [128, 128]));

  // Its buttons are numbered as Chrome numbers them, and a notice says why. Its X and Y are its
  // left stick, as its descriptor says.
  await openTab(page, 'Controller');
  await hid.report(GENERIC, 0, generic(1, [2], 8, [255, 128]));
  await expect(page.locator('#stage ul.buttons li[data-control="button2"]')).toHaveAttribute(
    'data-pressed',
    'true'
  );
  await expect(page.locator('#stage ul.buttons li[data-control="button2"] .name')).toHaveText('B2');
  await expect(page.locator('.stage .live-pad [data-stick="left"]')).toHaveClass(/moved/);
  await hid.report(GENERIC, 0, generic(1, [], 8, [128, 128]));
  const notice = page.locator('[data-notice="unnamed"]');
  await expect(notice).toContainText("doesn't know which of this controller's buttons is which");
  await expect(notice.getByRole('button', { name: 'Guess them from four presses' })).toBeVisible();

  // The guided capture, at the end of its raw reports, names them.
  await openTab(page, 'Raw');
  await card(page).getByText('Raw reports').click();
  await card(page).getByRole('button', { name: 'Start a guided capture' }).click();
  // At rest, from the latest report, as a pad that reports only on a change sends nothing more;
  // then Button 3 held for its bottom face button.
  const prompt = card(page).locator('.capture .prompt');
  await expect(prompt).toHaveText('Hold the bottom face button, A.', { timeout: 3000 });
  await hid.report(GENERIC, 0, generic(1, [2], 8, [128, 128]));
  await expect(prompt).toContainText('Recording. Keep holding.');
  await expect(prompt).toContainText('Recorded. Let go of everything first.', { timeout: 3000 });
  await hid.report(GENERIC, 0, generic(1, [], 8, [128, 128]));
  await expect(prompt).toHaveText('Hold the right face button, B.');
  const skip = card(page).getByRole('button', { name: 'Skip' });
  while ((await skip.count()) > 0) await skip.click();
  await expect(card(page).locator('.capture')).toContainText(
    "PadBench now names this controller's controls from your capture, in this browser."
  );

  // Named in this browser: Button 3 is its bottom face button, and the notice has gone.
  await openTab(page, 'Controller');
  await hid.report(GENERIC, 0, generic(1, [2], 8, [128, 128]));
  await expect(page.locator('#stage ul.buttons li[data-control="south"]')).toHaveAttribute(
    'data-pressed',
    'true'
  );
  await expect(page.locator('#stage ul.buttons li[data-control="button2"]')).toHaveCount(0);
  await expect(notice).toHaveCount(0);
});

test('a generic pad nothing names is guessed at, its buttons from four presses, until a check maps it', async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  /** Its report: the buttons held, by their bit, its hat centred, and X, Y, Z and Rz. */
  const report = (held: number[] = [], axes = [128, 128, 128, 128]) => generic(2, held, 8, axes);
  await addThroughPlus(page, DINPUT, report());
  await openTab(page, 'Controller');
  const buttons = page.locator('#stage ul.buttons');
  const pressed = (control: string) => buttons.locator(`li[data-control="${control}"]`);

  // Its descriptor names its sticks, Z and Rz its right one; its buttons stay numbered.
  await hid.report(DINPUT, 0, report([1], [128, 128, 255, 128]));
  await expect(page.locator('.stage .live-pad [data-stick="right"]')).toHaveClass(/moved/);
  await expect(pressed('button1')).toHaveAttribute('data-pressed', 'true');
  await hid.report(DINPUT, 0, report());

  // The notice opens the four presses that guess them, each ringed on the drawing in turn: here
  // Button 3, Button 4, Button 6 and Button 10, as DirectInput numbers many pads.
  const notice = page.locator('[data-notice="unnamed"]');
  await notice.getByRole('button', { name: 'Guess them from four presses' }).click();
  const dialog = page.getByRole('dialog', { name: 'Guess its buttons' });
  await expect(dialog).toContainText('Press the four the drawing rings');
  await dialog.getByRole('button', { name: 'Start' }).click();
  const asked = dialog.locator('[data-asked]');
  const presses = [
    ['south', 2],
    ['west', 3],
    ['right_shoulder', 5],
    ['start', 9]
  ] as const;
  for (const [step, bit] of presses) {
    await expect(asked).toHaveAttribute('data-asked', step);
    await expect(dialog.locator('.pad-drawing .asked')).toHaveAttribute('data-control', step);
    await hid.report(DINPUT, 0, report([bit]));
    await hid.report(DINPUT, 0, report());
  }
  await expect(dialog.locator('[data-guess-over]')).toHaveText(
    "PadBench now guesses which of this controller's buttons is which from your presses, in this browser."
  );
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toBeHidden();

  // The rest are named as the mappings that agree with the presses name them: Button 2 is the
  // right face button. A notice says the names are a guess.
  await hid.report(DINPUT, 0, report([1]));
  await expect(pressed('east')).toHaveAttribute('data-pressed', 'true');
  await hid.report(DINPUT, 0, report());
  await expect(notice).toHaveCount(0);
  const guessed = page.locator('[data-notice="guessed"]');
  await expect(guessed).toContainText('guessed which of this controller');

  // Check every control sets the guess aside, and asks for every control. Closed before it maps
  // anything, it leaves the guess as it was.
  await guessed.getByRole('button', { name: 'Check every control' }).click();
  const check = page.getByRole('dialog', { name: 'Check every control' });
  await expect(check).toContainText('only guessed which of this controller');
  await check.getByRole('button', { name: 'Start' }).click();
  const step = check.locator('[data-asked]');
  await expect(step).toHaveAttribute('data-asked', 'push_left_right');
  await hid.report(DINPUT, 0, report([1]));
  await expect(pressed('button1')).toHaveAttribute('data-pressed', 'true');
  await hid.report(DINPUT, 0, report());
  await page.keyboard.press('Escape');
  await expect(check).toBeHidden();
  await hid.report(DINPUT, 0, report([1]));
  await expect(pressed('east')).toHaveAttribute('data-pressed', 'true');
  await hid.report(DINPUT, 0, report());

  // Stopped after the left stick's first step, it maps one axis of the stick, which is no stick:
  // it keeps nothing, and leaves the guess as it was too.
  await guessed.getByRole('button', { name: 'Check every control' }).click();
  await check.getByRole('button', { name: 'Start' }).click();
  await expect(step).toHaveAttribute('data-asked', 'push_left_right');
  await hid.report(DINPUT, 0, report([], [255, 128, 128, 128]));
  await expect(step).toHaveAttribute('data-asked', 'push_left_down');
  await hid.report(DINPUT, 0, report());
  await check.getByRole('button', { name: 'Stop' }).click();
  await expect(check.locator('[data-check-over]')).toBeVisible();
  await expect(check.locator('[data-check-named]')).toHaveCount(0);
  await check.getByRole('button', { name: 'Done' }).click();
  await expect(check).toBeHidden();
  await hid.report(DINPUT, 0, report([1]));
  await expect(pressed('east')).toHaveAttribute('data-pressed', 'true');
  await hid.report(DINPUT, 0, report());

  // Once it maps something, its map names the pad instead: the left stick, and nothing else.
  await guessed.getByRole('button', { name: 'Check every control' }).click();
  await check.getByRole('button', { name: 'Start' }).click();
  await expect(step).toHaveAttribute('data-asked', 'push_left_right');
  await hid.report(DINPUT, 0, report([], [255, 128, 128, 128]));
  await expect(step).toHaveAttribute('data-asked', 'push_left_down');
  await hid.report(DINPUT, 0, report([], [128, 255, 128, 128]));
  await expect(step).toHaveAttribute('data-asked', 'push_right_right');
  await hid.report(DINPUT, 0, report());
  await check.getByRole('button', { name: 'Stop' }).click();
  await expect(check.locator('[data-check-named]')).toBeVisible();
  await check.getByRole('button', { name: 'Done' }).click();
  await expect(check).toBeHidden();
  await hid.report(DINPUT, 0, report([1]));
  await expect(pressed('button1')).toHaveAttribute('data-pressed', 'true');
  await expect(guessed).toHaveCount(0);
  await hid.report(DINPUT, 0, report());

  // A later check maps only what is left unnamed, and adds it to the map before.
  const stick = (side: string) => page.locator(`.stage .live-pad [data-stick="${side}"]`);
  await page.locator('[data-send]').getByRole('button', { name: 'Check every control' }).click();
  await check.getByRole('button', { name: 'Start' }).click();
  await expect(step).toHaveAttribute('data-asked', 'push_right_right');
  await hid.report(DINPUT, 0, report([], [128, 128, 255, 128]));
  await expect(step).toHaveAttribute('data-asked', 'push_right_down');
  await hid.report(DINPUT, 0, report([], [128, 128, 128, 255]));
  await expect(step).toHaveAttribute('data-asked', 'south');
  await hid.report(DINPUT, 0, report());
  await check.getByRole('button', { name: 'Stop' }).click();
  await check.getByRole('button', { name: 'Done' }).click();
  await expect(check).toBeHidden();
  await hid.report(DINPUT, 0, report([], [255, 128, 255, 128]));
  await expect(stick('left')).toHaveClass(/moved/);
  await expect(stick('right')).toHaveClass(/moved/);
});

test('the guided capture records what each step asks, and saves it as a file', async ({ page }) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await expect(status(page)).toHaveAttribute('data-webhid', 'live');
  await add(page).click();
  await hid.report(DUALSENSE, 1, usbReport());
  // The pad with nothing to read connected first, as it opened, so the DualSense waits in its
  // tab.
  await tab(page, DUALSENSE, 'WebHID').click();
  await openTab(page, 'Raw');
  const pad = card(page).filter({ has: page.getByRole('heading', { name: DUALSENSE }) });
  await pad.getByText('Raw reports').click();
  await pad.getByRole('button', { name: 'Start a guided capture' }).click();

  const prompt = pad.locator('.capture .prompt');
  const recordNow = pad.getByRole('button', { name: 'Record now' });
  await expect(recordNow).toBeFocused();
  // The pad at rest is recorded by itself, from the report it keeps sending, as a DualSense
  // reports all the time.
  await expect(prompt).toContainText('Recording the controller at rest.');
  await expect(prompt).toHaveText('Hold the bottom face button, ✕.', { timeout: 3000 });
  await expect(pad.locator('.capture .progress')).toHaveText(/^Step 2 of \d+$/);

  // Tilting the pad moves its motion bytes, which are not a control: nothing is recorded.
  await hid.report(DUALSENSE, 1, usbReport({ 20: 0x7f }));
  await page.waitForTimeout(1200);
  await expect(prompt).toHaveText('Hold the bottom face button, ✕.');

  // ✕ held, with new reports coming while it is; the counter in byte 6 moves on its own. Held for
  // a second, it is recorded, and the next step waits for the pad to be let go.
  for (let i = 0; i < 5; i++) await hid.report(DUALSENSE, 1, usbReport({ 6: i, 7: 0x28 }));
  await expect(prompt).toContainText('Recording. Keep holding.');
  await expect(prompt).toHaveText(
    'Hold the right face button, ○. Recorded. Let go of everything first.',
    { timeout: 3000 }
  );
  await hid.report(DUALSENSE, 1, usbReport());
  await expect(prompt).toHaveText('Hold the right face button, ○.');

  // Record now, by hand, with nothing held: nothing changed from rest, so the step stays.
  await recordNow.click();
  await expect(prompt).toContainText('Nothing changed from rest.', { timeout: 3000 });

  // Everything else skipped, to the end, where the file is ready to save.
  const skip = pad.getByRole('button', { name: 'Skip' });
  while ((await skip.count()) > 0) await skip.click();
  const save = pad.getByRole('button', { name: 'Save the capture' });
  await expect(save).toBeFocused();
  const [download] = await Promise.all([page.waitForEvent('download'), save.click()]);
  expect(download.suggestedFilename()).toMatch(/^054c-0ce6-usb-\d{4}-\d\d-\d\d\.json$/);
  const file = JSON.parse(readFileSync(await download.path(), 'utf8'));
  expect(file.padbench_capture).toBe(2);
  expect(file.device).toEqual({
    vendor: '054c',
    product: '0ce6',
    name: DUALSENSE,
    bus: 'usb',
    collections: [
      {
        usagePage: 1,
        usage: 5,
        inputReports: [[1, 63]],
        // As the fake describes it, its items with no usages.
        items: [
          {
            reportId: 1,
            reportSize: 8,
            reportCount: 63,
            logicalMinimum: 0,
            logicalMaximum: 0,
            isConstant: false,
            isArray: false,
            isAbsolute: true,
            hasNull: false
          }
        ]
      }
    ]
  });
  const hex = (bytes: number[]) => bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
  // Four reports of each step's second: at rest, the same report four times; with ✕ held, from
  // the second half of its second, once it has settled, the fifth, which the pad kept sending.
  expect(
    file.steps.map(({ key, buttons }: { key: string; buttons: string[] }) => [key, buttons])
  ).toEqual([
    ['rest', []],
    ['south', ['south']]
  ]);
  const [rest, south] = file.steps as { reports: { id: number; data: string }[] }[];
  expect(rest.reports).toEqual(Array(4).fill({ id: 1, data: hex(usbReport()) }));
  expect(south.reports).toEqual(Array(4).fill({ id: 1, data: hex(usbReport({ 6: 4, 7: 0x28 })) }));
});

test('a DualSense read in the worker shows its presses and its report rate', async ({
  page,
  browserName
}) => {
  test.skip(browserName !== 'chromium', "Needs Chromium's WebHID in a dedicated worker.");
  // The worker gets a fake WebHID with one approved DualSense that sends a report every 4 ms,
  // then runs the real worker's code: the page is not faked at all. The Raw tab shows what the
  // worker passes on of its touchpad, motion and battery, and the reports it writes come back to
  // the page on a broadcast channel. The Gamepad API reads no pad, so WebHID's reading shows on
  // its own.
  const fake = `
      class FakeDevice extends EventTarget {
        opened = false;
        vendorId = 0x054c;
        productId = 0x0ce6;
        productName = 'DualSense Wireless Controller';
        collections = [{ usagePage: 1, usage: 5,
          inputReports: [{ reportId: 1, items: [{ reportSize: 8, reportCount: 63 }] }],
          outputReports: [{ reportId: 2, items: [{ reportSize: 8, reportCount: 47 }] }] }];
        async open() {
          this.opened = true;
          let n = 0;
          setInterval(() => {
            const bytes = new Uint8Array(63);
            bytes.set([128, 128, 128, 128]);
            // Lying flat, its sensors' clock moving on 4 ms a report, no finger on the
            // touchpad, and the battery at 8 and discharging.
            bytes[24] = 0x20;
            new DataView(bytes.buffer).setUint32(27, n * 12000, true);
            bytes[32] = bytes[36] = 0x80;
            bytes[52] = 0x08;
            // ✕ held for the first half of every second.
            bytes[7] = 0x08 | (n++ % 250 < 125 ? 0x20 : 0);
            const event = new Event('inputreport');
            Object.defineProperties(event, {
              device: { value: this },
              reportId: { value: 1 },
              data: { value: new DataView(bytes.buffer) }
            });
            this.dispatchEvent(event);
          }, 4);
        }
        async close() {}
        async forget() {}
        async receiveFeatureReport() { return new DataView(new ArrayBuffer(41)); }
        async sendReport(id, data) {
          const bytes = new Uint8Array(data.buffer ?? data);
          written.postMessage([id, bytes[2], bytes[3]]);
        }
      }
      const written = new BroadcastChannel('fake-hid-written');
      const device = new FakeDevice();
      const hid = Object.assign(new EventTarget(), { getDevices: async () => [device] });
      Object.defineProperty(WorkerNavigator.prototype, 'hid', { get: () => hid });
  `;
  // The worker's scripts come from the page's own origin, as the security policy wants: static
  // imports, evaluated in order before any message arrives, of the fake, then of the real worker,
  // which sets its message handler as it is evaluated.
  await page.route('**/fake-hid.js', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: fake })
  );
  await page.route(
    (url) => url.pathname === '/fake-worker.js',
    (route) => {
      const real = new URL(route.request().url()).searchParams.get('real');
      const body = `import '/fake-hid.js';\nimport '${real}';`;
      return route.fulfill({ contentType: 'text/javascript', body });
    }
  );
  await page.addInitScript(() => {
    const heard: string[] = [];
    const written: number[][] = [];
    const channel = new BroadcastChannel('fake-hid-written');
    channel.onmessage = (event) => written.push(event.data);
    Object.assign(window, { heard, written, channel });
    const Real = window.Worker;
    window.Worker = class extends Real {
      constructor(url: string | URL, options?: WorkerOptions) {
        const real = new URL(url, location.href).href;
        super(new URL(`/fake-worker.js?real=${encodeURIComponent(real)}`, location.href), options);
        this.addEventListener('message', (event) => heard.push(event.data.kind));
      }
    };
  });
  await page.goto('/');
  const pad = card(page);
  await expect(pad.getByRole('heading', { name: DUALSENSE })).toBeVisible();
  await expect(page.locator('#stage ul.buttons li[data-control="south"]')).toHaveAttribute(
    'data-pressed',
    'true',
    {
      timeout: 2000
    }
  );
  await openTab(page, 'Controller');
  await expect(pad.locator('[data-rate]')).toHaveText(/^\d+ Hz$/, { timeout: 3000 });
  await openTab(page, 'Raw');
  await expect(pad.locator('[data-touch]')).toHaveText('No finger');
  await expect(pad.locator('[data-battery]')).toHaveText('Level 8 of 10, discharging');
  await expect(pad.locator('[data-motion-accel] dd')).toHaveText(['0.00', '1.00', '0.00']);
  // Every motion row WebHID reads reaches the page, so no count of them repeats the report rate.
  await expect(pad.locator('[data-motion-samples]')).toHaveCount(0);

  // Vibrate opens the motor test, whose Play asks the worker to write the left motor's output
  // report at half strength, again while it is held, and its stop once Play is pressed again.
  await page.locator('#stage .pad-tools').getByRole('button', { name: 'Vibrate' }).click();
  const play = page.locator('[data-motor-test] [data-motor-row="left"] [data-play]');
  const written = () =>
    page.evaluate(() => (window as unknown as { written: number[][] }).written.map(String));
  await play.click();
  await expect.poll(async () => (await written())[0]).toBe('2,0,128');
  await play.click();
  await expect.poll(async () => (await written()).at(-1)).toBe('2,0,0');
  expect(new Set(await written())).toEqual(new Set(['2,0,128', '2,0,0']));
  await expect(page.locator('#stage .pad-tools .said')).toBeEmpty();
  await expect(page.locator('#stage').getByText('The pad did not take the rumble.')).toHaveCount(0);
  const heard = await page.evaluate(() => (window as unknown as { heard: string[] }).heard);
  expect(heard).not.toContain('no_webhid');
  expect(heard).toContain('rate');
  expect(heard).toContain('wrote');
});

test("the Raw tab says what the source measures, and how a pad's two readings compare", async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await expect(status(page)).toHaveAttribute('data-gamepad', 'live');
  await page.evaluate(() => (window as unknown as Fakes).fakePad.connect());

  // Through the Gamepad API alone, nothing to compare.
  await openTab(page, 'Raw');
  await expect(card(page)).toContainText('Button changes: sampled every');
  await expect(card(page).locator('[data-raw-buttons] [data-index]')).toHaveCount(16);
  await expect(card(page).locator('[data-compare]')).toHaveCount(0);

  await openTab(page, 'Controller');
  await card(page)
    .locator('[data-source="gamepad"]')
    .getByRole('button', { name: 'Use WebHID' })
    .click();
  await hid.report(DUALSENSE, 1, usbReport());
  await expect(reading(page, 'WebHID')).toBeVisible();

  await openTab(page, 'Raw');
  await expect(page.getByRole('tab', { name: 'Raw' })).toHaveAttribute('aria-selected', 'true');
  await expect(card(page)).toContainText('Button changes: every one');
  const compare = card(page).locator('[data-compare]');
  await expect(compare).toContainText('Only WebHID reports: Mute');
  // The comparison is words alone: the stage keeps one drawing, the reading chosen.
  await expect(compare.getByRole('button')).toHaveCount(0);
  await expect(page.locator('#stage .pad-drawing')).toHaveCount(1);

  // ✕ through WebHID, then through the Gamepad API: how much later the Gamepad API saw it.
  await hid.report(DUALSENSE, 1, usbReport({ 7: 0x28 }));
  await page.evaluate(() => (window as unknown as Fakes).fakePad.press(0, 0, true));
  await expect(compare.locator('[data-delay]')).toContainText(/ms later than WebHID/);
  // The live raw view follows the press.
  await expect(card(page).locator('[data-raw-buttons] .held')).not.toHaveCount(0);
  // However wide the Raw tab's lines, the screen never scrolls sideways.
  expect(
    await page.evaluate(() => {
      const screen = document.querySelector('.screen')!;
      return screen.scrollWidth - screen.clientWidth;
    })
  ).toBe(0);

  // With the Gamepad API chosen for the pad again, its Raw tab still compares the two readings.
  await source(page, 'Gamepad API').click();
  await expect(reading(page, 'Gamepad API')).toBeVisible();
  await openTab(page, 'Raw');
  await expect(card(page)).toContainText('Button changes: sampled every');
  await expect(card(page).locator('[data-compare]')).toContainText('Only WebHID reports: Mute');
});

test('a pad read through WebHID shows the time between its reports in the Polling rate card', async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await expect(status(page)).toHaveAttribute('data-gamepad', 'live');
  await page.evaluate(() => (window as unknown as Fakes).fakePad.connect());
  await openTab(page, 'Controller');
  await card(page)
    .locator('[data-source="gamepad"]')
    .getByRole('button', { name: 'Use WebHID' })
    .click();
  // The fake DualSense sends its latest report again every 4 ms while it is open.
  await hid.report(DUALSENSE, 1, usbReport());
  await expect(reading(page, 'WebHID')).toBeVisible();
  const rate = page.locator('[data-tile="rate"]');
  await expect(rate.locator('[data-timing-spread]')).toContainText('Median interval');
  await expect(rate.getByRole('img', { name: /histogram of the latest/ })).toBeVisible();
});

/** A DualSense's USB report with no finger on its touchpad, and `set` on top. */
function untouched(set: Record<number, number> = {}): number[] {
  return usbReport({ 32: 0x80, 36: 0x80, ...set });
}

test('a DualSense read through WebHID lights its d-pad on the drawing, times each press by its control, and counts a bounce', async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await dualSenseThroughWebHid(page, untouched());
  const drawn = (selector: string) => page.locator(`#stage .live-pad ${selector}`);
  // Its d-pad is a hat, in byte 7's low nibble: 0 up, 6 left, 8 centred.
  await hid.report(DUALSENSE, 1, untouched({ 7: 0x00 }));
  await expect(drawn('[data-control="dpad_up"]')).toHaveClass(/pressed/);
  await expect(drawn('[data-control="dpad_left"]')).not.toHaveClass(/pressed/);
  await hid.report(DUALSENSE, 1, untouched({ 7: 0x06 }));
  await expect(drawn('[data-control="dpad_left"]')).toHaveClass(/pressed/);
  await expect(drawn('[data-control="dpad_up"]')).not.toHaveClass(/pressed/);
  await hid.report(DUALSENSE, 1, untouched());
  await expect(drawn('[data-control="dpad_left"]')).not.toHaveClass(/pressed/);

  // ✕ held 40 ms, let go for 3 ms and held 40 ms again, in reports sent between the pad's own,
  // every 4 ms: a bounce, ringed in its tile and listed in the Raw tab, and each press timed by
  // ✕ on the drawing, to a tenth of a millisecond.
  await page.evaluate(
    async ([held, rest]) => {
      const report = (bytes: number[]) =>
        (window as unknown as Fakes).fakeHid.report('DualSense Wireless Controller', 1, bytes);
      const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
      report(held);
      await wait(40);
      report(rest);
      // Held up for the 3 ms, so no timer runs between the release and the press.
      const end = performance.now() + 3;
      while (performance.now() < end);
      report(held);
      await wait(40);
      report(rest);
    },
    [untouched({ 7: 0x28 }), untouched()] as const
  );
  const south = page.locator('#stage ul.buttons li[data-control="south"]');
  await expect(south).toHaveClass(/chattered/);
  await expect(page.locator('#stage [data-press-times="south"] .time').last()).toHaveText(
    /^\d+(\.\d)? ms$/
  );
  await openTab(page, 'Raw');
  const every = page.locator('#details [data-bounces]');
  await every.getByText('Every bounce').click();
  await expect(every.locator('li')).toHaveCount(1);
  await expect(every.locator('li')).toHaveText(/✕ released for \d(\.\d)? ms/);
});

test('the Sticks card traces a stick read through WebHID round its edge, the stage meters a trigger, and Reset forgets both', async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await dualSenseThroughWebHid(page, untouched());
  const figure = (side: string, name: string) =>
    page.locator(`#stage [data-tile="sticks"] [data-figure="${name}"][data-side="${side}"]`);
  await expect(figure('left', 'edge')).toHaveText('Rotate slowly');

  // The left stick round its gate at full travel, in bytes 0 and 1, a report every few
  // milliseconds; then let go a little off centre.
  await page.evaluate(async (rest) => {
    const byte = (v: number) => Math.round(128 + v * (v < 0 ? 128 : 127));
    for (let step = 0; step <= 360; step++) {
      const turn = (step / 360) * 2 * Math.PI;
      const bytes = [...rest];
      bytes[0] = byte(Math.cos(turn));
      bytes[1] = byte(Math.sin(turn));
      (window as unknown as Fakes).fakeHid.report('DualSense Wireless Controller', 1, bytes);
      await new Promise((done) => setTimeout(done, 2));
    }
  }, untouched());
  await hid.report(DUALSENSE, 1, untouched({ 0: 133 }));
  // Reached all the way round, to within the half step its eight bits round to.
  await expect(figure('left', 'edge')).toHaveText(/^(99|100)%–(100|101)%$/);
  await expect(figure('left', 'error')).toHaveText(/^0(\.\d)?%$/);
  await expect(figure('left', 'drift').locator('[data-drift]')).toHaveText('3.9%');

  // L2, byte 4, pulled to three quarters and back to half: its meter beside the drawing, bold
  // past where it counts as pressed, says the highest it reached.
  await hid.report(DUALSENSE, 1, untouched({ 0: 133, 4: 191 }));
  await expect(page.locator('[data-meter="left_trigger"] .value')).toHaveText('75%');
  await hid.report(DUALSENSE, 1, untouched({ 0: 133, 4: 128 }));
  const meter = page.locator('[data-meter="left_trigger"]');
  await expect(meter.locator('.value')).toHaveText('50%');
  await expect(meter).toHaveClass(/on/);
  const l2 = page.getByRole('meter', { name: 'L2' });
  await expect(l2).toHaveAttribute('aria-valuetext', '50%, lowest 0%, highest 75%');

  // Reset forgets what the stick and the trigger reached, to be measured again.
  await page
    .locator('#stage [data-tile="sticks"]')
    .getByRole('button', { name: 'Reset', exact: true })
    .click();
  await expect(figure('left', 'edge')).toHaveText('Rotate slowly');
  await expect(figure('left', 'error')).toHaveText('—');
  await expect(l2).toHaveAttribute('aria-valuetext', /^50%/);
  await expect(l2).not.toHaveAttribute('aria-valuetext', /highest 75%/);
});

test('the Motion card turns its pad with a DualSense read through WebHID', async ({ page }) => {
  await fakeWebHid(page);
  await page.goto('/');
  // Nose up 30°: gravity's 1 g, 8192 at the sensors' ±4 g, split between the accelerometer's y and
  // z, int16 at bytes 23 and 25, from the pad's first report.
  const tilted = untouched();
  const view = new DataView(new ArrayBuffer(4));
  view.setInt16(0, 7094, true);
  view.setInt16(2, -4096, true);
  tilted.splice(23, 4, ...new Uint8Array(view.buffer));
  await dualSenseThroughWebHid(page, tilted);
  await expect(page.locator('[data-tile="motion"]')).toContainText(/Pitch\s*30\.0°\s*Roll\s*0\.0°/);
});

test('the SOCD check reads a DualSense through WebHID, whose d-pad is a hat, which reports neither of a pair', async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await dualSenseThroughWebHid(page, untouched());
  // The hat's directions: 0 up, 2 right, 4 down, 6 left, 8 centred; a hat cannot say two at once,
  // so a pair held together reports neither. ✕ is the attack that ends each step.
  let hat = 8;
  const set = (value: number) => {
    hat = value;
    return hid.report(DUALSENSE, 1, untouched({ 7: hat }));
  };
  const step = page.locator('[data-socd-step]');
  const attack = async (next?: string) => {
    await hid.report(DUALSENSE, 1, untouched({ 7: hat | 0x20 }));
    await hid.report(DUALSENSE, 1, untouched({ 7: hat }));
    if (next) await expect(step).toContainText(next);
  };
  await page.getByRole('button', { name: 'Games', exact: true }).click();
  await page.getByRole('button', { name: 'Opposite directions (SOCD)' }).click();
  await expect(step).toContainText('Hold left, add right');

  await set(6);
  await set(8);
  await attack('Let go of left, keep right held');
  await set(2);
  await attack('Keep right held, add left');
  await set(8);
  await attack('Let go of right, keep left held');
  await set(6);
  await attack('Let go of everything, hold up, add down');
  await set(8);
  await set(0);
  await set(8);
  await attack('Let go of up, keep down held');
  await set(4);
  await attack('Keep down held, add up');
  await set(8);
  await attack('Let go of down, keep up held');
  await set(0);
  await attack();

  const socd = page.locator('#socd');
  await expect(socd.locator('[data-socd="horizontal"]')).toHaveText('Neutral: neither');
  await expect(socd.locator('[data-socd="vertical"]')).toHaveText('Neutral: neither');
  await expect(socd).toContainText('games here receive neither too');
});

/** Opens a game from Games for the DualSense WebHID reads, and checks its top card names WebHID,
 * which reads every input, so the card says no more and offers nothing. */
async function webHidGame(page: Page, game: string, title: string) {
  await page.getByRole('button', { name: 'Games', exact: true }).click();
  await page.getByRole('button', { name: game, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: title });
  const note = dialog.locator('[data-source-note]');
  await expect(note.locator('[data-reading="webhid"]')).toHaveText(
    'Reading Sony DualSense through WebHID.'
  );
  await expect(note.getByRole('button')).toHaveCount(0);
  return dialog;
}

test('the fighting-game test reads a DualSense through WebHID, and marks a command its hat and □ perform @games', async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await dualSenseThroughWebHid(page, untouched());
  const dialog = await webHidGame(page, 'Fighting game', 'Fighting-game test');
  await expect(dialog.locator('[data-history]')).toBeAttached();
  // Down, down and forward, forward on the hat, then □, a punch: 236P.
  for (const byte of [0x04, 0x03, 0x02, 0x08 | 0x10, 0x08]) {
    await hid.report(DUALSENSE, 1, untouched({ 7: byte }));
  }
  const row = dialog.locator('li[data-motion="236"]');
  await expect(row).toHaveAttribute('data-performed', 'true');
  await expect(row).toContainText('236P,');
  await expect(dialog.locator('.history .found').first()).toHaveText('236P');
});

test("the shoot 'em up test reads a DualSense through WebHID, whose hat flies the plane @games", async ({
  page
}) => {
  await fakeWebHid(page);
  const hid = fakeHid(page);
  await page.goto('/');
  await dualSenseThroughWebHid(page, untouched());
  const dialog = await webHidGame(page, "Shoot 'em up", "Shoot 'em up test");
  const field = dialog.locator('[data-field]');
  await expect(field).toBeVisible();
  const planeAt = async () => {
    const [x, y] = ((await field.getAttribute('data-plane')) ?? '').split(' ').map(Number);
    return { x, y };
  };
  const start = await planeAt();
  // Up and left together, 7 on the hat.
  await hid.report(DUALSENSE, 1, untouched({ 7: 0x07 }));
  await expect.poll(async () => (await planeAt()).x).toBeLessThan(start.x);
  await expect.poll(async () => (await planeAt()).y).toBeLessThan(start.y);
  await hid.report(DUALSENSE, 1, untouched());
  const reading = (name: string) => dialog.locator(`[data-reading="${name}"] .value`);
  await expect(reading('steering')).toHaveText('D-pad');
  await expect(reading('diagonals')).toHaveText('1 of 4');
});

test('the first-person shooter test reads a DualSense through WebHID, whose right stick turns the view, and offers gyro aim @games', async ({
  page
}) => {
  // Drawn in software where there is no GPU, the view takes a few frames a second.
  test.slow();
  await fakeWebHid(page);
  await page.goto('/');
  await dualSenseThroughWebHid(page, untouched());
  const dialog = await webHidGame(page, 'First-person shooter', 'First-person shooter test');
  await expect(dialog.locator('[data-view]')).toBeVisible();
  // WebHID reads the pad's motion sensors, so gyro aim can be chosen.
  const settings = dialog.locator('[data-look-settings]');
  await expect(settings.getByRole('button', { name: 'Always' })).toBeEnabled();
  await expect(settings).not.toContainText('Needs a controller with motion sensors');
  // The right stick, byte 2, pushed right half way, then all the way, each held for a few of the
  // page's frames, so the game reads every one, then let go.
  for (const x of [192, 255, 128]) {
    await page.evaluate(
      async ([bytes]) => {
        (window as unknown as Fakes).fakeHid.report('DualSense Wireless Controller', 1, bytes);
        for (let k = 0; k < 4; k++) await new Promise((done) => requestAnimationFrame(done));
      },
      [untouched({ 2: x })] as const
    );
  }
  const reading = (name: string) => dialog.locator(`[data-reading="${name}"] .value`);
  await expect(reading('reach')).toHaveText('100%', { timeout: 15_000 });
  // Looking round began the game.
  await expect(dialog.locator('[data-hud]')).not.toHaveAttribute('data-phase', 'waiting');
});

test('a pad WebHID reads that nothing places is drawn by a guess, which a notice says once its numbered buttons are set aside', async ({
  page
}) => {
  await fakeWebHid(page);
  await page.goto('/');
  // Eight buttons, a hat, X and Y, at ids and with a name no record, list or family places.
  await addThroughPlus(page, GENERIC, generic(1, [], 8, [128, 128]));
  await expect(page.locator('.stage .pad-drawing')).toHaveAttribute('data-layout', 'pad');
  const layout = page.locator('#stage').getByRole('button', { name: 'Layout', exact: true });
  await expect(layout).toHaveAttribute('title', 'Pad · Xbox');
  // The notice of its numbered buttons comes first, the layout's waiting behind it.
  const unnamed = page.locator('[data-notice="unnamed"]');
  await expect(unnamed.locator('.more')).toHaveText('+1 more');
  await unnamed.getByRole('button', { name: 'Not now' }).click();
  const notice = page.locator('[data-notice="layout"]');
  await expect(notice).toHaveText(/Drawn as a pad with Xbox labels\. Not right\?/);

  // Change layout opens the layout picker; a layout chosen is no guess.
  await notice.getByRole('button', { name: 'Change layout' }).click();
  await page
    .locator('.menu:visible')
    .getByRole('button', { name: 'Fight pad', exact: true })
    .click();
  await expect(page.locator('.stage .pad-drawing')).toHaveAttribute('data-layout', 'fight-pad');
  await expect(notice).toHaveCount(0);
});

test(`each card's "?" says what it shows, and its Read more leads to Help's article on it, in a new tab`, async ({
  page,
  context
}) => {
  await fakeWebHid(page);
  await page.goto('/');
  await dualSenseThroughWebHid(page, untouched());
  const stage = page.locator('#stage');
  /** Opens a card's "?", by its question, and gives its explanation and its Read more. */
  const explained = async (question: string) => {
    await stage.getByRole('button', { name: question, exact: true }).click();
    const shown = page.getByRole('dialog', { name: question, exact: true });
    return { shown, more: shown.getByRole('link', { name: HELP.help_explain_more }) };
  };
  const leadsTo = async (question: string, href: string) => {
    const { shown, more } = await explained(question);
    await expect(more).toHaveAttribute('href', href);
    await expect(more).toHaveAttribute('target', '_blank');
    await page.keyboard.press('Escape');
    await expect(shown).toHaveCount(0);
  };
  await leadsTo(HELP.help_explain_buttons_q, '/help/buttons');
  await leadsTo(HELP.help_explain_sticks_q, '/help/sticks');
  // The Polling rate card's by what WebHID counts: every report.
  await leadsTo(HELP.help_explain_rate_q, '/help/polling-rate#every-report');
  await leadsTo(HELP.help_explain_motion_q, '/help/motion');
  // Read more opens the article in a new tab, and the tester stays as it was.
  const { more } = await explained(HELP.help_explain_buttons_q);
  const [article] = await Promise.all([context.waitForEvent('page'), more.click()]);
  await expect(article).toHaveURL(/\/help\/buttons$/);
  await article.close();
  await expect(page).toHaveURL(/\/$/);

  // The panels' cards, each opened by its tool: the light card, the trigger test and the motor
  // test.
  await tool(page, 'Light').click();
  await leadsTo(HELP.help_explain_light_q, '/help/vibration#lights');
  await tool(page, 'Triggers').click();
  await leadsTo(HELP.help_explain_triggers_q, '/help/trigger-test#effects');
  await vibrateTool(page).click();
  await leadsTo(HELP.help_explain_motors_q, '/help/trigger-test#motors');
  await vibrateTool(page).click();

  // A pad drawn as a leverless board, as a generic one can be, has the Opposite directions card,
  // whose "?" leads to SOCD's.
  await addThroughPlus(page, GENERIC, generic(1, [], 8, [128, 128]));
  await page.locator('#stage').getByRole('button', { name: 'Layout', exact: true }).click();
  await page
    .locator('.menu:visible')
    .getByRole('button', { name: 'Leverless', exact: true })
    .click();
  await leadsTo(HELP.help_explain_socd_q, '/help/socd');
});
