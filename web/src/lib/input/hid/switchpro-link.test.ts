import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fromHex, toHex } from '../hex';
import type { OutputWrite, ToneSide } from './formats';
import {
  DEFAULT_RANGE,
  SwitchProLink,
  readColours,
  readMotion,
  readPlayers,
  readStick,
  readSticks
} from './switchpro-link';
import { encode, motorBands, toneBands } from './switchpro-rumble';

// The link against the pads shared/fixtures/hid/switch-pro-handshake.json plays, and the writes
// switch-pro-output.json gives, as the engine's tests play them
// (engine/Engine.Tests/SwitchProLinkTests.cs): each case's pad answers what it is written as the
// case says, and the link must write it the case's reports, in order, and read what it answered.

/** A pad as a case plays it: its bus and report length; the USB commands and subcommands it
 * answers, and those it refuses; its memory, by address; when it sends its full report, from a
 * time, once the report mode is set, or never; the length its replies to reads say, where it says
 * another; the reports another program's handshake has it send, at their times; and what its
 * player lights show, as the byte it answers their read with. */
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
  players?: number;
}

type Rgb = [number, number, number];

interface Case {
  about: string;
  pad: PlayedPad;
  firstWriteUs: number;
  writes: string[];
  sticks: [number, number, number][];
  motion: number[] | null;
  colours: { body: Rgb; buttons: Rgb; grips?: [Rgb, Rgb] } | null;
  playerLights: { lit: number; flashing: number } | null;
}

/** What is asked of the link at `t` after the handshake, one of each. */
interface Ask {
  t: number;
  rumble?: [strong: number, weak: number];
  tone?: { side: ToneSide; hz: number; amplitude: number };
  players?: { lit: number; flashing: number };
  home?: number;
  putBack?: true;
}

/** Writes after the handshake: what is asked, what another program sets on the pad, at a time,
 * and every write until `until`, each with its time. */
interface Play {
  about: string;
  asks: Ask[];
  others?: { t: number; lights: number }[];
  until: number;
  writes: [t: number, report: string][];
  playerLights: { lit: number; flashing: number };
}

const fixture = (name: string) =>
  JSON.parse(
    readFileSync(new URL(`../../../../../shared/fixtures/hid/${name}`, import.meta.url), 'utf8')
  );
const { cases } = fixture('switch-pro-handshake.json') as { cases: Case[] };
const output = fixture('switch-pro-output.json') as {
  encodings: {
    about: string;
    bands: { low: number; lowAmplitude: number; high: number; highAmplitude: number };
    bytes: string;
  }[];
  motors: { level: number; bytes: string }[];
  tones: { hz: number; amplitude: number; bytes: string }[];
  plays: Play[];
};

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

/** A pad played to a link: it answers what the link writes as the case says, and sends its full
 * report as it would, each at its time, while the link is driven at every one. */
class Played {
  readonly link: SwitchProLink;
  readonly writes: [t: number, report: string][] = [];
  first: number | undefined;
  readonly #pad: PlayedPad;
  readonly #memory = new Map<number, number>();
  readonly #events: { t: number; n: number; run: () => void }[] = [];
  #n = 0;
  #sending: boolean;
  #lights: number;

