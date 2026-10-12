import { describe, expect, it } from 'vitest';
import type { HidItem } from '$lib/input/contract';
import type { ControlMap } from '$lib/input/control-map';
import type { Identity, Recognition } from '$lib/model/models';
import { readTaught, sharedMap } from './pad-names.svelte';

// HORI's Fighting Stick α in its PS4 mode, as its capture's items give it: the sticks on X, Y, Z and
// Rz, the hat, fourteen buttons, and L2 and R2 on Rx and Ry; and part of its record's map.
function item(size: number, count: number, rest: Partial<HidItem>): HidItem {
  return {
    reportId: 1,
    reportSize: size,
    reportCount: count,
    logicalMinimum: 0,
    logicalMaximum: 255,
    isConstant: false,
    isArray: false,
    isAbsolute: true,
    hasNull: false,
    ...rest
  };
}

const STICK = [
  {
    usagePage: 1,
    usage: 5,
    inputReports: [[1, 63]] as [number, number][],
    items: [
      item(8, 4, { usages: [0x1_0030, 0x1_0031, 0x1_0032, 0x1_0035] }),
      item(4, 1, { usages: [0x1_0039], logicalMaximum: 7, hasNull: true }),
      item(1, 14, { usageMinimum: 0x9_0001, usageMaximum: 0x9_000e, logicalMaximum: 0 }),
      item(6, 1, { usages: [0xff00_0020], logicalMaximum: 1 }),
      item(8, 2, { usages: [0x1_0033, 0x1_0034] })
    ]
  }
];

const STICK_MAP: ControlMap = {
  map: { south: 'button1', left_trigger: 'axis3', touchpad: 'button13' },
  repeats: ['button6']
};

/** A pad recognised as a stick whose record lists `ids`, at the entry `own` where it lists the
 * pad's ids, or by its name alone. */
const recognition = (ids: Identity[], own?: Identity): Recognition => ({
  model: { id: 'stick', brand: 'HORI', name: 'Fighting Stick', ids },
  settled: own ? 'ids' : 'name',
  identity: own,
  candidates: []
});
const mapped = (n: number, map: ControlMap): Identity => ({
  id: `0f0d:000${n}`,
  mode: 'ps4',
  bus: 'usb',
  controls: { hid: map }
});

describe('sharedMap', () => {
  it("shares its mode's map with ids its record maps nothing under, where the descriptor fits", () => {
    const own: Identity = { id: '0f0d:0002', mode: 'ps4', bus: 'usb' };
    expect(sharedMap(recognition([mapped(1, STICK_MAP), own], own), STICK)).toBe(STICK_MAP);
    // A map of the ids' own, or none that fits, shares none.
    const theirs = mapped(2, { map: { south: 'button2' } });
    expect(sharedMap(recognition([mapped(1, STICK_MAP), theirs], theirs), STICK)).toBeUndefined();
    const far = mapped(1, { map: { south: 'button20' } });
    expect(sharedMap(recognition([far, own], own), STICK)).toBeUndefined();
  });

  it('shares the map every map that fits says, and none where those that fit disagree', () => {
    const reordered: ControlMap = {
      repeats: ['button6'],
      map: Object.fromEntries(Object.entries(STICK_MAP.map).reverse())
    };
    expect(sharedMap(recognition([mapped(1, STICK_MAP), mapped(2, reordered)]), STICK)).toBe(
      STICK_MAP
    );
    const other = mapped(2, { map: { south: 'button2' } });
    expect(sharedMap(recognition([mapped(1, STICK_MAP), other]), STICK)).toBeUndefined();
    // One that does not fit is passed over.
    const far = mapped(2, { map: { south: 'button20' } });
    expect(sharedMap(recognition([mapped(1, STICK_MAP), far]), STICK)).toBe(STICK_MAP);
  });
});

describe('readTaught', () => {
  it('reads each stored map of whole sticks, and leaves out one that names one axis of a stick alone', () => {
    const stored = JSON.stringify({
      '3537:1116': { name: 'GameSir-X5 Lite', map: { map: { leftx: 'axis2' } } },
      '1234:0003': {
        name: 'DirectInput Pad',
        map: { map: { leftx: 'axis0', lefty: 'axis1', righty: 'axis5' } }
      },
      '10c4:82c0': { map: { map: { south: 'button1' } } },
      'bad:0000': { map: { map: { south: 1 } } }
    });
    expect(readTaught(stored)).toEqual({
      '1234:0003': { name: 'DirectInput Pad', map: { map: { leftx: 'axis0', lefty: 'axis1' } } },
      '10c4:82c0': { map: { map: { south: 'button1' } } }
    });
  });
});
