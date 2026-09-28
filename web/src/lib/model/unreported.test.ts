import { describe, expect, it } from 'vitest';
import type { DeviceInfo } from '$lib/input/contract';
import { advancedReadsOn, decodedBuses, unreported } from './unreported';

const standard = [{ id: 'south' as const }, { id: 'touchpad' as const }];

const pad = (fields: Partial<DeviceInfo>) => ({
  source: 'gamepad' as const,
  buttons: standard,
  ...fields
});

/** A DualSense's controls beyond a standard pad's, as its record lists them. */
const DUALSENSE = ['touchpad', 'misc1'] as const;

describe('unreported', () => {
  it('names the DualSense’s Mute, which the Gamepad API leaves out', () => {
    expect(unreported(pad({}), DUALSENSE)).toEqual(['misc1']);
  });

  it('names nothing for a pad whose source reports it, or a model with no extras', () => {
    expect(unreported(pad({ source: 'webhid' }), DUALSENSE)).toEqual([]);
    expect(unreported(pad({ buttons: [...standard, { id: 'misc1' }] }), DUALSENSE)).toEqual([]);
    expect(unreported(pad({}))).toEqual([]);
  });

  it('names nothing for a pad the browser could not map, whose buttons are only numbered', () => {
    expect(unreported(pad({ buttons: [{ id: 'button0' }, { id: 'button1' }] }), DUALSENSE)).toEqual(
      []
    );
  });

  it('names nothing when the browser numbers buttons past the standard ones, which may be them', () => {
    expect(unreported(pad({ buttons: [...standard, { id: 'button18' }] }), DUALSENSE)).toEqual([]);
  });
});

describe('advancedReadsOn', () => {
  it('reads a DualSense’s Mute over USB, whose report carries it, not yet over Bluetooth', () => {
    // Bluetooth's reduced report has no Mute, and its full one needs a switch padbench does not
    // make yet.
    const dualSense = { vendor: 0x054c, product: 0x0ce6 };
    expect(advancedReadsOn(dualSense, ['misc1'])).toEqual(['usb']);
    expect(decodedBuses(dualSense)).toEqual(['usb', 'bluetooth']);
    expect(advancedReadsOn(dualSense, ['south'])).toEqual(['usb', 'bluetooth']);
  });

  it('reads nothing of a pad padbench has no decoder for, such as the DualSense Edge', () => {
    expect(advancedReadsOn({ vendor: 0x054c, product: 0x0df2 }, ['misc1'])).toEqual([]);
    expect(decodedBuses({ vendor: 0x054c, product: 0x0df2 })).toEqual([]);
    expect(advancedReadsOn({}, ['misc1'])).toEqual([]);
  });
});
