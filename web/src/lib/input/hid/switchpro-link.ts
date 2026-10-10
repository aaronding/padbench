// Nintendo's handshake and what follows it (docs/plan.md, Nintendo's handshake): a Switch Pro
// Controller's link, which shakes hands with it before it sends its full report, then writes what
// the player asks of it, paced; from Linux's hid-nintendo driver, SDL's Switch driver, Chromium's
// nintendo_controller.cc and dekuNukem's Nintendo_Switch_Reverse_Engineering notes. It is a step
// machine the reader drives (formats.ts, `PadLink`), so the engine takes the same steps in
// engine/Engine.Core/Hid/SwitchProLink.cs, and both are checked against the pads played in
// shared/fixtures/hid/switch-pro-handshake.json and the writes in switch-pro-output.json.
//
// It first watches the pad: a reply it did not ask for is another program shaking hands with it,
// as Chrome's Gamepad API does, so it waits for that to end; a pad sending its full report already
// gets no USB command and no report mode. Then, over USB, report 0x80's commands, each answered in
// 0x81 with its own number: the handshake, 3 Mbit/s, the handshake again, and no timeout, which is
// not answered. Then subcommands in output report 0x01, each answered in input report 0x21: four
// reads of the pad's memory, which change nothing, motion on and the full report; then, after it,
// so that a copy ignoring them still sends it, vibration on, reads of its colours, and a read of
// its player lights. Reads at the addresses Chrome reads use Chrome's lengths, so a reply either
// takes holds what both asked for.
//
// Then what is asked of it: the actuators' rumble or tone in report 0x10, written again every
// 50 ms while it plays and twice to stop it; the player lights, read again after; and the Home
// ring. No write goes sooner than 30 ms after the one before, and each carries the actuators'
// bytes, as every subcommand report does. A full report whose motion reads zero after it ran has
// motion turned on again, at most every three seconds, and a reply naming the player lights'
// setting, whoever set them, has them read again.
//
// Reports after the id: 0x81 gives the command at 0. A reply, 0x21, gives the controls in 0 to 11,
// as the full report does (switchpro.ts), its ACK byte at 12, top bit set where it took the
// subcommand, and the subcommand at 13; a read's reply then gives the address, little-endian, at
// 14 to 17, the length at 18, which copies change, and the bytes from 19, and the player lights'
// gives them at 14. The full report, 0x30, gives three motion samples in 12 to 47.

import type { Calibration } from './calibration';
import type { AxisRange, LinkPart, LinkWrite, LinkWrites, PadLink, ToneSide } from './formats';
import { REST, encode, motorBands, toneBands, type Bands } from './switchpro-rumble';
import type { Bus, PadColours, PlayerLightsState, Rgb } from '../contract';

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
/** After the handshake: how soon a write may follow the one before, and how soon a rumble playing,
 * or its stop, is written again; and how many times its stop is written. */
const SPACING_US = 30_000;
const REFRESH_US = 50_000;
const STOPS = 2;

const USB_COMMAND = 0x80;
const USB_REPLY = 0x81;
const SUBCOMMAND = 0x01;
const RUMBLE = 0x10;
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
const VIBRATION = 0x48;
const SET_PLAYERS = 0x30;
const PLAYERS = 0x31;
const HOME_LIGHT = 0x38;

/** Where the pad keeps what it reads: the sticks' factory calibration and the user's own, the
 * motion sensors' factory calibration and the user's own, its colours, and whether it stores
 * them, each with its length. */
export const STICKS_FACTORY = { address: 0x603d, length: 0x12 } as const;
export const STICKS_USER = { address: 0x8010, length: 0x16 } as const;
export const MOTION_FACTORY = { address: 0x6020, length: 0x18 } as const;
export const MOTION_USER = { address: 0x8026, length: 0x1a } as const;
export const COLOURS = { address: 0x6050, length: 0x0c } as const;
export const COLOURS_STORED = { address: 0x601b, length: 0x01 } as const;

/** The two bytes before a calibration of the user's own, where there is one. */
const USER_MAGIC = [0xb2, 0xa1];

/** As SDL takes a stick axis with no calibration: centred at 2048, 1433 either way, and assumed,
 * as a range in the place of the pad's own unread. */
export const DEFAULT_RANGE: AxisRange = { min: 615, center: 2048, max: 3481, assumed: true };

/** The full scales a raw 32768 stands for (switchpro.ts): 8 g, and 2294 degrees a second. */
const ACCEL_RANGE = 8;
const GYRO_RANGE = 2294;

