// The Switch 2 Pro Controller's link (docs/plan.md, The Switch 2 Pro Controller): what rumbles it
// through WebHID once its setup has started its reports, as SDL's SDL_hidapi_switch2.c rumbles it.
// Its setup through WebUSB stands in for a handshake (switch2-setup.ts), so the link is done from
// the start and writes only what is asked of it: Vibrate's motors in output report 0x02, the strong
// on the left actuator and the weak on the right, each playing both its bands at SDL's frequencies
// at the motor's share of SDL's most; written again every 12 ms while either plays, as SDL writes
// it, no write sooner than 12 ms after the one before, and its rest twice to stop it. The engine
// takes the same steps in engine/Engine.Core/Hid/Switch2ProLink.cs, and both are checked against
// shared/fixtures/hid/switch2-output.json.
//
// Report 0x02 after its id: each actuator's 16 bytes, the left's at 0 and the right's at 0x10
// (ndeadly's switch2_controller_research), each a header, 0x50 and the count of reports written
// from 0 to 15, then its two bands' five bytes, as SDL's EncodeHDRumble packs them: the high band's
// frequency, ten bits, in the first byte and the second's low two bits; the top ten bits of its
// 16-bit amplitude in the second's other six and the third's low four; the low band's frequency in
// the third's top four bits and the fourth's low six; and the top ten bits of its amplitude in the
// fourth's top two and the fifth.

import type { LinkWrite, LinkWrites, PadLink } from './formats';

/** Output report 0x02, where each actuator's bytes start in it after its id, and how long it must
 * be to hold the right actuator's. */
const RUMBLE = 0x02;
const LEFT = 0x00;
const RIGHT = 0x10;
const LEAST_LENGTH = RIGHT + 6;

/** The bands' frequencies, in SDL's units, as SDL sets them, and the most amplitude SDL plays,
 * which it keeps below the 16 bits' most so as not to strain the actuators. */
const HIGH = 0x187;
const LOW = 0x112;
const MOST = 29000;

/** How soon a write may follow the one before, and how soon a rumble playing, or its stop, is
 * written again, in microseconds; and how many times its stop is written. */
const SPACING_US = 12_000;
const STOPS = 2;

/** An actuator's five bytes for its two bands, as SDL's EncodeHDRumble packs them. */
export function encode(
  high: number,
  highAmplitude: number,
  low: number,
  lowAmplitude: number
): number[] {
  return [
    high & 0xff,
    ((highAmplitude >> 4) & 0xfc) | ((high >> 8) & 0x03),
    ((highAmplitude >> 12) | (low << 4)) & 0xff,
    (lowAmplitude & 0xc0) | ((low >> 4) & 0x3f),
    (lowAmplitude >> 8) & 0xff
  ];
}

/** A motor of Vibrate's, `level` from 0 to 255: both bands at SDL's frequencies, at the level's
 * share of SDL's most. */
export function motorBytes(level: number): number[] {
  const amplitude = Math.floor((level * MOST) / 255);
  return encode(HIGH, amplitude, LOW, amplitude);
}

const REST = motorBytes(0);

export class Switch2ProLink implements PadLink {
  readonly done = true;
  /** The length its descriptor declares report 0x02 at, after its id, where it holds both
   * actuators' bytes. */
  readonly #length: number | undefined;
  /** Each actuator's five bytes; whether either plays; how many more reports must carry their
   * rest to stop them; and whether what was asked is not yet written. */
  #left = REST;
  #right = REST;
  #playing = false;
  #stops = 0;
  #asked = false;
  /** The reports written, which each counts from 0 to 15, and when it last wrote one. */
  #count = 0;
  #wrote: number | undefined;

  /** For a pad whose descriptor declares `outputs`, each output report's length after its id. */
  constructor(outputs: ReadonlyMap<number, number>) {
    const length = outputs.get(RUMBLE);
    this.#length = length !== undefined && length >= LEAST_LENGTH ? length : undefined;
  }

  take(): void {}

  advance(t: number): { write?: LinkWrite; wake?: number } {
    if (this.#length === undefined) return {};
    if (!this.#asked && !this.#playing && this.#stops === 0) return {};
    const at = this.#wrote === undefined ? t : this.#wrote + SPACING_US;
    if (t < at) return { wake: at };
    const data = new Uint8Array(this.#length);
    const header = 0x50 | (this.#count++ & 0x0f);
    data[LEFT] = header;
    data.set(this.#left, LEFT + 1);
    data[RIGHT] = header;
    data.set(this.#right, RIGHT + 1);
    this.#wrote = t;
    if (!this.#playing && this.#stops > 0) this.#stops--;
    if (!this.#asked) return { write: { id: RUMBLE, data } };
    this.#asked = false;
    return { write: { id: RUMBLE, data, carries: 'actuators' } };
  }

  can(part: LinkWrites): boolean {
    return part === 'motors' && this.#length !== undefined;
  }

  rumble(strong: number, weak: number): void {
    this.#left = motorBytes(strong);
    this.#right = motorBytes(weak);
    this.#playing = strong > 0 || weak > 0;
    this.#stops = this.#playing ? 0 : STOPS;
    this.#asked = true;
  }

  // It plays no tones, and its player lights are set through the setup's interface, not here.
  tone(): void {}
  setPlayerLights(): void {}
  setHome(): void {}

  putBack(): void {
    if (this.#playing) this.rumble(0, 0);
  }
}
