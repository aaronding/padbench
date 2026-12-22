import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DeviceInfo } from '$lib/input/contract';
import type { Controllers } from '$lib/input/controllers.svelte';
import { ModelList } from '$lib/model/models';
import { decodersOf, sourceChoice, webHidOffered, webHidReach } from './pad-source';

/** Sony's pads as their records list them: a DualShock 4 by its two ids and its USB adaptor's,
 * and a DualSense Edge, which padbench has no decoder of its own for. */
const list = new ModelList({
  format: 1,
  sources: {},
  makers: {},
  ids: {},
  hints: [],
  generic: ['Wireless Controller'],
  prefixes: [],
  models: {
    'sony-dualsense': {
      brand: 'Sony',
      name: 'DualSense',
      ids: [{ id: '054c:0ce6' }],
      names: ['^DualSense Wireless Controller$']
    },
    'sony-dualsense-edge': {
      brand: 'Sony',
      name: 'DualSense Edge',
      ids: [{ id: '054c:0df2' }],
      names: ['^DualSense Edge Wireless Controller$']
    },
    'sony-dualshock-4': {
      brand: 'Sony',
      name: 'DualShock 4',
      ids: [{ id: '054c:05c4' }, { id: '054c:09cc' }, { id: '054c:0ba0' }],
      names: ['^Wireless Controller$', '^DUALSHOCK 4 Wireless Controller$']
    }
  },
  records: ''
});
const screen = {
  recognise: (info: Pick<DeviceInfo, 'vendor' | 'product' | 'name'>) => list.recognise(info)
};

function pad(extra: Partial<DeviceInfo>): DeviceInfo {
  return {
    id: 'gamepad:0',
    source: 'gamepad',
    key: 'key',
    bus: 'unknown',
    buttons: [],
    axes: [],
    capabilities: { buttonChanges: { kind: 'sampled', intervalUs: 16_000 }, reportRate: 'none' },
    ...extra
  };
}

const ids = (info: DeviceInfo) =>
  decodersOf(info, screen).map(({ vendor, product }) => [vendor, product]);

describe('the decoders WebHID would read a pad the Gamepad API reads with', () => {
  it('are its ids’ own, where the Gamepad API gives them, whatever its name says', () => {
    expect(
      ids(pad({ vendor: 0x054c, product: 0x0ce6, name: 'DualSense Wireless Controller' }))
    ).toEqual([[0x054c, 0x0ce6]]);
    // A DualSense Edge's ids have none, though its name is a DualSense's.
    expect(
      ids(pad({ vendor: 0x054c, product: 0x0df2, name: 'DualSense Wireless Controller' }))
    ).toEqual([]);
  });

  it('are its model’s, where it has no ids and its name settles the model, as on a Mac', () => {
    expect(ids(pad({ name: 'DualSense Wireless Controller' }))).toEqual([[0x054c, 0x0ce6]]);
    expect(ids(pad({ name: ' dualsense wireless controller ' }))).toEqual([[0x054c, 0x0ce6]]);
    expect(ids(pad({ name: 'DualSense Edge Wireless Controller' }))).toEqual([]);
  });

  it('are none where WebHID would name the pad otherwise, so its two readings could not link', () => {
    // A name that settles a DualShock 4, which WebHID reads as "Wireless Controller".
    expect(ids(pad({ name: 'DUALSHOCK 4 Wireless Controller' }))).toEqual([]);
  });

  it('are those of the model a common name presents a pad with no ids as, as on a Mac', () => {
    // Apple's Game Controller framework names a DualShock 4 "Wireless Controller", as WebHID does.
    expect(ids(pad({ name: 'Wireless Controller' }))).toEqual([
      [0x054c, 0x05c4],
      [0x054c, 0x09cc]
    ]);
  });

  it('are none for ids a model copies in another mode, rather than its own', () => {
    const board = new ModelList({
      format: 1,
      sources: {},
      makers: {},
      ids: {},
      hints: [],
      generic: [],
      prefixes: [],
      models: {
        board: {
          brand: 'Maker',
          name: 'Board',
          ids: [{ id: 'cafe:0001' }, { id: '054c:09cc', mode: 'ps4', copied: true }],
          names: ['^Wireless Controller$']
        }
      },
      records: ''
    });
    const named = pad({ name: 'Wireless Controller' });
    expect(board.recognise(named).model?.id).toBe('board');
    expect(decodersOf(named, { recognise: (info) => board.recognise(info) })).toEqual([]);
    // An unknown name settles nothing.
    expect(ids(pad({ name: 'Some Pad' }))).toEqual([]);
  });
});

