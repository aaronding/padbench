import { describe, expect, it } from 'vitest';
import { nameOf, seenOf, setAside } from './others.svelte';

/** A device as the Gamepad API lists it. */
const listed = (id: string, mapping: string, buttons: number, axes: number, connected = true) => ({
  id,
  connected,
  mapping,
  buttons: { length: buttons },
  axes: { length: axes }
});

const HEADSET = listed('HyperX Cloud III Wireless (Vendor: 03f0 Product: 05b7)', '', 7, 0);
const MICROPHONE = listed('UGREEN USB MIC-CM581 (Vendor: 2b89 Product: 005d)', '', 7, 0);
const UNNAMED = listed('Unknown Gamepad (Vendor: 3654 Product: 5055)', '', 7, 0);

describe('setAside', () => {
  it('gives the headsets among what the browser lists, in its order, and no pad', () => {
    expect(
      setAside([
        listed(
          'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
          'standard',
          17,
          4
        ),
        HEADSET,
        null,
        // A pad the browser only numbers, and a button box with no axes.
        listed('USB Gamepad (Vendor: abcd Product: 1234)', '', 12, 10),
        listed('Button Box (Vendor: abcd Product: 4321)', '', 32, 0),
        MICROPHONE
      ]).map(nameOf)
    ).toEqual(['HyperX Cloud III Wireless', 'UGREEN USB MIC-CM581']);
  });

  it('gives a device with no name an empty one, and leaves out one that has gone', () => {
    expect(setAside([UNNAMED, { ...HEADSET, connected: false }]).map(nameOf)).toEqual(['']);
    expect(setAside([])).toEqual([]);
  });
});

describe('seenOf', () => {
  it('says what a device set aside is, as the browser lists it, marked a headset', () => {
    expect(seenOf(HEADSET)).toEqual({
      source: 'gamepad',
      ids: '03f0:05b7',
      name: 'HyperX Cloud III Wireless',
      xinput: false,
      mapping: '',
      buttons: 7,
      axes: 0,
      named: 'headset'
    });
    expect(seenOf(UNNAMED)).toMatchObject({ ids: '3654:5055', name: null, named: 'headset' });
  });
});