/** What SDL takes as a wrong calibration, as calibration.ts applies it to Sony's pads: a bias
 * beyond this, or a scale more than half from nominal. */
const MOST_BIAS = 1024;
const MOST_SCALE_OFF = 0.5;

/** Both actuators' bytes at rest, which every report carries while nothing plays. */
const RESTING: readonly number[] = [...encode(REST), ...encode(REST)];

type Request =
  | { kind: 'usb'; command: number; answered: boolean }
  | { kind: 'read'; address: number; length: number }
  | { kind: 'set'; subcommand: number; value: number }
  | { kind: 'players' };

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
  const read = (place: { address: number; length: number }): Request => ({
    kind: 'read',
    ...place
  });
  const set = (subcommand: number, value: number): Request => ({ kind: 'set', subcommand, value });
  return [
    ...usb,
    ...[STICKS_FACTORY, STICKS_USER, MOTION_FACTORY, MOTION_USER].map(read),
    set(MOTION, 0x01),
    ...(full ? [] : [set(REPORT_MODE, FULL)]),
    set(VIBRATION, 0x01),
    read(COLOURS),
    read(COLOURS_STORED),
    { kind: 'players' }
  ];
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

/** The colours in the twelve bytes at 0x6050, as the byte at 0x601B says the pad stores them: its
 * body's and buttons' where it reads 1 or 2, and its grips' too where it reads 2. */
export function readColours(
  bytes: Uint8Array | undefined,
  stored: number | undefined
): PadColours | undefined {
  if (!bytes || (stored !== 1 && stored !== 2)) return undefined;
  const rgb = (at: number): Rgb => [bytes[at], bytes[at + 1], bytes[at + 2]];
  const colours: PadColours = { body: rgb(0), buttons: rgb(3) };
  if (stored === 2) colours.grips = [rgb(6), rgb(9)];
  return colours;
}

/** The player lights in the byte a pad answers with: those lit in its low four bits and those
 * flashing in its high four, from player 1's, a light that is both showing lit. */
export function readPlayers(byte: number): PlayerLightsState {
  const lit = byte & 0x0f;
  return { lit, flashing: (byte >> 4) & ~lit & 0x0f };
}

/** Whether a full report's three motion samples all read zero on every axis. */
function stillAtZero(data: DataView): boolean {
  for (let i = 12; i < 48; i++) if (data.getUint8(i) !== 0) return false;
  return true;
}

function sameBytes(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((byte, i) => byte === b[i]);
}

export class SwitchProLink implements PadLink {
  readonly #bus: Bus;
  /** Each output report's length after its id, as the descriptor declares them. */
  readonly #outputs: ReadonlyMap<number, number>;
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
  /** The subcommand and rumble reports written, which each counts from 0 to 15, and when it last
   * wrote any report. */
  #count = 0;
  #wrote: number | undefined;
  /** What its reads gave, by address. */
  readonly #memory = new Map<number, Uint8Array>();
  /** Whether the full report's motion has run, and when it was last turned on again. */
  #moved = false;
  #again: number | undefined;
  /** The actuators' eight bytes, which every report carries; whether they play; and how many more
   * reports must carry their rest to stop them. */
  #actuators: readonly number[] = RESTING;
  #playing = false;
  #stops = 0;
  /** What was asked and is not yet written, and what it owes of its own accord: a read of the
   * player lights, and motion on. */
  #asked: { actuators: boolean; players?: number; home?: number } = { actuators: false };
  #readPlayers = false;
  #motionOn = false;
  /** The player lights as last asked, and as the pad said they were before they were first set. */
  #playersSet: number | undefined;
  #before: PlayerLightsState | undefined;
  /** The player lights padbench last wrote, which every read after the handshake carries: a
   * genuine pad reads none, but a GP2040-CE board in its Switch Pro mode takes a read's byte as its
   * lights and answers with it, so it keeps what padbench set. */
  #written = 0;

  done = false;
  sticks: readonly AxisRange[] | undefined;
  motion: Calibration | undefined;
  colours: PadColours | undefined;
  playerLights: PlayerLightsState | undefined;

  /** For a pad on `bus`, whose descriptor declares `outputs`, each output report's length after
   * its id; one it leaves out is written at the length the pad declares on that bus. */
  constructor(bus: Bus, outputs: ReadonlyMap<number, number>) {
    this.#bus = bus;
    this.#outputs = outputs;
  }

