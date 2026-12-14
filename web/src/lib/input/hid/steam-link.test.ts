import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { toHex } from '../hex';
import type { LinkWrite } from './formats';
import { SteamLink, padSettings, rumbleReport } from './steam-link';

// The link against shared/fixtures/hid/steam-output.json, from SDL's SDL_hidapi_steam_triton.c, as
// the engine's tests check it: the settings that turn the pad's mouse and keyboard off and its
// motion on, Vibrate's motors, and every report each play must write.

/** What is asked of the link at a time: nothing, as the reader drives it on opening the pad,
 * Vibrate's motors, strong then weak, or to put back what was set. */
interface Ask {
  t: number;
  rumble?: [strong: number, weak: number];
  putBack?: boolean;
}

type Written = [t: number, kind: 'feature' | 'output', report: string];

interface Play {
  about: string;
  asks: Ask[];
  until: number;
  writes: Written[];
}

const output = JSON.parse(
  readFileSync(
    new URL('../../../../../shared/fixtures/hid/steam-output.json', import.meta.url),
    'utf8'
  )
) as {
  settings: string;
  motors: { level: number; bytes: string }[];
  plays: Play[];
};

/** A pad whose descriptor declares output report 0x80 at 9 bytes after its id, as SDL writes it. */
const declared = () => new Map([[0x80, 9]]);

const hex = (bytes: Uint8Array) =>
  toHex(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength));

/** A written report as a play gives it: its id and bytes in hexadecimal, the zeros after its last
 * byte left out. */
function written({ id, data, feature }: LinkWrite): [Written[1], string] {
  const bytes = Uint8Array.of(id, ...data);
  return [feature ? 'feature' : 'output', hex(bytes).replace(/(00)+$/, '')];
}

/** Every report the link writes for `play`'s asks until its end, driven at each ask and each time
 * it asks to be woken, as the reader drives it. */
function played({ asks, until }: Play): Written[] {
  const link = new SteamLink(declared());
  const writes: Written[] = [];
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
      writes.push([t, ...written(step.write)]);
      step = link.advance(t);
    }
    wake = step.wake;
  }
}

describe('the Steam Controller’s link', () => {
  it('turns the mouse and keyboard off and the motion on by the settings SDL writes, in 63 bytes after its id', () => {
    const data = padSettings();
    expect(data.length).toBe(63);
    expect(hex(Uint8Array.of(0x01, ...data)).replace(/(00)+$/, '')).toBe(output.settings);
  });

  it("takes each of Vibrate's motors as SDL takes a motor's speed", () => {
    for (const { level, bytes } of output.motors) {
      expect(hex(rumbleReport(level, level, 9).subarray(3, 5))).toBe(bytes);
      expect(hex(rumbleReport(level, level, 9).subarray(6, 8))).toBe(bytes);
    }
  });

  it.each(output.plays.map((p) => [p.about, p] as const))('%s', (_, play) => {
    expect(played(play)).toEqual(play.writes);
  });

  it('says the write that carries what was asked, and no refresh after it', () => {
    const link = new SteamLink(declared());
    expect(link.advance(0).write?.feature).toBe(true);
    link.rumble(204, 0);
    expect(link.advance(0).write?.carries).toBe('actuators');
    expect(link.advance(0)).toEqual({ wake: 40_000 });
    expect(link.advance(40_000).write?.carries).toBeUndefined();
  });

  it('rumbles only a pad whose descriptor declares report 0x80 long enough for both motors', () => {
    expect(new SteamLink(declared()).can('motors')).toBe(true);
    expect(new SteamLink(new Map([[0x80, 8]])).can('motors')).toBe(false);
    expect(new SteamLink(new Map()).can('motors')).toBe(false);
    for (const part of ['tones', 'players', 'home'] as const) {
      expect(new SteamLink(declared()).can(part)).toBe(false);
    }
  });

  it('keeps the mouse and keyboard off on a pad it cannot rumble, and asks for nothing else', () => {
    const silent = new SteamLink(new Map());
    silent.rumble(255, 255);
    expect(silent.advance(0).write?.feature).toBe(true);
    expect(silent.advance(0)).toEqual({ wake: 3_000_000 });
  });

  it('is done from the start, with no handshake to wait for', () => {
    expect(new SteamLink(declared()).done).toBe(true);
  });
});
