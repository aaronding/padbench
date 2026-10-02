// Sony's trigger effects for the DualSense's adaptive triggers (docs/plan.md, Trigger test): the
// ones Sony's own games use, by the names and the bytes of Nielk1's TriggerEffectGenerator,
// revision 6, which the pad takes as eleven bytes a trigger in its output report.
// `triggerEffect()` builds them; WebHID writes them, and the app hands them to the engine's
// `trigger` command, so the engine needs no table of effects. Samples the generator printed, in
// shared/fixtures/hid/trigger-effects.json, check every byte.
//
// Positions are zones, the tenths of a trigger's travel from 0 to 9, and strengths and amplitudes
// run from 1 to 8, as the pad takes them; frequencies are in hertz. Most effects mark the zones
// they act in with a bit each, and give each zone's strength less one in three bits, from the
// least significant. An effect with nothing to do, such as a strength of 0, is Off, as Sony's own
// code makes it; one the generator refuses, such as a start after its end, builds nothing.

/** The effects, in the order the trigger test offers them. */
export const TRIGGER_EFFECTS = [
  'off',
  'feedback',
  'weapon',
  'vibration',
  'slope',
  'multi-feedback',
  'multi-vibration',
  'bow',
  'galloping',
  'machine'
] as const;
export type TriggerEffectKind = (typeof TRIGGER_EFFECTS)[number];

/** An effect and what it is set to. */
export type TriggerEffect =
  | { kind: 'off' }
  /** A resistance of one strength from a position to the end. */
  | { kind: 'feedback'; position: number; strength: number }
  /** A resistance between a start and an end that gives way with a click, like a gun's trigger. */
  | { kind: 'weapon'; start: number; end: number; strength: number }
  /** A buzz from a position, at an amplitude and a frequency. */
  | { kind: 'vibration'; position: number; amplitude: number; frequency: number }
  /** A resistance rising or falling from a start to an end, and held after it. */
  | { kind: 'slope'; start: number; end: number; startStrength: number; endStrength: number }
  /** A strength for each of the ten zones, 0 for none. */
  | { kind: 'multi-feedback'; strengths: readonly number[] }
  /** An amplitude for each of the ten zones, 0 for none, at one frequency. */
  | { kind: 'multi-vibration'; frequency: number; amplitudes: readonly number[] }
  /** Weapon's resistance, with a force that snaps the trigger back. */
  | { kind: 'bow'; start: number; end: number; strength: number; snap: number }
  /** A rhythm like galloping between two feet of its cycle, from 0 to 7, felt at low frequencies. */
  | {
      kind: 'galloping';
      start: number;
      end: number;
      firstFoot: number;
      secondFoot: number;
      frequency: number;
    }
  /** Vibration between two amplitudes, from 0 to 7, swapping every `period` tenths of a second. */
  | {
      kind: 'machine';
      start: number;
      end: number;
      amplitudeA: number;
      amplitudeB: number;
      frequency: number;
      period: number;
    };

/** The type byte of each effect the generator builds. */
const OFF = 0x05;
const FEEDBACK = 0x21;
const BOW = 0x22;
const GALLOPING = 0x23;
const WEAPON = 0x25;
const VIBRATION = 0x26;
const MACHINE = 0x27;

const ZONES = 10;

function off(): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(11);
  bytes[0] = OFF;
  return bytes;
}

/** Whether every value is a whole number from `min` to `max`. */
function within(min: number, max: number, ...values: number[]): boolean {
  return values.every((value) => Number.isInteger(value) && value >= min && value <= max);
}

/** The bit of each of two zones, as Weapon, Bow, Galloping and Machine mark their start and end. */
function ends(start: number, end: number): [number, number] {
  const zones = (1 << start) | (1 << end);
  return [zones & 0xff, zones >> 8];
}

/** An effect that gives each zone a strength: a bit for each zone with one, its strength less one
 * in three bits, and the frequency where it vibrates. Off where no zone has one. */
