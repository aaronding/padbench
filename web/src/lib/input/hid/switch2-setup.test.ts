import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fromHex, toHex } from '../hex';
import {
  READS,
  Switch2Setup,
  lightsRequest,
  stickRanges,
  sticksFrom,
  type SetupOutcome
} from './switch2-setup';

// The setup against the pads shared/fixtures/hid/switch2-setup.json plays, as the engine's tests
// play them (engine/Engine.Tests/Switch2SetupTests.cs): each case's pad answers what it is written as
// the case says, and the setup must write the fixture's requests, in order, or their reads alone to
// a pad reporting already, and say how it went as the case gives.

/** A pad as a case plays it: its memory, by address in hexadecimal, blank where none is given;
 * whether it answers, how long it takes to answer a read where it is slower than the rest, and to
 * send a read reply's second transfer after its first where not at once, the request after whose
 * write its reports start, or none, and whether it reports already, set up before, so it is
 * written the reads alone. */
interface PlayedPad {
  memory?: Record<string, string>;
  answers?: boolean;
  readReplyUs?: number;
  secondTransferUs?: number;
  reportsAfter: string | null;
  reporting?: boolean;
}

/** A case: its pad, how the setup must say it went, and each stick axis's minimum, centre and
 * maximum that its reads give, or none. */
interface Case {
  about: string;
  pad: PlayedPad;
  outcome: SetupOutcome;
  sticks: [number, number, number][] | null;
}

const { requests, lights, cases } = JSON.parse(
  readFileSync(
    new URL('../../../../../shared/fixtures/hid/switch2-setup.json', import.meta.url),
    'utf8'
  )
) as {
  requests: string[];
  lights: { about: string; lit: number; request: string }[];
  cases: Case[];
};

/** How long the played pad takes to answer a request, and to send its first report once its
 * reports start, in microseconds. */
const REPLY_US = 2000;
const REPORT_US = 1000;

const view = (bytes: number[]) => new DataView(Uint8Array.from(bytes).buffer);
const hex = (n: number, digits: number) =>
  `0x${n.toString(16).toUpperCase().padStart(digits, '0')}`;

/** A written request's name, from its bytes alone, as the fixture names it: a read by its
 * address, and a command by its command and subcommand. */
function nameOf(bytes: Uint8Array): string {
  if (bytes[0] !== 0x02) return `${hex(bytes[0], 2)} ${hex(bytes[3], 2)}`;
  const address = (bytes[12] | (bytes[13] << 8) | (bytes[14] << 16) | (bytes[15] << 24)) >>> 0;
  return hex(address, 5);
}

/** A pad played to the setup: it answers what the setup writes as the case says, and reports as
 * it would, each at its time, while the setup is driven at every one. */
class Played {
  readonly setup: Switch2Setup;
  readonly writes: string[] = [];
  readonly #pad: PlayedPad;
  /** Its memory, byte by byte, by address. */
  readonly #memory = new Map<number, number>();
  readonly #events: { t: number; n: number; run: () => void }[] = [];
  #n = 0;

  constructor(pad: PlayedPad) {
    this.#pad = pad;
    this.setup = new Switch2Setup(pad.reporting ? READS : undefined);
    if (pad.reporting) this.setup.heard(0);
    for (const [address, hex] of Object.entries(pad.memory ?? {})) {
      const bytes = fromHex(hex);
      for (let i = 0; i < bytes.byteLength; i++) {
        this.#memory.set(parseInt(address, 16) + i, bytes.getUint8(i));
      }
    }
    this.at(0, () => {});
  }

  /** Has `run` happen at `t`, after which the setup is driven. */
  at(t: number, run: () => void): void {
    this.#events.push({ t, n: this.#n++, run: () => (run(), this.#drive(t)) });
  }

  /** Plays events in time order until the setup is over. */
  play(): void {
    while (this.#events.length > 0 && !this.setup.over) {
      this.#events.sort((a, b) => a.t - b.t || a.n - b.n);
      const next = this.#events.shift()!;
      if (next.t > 10_000_000) return;
      next.run();
    }
  }

