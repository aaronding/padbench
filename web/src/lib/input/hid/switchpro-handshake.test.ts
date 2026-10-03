import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fromHex, toHex } from '../hex';
import type { OutputWrite } from './formats';
import {
  DEFAULT_RANGE,
  SwitchProHandshake,
  readMotion,
  readStick,
  readSticks
} from './switchpro-handshake';

// The handshake against the pads shared/fixtures/hid/switch-pro-handshake.json plays, as the
// engine's tests play them (engine/Engine.Tests/SwitchProHandshakeTests.cs): each case's pad
// answers what it is written as the case says, and the handshake must write it the case's
// reports, in order, and read its calibration from the answers.

/** A pad as a case plays it: its bus and report length; the USB commands and subcommands it
 * answers, and those it refuses; its memory, by address; when it sends its full report, from a
 * time, once the report mode is set, or never; the length its replies to reads say, where it says
 * another; and the reports another program's handshake has it send, at their times. */
interface PlayedPad {
  bus: 'usb' | 'bluetooth';
  length: number;
  usb: number[];
  subcommands: number[];
  refuses?: number[];
  memory: Record<string, string>;
  full: number | 'mode' | 'never';
  readLength?: number;
  others?: { t: number; id: number; data: string }[];
}

interface Case {
  about: string;
  pad: PlayedPad;
  firstWriteUs: number;
  writes: string[];
  sticks: [number, number, number][];
  motion: number[] | null;
}

const { cases } = JSON.parse(
  readFileSync(
    new URL('../../../../../shared/fixtures/hid/switch-pro-handshake.json', import.meta.url),
    'utf8'
  )
) as { cases: Case[] };

/** How long the played pad takes to answer, and how often it sends its full report. */
const REPLY_US = 8000;
const FULL_EVERY_US = 8000;
/** The controls every reply starts with: the timer, the battery, nothing held, both sticks at
 * 2048, and the rumble's byte. */
const HEAD = [0x00, 0x91, 0, 0, 0, 0x00, 0x08, 0x80, 0x00, 0x08, 0x80, 0x0c];
/** A full report's motion sample, the pad lying still. */
const STILL = [0xec, 0xff, 0x23, 0x00, 0xfa, 0x0f, 0x05, 0x00, 0xf4, 0xff, 0x03, 0x00];

/** A written report as a case gives it: its id and bytes in hexadecimal, the zeros after its last
 * byte left out. */
function written({ id, data }: OutputWrite): string {
  const bytes = new Uint8Array([id, ...data]);
  return toHex(new DataView(bytes.buffer)).replace(/(00)+$/, '');
}

/** Plays a case's pad to the handshake until it is done: what it wrote, when it first wrote, and
 * the handshake, to read what it found. */
function play(pad: PlayedPad, handshake = new SwitchProHandshake(pad.bus, pad.length)) {
  const memory = new Map<number, number>();
  for (const [address, hex] of Object.entries(pad.memory)) {
    const bytes = fromHex(hex);
    for (let i = 0; i < bytes.byteLength; i++) {
      memory.set(parseInt(address, 16) + i, bytes.getUint8(i));
    }
  }
  type Report = { id: number; data: Uint8Array };
  const events: { t: number; n: number; report?: Report }[] = [];
  let n = 0;
  const at = (t: number, report?: Report) => events.push({ t, n: n++, report });
  const report = (id: number, bytes: number[]): Report => {
    const data = new Uint8Array(pad.length);
    data.set(bytes);
    return { id, data };
  };
  const full = () => report(0x30, [...HEAD, ...STILL, ...STILL, ...STILL]);
  let sending = typeof pad.full === 'number';
  if (typeof pad.full === 'number') at(pad.full, full());
  for (const other of pad.others ?? []) {
    at(other.t, { id: other.id, data: new Uint8Array(fromHex(other.data).buffer) });
  }

  const answer = (t: number, { id, data }: OutputWrite) => {
    if (id === 0x80) {
      if (pad.usb.includes(data[0])) at(t + REPLY_US, report(0x81, [data[0]]));
      return;
    }
    const subcommand = data[9];
    const refused = pad.refuses?.includes(subcommand) ?? false;
    if (id !== 0x01 || (!pad.subcommands.includes(subcommand) && !refused)) return;
    let reply = [refused ? 0x00 : 0x80, subcommand];
    if (subcommand === 0x10 && !refused) {
      const address = (data[10] | (data[11] << 8) | (data[12] << 16) | (data[13] << 24)) >>> 0;
      const length = data[14];
      const bytes = Array.from({ length }, (_, i) => memory.get(address + i) ?? 0xff);
      reply = [0x90, subcommand, ...data.subarray(10, 14), pad.readLength ?? length, ...bytes];
    }
    at(t + REPLY_US, report(0x21, [...HEAD, ...reply]));
    if (subcommand === 0x03 && data[10] === 0x30 && pad.full === 'mode' && !sending) {
      sending = true;
      at(t + REPLY_US + FULL_EVERY_US, full());
    }
  };

  const writes: string[] = [];
  let first: number | undefined;
  const drive = (t: number) => {
    for (;;) {
      const { write, wake } = handshake.advance(t);
      if (write) {
        first ??= t;
        writes.push(written(write));
        answer(t, write);
      } else {
        if (wake !== undefined) at(wake);
        return;
      }
    }
  };
  drive(0);
  while (!handshake.done && events.length > 0) {
    events.sort((a, b) => a.t - b.t || a.n - b.n);
    const { t, report: sent } = events.shift()!;
    if (t > 10_000_000) break;
    if (sent) {
      handshake.take(t, sent.id, new DataView(sent.data.buffer));
      if (sent.id === 0x30) at(t + FULL_EVERY_US, full());
    }
    drive(t);
  }
  return { writes, first, handshake };
}

