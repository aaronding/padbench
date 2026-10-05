import { describe, expect, it } from 'vitest';
import { FREQUENCIES } from './hid/switchpro-rumble';
import { frequencyHint, HAPTIC_FREQUENCIES, HAPTIC_TOP_HZ, playsAudio, toneSteps } from './haptics';

const dualSense = { vendor: 0x054c, product: 0x0ce6 } as const;
const switchPro = { vendor: 0x057e, product: 0x2009 } as const;

describe("a DualSense's frequencies", () => {
  it('are the Switch Pro Controller’s steps up to 1000 Hz, so a step is the same on both', () => {
    expect(HAPTIC_FREQUENCIES[0]).toBe(41);
    expect(HAPTIC_FREQUENCIES.at(-1)).toBe(987);
    expect(HAPTIC_FREQUENCIES.every((hz) => hz <= HAPTIC_TOP_HZ)).toBe(true);
    expect(FREQUENCIES.slice(0, HAPTIC_FREQUENCIES.length)).toEqual(HAPTIC_FREQUENCIES);
    expect(HAPTIC_FREQUENCIES.indexOf(160)).toBe(FREQUENCIES.indexOf(160));
  });

  it('are what the motor test steps through on a DualSense, and only there', () => {
    expect(playsAudio(dualSense)).toBe(true);
    expect(playsAudio(switchPro)).toBe(false);
    // The DualSense Edge joins once someone can test one.
    expect(playsAudio({ vendor: 0x054c, product: 0x0df2 })).toBe(false);
    expect(toneSteps(dualSense)).toBe(HAPTIC_FREQUENCIES);
    expect(toneSteps(switchPro)).toBe(FREQUENCIES);
  });
});

describe('why a DualSense plays no frequencies', () => {
  const pad = (bus: 'usb' | 'bluetooth' | 'unknown', source: 'engine' | 'webhid' | 'gamepad') => ({
    ...dualSense,
    bus,
    source,
    recording: undefined
  });

  it('is its cable over Bluetooth, and Quadraphonic through the engine over USB', () => {
    expect(frequencyHint(pad('bluetooth', 'engine'), false)).toBe('cable');
    expect(frequencyHint(pad('bluetooth', 'webhid'), false)).toBe('cable');
    expect(frequencyHint(pad('usb', 'engine'), false)).toBe('quadraphonic');
  });

  it('is nothing where it plays them, where nothing here can say, and for any other pad', () => {
    expect(frequencyHint(pad('usb', 'engine'), true)).toBeUndefined();
    expect(frequencyHint(pad('usb', 'webhid'), false)).toBeUndefined();
    expect(frequencyHint(pad('unknown', 'gamepad'), false)).toBeUndefined();
    expect(
      frequencyHint({ ...pad('usb', 'engine'), recording: 'pad.jsonl' }, false)
    ).toBeUndefined();
    expect(
      frequencyHint(
        { ...switchPro, bus: 'bluetooth', source: 'webhid', recording: undefined },
        false
      )
    ).toBeUndefined();
  });
});
