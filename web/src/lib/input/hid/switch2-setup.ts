// The Switch 2 Pro Controller's setup (docs/plan.md, The Switch 2 Pro Controller): the requests
// that make it send its reports through WebHID, written to its second interface's bulk endpoints,
// which WebUSB reaches, as SDL's SDL_hidapi_switch2.c writes them, in its order and with its bytes.
// It is a step machine the reader drives (switch2-usb.ts), as the Switch Pro Controller's link is,
// so the engine takes the same steps, and both are checked against the pads played in
// shared/fixtures/hid/switch2-setup.json.
//
// A request is an 8-byte header, then its data: the command, 0x91, 0x00 for USB, the subcommand, a
// 0, the data's length and two 0s. Its reply has the same header with 0x01 in place of 0x91
// (ndeadly's switch2_controller_research). SDL first reads the pad's memory, 64 bytes at an address,
// each reply giving the address at 12 to 15 and the bytes from 16, 80 bytes in all, which come in
// two transfers of the endpoint's 64 bytes at most; then it sets what the pad sends, and last starts
// its reports. Each request is written once and given a tenth of a second for its reply, as SDL
// gives it, and the setup goes on whether or not one comes, as SDL's does; a read's reply part of
// which is taken by then, as when the page was held up between its two transfers, gets another
// tenth of a second for the rest. The pad's first report through WebHID says the setup took, and
// after which request it came; none within a second of the last request says it did not. The reads
// give each stick's calibration (`sticksFrom`), which the decoder declares the sticks with
// (switch2pro.ts); the rest of what they give, the serial number and the motion sensors' biases,
// padbench leaves, the biases staying in, as every pad's do. A pad set up already, by an earlier
// visit or another program, is written the reads alone (`READS`), which find its sticks'
// calibration all the same. Its player lights are set by a command of their own, written alone in
// the same way (`lightsRequest`).

import type { AxisRange } from './formats';
import { DEFAULT_RANGE } from './switchpro-link';

/** The interface whose bulk endpoints take the requests and give the replies, and the most a
 * transfer on them carries. */
export const SETUP_INTERFACE = 1;
export const PACKET = 64;

/** How long a request waits for its reply, and how long after the last one the pad may take to
 * report before the setup is taken as not having taken, in microseconds. */
const REPLY_US = 100_000;
const SILENT_US = 1_000_000;

const REQUEST = 0x91;
const REPLY = 0x01;
const USB = 0x00;
const HEADER = 8;

/** A read of the pad's memory; where its reply gives the address read and the bytes read, how
 * many it reads, and the reply's length. */
const READ_COMMAND = 0x02;
const READ_SUBCOMMAND = 0x01;
const READ_ADDRESS = 12;
const READ_DATA = 16;
const READ_LENGTH = 64;
const READ_REPLY = 0x50;

/** The two bytes before a calibration of the user's own, where there is one. */
const USER_MAGIC = [0xb2, 0xa1];

/**
 * Where each stick's calibrations are, as a block the setup reads and the place in it: the
 * factory's 0x28 into each stick's block, at 0x130A8 and 0x130E8, and the user's own after its
 * magic, the left's at 0x1FC040, and the right's at 0x1FC060, as ndeadly's notes put it, or
 * failing one there at 0x1FC080, where SDL reads it.
 */
const FACTORY_STICKS = { left: [0x13080, 0x28], right: [0x130c0, 0x28] } as const;
const USER_STICKS = {
  left: [[0x1fc040, 0]],
  right: [
    [0x1fc040, 0x20],
    [0x1fc080, 0]
  ]
} as const;

/** A request: a read of 64 bytes of the pad's memory at an address, or a command of its own. */
export type Request =
  | { readonly kind: 'read'; readonly address: number }
  | {
      readonly kind: 'command';
      readonly command: number;
      readonly subcommand: number;
      readonly data: readonly number[];
    };

const read = (address: number): Request => ({ kind: 'read', address });
const command = (command: number, subcommand: number, data: number[] = []): Request => ({
  kind: 'command',
  command,
  subcommand,
  data
});