describe('the Switch Pro Controller’s handshake', () => {
  it.each(cases.map((c) => [c.about, c] as const))('%s', (_, c) => {
    const { writes, first, handshake } = play(c.pad);
    expect(handshake.done).toBe(true);
    expect(first).toBe(c.firstWriteUs);
    expect(writes).toEqual(c.writes);
    expect(handshake.sticks?.map(({ min, center, max }) => [min, center, max])).toEqual(c.sticks);
    if (c.motion === null) {
      expect(handshake.motion).toBeUndefined();
    } else {
      expect(handshake.motion?.bias).toEqual([0, 0, 0, 0, 0, 0]);
      handshake.motion?.scale.forEach((scale, i) => expect(scale).toBeCloseTo(c.motion![i], 12));
    }
  });

  /** A full report whose three motion samples are `sample`. */
  const fullReport = (sample: number[]) => {
    const data = new Uint8Array(63);
    data.set([...HEAD, ...sample, ...sample, ...sample]);
    return new DataView(data.buffer);
  };
  const zeros = new Array<number>(12).fill(0);
  const shaken = () => play(cases[0].pad).handshake;

  it('turns motion on again once a pad that ran it turns it off, at most every three seconds', () => {
    const handshake = shaken();
    expect(handshake.watch(1_000_000, 0x30, fullReport(STILL))).toBeUndefined();
    // The six subcommands of its handshake came first, so this is the seventh.
    const again = handshake.watch(1_008_000, 0x30, fullReport(zeros));
    expect(again && written(again)).toBe('010600014040000140404001');
    expect(handshake.watch(1_016_000, 0x30, fullReport(zeros))).toBeUndefined();
    expect(handshake.watch(4_000_000, 0x30, fullReport(zeros))).toBeUndefined();
    const later = handshake.watch(4_008_000, 0x30, fullReport(zeros));
    expect(later && written(later)).toBe('010700014040000140404001');
  });

  it('leaves alone a pad whose motion never ran, as GP2040-CE fills it with zeros', () => {
    const handshake = shaken();
    for (let t = 1_000_000; t < 10_000_000; t += 1_000_000) {
      expect(handshake.watch(t, 0x30, fullReport(zeros))).toBeUndefined();
    }
  });

  it('watches nothing while it runs, nor reports other than the full one', () => {
    const handshake = new SwitchProHandshake('usb', 63);
    expect(handshake.watch(0, 0x30, fullReport(zeros))).toBeUndefined();
    const done = shaken();
    expect(done.watch(0, 0x21, fullReport(STILL))).toBeUndefined();
  });

  it('takes a reply to a read only for the address it asked, whatever length it says', () => {
    const handshake = new SwitchProHandshake('bluetooth', 48);
    expect(handshake.advance(0)).toEqual({ wake: 100_000 });
    const { write } = handshake.advance(100_000);
    expect(write && written(write)).toBe('01000001404000014040103d60000012');
    // Chrome's own read, at another address, which is not its answer.
    const reply = (address: number[], says: number) => {
      const data = new Uint8Array(48);
      data.set([...HEAD, 0x90, 0x10, ...address, says, ...new Array<number>(18).fill(0x22)]);
      return new DataView(data.buffer);
    };
    handshake.take(104_000, 0x21, reply([0x80, 0x60, 0, 0], 0x06));
    expect(handshake.advance(104_000)).toEqual({ wake: 200_000 });
    handshake.take(108_000, 0x21, reply([0x3d, 0x60, 0, 0], 0x19));
    const next = handshake.advance(108_000).write;
    expect(next && written(next)).toBe('01010001404000014040101080000016');
  });
});