  #drive(t: number): void {
    for (;;) {
      const { write, wake } = this.setup.advance(t);
      if (!write) {
        if (wake !== undefined) this.at(wake, () => {});
        return;
      }
      this.writes.push(toHex(new DataView(write.buffer)));
      this.#answer(t, write);
    }
  }

  /** Answers a request as a genuine pad does: its header with 0x01 in place of 0x91, then for a
   * read 0x40, three 0s, the address and 64 bytes of its memory from there, in a transfer of 64
   * bytes and one of 16, and for a command four 0s. */
  #answer(t: number, write: Uint8Array): void {
    if (nameOf(write) === this.#pad.reportsAfter) {
      this.at(t + REPORT_US, () => this.setup.heard(t + REPORT_US));
    }
    if (this.#pad.answers === false) return;
    const header = [write[0], 0x01, write[2], write[3], 0x00, 0xf8, 0x00, 0x00];
    if (write[0] !== 0x02) {
      this.at(t + REPLY_US, () => this.setup.take(view([...header, 0, 0, 0, 0])));
      return;
    }
    const address = new DataView(write.buffer, write.byteOffset).getUint32(12, true);
    const bytes = Array.from({ length: 64 }, (_, i) => this.#memory.get(address + i) ?? 0xff);
    const reply = [...header, 0x40, 0, 0, 0, ...write.subarray(12, 16), ...bytes];
    const at = t + (this.#pad.readReplyUs ?? REPLY_US);
    this.at(at, () => this.setup.take(view(reply.slice(0, 64))));
    const second = at + (this.#pad.secondTransferUs ?? 0);
    this.at(second, () => this.setup.take(view(reply.slice(64))));
  }
}

describe('the Switch 2 Pro Controller’s setup', () => {
  it.each(cases.map((c) => [c.about, c] as const))('%s', (_, c) => {
    const played = new Played(c.pad);
    played.play();
    expect(played.setup.over).toBe(true);
    expect(played.setup.written).toBe(true);
    // To a pad reporting already, the reads alone: the requests whose command is 0x02.
    const written = c.pad.reporting ? requests.filter((r) => r.startsWith('02')) : requests;
    expect(played.writes).toEqual(written);
    expect(played.setup.outcome).toEqual(c.outcome);
    const sticks = sticksFrom(played.setup.memory);
    expect(sticks?.map(({ min, center, max }) => [min, center, max]) ?? null).toEqual(c.sticks);
  });

  it('writes each request once, and waits a tenth of a second for its reply', () => {
    const setup = new Switch2Setup();
    const { write } = setup.advance(0);
    expect(write && toHex(new DataView(write.buffer))).toBe(requests[0]);
    expect(setup.advance(0)).toEqual({ wake: 100_000 });
    expect(setup.advance(99_999)).toEqual({ wake: 100_000 });
    const next = setup.advance(100_000).write;
    expect(next && toHex(new DataView(next.buffer))).toBe(requests[1]);
    expect(setup.outcome.unanswered).toEqual(['0x13000']);
  });

  it('writes the player lights alone as SDL does, over once the pad answers or the wait passes', () => {
    for (const { about, lit, request } of lights) {
      const setup = new Switch2Setup([lightsRequest(lit)]);
      setup.heard(0);
      const { write } = setup.advance(0);
      expect(write && toHex(new DataView(write.buffer)), about).toBe(request);
      setup.take(view([0x09, 0x01, 0x00, 0x07, 0x00, 0xf8, 0x00, 0x00, 0, 0, 0, 0]));
      expect(setup.advance(2000), about).toEqual({});
      expect(setup.over, about).toBe(true);
      expect(setup.outcome.answered, about).toBe(1);
    }
    const silent = new Switch2Setup([lightsRequest(0b0001)]);
    silent.heard(0);
    silent.advance(0);
    expect(silent.advance(50_000)).toEqual({ wake: 100_000 });
    expect(silent.advance(100_000)).toEqual({});
    expect(silent.over).toBe(true);
    expect(silent.outcome.unanswered).toEqual(['0x09 0x07']);
  });

  it('takes a reply only by its command, 0x01 and its subcommand, and a read’s by its address', () => {
    const setup = new Switch2Setup();
    setup.advance(0);
    const header = [0x02, 0x01, 0x00, 0x01, 0x00, 0xf8, 0x00, 0x00];
    // The request itself, echoed, and a reply to another read: neither answers it.
    setup.take(view([0x02, 0x91, 0x00, 0x01, 0x00, 0x08, 0x00, 0x00, ...Array(56).fill(0)]));
    setup.take(view([...header, 0x40, 0, 0, 0, 0x40, 0x30, 0x01, 0x00, ...Array(48).fill(0)]));
    expect(setup.advance(10)).toEqual({ wake: 100_000 });
    // Its own, in one transfer of all 80 bytes, as a reader taking more at a time gets it.
    setup.take(view([...header, 0x40, 0, 0, 0, 0x00, 0x30, 0x01, 0x00, ...Array(64).fill(0xff)]));
    const { write } = setup.advance(20);
    expect(write && toHex(new DataView(write.buffer))).toBe(requests[1]);
    expect(setup.outcome).toMatchObject({ answered: 1, unanswered: [] });
  });

  it('takes no read whose reply ends short of its bytes', () => {
    const setup = new Switch2Setup();
    setup.advance(0);
    setup.take(
      view([0x02, 0x01, 0x00, 0x01, 0x00, 0xf8, 0x00, 0x00, 0x40, 0, 0, 0, 0, 0x30, 1, 0])
    );
    expect(setup.advance(10)).toEqual({ wake: 100_000 });
    setup.advance(100_000);
    expect(setup.outcome.unanswered).toEqual(['0x13000']);
  });

  it('says reports that came before any request came after none', () => {
    const setup = new Switch2Setup();
    setup.heard(0);
    setup.advance(0);
    expect(setup.outcome).toMatchObject({ reported: true });
    expect(setup.outcome.after).toBeUndefined();
  });
});

describe('the sticks’ calibration its memory gives', () => {
  /** A stick's nine calibration bytes: its centre, its reach above and its reach below, each x
   * then y, packed in 12 bits each. */
  const stick = (...pairs: [number, number][]) =>
    Uint8Array.from(pairs.flatMap(([x, y]) => [x & 0xff, (x >> 8) | ((y & 0x0f) << 4), y >> 4]));

  it('reads its centre and its reach either way, y growing upward', () => {
    expect(stickRanges(stick([2000, 2194], [1700, 1600], [1690, 1650]), 0)).toEqual([
      { min: 310, center: 2000, max: 3700 },
      { min: 544, center: 2194, max: 3794 }
    ]);
  });

  it('takes none from blank memory, or one whose end falls past 12 bits', () => {
    expect(stickRanges(new Uint8Array(9).fill(0xff), 0)).toBeUndefined();
    expect(stickRanges(stick([2000, 2194], [2100, 1600], [1690, 1650]), 0)).toBeUndefined();
    expect(stickRanges(stick([2000, 2194], [1700, 1600], [2001, 1650]), 0)).toBeUndefined();
  });

  it('gives none where neither stick has one', () => {
    expect(sticksFrom(new Map())).toBeUndefined();
    expect(sticksFrom(new Map([[0x13080, new Uint8Array(64).fill(0xff)]]))).toBeUndefined();
  });
});
