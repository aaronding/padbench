import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TRIGGER_OFF } from '$lib/input/hid/formats';
import { toHex } from '$lib/input/hex';
import {
  DEFAULT_EFFECTS,
  EFFECT_SETTINGS,
  TRIGGER_EFFECTS,
  triggerEffect,
  vibrates,
  withSetting,
  withZone,
  zoneStrengths,
  type TriggerEffect
} from './trigger-effects';

// Samples Nielk1's TriggerEffectGenerator, revision 6, printed when run in .NET: each effect as
// padbench names it, and the eleven bytes the generator wrote, or null where it refused them.
const fixture = new URL('../../../../shared/fixtures/hid/trigger-effects.json', import.meta.url);
const { samples } = JSON.parse(readFileSync(fixture, 'utf8')) as {
  samples: { effect: TriggerEffect; bytes: string | null }[];
};

describe('triggerEffect', () => {
  it('builds every sample the generator printed, byte for byte, and refuses what it refused', () => {
    expect(samples.length).toBeGreaterThan(0);
    const wrong = samples.filter(({ effect, bytes }) => {
      const built = triggerEffect(effect);
      return (built ? toHex(new DataView(built.buffer)) : null) !== bytes;
    });
    expect(wrong).toEqual([]);
  });

  it('is checked against every effect it offers', () => {
    const kinds = new Set(samples.map((sample) => sample.effect.kind));
    expect([...kinds].sort()).toEqual([...TRIGGER_EFFECTS].sort());
  });

  it("rounds Slope feedback's halves to even, as .NET does", () => {
    // From 1 to 4 over two zones: 2.5 in the middle, which rounds down to 2, not up to 3.
    const bytes = triggerEffect({
      kind: 'slope',
      start: 0,
      end: 2,
      startStrength: 1,
      endStrength: 4
    })!;
    const zone1 = (bytes[3] >> 3) & 0x07;
    expect(zone1 + 1).toBe(2);
  });

  it('builds Off as the reader puts a trigger back', () => {
    expect(triggerEffect({ kind: 'off' })).toEqual(new Uint8Array(TRIGGER_OFF));
  });
});

describe('the trigger test’s settings', () => {
  it('starts every effect the pad takes, as the generator builds it', () => {
    for (const kind of TRIGGER_EFFECTS) {
      expect(triggerEffect(DEFAULT_EFFECTS[kind]), kind).toBeDefined();
      for (const setting of EFFECT_SETTINGS[kind]) {
        const value = (DEFAULT_EFFECTS[kind] as unknown as Record<string, number>)[setting.key];
        expect(value, `${kind} ${setting.key}`).toBeGreaterThanOrEqual(setting.min);
        expect(value, `${kind} ${setting.key}`).toBeLessThanOrEqual(setting.max);
      }
    }
  });

  it('keeps an end after its start, pushing it along, and never sets what the pad refuses', () => {
    const weapon = DEFAULT_EFFECTS.weapon;
    expect(withSetting(weapon, 'start', 7)).toEqual({ ...weapon, start: 7, end: 8 });
    expect(withSetting(weapon, 'end', 3)).toEqual({ ...weapon, end: 3 });
    expect(withSetting({ ...weapon, start: 5 }, 'end', 4)).toEqual({ ...weapon, start: 3, end: 4 });
    // Out of range, a setting stops at its end.
    expect(withSetting(weapon, 'strength', 12)).toEqual({ ...weapon, strength: 8 });
    const galloping = withSetting(DEFAULT_EFFECTS.galloping, 'firstFoot', 6);
    expect(galloping).toMatchObject({ firstFoot: 6, secondFoot: 7 });
    // Every position each setting can take still builds.
    for (const kind of TRIGGER_EFFECTS) {
      for (const setting of EFFECT_SETTINGS[kind]) {
        for (let value = setting.min; value <= setting.max; value++) {
          const effect = withSetting(DEFAULT_EFFECTS[kind], setting.key, value);
          expect(triggerEffect(effect), `${kind} ${setting.key} ${value}`).toBeDefined();
        }
      }
    }
  });

  it('sets a zone of a multi-position effect, and draws each zone by its strength', () => {
    const multi = withZone(DEFAULT_EFFECTS['multi-feedback'], 0, 8);
    expect(multi).toMatchObject({ strengths: [8, 1, 2, 3, 4, 5, 6, 7, 8, 8] });
    expect(zoneStrengths(multi)[0]).toBe(1);
    expect(zoneStrengths(DEFAULT_EFFECTS.weapon)).toEqual([0, 0, 1, 1, 1, 1, 0, 0, 0, 0]);
    expect(zoneStrengths({ kind: 'off' })).toEqual(new Array(10).fill(0));
    expect(vibrates(DEFAULT_EFFECTS.vibration)).toBe(true);
    expect(vibrates(DEFAULT_EFFECTS.feedback)).toBe(false);
  });
});
