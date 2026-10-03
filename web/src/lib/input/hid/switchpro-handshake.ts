// Nintendo's handshake (docs/plan.md, Nintendo's handshake): what a Switch Pro Controller is
// written before it sends its full report, from Linux's hid-nintendo driver, SDL's Switch driver,
// Chromium's nintendo_controller.cc and dekuNukem's Nintendo_Switch_Reverse_Engineering notes. It
// is a step machine the reader drives (formats.ts, `Handshake`), so the engine takes the same steps
// in engine/Engine.Core/Hid/SwitchProHandshake.cs, and both are checked against the pads played in
// shared/fixtures/hid/switch-pro-handshake.json.
//
// It first watches the pad: a reply it did not ask for is another program shaking hands with it,
// as Chrome's Gamepad API does, so it waits for that to end; a pad sending its full report already
// gets no USB command and no report mode. Then, over USB, report 0x80's commands, each answered in
// 0x81 with its own number: the handshake, 3 Mbit/s, the handshake again, and no timeout, which is
// not answered. Then subcommands in output report 0x01, each answered in input report 0x21: four
// reads of the pad's memory, which change nothing, motion on, and the full report. Reads at the
// addresses Chrome reads use Chrome's lengths, so a reply either takes holds what both asked for.
//
// Reports after the id: 0x81 gives the command at 0. A reply, 0x21, gives the controls in 0 to 11,
// as the full report does (switchpro.ts), its ACK byte at 12, top bit set where it took the
// subcommand, and the subcommand at 13; a read's reply then gives the address, little-endian, at
// 14 to 17, the length at 18, which copies change, and the bytes from 19. The full report, 0x30,
// gives three motion samples in 12 to 47.

import type { Calibration } from './calibration';
import type { AxisRange, Handshake, OutputWrite } from './formats';
import type { Bus } from '../contract';

/** How long it watches before writing; how long another program's replies must stop for; and
 * the most it waits for them, from when it was first asked. In microseconds. */
const LOOK_US = 100_000;
const QUIET_US = 300_000;
const MOST_WAIT_US = 3_000_000;
/** How long a request waits for its reply, how many times it is written, and how many requests
 * in a row may go unanswered before the pad is taken as not listening. */
const REPLY_US = 100_000;
const TRIES = 3;
const MISSES = 2;
/** How often motion may be turned on again once the pad turned it off. */
const MOTION_AGAIN_US = 3_000_000;

const USB_COMMAND = 0x80;
const USB_REPLY = 0x81;
const SUBCOMMAND = 0x01;
const REPLY = 0x21;
const FULL = 0x30;

/** The commands of report 0x80 it sends. */
const HANDSHAKE = 0x02;
const HIGH_SPEED = 0x03;
const NO_TIMEOUT = 0x04;

/** The subcommands it sends. */
const READ_MEMORY = 0x10;
const MOTION = 0x40;
const REPORT_MODE = 0x03;

/** The rumble's eight bytes at rest, which every subcommand report carries. */
const RUMBLE_REST = [0x00, 0x01, 0x40, 0x40, 0x00, 0x01, 0x40, 0x40];

/** Where the pad keeps what it reads: the sticks' factory calibration and the user's own, and the
 * motion sensors' factory calibration and the user's own, each with its length. */
export const STICKS_FACTORY = { address: 0x603d, length: 0x12 } as const;
export const STICKS_USER = { address: 0x8010, length: 0x16 } as const;
export const MOTION_FACTORY = { address: 0x6020, length: 0x18 } as const;
export const MOTION_USER = { address: 0x8026, length: 0x1a } as const;

/** The two bytes before a calibration of the user's own, where there is one. */
const USER_MAGIC = [0xb2, 0xa1];

/** As SDL takes a stick axis with no calibration: centred at 2048, 1433 either way. */
export const DEFAULT_RANGE: AxisRange = { min: 615, center: 2048, max: 3481 };

/** The full scales a raw 32768 stands for (switchpro.ts): 8 g, and 2294 degrees a second. */
const ACCEL_RANGE = 8;
const GYRO_RANGE = 2294;

/** What SDL takes as a wrong calibration, as calibration.ts applies it to Sony's pads: a bias
 * beyond this, or a scale more than half from nominal. */
const MOST_BIAS = 1024;
const MOST_SCALE_OFF = 0.5;

type Request =
  | { kind: 'usb'; command: number; answered: boolean }
  | { kind: 'read'; address: number; length: number }
  | { kind: 'set'; subcommand: number; value: number };

/** What it asks of a pad on `bus`; `full` when the pad already sends its full report. */
function requests(bus: Bus, full: boolean): Request[] {
  const usb: Request[] =
    bus === 'usb' && !full
      ? [
          { kind: 'usb', command: HANDSHAKE, answered: true },
          { kind: 'usb', command: HIGH_SPEED, answered: true },
          { kind: 'usb', command: HANDSHAKE, answered: true },
          { kind: 'usb', command: NO_TIMEOUT, answered: false }
        ]
      : [];
  const reads: Request[] = [STICKS_FACTORY, STICKS_USER, MOTION_FACTORY, MOTION_USER].map(
    (place) => ({ kind: 'read', ...place })
  );
  const sets: Request[] = [{ kind: 'set', subcommand: MOTION, value: 0x01 }];
  if (!full) sets.push({ kind: 'set', subcommand: REPORT_MODE, value: FULL });
  return [...usb, ...reads, ...sets];
}