function zoned(type: number, strengths: readonly number[], frequency = 0): Uint8Array<ArrayBuffer> {
  if (!strengths.some((strength) => strength > 0)) return off();
  let active = 0;
  let packed = 0;
  for (let i = 0; i < ZONES; i++) {
    if (strengths[i] === 0) continue;
    active |= 1 << i;
    packed |= ((strengths[i] - 1) & 0x07) << (3 * i);
  }
  packed >>>= 0;
  const bytes = new Uint8Array(11);
  bytes.set([type, active & 0xff, active >> 8], 0);
  bytes.set([packed & 0xff, (packed >>> 8) & 0xff, (packed >>> 16) & 0xff, packed >>> 24], 3);
  bytes[9] = frequency;
  return bytes;
}

/** One strength from a position to the end. */
function from(position: number, strength: number): number[] {
  return Array.from({ length: ZONES }, (_, i) => (i >= position ? strength : 0));
}

/** Rounds as .NET's Math.Round does, a half to the even neighbour. */
function roundToEven(value: number): number {
  const floor = Math.floor(value);
  const rest = value - floor;
  if (rest !== 0.5) return Math.round(value);
  return floor % 2 === 0 ? floor : floor + 1;
}

/** Slope feedback's strengths, worked out as the generator does, in single-precision floats. */
function slope(start: number, end: number, first: number, last: number): number[] {
  const step = Math.fround((last - first) / (end - start));
  return Array.from({ length: ZONES }, (_, i) => {
    if (i < start) return 0;
    if (i > end) return last;
    return roundToEven(Math.fround(first + Math.fround(step * (i - start))));
  });
}

/**
 * The eleven bytes the pad takes for `effect`, or undefined where the generator refuses what it
 * is set to: a value out of its range, or an end not after its start.
 */
export function triggerEffect(effect: TriggerEffect): Uint8Array<ArrayBuffer> | undefined {
  switch (effect.kind) {
    case 'off':
      return off();
    case 'feedback': {
      const { position, strength } = effect;
      if (!within(0, 9, position) || !within(0, 8, strength)) return undefined;
      return zoned(FEEDBACK, from(position, strength));
    }
    case 'weapon': {
      const { start, end, strength } = effect;
      if (!within(2, 7, start) || !within(start + 1, 8, end) || !within(0, 8, strength)) {
        return undefined;
      }
      if (strength === 0) return off();
      const bytes = off();
      bytes.set([WEAPON, ...ends(start, end), strength - 1]);
      return bytes;
    }
    case 'vibration': {
      const { position, amplitude, frequency } = effect;
      if (!within(0, 9, position) || !within(0, 8, amplitude) || !within(0, 255, frequency)) {
        return undefined;
      }
      if (frequency === 0) return off();
      return zoned(VIBRATION, from(position, amplitude), frequency);
    }
    case 'slope': {
      const { start, end, startStrength, endStrength } = effect;
      if (!within(0, 8, start) || !within(start + 1, 9, end)) return undefined;
      if (!within(1, 8, startStrength, endStrength)) return undefined;
      return zoned(FEEDBACK, slope(start, end, startStrength, endStrength));
    }
    case 'multi-feedback': {
      const { strengths } = effect;
      if (strengths.length !== ZONES || !within(0, 8, ...strengths)) return undefined;
      return zoned(FEEDBACK, strengths);
    }
    case 'multi-vibration': {
      const { frequency, amplitudes } = effect;
      if (amplitudes.length !== ZONES || !within(0, 8, ...amplitudes)) return undefined;
      if (!within(0, 255, frequency)) return undefined;
      if (frequency === 0) return off();
      return zoned(VIBRATION, amplitudes, frequency);
    }
    case 'bow': {
      const { start, end, strength, snap } = effect;
      if (!within(0, 8, start) || !within(start + 1, 8, end)) return undefined;
      if (!within(0, 8, strength, snap)) return undefined;
      if (strength === 0 || snap === 0) return off();
      const forces = ((strength - 1) & 0x07) | (((snap - 1) & 0x07) << 3);
      const bytes = off();
      bytes.set([BOW, ...ends(start, end), forces]);
      return bytes;
    }
    case 'galloping': {
      const { start, end, firstFoot, secondFoot, frequency } = effect;
      if (!within(0, 8, start) || !within(start + 1, 9, end)) return undefined;
      if (!within(0, 6, firstFoot) || !within(firstFoot + 1, 7, secondFoot)) return undefined;
      if (!within(0, 255, frequency)) return undefined;
      if (frequency === 0) return off();
      const feet = (secondFoot & 0x07) | ((firstFoot & 0x07) << 3);
      const bytes = off();
      bytes.set([GALLOPING, ...ends(start, end), feet, frequency]);
      return bytes;
    }
    case 'machine': {
      const { start, end, amplitudeA, amplitudeB, frequency, period } = effect;
      if (!within(0, 8, start) || !within(start + 1, 9, end)) return undefined;
      if (!within(0, 7, amplitudeA, amplitudeB) || !within(0, 255, frequency, period)) {
        return undefined;
      }
      if (frequency === 0) return off();
      const amplitudes = (amplitudeA & 0x07) | ((amplitudeB & 0x07) << 3);
      const bytes = off();
      bytes.set([MACHINE, ...ends(start, end), amplitudes, frequency, period]);
      return bytes;
    }
  }
}