  constructor(pad: PlayedPad) {
    this.#pad = pad;
    this.#lights = pad.players ?? 0;
    this.link = new SwitchProLink(
      pad.bus,
      new Map([
        [0x01, pad.length],
        [0x10, pad.length]
      ])
    );
    for (const [address, hex] of Object.entries(pad.memory)) {
      const bytes = fromHex(hex);
      for (let i = 0; i < bytes.byteLength; i++) {
        this.#memory.set(parseInt(address, 16) + i, bytes.getUint8(i));
      }
    }
    this.#sending = typeof pad.full === 'number';
    if (typeof pad.full === 'number') this.#full(pad.full);
    for (const other of pad.others ?? []) {
      this.at(other.t, () => this.#take(other.t, other.id, fromHex(other.data)));
    }
    this.at(0, () => {});
  }

  /** Has `run` happen at `t`, after which the link is driven. */
  at(t: number, run: () => void): void {
    this.#events.push({ t, n: this.#n++, run: () => (run(), this.#drive(t)) });
  }

  /** Plays events in time order until the handshake has ended, or until `until`. */
  play(until?: number): void {
    while (this.#events.length > 0) {
      this.#events.sort((a, b) => a.t - b.t || a.n - b.n);
      const next = this.#events[0];
      if (until === undefined ? this.link.done || next.t > 10_000_000 : next.t > until) return;
      this.#events.shift();
      next.run();
    }
  }

  /** Another program sets the pad's player lights: the pad answers it as it would. */
  setByOther(t: number, lights: number): void {
    this.#lights = lights;
    this.#reply(t, [0x80, 0x30]);
  }

  #report(id: number, bytes: number[]): DataView {
    const data = new Uint8Array(this.#pad.length);
    data.set(bytes);
    return new DataView(data.buffer);
  }

  #take(t: number, id: number, data: DataView): void {
    this.link.take(t, id, data);
  }

