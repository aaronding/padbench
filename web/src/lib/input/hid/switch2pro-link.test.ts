import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { toHex } from '../hex';
import type { OutputWrite } from './formats';
import { Switch2ProLink, encode, motorBytes } from './switch2pro-link';

// The link against the rumble shared/fixtures/hid/switch2-output.json gives, from SDL's
// SDL_hidapi_switch2.c, as the engine's tests check it (engine/Engine.Tests/Switch2ProLinkTests.cs):
// SDL's encoding of an actuator's bands, Vibrate's motors, and every report each play must write.

/** What is asked of the link at a time: Vibrate's motors, strong then weak, or to put back what
 * was set. */
interface Ask {
  t: number;
  rumble?: [strong: number, weak: number];
  putBack?: boolean;
}

interface Play {
  about: string;
  asks: Ask[];
  until: number;
  writes: [t: number, report: string][];
}

const output = JSON.parse(
  readFileSync(
    new URL('../../../../../shared/fixtures/hid/switch2-output.json', import.meta.url),
    'utf8'
  )
) as {
  encodings: {
    about: string;
    bands: { high: number; highAmplitude: number; low: number; lowAmplitude: number };
    bytes: string;
  }[];
  motors: { level: number; bytes: string }[];
  plays: Play[];
};

/** A pad whose descriptor declares output report 0x02 at 63 bytes after its id. */
const declared = () => new Map([[0x02, 63]]);

const hex = (bytes: number[]) => toHex(new DataView(Uint8Array.from(bytes).buffer));

/** A written report as a play gives it: its id and bytes in hexadecimal, the zeros after its last
 * byte left out. */
function written({ id, data }: OutputWrite): string {
  return hex([id, ...data]).replace(/(00)+$/, '');
}

/** Every report the link writes for `play`'s asks until its end, driven at each ask and each time
 * it asks to be woken, as the reader drives it. */
function played({ asks, until }: Play): [t: number, report: string][] {
  const link = new Switch2ProLink(declared());
  const writes: [number, string][] = [];
  const pending = [...asks];
  let wake: number | undefined;
  for (;;) {
    const t = Math.min(pending[0]?.t ?? Infinity, wake ?? Infinity);
    if (t > until) return writes;
    while (pending.length > 0 && pending[0].t <= t) {
      const ask = pending.shift()!;
      if (ask.putBack) link.putBack();
      if (ask.rumble) link.rumble(...ask.rumble);
    }
    let step = link.advance(t);
    while (step.write) {
      writes.push([t, written(step.write)]);
      step = link.advance(t);
    }
    wake = step.wake;
  }
}

describe('the Switch 2 Pro Controller’s rumble', () => {
  it.each(output.encodings.map((e) => [e.about, e] as const))('encodes %s', (_, encoding) => {
    const { high, highAmplitude, low, lowAmplitude } = encoding.bands;
    expect(hex(encode(high, highAmplitude, low, lowAmplitude))).toBe(encoding.bytes);
  });

  it("encodes each of Vibrate's motors as SDL scales it", () => {
    for (const { level, bytes } of output.motors) expect(hex(motorBytes(level))).toBe(bytes);
  });

  it.each(output.plays.map((p) => [p.about, p] as const))('%s', (_, play) => {
    expect(played(play)).toEqual(play.writes);
  });

  it('says the write that carries what was asked, and no refresh after it', () => {
    const link = new Switch2ProLink(declared());
    link.rumble(204, 0);
    expect(link.advance(0).write?.carries).toBe('actuators');
    expect(link.advance(0)).toEqual({ wake: 12_000 });
    expect(link.advance(12_000).write?.carries).toBeUndefined();
  });

  it('rumbles only a pad whose descriptor declares report 0x02 long enough for both actuators', () => {
    expect(new Switch2ProLink(declared()).can('motors')).toBe(true);
    expect(new Switch2ProLink(new Map([[0x02, 21]])).can('motors')).toBe(false);
    expect(new Switch2ProLink(new Map()).can('motors')).toBe(false);
    for (const part of ['tones', 'players', 'home'] as const) {
      expect(new Switch2ProLink(declared()).can(part)).toBe(false);
    }
    const silent = new Switch2ProLink(new Map());
    silent.rumble(255, 255);
    expect(silent.advance(0)).toEqual({});
  });

  it('is done from the start, its setup standing in for a handshake, and writes nothing unasked', () => {
    const link = new Switch2ProLink(declared());
    expect(link.done).toBe(true);
    expect(link.advance(0)).toEqual({});
  });
});