/** The three 12-bit pairs of a stick's nine calibration bytes from `at`. */
function pairs(bytes: Uint8Array, at: number): [x: number, y: number][] {
  return [0, 1, 2].map((i) => {
    const [a, b, c] = bytes.subarray(at + 3 * i, at + 3 * i + 3);
    return [a | ((b & 0x0f) << 8), (b >> 4) | (c << 4)];
  });
}

/**
 * A stick's x and y ranges from its nine calibration bytes at `at`, as Linux reads them: the left
 * stick's reach above centre, centre and reach below, the right's centre, below and above. None
 * where its centre reads 0xFFF, blank memory, as SDL takes it, or an end does not fall either side
 * of the centre within 12 bits, as Linux takes it.
 */
export function readStick(
  bytes: Uint8Array,
  at: number,
  side: 'left' | 'right'
): [AxisRange, AxisRange] | undefined {
  const [first, second, third] = pairs(bytes, at);
  const [above, center, below] = side === 'left' ? [first, second, third] : [third, first, second];
  const ranges = [0, 1].map((axis) => ({
    min: center[axis] - below[axis],
    center: center[axis],
    max: center[axis] + above[axis]
  }));
  const sound = ranges.every(
    ({ min, center, max }) =>
      center !== 0xfff && min >= 0 && min < center && center < max && max <= 0xfff
  );
  return sound ? [ranges[0], ranges[1]] : undefined;
}

/** Whether a calibration of the user's own starts at `at`. */
function isUsers(bytes: Uint8Array | undefined, at: number): bytes is Uint8Array {
  return bytes?.[at] === USER_MAGIC[0] && bytes[at + 1] === USER_MAGIC[1];
}

/**
 * Each stick axis's range, leftx, lefty, rightx and righty, from the memory the handshake read:
 * each stick's own calibration where its magic says it is there, otherwise the factory's, as Linux
 * and SDL choose, and failing both, SDL's default.
 */
export function readSticks(factory?: Uint8Array, user?: Uint8Array): AxisRange[] {
  const stick = (side: 'left' | 'right'): [AxisRange, AxisRange] => {
    const [magic, own, made] = side === 'left' ? [0, 2, 0] : [11, 13, 9];
    return (
      (isUsers(user, magic) ? readStick(user, own, side) : undefined) ??
      (factory ? readStick(factory, made, side) : undefined) ?? [DEFAULT_RANGE, DEFAULT_RANGE]
    );
  };
  return [...stick('left'), ...stick('right')];
}

/**
 * The motion sensors' calibration from its 24 bytes at `at`: the accelerometer's origin and
 * coefficient, then the gyroscope's, each x, y and z, little-endian signed 16-bit, in the sensors'
 * own axes. Applied as SDL applies it: the accelerometer scaled by 4 g over its coefficient less
 * its origin, the gyroscope by 936 degrees a second over the same, its origin left in, as a Sony
 * pad's bias is; in the nominal units, for the motion row switchpro.ts turns into the DualSense's
 * axes, its gyroscope's y, z and x, then its accelerometer's. None where SDL would take it as
 * wrong.
 */
export function readMotion(bytes: Uint8Array, at: number): Calibration | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset + at, 24);
  const word = (n: number) => view.getInt16(2 * n, true);
  const accel = [0, 1, 2].map((i) => ((4 / (word(3 + i) - word(i))) * 32768) / ACCEL_RANGE);
  const gyro = [0, 1, 2].map((i) => ((936 / (word(9 + i) - word(6 + i))) * 32768) / GYRO_RANGE);
  const scale = [gyro[1], gyro[2], gyro[0], accel[1], accel[2], accel[0]];
  // A span of nothing gives no scale, NaN or infinite, which fails this too.
  const wrong =
    [word(6), word(7), word(8)].some((bias) => Math.abs(bias) > MOST_BIAS) ||
    scale.some((s) => !(Math.abs(1 - s) <= MOST_SCALE_OFF));
  return wrong ? undefined : { bias: [0, 0, 0, 0, 0, 0], scale };
}

/** Whether a full report's three motion samples all read zero on every axis. */
function stillAtZero(data: DataView): boolean {
  for (let i = 12; i < 48; i++) if (data.getUint8(i) !== 0) return false;
  return true;
}

export class SwitchProHandshake implements Handshake {
  readonly #bus: Bus;
  readonly #length: number;
  /** When it was first asked what to do; the latest reply it did not ask for; the latest full
   * report. */
  #start: number | undefined;
  #other: number | undefined;
  #full: number | undefined;
  /** What it asks, once it has looked; which it is at, how many times it has written it, and
   * when it last did; and how many requests in a row went unanswered. */
  #requests: Request[] | undefined;
  #at = 0;
  #tries = 0;
  #sent: number | undefined;
  #misses = 0;
  /** The output reports written, which every subcommand report counts from 0 to 15. */
  #count = 0;
  /** What its reads gave, by address. */
  readonly #memory = new Map<number, Uint8Array>();
  /** Whether the full report's motion has run, and when it was last turned on again. */
  #moved = false;
  #again: number | undefined;