  #full(t: number): void {
    this.at(t, () => {
      this.#take(t, 0x30, this.#report(0x30, [...HEAD, ...STILL, ...STILL, ...STILL]));
      this.#full(t + FULL_EVERY_US);
    });
  }

  #reply(t: number, bytes: number[]): void {
    this.at(t, () => this.#take(t, 0x21, this.#report(0x21, [...HEAD, ...bytes])));
  }

  #drive(t: number): void {
    for (;;) {
      const { write, wake } = this.link.advance(t);
      if (write) {
        this.first ??= t;
        this.writes.push([t, written(write)]);
        this.#answer(t, write);
      } else {
        if (wake !== undefined) this.at(wake, () => {});
        return;
      }
    }
  }

  #answer(t: number, { id, data }: OutputWrite): void {
    const pad = this.#pad;
    if (id === 0x80) {
      if (pad.usb.includes(data[0])) {
        this.at(t + REPLY_US, () => this.#take(t + REPLY_US, 0x81, this.#report(0x81, [data[0]])));
      }
      return;
    }
    if (id !== 0x01) return;
    const subcommand = data[9];
    const refused = pad.refuses?.includes(subcommand) ?? false;
    if (!pad.subcommands.includes(subcommand) && !refused) return;
    let reply = [refused ? 0x00 : 0x80, subcommand];
    if (subcommand === 0x10 && !refused) {
      const address = (data[10] | (data[11] << 8) | (data[12] << 16) | (data[13] << 24)) >>> 0;
      const length = data[14];
      const bytes = Array.from({ length }, (_, i) => this.#memory.get(address + i) ?? 0xff);
      reply = [0x90, subcommand, ...data.subarray(10, 14), pad.readLength ?? length, ...bytes];
    }
    if (subcommand === 0x30 && !refused) this.#lights = data[10];
    if (subcommand === 0x31 && !refused) reply = [0xb0, subcommand, this.#lights];
    this.#reply(t + REPLY_US, reply);
    if (subcommand === 0x03 && data[10] === 0x30 && pad.full === 'mode' && !this.#sending) {
      this.#sending = true;
      this.#full(t + REPLY_US + FULL_EVERY_US);
    }
  }
}

/** Plays a case's pad to a link until its handshake has ended. */
function shake(pad: PlayedPad): Played {
  const played = new Played(pad);
  played.play();
  return played;
}

describe('the Switch Pro Controller’s handshake', () => {
  it.each(cases.map((c) => [c.about, c] as const))('%s', (_, c) => {
    const { writes, first, link } = shake(c.pad);
    expect(link.done).toBe(true);
    expect(first).toBe(c.firstWriteUs);
    expect(writes.map(([, report]) => report)).toEqual(c.writes);
    expect(link.sticks?.map(({ min, center, max }) => [min, center, max])).toEqual(c.sticks);
    if (c.motion === null) {
      expect(link.motion).toBeUndefined();
    } else {
      expect(link.motion?.bias).toEqual([0, 0, 0, 0, 0, 0]);
      link.motion?.scale.forEach((scale, i) => expect(scale).toBeCloseTo(c.motion![i], 12));
    }
    expect(link.colours ?? null).toEqual(c.colours);
    expect(link.playerLights ?? null).toEqual(c.playerLights);
  });

  it('takes a reply to a read only for the address it asked, whatever length it says', () => {
    const link = new SwitchProLink('bluetooth', new Map([[0x01, 48]]));
    expect(link.advance(0)).toEqual({ wake: 100_000 });
    const { write } = link.advance(100_000);
    expect(write && written(write)).toBe('01000001404000014040103d60000012');
    // Chrome's own read, at another address, which is not its answer.
    const reply = (address: number[], says: number) => {
      const data = new Uint8Array(48);
      data.set([...HEAD, 0x90, 0x10, ...address, says, ...new Array<number>(18).fill(0x22)]);
      return new DataView(data.buffer);
    };
    link.take(104_000, 0x21, reply([0x80, 0x60, 0, 0], 0x06));
    expect(link.advance(104_000)).toEqual({ wake: 200_000 });
    link.take(108_000, 0x21, reply([0x3d, 0x60, 0, 0], 0x19));
    const next = link.advance(108_000).write;
    expect(next && written(next)).toBe('01010001404000014040101080000016');
  });

  it('can rumble and play tones only where the descriptor declares report 0x10', () => {
    const both = new SwitchProLink(
      'usb',
      new Map([
        [0x01, 63],
        [0x10, 63]
      ])
    );
    expect(['motors', 'tones', 'players', 'home'].map((part) => both.can(part as never))).toEqual([
      true,
      true,
      true,
      true
    ]);
    const lights = new SwitchProLink('usb', new Map([[0x01, 63]]));
    expect(lights.can('motors')).toBe(false);
    expect(lights.can('tones')).toBe(false);
    expect(lights.can('players')).toBe(true);
  });
});

describe('what the link writes after the handshake', () => {
  /** A full report whose three motion samples are `sample`. */
  const fullReport = (sample: number[]) => {
    const data = new Uint8Array(63);
    data.set([...HEAD, ...sample, ...sample, ...sample]);
    return new DataView(data.buffer);
  };
  const zeros = new Array<number>(12).fill(0);
  const shaken = () => shake(cases[0].pad).link;
  /** What the link writes at `t`, all of it. */
  const writesAt = (link: SwitchProLink, t: number) => {
    const writes: string[] = [];
    for (let step = link.advance(t); step.write; step = link.advance(t)) {
      writes.push(written(step.write));
    }
    return writes;
  };

  it.each(output.plays.map((p) => [p.about, p] as const))('%s', (_, play) => {
    const played = shake(cases[0].pad);
    const before = played.writes.length;
    for (const ask of play.asks) {
      played.at(ask.t, () => {
        const link = played.link;
        if (ask.rumble) link.rumble(...ask.rumble);
        if (ask.tone) link.tone(ask.tone.side, ask.tone.hz, ask.tone.amplitude);
        if (ask.players) link.setPlayerLights(ask.players.lit, ask.players.flashing);
        if (ask.home !== undefined) link.setHome(ask.home);
        if (ask.putBack) link.putBack();
      });
    }
    for (const other of play.others ?? []) {
      played.at(other.t, () => played.setByOther(other.t, other.lights));
    }
    played.play(play.until);
    expect(played.writes.slice(before)).toEqual(play.writes);
    expect(played.link.playerLights).toEqual(play.playerLights);
  });

  it('carries the lights it wrote in the read after, which a GP2040-CE board answers with', () => {
    const link = shaken();
    link.setPlayerLights(3, 0);
    expect(writesAt(link, 1_000_000)).toEqual(['010a00014040000140403003']);
    expect(writesAt(link, 1_030_000)).toEqual(['010b00014040000140403103']);
    // Such a board takes a read's byte as its lights and answers with it.
    const reply = new Uint8Array(63);
    reply.set([0xb0, 0x31, 0x03], 12);
    link.take(1_040_000, 0x21, new DataView(reply.buffer));
    expect(link.playerLights).toEqual({ lit: 3, flashing: 0 });
  });

  it('turns motion on again once a pad that ran it turns it off, at most every three seconds', () => {
    const link = shaken();
    link.take(1_000_000, 0x30, fullReport(STILL));
    expect(writesAt(link, 1_000_000)).toEqual([]);
    // The ten subcommands of its handshake came first, so this is the eleventh.
    link.take(1_008_000, 0x30, fullReport(zeros));
    expect(writesAt(link, 1_008_000)).toEqual(['010a00014040000140404001']);
    link.take(1_016_000, 0x30, fullReport(zeros));
    link.take(4_000_000, 0x30, fullReport(zeros));
    expect(writesAt(link, 4_000_000)).toEqual([]);
    link.take(4_008_000, 0x30, fullReport(zeros));
    expect(writesAt(link, 4_008_000)).toEqual(['010b00014040000140404001']);
  });

  it('leaves alone a pad whose motion never ran, as GP2040-CE fills it with zeros', () => {
    const link = shaken();
    for (let t = 1_000_000; t < 10_000_000; t += 1_000_000) {
      link.take(t, 0x30, fullReport(zeros));
      expect(writesAt(link, t)).toEqual([]);
    }
  });

  it('writes nothing of its own while its handshake runs, but what it asks', () => {
    const link = new SwitchProLink('usb', new Map([[0x01, 63]]));
    link.take(0, 0x30, fullReport(zeros));
    link.rumble(204, 0);
    expect(link.advance(0)).toEqual({ wake: 100_000 });
  });

  it('spaces its writes 30 ms apart, the latest asked of each kind in place of the one before', () => {
    const link = shaken();
    link.setPlayerLights(1, 0);
    link.setHome(15);
    expect(writesAt(link, 1_000_000)).toEqual(['010a00014040000140403001']);
    expect(link.advance(1_010_000)).toEqual({ wake: 1_030_000 });
    link.setHome(8);
    link.setPlayerLights(3, 0);
    expect(writesAt(link, 1_030_000)).toEqual(['010b00014040000140403003']);
    expect(writesAt(link, 1_060_000)).toEqual(['010c000140400001404038018080']);
    // The read carries the lights just written, which a GP2040-CE board answers with.
    expect(writesAt(link, 1_090_000)).toEqual(['010d0001404000014040' + '3103']);
    expect(link.advance(1_200_000)).toEqual({});
  });
});

describe('HD rumble', () => {
  it.each(output.encodings.map((e) => [e.about, e] as const))('%s', (_, { bands, bytes }) => {
    expect(toHex(new DataView(Uint8Array.from(encode(bands)).buffer))).toBe(bytes);
  });

  it("encodes each of Vibrate's motors as Linux plays it", () => {
    for (const { level, bytes } of output.motors) {
      expect(toHex(new DataView(Uint8Array.from(encode(motorBands(level))).buffer))).toBe(bytes);
    }
  });

  it("encodes the motor test's tones, on the low band below 320 Hz and the high from it", () => {
    for (const { hz, amplitude, bytes } of output.tones) {
      const encoded = encode(toneBands(hz, amplitude));
      expect(toHex(new DataView(Uint8Array.from(encoded).buffer))).toBe(bytes);
    }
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

  it('reads its colours as the byte at 0x601B says it stores them', () => {
    const bytes = Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(readColours(bytes, 2)).toEqual({
      body: [1, 2, 3],
      buttons: [4, 5, 6],
      grips: [
        [7, 8, 9],
        [10, 11, 12]
      ]
    });
    expect(readColours(bytes, 1)).toEqual({ body: [1, 2, 3], buttons: [4, 5, 6] });
    expect(readColours(bytes, 0)).toBeUndefined();
    expect(readColours(bytes, 0xff)).toBeUndefined();
    expect(readColours(undefined, 1)).toBeUndefined();
  });

  it('reads its player lights, a light both lit and flashing showing lit', () => {
    expect(readPlayers(0x01)).toEqual({ lit: 1, flashing: 0 });
    expect(readPlayers(0xf0)).toEqual({ lit: 0, flashing: 15 });
    expect(readPlayers(0x11)).toEqual({ lit: 1, flashing: 0 });
    expect(readPlayers(0xb1)).toEqual({ lit: 1, flashing: 10 });
  });
});
