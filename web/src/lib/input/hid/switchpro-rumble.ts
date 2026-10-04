// HD rumble (docs/plan.md, Nintendo's handshake): the four bytes each of a Switch Pro Controller's
// actuators takes, a low band and a high band, each at a frequency and an amplitude, as the tables
// in dekuNukem's Nintendo_Switch_Reverse_Engineering notes encode them and Linux's hid-nintendo
// looks them up: the first frequency, and the first amplitude, at or above the one asked for. The
// engine encodes the same in engine/Engine.Core/Hid/SwitchProRumble.cs, and both are checked
// against shared/fixtures/hid/switch-pro-output.json.
//
// An actuator's bytes: the high band's frequency code, nine bits, in the first byte and the low
// bit of the second, its amplitude code in the second's other seven; the low band's frequency
// code in the third's low seven bits, and its amplitude code in the third's top bit and the fourth.

/** The frequencies the pad takes, in hertz, lowest first, as dekuNukem's table gives them: the
 * one at index i is 10 · 2^((0x41 + i) / 32), rounded. The high band takes them from 82 Hz, and
 * the low band up to 626 Hz; asked for beyond, each takes what Linux's table gives. */
export const FREQUENCIES: readonly number[] = [
  41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 57, 58, 59, 60, 62, 63, 64, 66, 67,
  69, 70, 72, 73, 75, 77, 78, 80, 82, 84, 85, 87, 89, 91, 93, 95, 97, 99, 102, 104, 106, 108, 111,
  113, 116, 118, 121, 123, 126, 129, 132, 135, 137, 141, 144, 147, 150, 153, 157, 160, 164, 167,
  171, 174, 178, 182, 186, 190, 194, 199, 203, 207, 212, 217, 221, 226, 231, 236, 241, 247, 252,
  258, 263, 269, 275, 281, 287, 293, 300, 306, 313, 320, 327, 334, 341, 349, 357, 364, 372, 381,
  389, 397, 406, 415, 424, 433, 443, 453, 462, 473, 483, 494, 504, 515, 527, 538, 550, 562, 574,
  587, 600, 613, 626, 640, 654, 668, 683, 698, 713, 729, 745, 761, 778, 795, 812, 830, 848, 867,
  886, 905, 925, 945, 966, 987, 1009, 1031, 1053, 1076, 1100, 1124, 1149, 1174, 1199, 1226, 1253
];

/** The amplitudes the pad takes, in Linux's units, 1003 the most dekuNukem calls safe: the one at
 * index j is coded 2j on the high band, and on the low band its low bit and 0x40 plus its half. */
const AMPLITUDES: readonly number[] = [
  0, 10, 12, 14, 17, 20, 24, 28, 33, 40, 47, 56, 67, 80, 95, 112, 117, 123, 128, 134, 140, 146, 152,
  159, 166, 173, 181, 189, 198, 206, 215, 225, 230, 235, 240, 245, 251, 256, 262, 268, 273, 279,
  286, 292, 298, 305, 311, 318, 325, 332, 340, 347, 355, 362, 370, 378, 387, 395, 404, 413, 422,
  431, 440, 450, 460, 470, 480, 491, 501, 512, 524, 535, 547, 559, 571, 584, 596, 609, 623, 636,
  650, 665, 679, 694, 709, 725, 741, 757, 773, 790, 808, 825, 843, 862, 881, 900, 920, 940, 960,
  981, 1003
];

/** The most amplitude, in Linux's units: never past it, beyond which dekuNukem warns the
 * actuators can be harmed. */
export const MOST_AMPLITUDE = 1003;

/** Where a tone moves from the low band to the high, and where each band rests, in hertz. */
export const HIGH_BAND_FROM = 320;
const LOW_REST = 160;
const HIGH_REST = 320;

/** One actuator's two bands: each a frequency in hertz and an amplitude in Linux's units. */
export interface Bands {
  readonly low: number;
  readonly lowAmplitude: number;
  readonly high: number;
  readonly highAmplitude: number;
}

/** Both bands at rest: 160 and 320 Hz at nothing. */
export const REST: Bands = { low: LOW_REST, lowAmplitude: 0, high: HIGH_REST, highAmplitude: 0 };

/** The index of the first of `values`, rising, at or above `value`, or the last. */
function firstFrom(values: readonly number[], value: number): number {
  const i = values.findIndex((v) => v >= value);
  return i < 0 ? values.length - 1 : i;
}

/** An actuator's four bytes for its two bands. */
export function encode({ low, lowAmplitude, high, highAmplitude }: Bands): number[] {
  // Index i stands for the code 0x41 + i, from which the high band takes 0x60 and four steps a
  // code, nothing below 82 Hz, and the low band 0x40, nothing above 626 Hz.
  const highCode = Math.max(0, firstFrom(FREQUENCIES, high) - 0x1f) * 4;
  const lowIndex = firstFrom(FREQUENCIES, low);
  const lowCode = lowIndex <= 0x7e ? lowIndex + 1 : 0;
  const highLevel = firstFrom(AMPLITUDES, highAmplitude);
  const lowLevel = firstFrom(AMPLITUDES, lowAmplitude);
  return [
    highCode & 0xff,
    (highCode >> 8) + 2 * highLevel,
    lowCode + ((lowLevel & 1) << 7),
    0x40 + (lowLevel >> 1)
  ];
}

/** A motor of Vibrate's, `level` from 0 to 255, as Linux plays it: both bands, at 160 and
 * 320 Hz, at the level's share of the most. */
export function motorBands(level: number): Bands {
  const amplitude = Math.floor((level * MOST_AMPLITUDE) / 255);
  return { ...REST, lowAmplitude: amplitude, highAmplitude: amplitude };
}

/** A tone of the motor test's, at `hz` and `amplitude` thousandths of the most: on the low band
 * below 320 Hz and on the high band from it, the other band at rest. */
export function toneBands(hz: number, amplitude: number): Bands {
  const level = Math.floor((amplitude * MOST_AMPLITUDE) / 1000);
  return hz < HIGH_BAND_FROM
    ? { ...REST, low: hz, lowAmplitude: level }
    : { ...REST, high: hz, highAmplitude: level };
}