  take(t: number, id: number, data: DataView): void {
    if (id === FULL && data.byteLength >= 48) {
      this.#full = t;
      if (this.done) this.#watchMotion(t, data);
    }
    if (this.done) {
      if (id === REPLY) this.#reply(data);
      return;
    }
    if (!this.#requests) {
      if (id === REPLY || id === USB_REPLY) this.#other = t;
      return;
    }
    const request = this.#requests[this.#at];
    if (this.#sent === undefined || !request || !this.#answers(request, id, data)) return;
    this.#misses = 0;
    this.#next();
  }

  advance(t: number): { write?: LinkWrite; wake?: number } {
    if (!this.done) {
      const step = this.#shake(t);
      if (step) return step;
    }
    return this.#after(t);
  }

  can(part: LinkWrites): boolean {
    return this.#outputs.has(part === 'motors' || part === 'tones' ? RUMBLE : SUBCOMMAND);
  }

  rumble(strong: number, weak: number): void {
    this.#actuate(motorBands(strong), motorBands(weak));
  }

  tone(side: ToneSide, hz: number, amplitude: number): void {
    const bands = toneBands(hz, amplitude);
    this.#actuate(side === 'right' ? REST : bands, side === 'left' ? REST : bands);
  }

  setPlayerLights(lit: number, flashing: number): void {
    if (this.#playersSet === undefined) this.#before = this.playerLights;
    const value = (lit & 0x0f) | ((flashing & ~lit & 0x0f) << 4);
    this.#playersSet = value;
    this.#asked.players = value;
  }

  setHome(brightness: number): void {
    this.#asked.home = Math.min(15, Math.max(0, Math.round(brightness)));
  }

  putBack(): void {
    if (this.#playing) this.rumble(0, 0);
    const before = this.#before;
    if (this.#playersSet !== undefined && before) {
      if (this.#playersSet !== (before.lit | (before.flashing << 4))) {
        this.setPlayerLights(before.lit, before.flashing);
      }
    }
    this.#playersSet = undefined;
  }

  /** The handshake's next step at `t`, or nothing once it has ended. */
  #shake(t: number): { write?: LinkWrite; wake?: number } | undefined {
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
        const write = this.#write(t, request);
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
    return undefined;
  }

  /** After the handshake, what to do at `t`: the next write owed, once it may go. */
  #after(t: number): { write?: LinkWrite; wake?: number } {
    const owed = this.#owed();
    if (owed === undefined) return {};
    const at = Math.max(owed, (this.#wrote ?? -Infinity) + SPACING_US);
    if (t < at) return { wake: at };
    return { write: this.#nextWrite(t) };
  }

  /** When the next write is owed: at once for what was asked or what it owes of its own accord,
   * otherwise a rumble's refresh, or its stop's again; none while nothing is. */
  #owed(): number | undefined {
    const asked = this.#asked;
    if (asked.actuators || asked.players !== undefined || asked.home !== undefined)
      return -Infinity;
    if (this.#readPlayers || this.#motionOn) return -Infinity;
    if (this.#playing || this.#stops > 0) return (this.#wrote ?? -Infinity) + REFRESH_US;
    return undefined;
  }

  #nextWrite(t: number): LinkWrite {
    const asked = this.#asked;
    if (asked.actuators) {
      asked.actuators = false;
      return this.#rumble(t, 'actuators');
    }
    if (asked.players !== undefined) {
      const lights = asked.players;
      asked.players = undefined;
      this.#readPlayers = true;
      this.#written = lights;
      return this.#subcommand(t, SET_PLAYERS, [lights], 'players');
    }
    if (asked.home !== undefined) {
      const level = asked.home;
      asked.home = undefined;
      // As SDL sets it: one cycle of 8 ms, held at the brightness after it.
      return this.#subcommand(t, HOME_LIGHT, [0x01, level << 4, level << 4, 0x00], 'home');
    }
    if (this.#readPlayers) {
      this.#readPlayers = false;
      return this.#subcommand(t, PLAYERS, [this.#written]);
    }
    if (this.#motionOn) {
      this.#motionOn = false;
      return this.#subcommand(t, MOTION, [0x01]);
    }
    return this.#rumble(t);
  }

  /** Asks for the actuators' bands, one with nothing on either band at rest. */
  #actuate(left: Bands, right: Bands): void {
    const still = (bands: Bands) =>
      bands.lowAmplitude === 0 && bands.highAmplitude === 0 ? REST : bands;
    this.#actuators = [...encode(still(left)), ...encode(still(right))];
    this.#playing = !sameBytes(this.#actuators, RESTING);
    this.#stops = this.#playing ? 0 : STOPS;
    this.#asked.actuators = true;
  }

  /** A full report after the handshake: its motion reading zero once it ran asks for motion on
   * again, at most every three seconds. */
  #watchMotion(t: number, data: DataView): void {
    if (!stillAtZero(data)) {
      this.#moved = true;
      return;
    }
    if (!this.#moved || (this.#again !== undefined && t - this.#again < MOTION_AGAIN_US)) return;
    this.#again = t;
    this.#motionOn = true;
  }

  /** A reply after the handshake: the player lights it gives, or that something set them. */
  #reply(data: DataView): void {
    if (data.byteLength < 14) return;
    const subcommand = data.getUint8(13);
    if (subcommand === PLAYERS && data.getUint8(12) & 0x80 && data.byteLength >= 15) {
      this.#heard(data.getUint8(14));
    } else if (subcommand === SET_PLAYERS) this.#readPlayers = true;
  }

  /** Keeps what the pad says its player lights show, as a new object where it changed. */
  #heard(byte: number): void {
    const lights = readPlayers(byte);
    const was = this.playerLights;
    if (lights.lit !== was?.lit || lights.flashing !== was.flashing) this.playerLights = lights;
  }

  /** Whether a report answers a request, keeping what a read gives. */
  #answers(request: Request, id: number, data: DataView): boolean {
    if (request.kind === 'usb') {
      return id === USB_REPLY && data.byteLength >= 1 && data.getUint8(0) === request.command;
    }
    if (id !== REPLY || data.byteLength < 14) return false;
    if (request.kind === 'set') return data.getUint8(13) === request.subcommand;
    const took = (data.getUint8(12) & 0x80) !== 0;
    if (request.kind === 'players') {
      if (data.getUint8(13) !== PLAYERS || !took || data.byteLength < 15) return false;
      this.#heard(data.getUint8(14));
      return true;
    }
    if (data.getUint8(13) !== READ_MEMORY || !took) return false;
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

  #write(t: number, request: Request): LinkWrite {
    switch (request.kind) {
      case 'usb': {
        const data = new Uint8Array(this.#length(USB_COMMAND));
        data[0] = request.command;
        this.#wrote = t;
        return { id: USB_COMMAND, data };
      }
      case 'read': {
        const { address, length } = request;
        const at = [address & 0xff, (address >> 8) & 0xff, (address >> 16) & 0xff, address >>> 24];
        return this.#subcommand(t, READ_MEMORY, [...at, length]);
      }
      case 'set':
        return this.#subcommand(t, request.subcommand, [request.value]);
      case 'players':
        return this.#subcommand(t, PLAYERS, []);
    }
  }

  /** The length after its id of an output report, as the descriptor declares it, or as the pad
   * declares it on its bus where the descriptor leaves it out. */
  #length(id: number): number {
    return (
      this.#outputs.get(id) ??
      this.#outputs.get(SUBCOMMAND) ??
      (this.#bus === 'bluetooth' ? 48 : 63)
    );
  }

  /** Counts a report written at `t`, which carries the actuators' bytes, and gives its count. */
  #counted(t: number): number {
    this.#wrote = t;
    if (!this.#playing && this.#stops > 0) this.#stops--;
    return this.#count++ & 0x0f;
  }

  /** A rumble report: the count and the actuators' bytes. */
  #rumble(t: number, carries?: LinkPart): LinkWrite {
    const data = new Uint8Array(this.#length(RUMBLE));
    data[0] = this.#counted(t);
    data.set(this.#actuators, 1);
    return carries ? { id: RUMBLE, data, carries } : { id: RUMBLE, data };
  }

  /** A subcommand report: the count, the actuators' bytes, the subcommand and its arguments. */
  #subcommand(t: number, subcommand: number, args: number[], carries?: LinkPart): LinkWrite {
    const data = new Uint8Array(this.#length(SUBCOMMAND));
    data[0] = this.#counted(t);
    data.set(this.#actuators, 1);
    data[9] = subcommand;
    data.set(args, 10);
    return carries ? { id: SUBCOMMAND, data, carries } : { id: SUBCOMMAND, data };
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
    this.colours = readColours(
      memory.get(COLOURS.address),
      memory.get(COLOURS_STORED.address)?.[0]
    );
  }
}
