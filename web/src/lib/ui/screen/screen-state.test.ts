import { describe, expect, it } from 'vitest';
import type { DeviceInfo, DeviceState } from '$lib/input/contract';
import { Controller } from '$lib/input/controllers.svelte';
import { DRAWN_KEY, Screen, readChoices } from './screen-state.svelte';

function device(id: string, extra: Partial<DeviceInfo> = {}): Controller {
  const info: DeviceInfo = {
    id,
    source: 'gamepad',
    key: `key-${id}`,
    bus: 'unknown',
    buttons: [{ id: 'south', raw: 'B0' }],
    axes: [],
    capabilities: { buttonChanges: { kind: 'sampled', intervalUs: 16_000 }, reportRate: 'none' },
    ...extra
  };
  const state: DeviceState = { t: 0, held: [], axes: [], changeCount: 0 };
  return new Controller(info, state, 1);
}

function memory(entries: Record<string, string> = {}) {
  const map = new Map(Object.entries(entries));
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value)
  };
}

describe('Screen, choosing a controller', () => {
  it('chooses the first controller to connect, and keeps it as others come', () => {
    const screen = new Screen();
    const a = device('a');
    const b = device('b');
    screen.sync([a]);
    expect(screen.chosen).toBe('a');
    screen.sync([a, b]);
    expect(screen.chosen).toBe('a');
  });

  it('chooses the first one left when the chosen one goes, or none', () => {
    const screen = new Screen();
    const [a, b, c] = [device('a'), device('b'), device('c')];
    screen.sync([a, b, c]);
    screen.choose('b');
    screen.sync([a, c]);
    expect(screen.chosen).toBe('a');
    screen.showAll();
    screen.sync([]);
    expect(screen.chosen).toBeUndefined();
    expect(screen.all).toBe(false);
  });

  it('chooses a keyboard as it is switched on, since its test area is in its details', () => {
    const screen = new Screen();
    const pad = device('pad');
    screen.sync([pad]);
    const keyboard = device('keyboard:1', { source: 'keyboard', keyboard: true, key: 'keyboard' });
    screen.sync([pad, keyboard]);
    expect(screen.chosen).toBe('keyboard:1');
    expect(screen.tab).toBe('device');
    // A new mapping brings the keyboard back under a new id, which is chosen again.
    const again = device('keyboard:2', { source: 'keyboard', keyboard: true, key: 'keyboard' });
    screen.sync([pad, again]);
    expect(screen.chosen).toBe('keyboard:2');
  });

  it('leaves All for one controller when one is chosen', () => {
    const screen = new Screen();
    screen.sync([device('a'), device('b')]);
    screen.showAll();
    expect(screen.all).toBe(true);
    screen.choose('b');
    expect(screen.all).toBe(false);
    expect(screen.chosen).toBe('b');
  });
});

describe('Screen, how a device is drawn', () => {
  const sony = { key: '054c:09cc', vendor: 0x054c, product: 0x09cc };

  it('draws a pad with its vendor’s labels until the player chooses', () => {
    const screen = new Screen();
    expect(screen.drawn(sony)).toEqual({ layout: 'pad', labels: 'playstation' });
  });

  it('keeps the player’s layout and labels per device key', () => {
    const storage = memory();
    const screen = new Screen();
    screen.setDrawn(sony, { layout: 'arcade' }, storage);
    screen.setDrawn(sony, { labels: 'xbox' }, storage);
    expect(screen.drawn(sony)).toEqual({ layout: 'arcade', labels: 'xbox' });
    expect(screen.drawn({ ...sony, key: 'other' })).toEqual({
      layout: 'pad',
      labels: 'playstation'
    });

    const again = new Screen();
    again.restore(storage);
    expect(again.drawn(sony)).toEqual({ layout: 'arcade', labels: 'xbox' });
  });

  it('keeps only layouts and label sets that exist', () => {
    const stored = JSON.stringify({
      a: { layout: 'arcade', labels: 'sega' },
      b: { layout: 'wheel' },
      c: 'pad'
    });
    expect(readChoices(stored)).toEqual({ a: { layout: 'arcade' } });
    expect(readChoices('not json')).toEqual({});
    expect(readChoices(null)).toEqual({});
    const screen = new Screen();
    screen.restore(memory({ [DRAWN_KEY]: stored }));
    expect(screen.drawn({ key: 'b', vendor: undefined, product: undefined })).toEqual({
      layout: 'pad',
      labels: 'xbox'
    });
  });
});