// ---- The trigger test's settings ----------------------------------------------------------------

/** A setting of an effect, as the trigger test shows it: a slider over its range, read as a
 * position (a zone, shown as its share of the travel), a strength level, a frequency in hertz, a
 * foot of Galloping's cycle, or a period in tenths of a second. */
export interface EffectSetting {
  key: string;
  min: number;
  max: number;
  unit: 'position' | 'level' | 'hertz' | 'foot' | 'tenths';
}

const position = (key: string, min: number, max: number): EffectSetting => ({
  key,
  min,
  max,
  unit: 'position'
});
const level = (key: string, min = 1, max = 8): EffectSetting => ({ key, min, max, unit: 'level' });
/** Frequencies up to 100 Hz, which covers what games ask of the triggers' motors. */
const hertz: EffectSetting = { key: 'frequency', min: 1, max: 100, unit: 'hertz' };

/** Each effect's settings beside its zones, in the order the test shows them. Multi-position
 * feedback and vibration add a level for each of the ten zones, from 0 for none. */
export const EFFECT_SETTINGS: Record<TriggerEffectKind, readonly EffectSetting[]> = {
  off: [],
  feedback: [position('position', 0, 9), level('strength')],
  weapon: [position('start', 2, 7), position('end', 3, 8), level('strength')],
  vibration: [position('position', 0, 9), level('amplitude'), hertz],
  slope: [
    position('start', 0, 8),
    position('end', 1, 9),
    level('startStrength'),
    level('endStrength')
  ],
  'multi-feedback': [],
  'multi-vibration': [hertz],
  bow: [position('start', 0, 7), position('end', 1, 8), level('strength'), level('snap')],
  galloping: [
    position('start', 0, 8),
    position('end', 1, 9),
    { key: 'firstFoot', min: 0, max: 6, unit: 'foot' },
    { key: 'secondFoot', min: 1, max: 7, unit: 'foot' },
    hertz
  ],
  machine: [
    position('start', 0, 8),
    position('end', 1, 9),
    level('amplitudeA', 0, 7),
    level('amplitudeB', 0, 7),
    hertz,
    { key: 'period', min: 1, max: 50, unit: 'tenths' }
  ]
};

/** Each effect as the test first sets it, when the player picks it. */
export const DEFAULT_EFFECTS: { [K in TriggerEffectKind]: Extract<TriggerEffect, { kind: K }> } = {
  off: { kind: 'off' },
  feedback: { kind: 'feedback', position: 3, strength: 6 },
  weapon: { kind: 'weapon', start: 2, end: 6, strength: 8 },
  vibration: { kind: 'vibration', position: 0, amplitude: 6, frequency: 20 },
  slope: { kind: 'slope', start: 0, end: 9, startStrength: 1, endStrength: 8 },
  'multi-feedback': { kind: 'multi-feedback', strengths: [0, 1, 2, 3, 4, 5, 6, 7, 8, 8] },
  'multi-vibration': {
    kind: 'multi-vibration',
    frequency: 20,
    amplitudes: [0, 0, 2, 2, 4, 4, 6, 6, 8, 8]
  },
  bow: { kind: 'bow', start: 1, end: 5, strength: 6, snap: 4 },
  galloping: { kind: 'galloping', start: 0, end: 9, firstFoot: 2, secondFoot: 5, frequency: 4 },
  machine: {
    kind: 'machine',
    start: 1,
    end: 9,
    amplitudeA: 3,
    amplitudeB: 7,
    frequency: 15,
    period: 5
  }
};