  done = false;
  sticks: readonly AxisRange[] | undefined;
  motion: Calibration | undefined;

  /** For a pad on `bus`, whose output reports are `length` bytes after their id. */
  constructor(bus: Bus, length: number) {
    this.#bus = bus;
    this.#length = length;
  }

  take(t: number, id: number, data: DataView): void {
    if (id === FULL && data.byteLength >= 48) this.#full = t;
    if (this.done) return;
    if (!this.#requests) {
      if (id === REPLY || id === USB_REPLY) this.#other = t;
      return;
    }
    const request = this.#requests[this.#at];
    if (this.#sent === undefined || !request || !this.#answers(request, id, data)) return;
    this.#misses = 0;
    this.#next();
  }

  advance(t: number): { write?: OutputWrite; wake?: number } {
    if (this.done) return {};
    this.#start ??= t;
    if (!this.#requests) {
      let until = this.#start + LOOK_US;
      if (this.#other !== undefined) {
        until = Math.min(Math.max(until, this.#other + QUIET_US), this.#start + MOST_WAIT_US);
      }
      if (t < until) return { wake: until };
      this.#requests = requests(this.#bus, this.#full !== undefined && t - this.#full <= LOOK_US);
    }
    while (this.#at < this.#requests.length) {
      const request = this.#requests[this.#at];
      if (this.#sent === undefined) {
        this.#tries++;
        this.#sent = t;
        const write = this.#write(request);
        // No timeout is not answered, so nothing waits for it.
        if (request.kind === 'usb' && !request.answered) this.#next();
        return { write };
      }
      const due = this.#sent + REPLY_US;
      if (t < due) return { wake: due };
      if (this.#tries < TRIES) {
        this.#sent = undefined;
        continue;
      }
      this.#misses++;
      this.#next();
      if (this.#misses >= MISSES) break;
    }
    this.#finish();
    return {};
  }

  watch(t: number, id: number, data: DataView): OutputWrite | undefined {
    if (!this.done || id !== FULL || data.byteLength < 48) return undefined;
    if (!stillAtZero(data)) {
      this.#moved = true;
      return undefined;
    }
    if (!this.#moved || (this.#again !== undefined && t - this.#again < MOTION_AGAIN_US)) {
      return undefined;
    }
    this.#again = t;
    return this.#subcommand(MOTION, [0x01]);
  }

  /** Whether a report answers a request, keeping a read's bytes. */
  #answers(request: Request, id: number, data: DataView): boolean {
    if (request.kind === 'usb') {
      return id === USB_REPLY && data.byteLength >= 1 && data.getUint8(0) === request.command;
    }
    if (id !== REPLY || data.byteLength < 14) return false;
    if (request.kind === 'set') return data.getUint8(13) === request.subcommand;
    if (data.getUint8(13) !== READ_MEMORY || !(data.getUint8(12) & 0x80)) return false;
    if (data.byteLength < 19 + request.length) return false;
    if (data.getUint32(14, true) !== request.address) return false;
    const start = data.byteOffset + 19;
    this.#memory.set(
      request.address,
      new Uint8Array(data.buffer.slice(start, start + request.length))
    );
    return true;
  }

  /** Moves on to the next request. */
  #next(): void {
    this.#at++;
    this.#tries = 0;
    this.#sent = undefined;
  }

  #write(request: Request): OutputWrite {
    switch (request.kind) {
      case 'usb': {
        const data = new Uint8Array(this.#length);
        data[0] = request.command;
        return { id: USB_COMMAND, data };
      }
      case 'read': {
        const { address, length } = request;
        const at = [address & 0xff, (address >> 8) & 0xff, (address >> 16) & 0xff, address >>> 24];
        return this.#subcommand(READ_MEMORY, [...at, length]);
      }
      case 'set':
        return this.#subcommand(request.subcommand, [request.value]);
    }
  }

  /** A subcommand report: the count, the rumble at rest, the subcommand and its arguments. */
  #subcommand(subcommand: number, args: number[]): OutputWrite {
    const data = new Uint8Array(this.#length);
    data[0] = this.#count++ & 0x0f;
    data.set(RUMBLE_REST, 1);
    data[9] = subcommand;
    data.set(args, 10);
    return { id: SUBCOMMAND, data };
  }

  #finish(): void {
    this.done = true;
    const memory = this.#memory;
    this.sticks = readSticks(memory.get(STICKS_FACTORY.address), memory.get(STICKS_USER.address));
    // The user's own where it is there and sound, as Linux chooses it, otherwise the factory's.
    const user = memory.get(MOTION_USER.address);
    const factory = memory.get(MOTION_FACTORY.address);
    this.motion =
      (isUsers(user, 0) ? readMotion(user, 2) : undefined) ??
      (factory ? readMotion(factory, 0) : undefined);
  }
}