describe('reading its memory', () => {
  /** A stick's nine bytes from its three pairs. */
  const nine = (pairs: [number, number][]) =>
    new Uint8Array(
      pairs.flatMap(([x, y]) => [x & 0xff, ((x >> 8) & 0x0f) | ((y & 0x0f) << 4), y >> 4])
    );

  it("reads the left stick's reach above, centre and reach below, and the right's in another order", () => {
    const left = nine([
      [1560, 1490],
      [1980, 2105],
      [1470, 1530]
    ]);
    expect(readStick(left, 0, 'left')).toEqual([
      { min: 510, center: 1980, max: 3540 },
      { min: 575, center: 2105, max: 3595 }
    ]);
    const right = nine([
      [2010, 1950],
      [1500, 1480],
      [1520, 1560]
    ]);
    expect(readStick(right, 0, 'right')).toEqual([
      { min: 510, center: 2010, max: 3530 },
      { min: 470, center: 1950, max: 3510 }
    ]);
  });

  it('takes none from blank memory, or one whose ends do not fall either side within 12 bits', () => {
    expect(readStick(new Uint8Array(9).fill(0xff), 0, 'left')).toBeUndefined();
    const past = nine([
      [3000, 1500],
      [2048, 2048],
      [1500, 1500]
    ]);
    expect(readStick(past, 0, 'left')).toBeUndefined();
    const none = nine([
      [0, 1500],
      [2048, 2048],
      [1500, 1500]
    ]);
    expect(readStick(none, 0, 'left')).toBeUndefined();
  });

  it("uses each stick's own calibration where its magic says so, then the factory's, then SDL's", () => {
    const factory = new Uint8Array([
      ...nine([
        [1560, 1490],
        [1980, 2105],
        [1470, 1530]
      ]),
      ...new Uint8Array(9).fill(0xff)
    ]);
    const user = new Uint8Array(22).fill(0xff);
    user.set([
      0xb2,
      0xa1,
      ...nine([
        [1500, 1500],
        [2040, 2060],
        [1500, 1500]
      ])
    ]);
    expect(readSticks(factory, user)).toEqual([
      { min: 540, center: 2040, max: 3540 },
      { min: 560, center: 2060, max: 3560 },
      DEFAULT_RANGE,
      DEFAULT_RANGE
    ]);
    expect(readSticks(factory)).toEqual([
      { min: 510, center: 1980, max: 3540 },
      { min: 575, center: 2105, max: 3595 },
      DEFAULT_RANGE,
      DEFAULT_RANGE
    ]);
    expect(readSticks()).toEqual([DEFAULT_RANGE, DEFAULT_RANGE, DEFAULT_RANGE, DEFAULT_RANGE]);
  });

  it('takes a motion calibration as SDL would, and none that SDL would take as wrong', () => {
    const words = (values: number[]) => {
      const view = new DataView(new ArrayBuffer(24));
      values.forEach((value, i) => view.setInt16(2 * i, value, true));
      return new Uint8Array(view.buffer);
    };
    // Nominal: 1 g at 4096 and 70 millidegrees a second a unit read as the full scales say.
    const nominal = readMotion(
      words([0, 0, 0, 16384, 16384, 16384, 0, 0, 0, 13371, 13371, 13371]),
      0
    );
    nominal?.scale.forEach((scale) => expect(scale).toBeCloseTo(1, 3));
    expect(readMotion(new Uint8Array(24).fill(0xff), 0)).toBeUndefined();
    expect(
      readMotion(words([0, 0, 0, 16384, 16384, 16384, 2000, 0, 0, 13371, 13371, 13371]), 0)
    ).toBeUndefined();
    expect(
      readMotion(words([0, 0, 0, 4000, 16384, 16384, 0, 0, 0, 13371, 13371, 13371]), 0)
    ).toBeUndefined();
  });
});