/** Pairs whose second must stay after their first, as the generator refuses otherwise. */
const ORDERED: readonly (readonly [first: string, second: string])[] = [
  ['start', 'end'],
  ['firstFoot', 'secondFoot']
];

/**
 * An effect with one setting moved to `value`, kept to its range, and the setting paired with it
 * pushed along where they would cross, so an end stays after its start, and Galloping's second
 * foot after its first, and the test never sets what the pad would refuse.
 */
export function withSetting(effect: TriggerEffect, key: string, value: number): TriggerEffect {
  const settings = EFFECT_SETTINGS[effect.kind];
  const setting = settings.find((s) => s.key === key);
  if (!setting) return effect;
  const next: Record<string, unknown> = { ...effect };
  const clamp = (s: EffectSetting, v: number) => Math.min(s.max, Math.max(s.min, Math.round(v)));
  next[key] = clamp(setting, value);
  for (const [first, second] of ORDERED) {
    const a = settings.find((s) => s.key === first);
    const b = settings.find((s) => s.key === second);
    if (!a || !b || (next[first] as number) < (next[second] as number)) continue;
    if (key === first) next[second] = clamp(b, (next[first] as number) + 1);
    if ((next[first] as number) >= (next[second] as number)) {
      next[first] = clamp(a, (next[second] as number) - 1);
    }
  }
  return next as TriggerEffect;
}

/** A multi-position effect with one zone's level set, from 0 for none to 8. */
export function withZone(effect: TriggerEffect, zone: number, value: number): TriggerEffect {
  const level = Math.min(8, Math.max(0, Math.round(value)));
  if (effect.kind === 'multi-feedback') {
    return { ...effect, strengths: effect.strengths.map((s, i) => (i === zone ? level : s)) };
  }
  if (effect.kind === 'multi-vibration') {
    return { ...effect, amplitudes: effect.amplitudes.map((a, i) => (i === zone ? level : a)) };
  }
  return effect;
}

/** Whether an effect buzzes rather than pushes back. */
export function vibrates(effect: TriggerEffect): boolean {
  return ['vibration', 'multi-vibration', 'galloping', 'machine'].includes(effect.kind);
}

/** How strongly an effect acts in each of the ten zones, from 0 to 1, which the trigger test
 * draws over the meter: a resistance or a buzz by its level, Galloping across its span. */
export function zoneStrengths(effect: TriggerEffect): number[] {
  const each = (f: (zone: number) => number) => Array.from({ length: ZONES }, (_, i) => f(i));
  switch (effect.kind) {
    case 'off':
      return each(() => 0);
    case 'feedback':
      return each((i) => (i >= effect.position ? effect.strength / 8 : 0));
    case 'vibration':
      return each((i) => (i >= effect.position ? effect.amplitude / 8 : 0));
    case 'weapon':
    case 'bow':
      return each((i) => (i >= effect.start && i < effect.end ? effect.strength / 8 : 0));
    case 'slope':
      return slope(effect.start, effect.end, effect.startStrength, effect.endStrength).map(
        (s) => s / 8
      );
    case 'multi-feedback':
      return effect.strengths.map((s) => s / 8);
    case 'multi-vibration':
      return effect.amplitudes.map((a) => a / 8);
    case 'galloping':
      return each((i) => (i >= effect.start && i <= effect.end ? 0.5 : 0));
    case 'machine': {
      const strongest = Math.max(effect.amplitudeA, effect.amplitudeB) / 7;
      return each((i) => (i >= effect.start && i <= effect.end ? strongest : 0));
    }
  }
}