/**
 * SDL's requests, in its order: reads of the serial number, the motion sensors' biases, each
 * stick's factory calibration and the user's own; then a request whose purpose is unknown, the
 * features it sends (buttons, sticks, motion and rumble, 0x27), another unknown, what may be its
 * rumble's settings, the features turned on, two more unknowns, the charging grip's buttons, input
 * report 0x05, and the command that starts the reports, given a host's Bluetooth address, which
 * can be any: ff ff ff ff ff ff, so nothing pairs. SDL also reads 0x13140 on the GameCube
 * controller alone, and sets the player lights after, which padbench sets only as the player asks
 * (`lightsRequest`).
 */
export const REQUESTS: readonly Request[] = [
  read(0x13000),
  read(0x13040),
  read(0x13080),
  read(0x130c0),
  read(0x13100),
  read(0x1fc040),
  read(0x1fc080),
  command(0x07, 0x01),
  command(0x0c, 0x02, [0x27, 0, 0, 0]),
  command(0x11, 0x01),
  command(0x0a, 0x08, [
    0x01,
    ...Array<number>(8).fill(0xff),
    0x35,
    0x00,
    0x46,
    ...Array<number>(8).fill(0)
  ]),
  command(0x0c, 0x04, [0x27, 0, 0, 0]),
  command(0x01, 0x0c),
  command(0x01, 0x01),
  command(0x08, 0x02, [0x01, 0, 0, 0]),
  command(0x03, 0x0a, [0x05, 0, 0, 0]),
  command(0x03, 0x0d, [0x01, 0x00, ...Array<number>(6).fill(0xff)])
];

/** The setup's reads alone, in its order, for a pad set up already: they set nothing, and give
 * its sticks' calibration all the same. */
export const READS: readonly Request[] = REQUESTS.filter((request) => request.kind === 'read');

/** The command that sets the player lights, as SDL writes it: those lit in `lit`, a bit each from
 * the left, in its first byte, a pattern of the four, as ndeadly's notes give 0x09 0x07. Nothing
 * reads them back. */
export function lightsRequest(lit: number): Request {
  return command(0x09, 0x07, [lit & 0x0f, 0, 0, 0, 0, 0, 0, 0]);
}

/** A request's bytes, as it is written: its header, then its data. */
export function requestBytes(request: Request): Uint8Array<ArrayBuffer> {
  const [code, subcommand, data] =
    request.kind === 'read'
      ? [READ_COMMAND, READ_SUBCOMMAND, [0, 0, 0, 0, ...littleEndian(request.address)]]
      : [request.command, request.subcommand, request.data];
  return Uint8Array.from([code, REQUEST, USB, subcommand, 0, data.length, 0, 0, ...data]);
}

/** A request's name, as the test details give it: a read by its address, and a command by its
 * command and subcommand. */
export function requestName(request: Request): string {
  const hex = (n: number, digits: number) =>
    `0x${n.toString(16).toUpperCase().padStart(digits, '0')}`;
  return request.kind === 'read'
    ? hex(request.address, 5)
    : `${hex(request.command, 2)} ${hex(request.subcommand, 2)}`;
}

/**
 * A stick's x and y ranges from its nine calibration bytes at `at`, as SDL reads them: its centre,
 * its reach above the centre and its reach below, each two 12-bit values, x then y, y growing
 * upward. None where the centre reads 0xFFF, blank memory, or an end does not fall either side of
 * the centre within 12 bits, as padbench takes a Switch Pro Controller's (switchpro-link.ts).
 */