describe('WebHID offered on a pad', () => {
  const controllers = (webhid: string) => ({ sources: { webhid } }) as unknown as Controllers;
  const mac = pad({ name: 'DualSense Wireless Controller' });

  it('is offered for a pad the Gamepad API lists with no ids, by its model, where WebHID runs', () => {
    expect(webHidOffered(mac, controllers('live'), screen)).toBe(true);
    expect(webHidOffered(mac, controllers('unavailable'), screen)).toBe(false);
    expect(webHidOffered({ ...mac, source: 'webhid' }, controllers('live'), screen)).toBe(false);
    expect(webHidOffered(pad({ name: 'Some Pad' }), controllers('live'), screen)).toBe(false);
  });

  it('uses knownBy and linked twins for an id-less Gamepad API reading with copied WebHID ids', () => {
    const ds4 = pad({ name: 'Wireless Controller' });
    const twin = {
      ...ds4,
      id: 'webhid:0',
      source: 'webhid' as const,
      vendor: 0x054c,
      product: 0x09cc
    };
    const linkedScreen = {
      recognise: () => ({ presentsAs: 'Sony DualShock 4', candidates: [] }),
      knownBy: () => twin
    };
    expect(decodersOf(ds4, linkedScreen).map(({ vendor, product }) => [vendor, product])).toEqual([
      [0x054c, 0x09cc]
    ]);
    expect(webHidOffered(ds4, controllers('live'), linkedScreen)).toBe(true);
  });

  /** As Chrome on Windows lists a wired Xbox pad: an XInput pad, with no ids and no name. */
  const xinput = pad({
    key: 'unknown',
    reported: {
      id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)',
      mapping: 'standard',
      buttons: 17,
      axes: 4,
      xinput: true
    }
  });

  it('is offered for an XInput pad, whose report rate the device Windows makes for it counts', () => {
    expect(webHidOffered(xinput, controllers('live'), screen)).toBe(true);
    expect(webHidOffered(xinput, controllers('unavailable'), screen)).toBe(false);
    // An Xbox pad the Gamepad API gives its own ids, over Bluetooth or on a Mac, is not.
    const bluetooth = pad({ vendor: 0x045e, product: 0x0b13, name: 'Xbox Wireless Controller' });
    expect(webHidOffered(bluetooth, controllers('live'), screen)).toBe(false);
  });
});

describe('a pad’s source to choose', () => {
  const none = { devices: [] } as unknown as Controllers;
  const xinput = pad({
    key: 'unknown',
    reported: {
      id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)',
      mapping: 'standard',
      buttons: 17,
      axes: 4,
      xinput: true
    }
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is there for an XInput pad only where the browser has WebHID', () => {
    vi.stubGlobal('navigator', {});
    expect(sourceChoice(xinput, none)).toBe(false);
    vi.stubGlobal('navigator', { hid: {} });
    expect(sourceChoice(xinput, none)).toBe(true);
    // Never for an Xbox pad with its own ids, nor one the Gamepad API names, whatever the browser.
    expect(sourceChoice(pad({ vendor: 0x045e, product: 0x0b13 }), none)).toBe(false);
    expect(sourceChoice({ ...xinput, name: 'Xbox Wireless Controller' }, none)).toBe(false);
  });
});

describe('where WebHID would read a pad for a game', () => {
  const controllers = (webhid: string) =>
    ({ sources: { webhid }, devices: [] }) as unknown as Controllers;
  const dualsense = pad({ vendor: 0x054c, product: 0x0ce6, name: 'DualSense Wireless Controller' });
  /** A pad padbench has no decoder of its own for, which only the generic decoder would read. */
  const other = pad({ vendor: 0x1234, product: 0x5678, name: 'Some Pad' });
  const xinput = pad({
    key: 'unknown',
    reported: {
      id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)',
      mapping: 'standard',
      buttons: 17,
      axes: 4,
      xinput: true
    }
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is here where this browser’s WebHID would read the pad', () => {
    vi.stubGlobal('navigator', { hid: {} });
    expect(webHidReach(dualsense, controllers('live'), screen)).toBe('here');
    expect(webHidReach(xinput, controllers('live'), screen)).toBe('here');
    // Not while WebHID is not running, nor for a pad no game could play through it.
    expect(webHidReach(dualsense, controllers('failed'), screen)).toBeUndefined();
    expect(webHidReach(other, controllers('live'), screen)).toBeUndefined();
  });

  it('is elsewhere where this browser has none, for a pad padbench decodes', () => {
    vi.stubGlobal('navigator', {});
    expect(webHidReach(dualsense, controllers('unavailable'), screen)).toBe('elsewhere');
    // Not a pad only the generic decoder would read, an XInput pad, as the stage offers WebHID on
    // none there, nor a pad played from a recording.
    expect(webHidReach(other, controllers('unavailable'), screen)).toBeUndefined();
    expect(webHidReach(xinput, controllers('unavailable'), screen)).toBeUndefined();
    const played = { ...dualsense, recording: 'dualsense.padbench' };
    expect(webHidReach(played, controllers('unavailable'), screen)).toBeUndefined();
  });
});