export function stickRanges(bytes: Uint8Array, at: number): [AxisRange, AxisRange] | undefined {
  const [center, above, below] = [0, 1, 2].map((i) => {
    const [a, b, c] = bytes.subarray(at + 3 * i, at + 3 * i + 3);
    return [a | ((b & 0x0f) << 8), (b >> 4) | (c << 4)];
  });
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

/**
 * Each stick axis's range, leftx, lefty, rightx and righty, from the memory the setup read: each
 * stick's own calibration where its magic says one is there, otherwise the factory's, as SDL
 * chooses, and for a stick with neither, a Switch Pro Controller's default (switchpro-link.ts).
 * None where neither stick has one, as where the reads went unanswered.
 */
export function sticksFrom(memory: ReadonlyMap<number, Uint8Array>): AxisRange[] | undefined {
  const stick = (side: 'left' | 'right') => {
    for (const [block, at] of USER_STICKS[side]) {
      const bytes = memory.get(block);
      if (bytes?.[at] !== USER_MAGIC[0] || bytes[at + 1] !== USER_MAGIC[1]) continue;
      const own = stickRanges(bytes, at + USER_MAGIC.length);
      if (own) return own;
    }
    const [block, at] = FACTORY_STICKS[side];
    const bytes = memory.get(block);
    return bytes && stickRanges(bytes, at);
  };
  const [left, right] = [stick('left'), stick('right')];
  if (!left && !right) return undefined;
  const none = [DEFAULT_RANGE, DEFAULT_RANGE];
  return [...(left ?? none), ...(right ?? none)];
}

function littleEndian(value: number): number[] {
  return [value & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff, value >>> 24];
}

/** The address a read's reply gives. */
function readAddress(reply: readonly number[]): number {
  const at = READ_ADDRESS;
  return (reply[at] | (reply[at + 1] << 8) | (reply[at + 2] << 16) | (reply[at + 3] << 24)) >>> 0;
}

/** Whether a transfer starts a reply to a command and subcommand. */
function repliesTo(data: DataView, code: number, subcommand: number): boolean {
  return (
    data.byteLength >= HEADER &&
    data.getUint8(0) === code &&
    data.getUint8(1) === REPLY &&
    data.getUint8(3) === subcommand
  );
}

/** How a setup went, as far as it has: how many of its requests the pad answered, of how many,
 * and those it did not, by name; whether a report came through WebHID; and the request written
 * last before the first, by name, where any was. */
export interface SetupOutcome {
  readonly answered: number;
  readonly requests: number;
  readonly unanswered: readonly string[];
  readonly reported: boolean;
  readonly after?: string;
}

/** Where a pad's setup stands, as the reader says it to the page: watching for its reports before
 * setting it up; waiting for WebUSB's approval; under way; over, with how it went; failed at a
 * step, `at`, by the WebUSB call that failed, `call`, and the browser's own error; reporting with
 * no setup of padbench's, set up already as it opened or by another program since, with how the
 * reads alone went where they were written, which only are while it is the one pad of the model
 * WebHID reads and WebUSB has approved, so the two are the same pad; or out of reach, where this
 * browser has no WebUSB or does not allow it here. */
export type SetupState =
  | { readonly phase: 'looking' | 'approval' | 'running' | 'unavailable' }
  | { readonly phase: 'reporting'; readonly read?: ReadState }
  | { readonly phase: 'done'; readonly outcome: SetupOutcome }
  | ({ readonly phase: 'failed' } & FailedAt);

/** A step that failed: where, `at`, the WebUSB call, `call`, and the browser's own error. */
export interface FailedAt {
  readonly at: SetupFailure;
  readonly call: string;
  readonly error: string;
}

/** How the reads of a pad set up already went: under way, over with how many the pad answered, or
 * failed at a step. */
export type ReadState =
  | { readonly phase: 'running' }
  | { readonly phase: 'done'; readonly outcome: SetupOutcome }
  | ({ readonly phase: 'failed' } & FailedAt);

/** Where a setup can fail: opening the pad, choosing its configuration, claiming its interface,
 * finding that interface's bulk endpoints, or a transfer to or from them. */
export type SetupFailure = 'open' | 'configuration' | 'claim' | 'endpoints' | 'transfer';

export class Switch2Setup {
  /** What it writes: SDL's requests, or for a pad set up already its reads alone. */
  readonly #requests: readonly Request[];
  /** The request it is at; when it was written; and the bytes of a read's reply gathered so far. */
  #at = 0;
  #sent: number | undefined;
  #reply: number[] | undefined;
  /** Whether the pad answered each request, once each is answered or given up on. */
  readonly #answered: boolean[] = [];
  /** The request written last; when the pad first reported, and the request written last before
   * that, -1 where it was before any; and when its last request was answered or given up on. */
  #wrote = -1;
  #heard: number | undefined;
  #after: number | undefined;
  #ended: number | undefined;
  /** When it found part of a read's reply taken past the reply's tenth of a second, from which the
   * rest gets another. */
  #partSeen: number | undefined;

  /** Whether it is over: a report came, or none came for a second after its last request. */
  over = false;

  /** What the reads gave: 64 bytes of the pad's memory, by the address each read. */
  readonly memory = new Map<number, Uint8Array>();

  constructor(requests: readonly Request[] = REQUESTS) {
    this.#requests = requests;
  }

  /** Whether every request has been written, and answered or given up on, after which its USB
   * connection can close. */
  get written(): boolean {
    return this.#ended !== undefined;
  }

  /** Takes a transfer the pad sent on its bulk IN endpoint. */
  take(data: DataView): void {
    const request = this.#requests[this.#at];
    if (this.#sent === undefined || !request) return;
    if (request.kind === 'command') {
      if (repliesTo(data, request.command, request.subcommand)) this.#next(true);
      return;
    }
    if (!this.#reply) {
      if (!repliesTo(data, READ_COMMAND, READ_SUBCOMMAND)) return;
      this.#reply = [];
    }
    const reply = this.#reply;
    for (let i = 0; i < data.byteLength; i++) reply.push(data.getUint8(i));
    if (reply.length >= READ_ADDRESS + 4 && readAddress(reply) !== request.address) {
      // Another read's reply, come late, which this one's waits past.
      this.#reply = undefined;
    } else if (reply.length >= READ_REPLY) {
      const bytes = Uint8Array.from(reply.slice(READ_DATA, READ_DATA + READ_LENGTH));
      this.memory.set(request.address, bytes);
      this.#next(true);
    } else if (data.byteLength < PACKET) {
      // A transfer shorter than a packet ends the reply, short of the bytes asked for.
      this.#reply = undefined;
    }
  }

  /** Takes that the pad sent an input report through WebHID at `t`: the first says the setup
   * took. */
  heard(t: number): void {
    if (this.#heard !== undefined) return;
    this.#heard = t;
    this.#after = this.#wrote;
  }

  /** What to do at `t`: a request to write now, after which the reader asks again at once, or the
   * time to ask again by. Nothing once it is over. */
  advance(t: number): { write?: Uint8Array<ArrayBuffer>; wake?: number } {
    if (this.over) return {};
    while (this.#at < this.#requests.length) {
      if (this.#sent === undefined) {
        this.#sent = t;
        this.#wrote = this.#at;
        return { write: requestBytes(this.#requests[this.#at]) };
      }
      const due = this.#sent + REPLY_US;
      if (t < due) return { wake: due };
      if (this.#reply !== undefined) {
        this.#partSeen ??= t;
        const rest = this.#partSeen + REPLY_US;
        if (t < rest) return { wake: rest };
      }
      this.#next(false);
    }
    this.#ended ??= t;
    if (this.#heard !== undefined) {
      this.over = true;
      return {};
    }
    const until = this.#ended + SILENT_US;
    if (t < until) return { wake: until };
    this.over = true;
    return {};
  }

  /** How it went, as far as it has. */
  get outcome(): SetupOutcome {
    const requests = this.#requests;
    const answered = this.#answered.filter(Boolean).length;
    const unanswered = requests.filter((_, i) => this.#answered[i] === false).map(requestName);
    const after = this.#after === undefined || this.#after < 0 ? undefined : requests[this.#after];
    return {
      answered,
      requests: requests.length,
      unanswered,
      reported: this.#heard !== undefined,
      ...(after && { after: requestName(after) })
    };
  }

  /** Moves on to the next request, the pad having answered this one or not. */
  #next(answered: boolean): void {
    this.#answered[this.#at] = answered;
    this.#at++;
    this.#sent = undefined;
    this.#reply = undefined;
    this.#partSeen = undefined;
  }
}
