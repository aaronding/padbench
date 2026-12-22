import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeviceInfo, DeviceState } from '$lib/input/contract';
import { Controller, Controllers } from '$lib/input/controllers.svelte';
import { ModelList, NONE } from '$lib/model/models';
import {
  DRAWN_KEY,
  PANEL_KEY,
  QUIET_US,
  SOURCES_KEY,
  Screen,
  readChoices,
  readSources
} from './screen-state.svelte';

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

/** A list where one model borrows Microsoft's copied XInput ids. */
function boardModels(): ModelList {
  return new ModelList({
    format: 1,
    sources: {},
    makers: {},
    ids: { '045e:028e': { family: 'xinput', copied: true } },
    hints: [],
    generic: [],
    prefixes: [],
    models: {
      'gp2040-ce': {
        brand: 'Open Stick Community',
        name: 'GP2040-CE',
        ids: [{ id: '045e:028e', mode: 'xinput', copied: true }]
      }
    },
    records: ''
  });
}

function memory(entries: Record<string, string> = {}) {
  const map = new Map(Object.entries(entries));
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key)
  };
}

/** Gives a controller input at `t`, as Controllers does, and tells the screen. */
function use(screen: Screen, c: Controller, t: number, shown: readonly Controller[]): void {
  c.lastInput = t;
  screen.input(c.info.id, t, shown);
}

describe('Screen, following input', () => {
  it('chooses the controller with input, while the chosen one has had none', () => {
    const screen = new Screen();
    const [a, b] = [device('a'), device('b')];
    screen.sync([a, b]);
    use(screen, b, 1_000, [a, b]);
    expect(screen.chosen).toBe('b');
    expect(screen.all).toBe(false);
  });

  it('keeps the chosen one while it had input within two seconds', () => {
    const screen = new Screen();
    const [a, b] = [device('a'), device('b')];
    screen.sync([a, b]);
    use(screen, a, 0, [a, b]);
    use(screen, b, QUIET_US / 2, [a, b]);
    expect(screen.chosen).toBe('a');
    // Never All: only the player chooses it.
    expect(screen.all).toBe(false);
    // Once the chosen one has been quiet for two seconds, another's input chooses it.
    use(screen, b, QUIET_US, [a, b]);
    expect(screen.chosen).toBe('b');
  });

  it('keeps All, chosen by hand, whatever the input', () => {
    const screen = new Screen();
    const [a, b] = [device('a'), device('b')];
    screen.sync([a, b]);
    screen.showAll();
    use(screen, b, 10 * QUIET_US, [a, b]);
    expect(screen.all).toBe(true);
  });

  it('takes no input from a controller not shown', () => {
    const screen = new Screen();
    const a = device('a');
    const hid = device('webhid:0', { source: 'webhid' });
    screen.sync([a, hid], [a]);
    use(screen, hid, 10 * QUIET_US, [a]);
    expect(screen.chosen).toBe('a');
  });

  it('chooses the one with the latest input when the chosen one goes, and the one left, out of All', () => {
    const screen = new Screen();
    const [a, b, c] = [device('a'), device('b'), device('c')];
    screen.sync([a, b, c]);
    c.lastInput = 50;
    b.lastInput = 20;
    screen.sync([b, c]);
    expect(screen.chosen).toBe('c');
    screen.showAll();
    screen.sync([b]);
    expect(screen.chosen).toBe('b');
    expect(screen.all).toBe(false);
  });
});

describe('Screen, each pad’s source', () => {
  const state: DeviceState = { t: 0, held: [], axes: [], changeCount: 0 };
  /** A DualSense through each source, and the keyboard. */
  function readings(): Controllers {
    const controllers = new Controllers();
    const pad = { key: '054c:0ce6', vendor: 0x054c, product: 0x0ce6 };
    for (const c of [
      device('gamepad:0', pad),
      device('webhid:0', { ...pad, source: 'webhid' }),
      device('keyboard:1', { source: 'keyboard', keyboard: true, key: 'keyboard' })
    ]) {
      controllers.connected(c.info, state);
    }
    return controllers;
  }
  const ids = (shown: readonly Controller[]) => shown.map((c) => c.info.id);

  it('shows a pad both read once, through WebHID until the Gamepad API is chosen', () => {
    const controllers = readings();
    const screen = new Screen();
    expect(ids(screen.shownOf(controllers))).toEqual(['webhid:0', 'keyboard:1']);
    screen.setSource(controllers.devices[1].info, 'gamepad', controllers, memory());
    expect(ids(screen.shownOf(controllers))).toEqual(['gamepad:0', 'keyboard:1']);
  });

  it('shows a WebHID reading alone where the Gamepad API does not read the pad', () => {
    const controllers = new Controllers();
    controllers.connected(
      device('webhid:0', { source: 'webhid', vendor: 1, product: 2 }).info,
      state
    );
    expect(ids(new Screen().shownOf(controllers))).toEqual(['webhid:0']);
  });

  it('holds back the WebHID readings of two pads of a model until a press links each', () => {
    const controllers = readings();
    const pad = { key: '054c:0ce6', vendor: 0x054c, product: 0x0ce6 };
    controllers.connected(device('gamepad:1', pad).info, state);
    controllers.connected(device('webhid:1', { ...pad, source: 'webhid' }).info, state);
    expect(ids(new Screen().shownOf(controllers))).toEqual([
      'gamepad:0',
      'keyboard:1',
      'gamepad:1'
    ]);
  });

  it('is remembered per device key in this browser, and forgets the old view', () => {
    const storage = memory({ 'padbench.view': 'advanced' });
    new Screen().setSource({ id: 'gamepad:0', key: '054c:0ce6' }, 'gamepad', undefined, storage);
    expect(JSON.parse(storage.map.get(SOURCES_KEY) ?? '')).toEqual({ '054c:0ce6': 'gamepad' });
    const again = new Screen();
    again.restore(storage);
    // A pad of that model starts in it, on the next visit.
    expect(again.sourceOf({ id: 'gamepad:3', key: '054c:0ce6' })).toBe('gamepad');
    expect(again.sourceOf({ id: 'gamepad:4', key: '057e:2009' })).toBe('webhid');
    expect(storage.map.has('padbench.view')).toBe(false);
    expect(readSources('{"a":"gamepad","b":"advanced","c":3}')).toEqual({ a: 'gamepad' });
  });

  it('chooses the pad through the source it switches to', () => {
    const controllers = readings();
    const screen = new Screen();
    const linkOf = (c: Controller) => controllers.linkOf(c);
    // A keyboard just switched on is chosen first; the pad is chosen by hand.
    screen.sync(controllers.devices, screen.shownOf(controllers), linkOf);
    screen.choose('webhid:0');
    screen.setSource(controllers.devices[1].info, 'gamepad', controllers, memory());
    screen.sync(controllers.devices, screen.shownOf(controllers), linkOf);
    expect(screen.chosen).toBe('gamepad:0');
    screen.setSource(controllers.devices[0].info, 'webhid', controllers, memory());
    screen.sync(controllers.devices, screen.shownOf(controllers), linkOf);
    expect(screen.chosen).toBe('webhid:0');
  });

  // Chrome on a Mac gives the Gamepad API's reading of a PlayStation pad its name alone, which
  // links it to WebHID's, with the pad's ids.
  const name = 'DualSense Wireless Controller';
  const polled = { name, key: `name:${name}` };
  const hid = {
    name,
    key: '054c:0ce6',
    vendor: 0x054c,
    product: 0x0ce6,
    source: 'webhid' as const
  };

  it('shows a Mac’s pad once, by its ids, whatever its name’s key remembers', () => {
    for (const [remembered, shown] of [
      ['gamepad', 'gamepad:0'],
      ['webhid', 'webhid:0']
    ] as const) {
      const controllers = new Controllers();
      controllers.connected(device('gamepad:0', polled).info, state);
      controllers.connected(device('webhid:0', hid).info, state);
      const screen = new Screen(controllers);
      // Each source remembered under one of its keys, as choosing on each reading in turn kept
      // them: by their own keys, both readings went unseen, or both showed.
      const other = remembered === 'gamepad' ? 'webhid' : 'gamepad';
      const storage = memory({
        [SOURCES_KEY]: JSON.stringify({ '054c:0ce6': remembered, [polled.key]: other })
      });
      screen.restore(storage);
      expect(ids(screen.shownOf(controllers))).toEqual([shown]);
      // A choice on either reading is kept by the ids.
      screen.setSource(controllers.devices[0].info, other, controllers, storage);
      expect(JSON.parse(storage.map.get(SOURCES_KEY)!)['054c:0ce6']).toBe(other);
    }
  });

  it('takes the later choice for a pad whose readings were each chosen on before they linked', () => {
    // A second Gamepad API reading with the name leaves WebHID's unlinked until it goes.
    const controllers = new Controllers();
    controllers.connected(device('gamepad:0', polled).info, state);
    controllers.connected(device('gamepad:1', polled).info, state);
    controllers.connected(device('webhid:0', hid).info, state);
    const screen = new Screen(controllers);
    screen.setSource(controllers.devices[2].info, 'gamepad', controllers, memory());
    screen.setSource(controllers.devices[0].info, 'webhid', controllers, memory());
    controllers.disconnected('gamepad:1', 0);
    expect(ids(screen.shownOf(controllers))).toEqual(['webhid:0']);
  });

  it('stays on a Mac’s pad through WebHID while its reading goes silent a moment and comes back', () => {
    const controllers = new Controllers();
    controllers.connected(device('gamepad:0', polled).info, state);
    controllers.connected(device('webhid:0', hid).info, state);
    const screen = new Screen(controllers);
    controllers.onFollow((from, to) => screen.follow(from, to.id));
    const sync = () =>
      screen.sync(controllers.devices, screen.shownOf(controllers), (c) => controllers.linkOf(c));
    screen.setSource(controllers.devices[1].info, 'webhid', controllers, memory());
    screen.choose('webhid:0');

    // Gone silent, it stays chosen while its pad may report again.
    controllers.disconnected('webhid:0', 1_000_000, 'webhid:1');
    sync();
    expect([screen.chosen, ...ids(screen.shownOf(controllers))]).toEqual(['webhid:0', 'webhid:0']);
    // Its next reading is chosen as it comes, before anything else updates, and keeps the source.
    controllers.connected(device('webhid:1', hid).info, { ...state, t: 1_500_000 });
    expect(screen.chosen).toBe('webhid:1');
    sync();
    expect([screen.chosen, ...ids(screen.shownOf(controllers))]).toEqual(['webhid:1', 'webhid:1']);
  });
});

// Two pads of one model, as two DualSenses, each read through both sources once a press links
// its readings (docs/plan.md, WebHID: opt-in, pad by pad).
describe('Screen, two pads of one model', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const state: DeviceState = { t: 0, held: [], axes: [], changeCount: 0 };
  const pad = { key: '054c:0ce6', vendor: 0x054c, product: 0x0ce6 };
  const ids = (shown: readonly Controller[]) => shown.map((c) => c.info.id);
  /** Connects readings of the model, as listed by their sources at `t`. */
  function connect(controllers: Controllers, readingIds: string[], t = 0): void {
    for (const id of readingIds) {
      const source = id.startsWith('webhid') ? 'webhid' : 'gamepad';
      controllers.connected(device(id, { ...pad, source }).info, { ...state, t });
    }
  }
  /** Presses ✕ through each reading at `t`, and lets every press's window pass. */
  function press(controllers: Controllers, readingIds: string[], t: number): void {
    for (const device of readingIds) {
      controllers.input({ device, firstChange: 0, buttons: [[t, 0, 1]], axes: [] });
    }
    vi.runAllTimers();
  }
  const byId = (controllers: Controllers, id: string) =>
    controllers.devices.find((c) => c.info.id === id)!;

  it('keeps each pad’s source for the visit, and the key the one last chosen', () => {
    const controllers = new Controllers();
    connect(controllers, ['gamepad:0', 'gamepad:1', 'webhid:0', 'webhid:1']);
    press(controllers, ['webhid:0', 'gamepad:0'], 1_000_000);
    press(controllers, ['webhid:1', 'gamepad:1'], 2_000_000);
    const screen = new Screen();
    const storage = memory();
    expect(ids(screen.shownOf(controllers))).toEqual(['webhid:0', 'webhid:1']);

    // The Gamepad API on the second leaves the first in WebHID, and the key remembers it. Each
    // keeps its place, that of the first of its readings to come.
    screen.setSource(byId(controllers, 'webhid:1').info, 'gamepad', controllers, storage);
    expect(ids(screen.shownOf(controllers))).toEqual(['webhid:0', 'gamepad:1']);
    expect(JSON.parse(storage.map.get(SOURCES_KEY)!)).toEqual({ '054c:0ce6': 'gamepad' });
    // WebHID on the second again, then the Gamepad API on the first: each keeps its own.
    screen.setSource(byId(controllers, 'gamepad:1').info, 'webhid', controllers, storage);
    expect(ids(screen.shownOf(controllers))).toEqual(['webhid:0', 'webhid:1']);
    screen.setSource(byId(controllers, 'webhid:0').info, 'gamepad', controllers, storage);
    expect(ids(screen.shownOf(controllers))).toEqual(['gamepad:0', 'webhid:1']);

    // A WebHID reading that comes back under a new id keeps its pad's source, by the link.
    controllers.disconnected('webhid:1', 3_000_000);
    connect(controllers, ['webhid:2'], 3_500_000);
    press(controllers, ['webhid:2', 'gamepad:1'], 4_000_000);
    expect(ids(screen.shownOf(controllers))).toEqual(['gamepad:0', 'webhid:2']);
    // A third pad of the model starts in the one last chosen.
    connect(controllers, ['gamepad:3', 'webhid:3'], 5_000_000);
    press(controllers, ['webhid:3', 'gamepad:3'], 6_000_000);
    expect(ids(screen.shownOf(controllers))).toEqual(['gamepad:0', 'webhid:2', 'gamepad:3']);
  });

  it('shows each of two pads once when one is read through WebHID', () => {
    const controllers = new Controllers();
    // Pad A, approved on an earlier visit, then both pads listed at once by a press on B.
    connect(controllers, ['webhid:0']);
    connect(controllers, ['gamepad:0', 'gamepad:1'], 999_999);
    controllers.input({
      device: 'gamepad:0',
      firstChange: 0,
      buttons: [[1_000_000, 0, 1]],
      axes: []
    });
    controllers.input({
      device: 'gamepad:0',
      firstChange: 1,
      buttons: [[1_100_000, 0, 0]],
      axes: []
    });
    vi.runAllTimers();
    // B shows; A, untouched, waits unseen through both sources.
    const screen = new Screen();
    expect(ids(screen.shownOf(controllers))).toEqual(['gamepad:0']);
    // Used, A shows once, through WebHID, in the place its first reading came.
    press(controllers, ['webhid:0', 'gamepad:1'], 2_000_000);
    expect(ids(screen.shownOf(controllers))).toEqual(['webhid:0', 'gamepad:0']);
  });

  it('ends the press asked for once no WebHID reading of its ids waits unlinked', () => {
    const controllers = new Controllers();
    connect(controllers, ['gamepad:0', 'gamepad:1']);
    const screen = new Screen();
    const sync = () =>
      screen.sync(
        controllers.devices,
        screen.shownOf(controllers),
        (c) => controllers.linkOf(c),
        (c) => controllers.awaitsPress(c)
      );
    // Asked on the second pad, while the WebHID reading the picker approved is still to come.
    screen.askForPress('gamepad:1');
    sync();
    expect(screen.linking).toBe('gamepad:1');
    // The picker approved the first pad: a press on the second links nothing, and it still asks.
    connect(controllers, ['webhid:0'], 500_000);
    sync();
    press(controllers, ['gamepad:1'], 1_000_000);
    sync();
    expect(screen.linking).toBe('gamepad:1');
    // A press on the first links its readings, which leaves nothing for the second.
    press(controllers, ['webhid:0', 'gamepad:0'], 2_000_000);
    sync();
    expect(screen.linking).toBeUndefined();
  });

  it('ends the press asked for once a short wait brings no WebHID reading to link', () => {
    const controllers = new Controllers();
    connect(controllers, ['gamepad:0', 'gamepad:1', 'webhid:0']);
    press(controllers, ['webhid:0', 'gamepad:0'], 1_000_000);
    const screen = new Screen();
    const sync = () =>
      screen.sync(
        controllers.devices,
        screen.shownOf(controllers),
        (c) => controllers.linkOf(c),
        (c) => controllers.awaitsPress(c)
      );
    // WebHID on the second pad, and the picker approved the first again, whose readings are
    // linked already: nothing comes to link, so the request ends two seconds after it was asked.
    screen.askForPress('gamepad:1');
    sync();
    vi.advanceTimersByTime(1_999);
    sync();
    expect(screen.linking).toBe('gamepad:1');
    vi.advanceTimersByTime(1);
    sync();
    expect(screen.linking).toBeUndefined();
  });

  it('ends the press asked for when the Gamepad API is chosen on the pad instead', () => {
    const controllers = new Controllers();
    connect(controllers, ['gamepad:0', 'gamepad:1', 'webhid:0']);
    const screen = new Screen();
    const storage = memory();
    // The picker approved a pad whose WebHID reading waits for its press.
    screen.setSource(byId(controllers, 'gamepad:1').info, 'webhid', controllers, storage);
    screen.askForPress('gamepad:1');
    screen.sync(
      controllers.devices,
      screen.shownOf(controllers),
      (c) => controllers.linkOf(c),
      (c) => controllers.awaitsPress(c)
    );
    expect(screen.linking).toBe('gamepad:1');
    // The Gamepad API instead: the request ends, and the pad stays there once a press links it.
    screen.setSource(byId(controllers, 'gamepad:1').info, 'gamepad', controllers, storage);
    expect(screen.linking).toBeUndefined();
    press(controllers, ['webhid:0', 'gamepad:1'], 1_000_000);
    expect(controllers.links['gamepad:1']).toBe('webhid:0');
    expect(ids(screen.shownOf(controllers))).toEqual(['gamepad:1']);
  });

  it('chooses the pad, not the Bluetooth device Windows keeps, when one poll lists both', () => {
    const controllers = new Controllers();
    const buttons: DeviceInfo['buttons'] = [
      { id: 'south', raw: 'B0' },
      { id: 'guide', raw: 'B16' }
    ];
    const screen = new Screen();
    const sync = () =>
      screen.sync(
        controllers.devices,
        screen.shownOf(controllers),
        (c) => controllers.linkOf(c),
        (c) => controllers.awaitsPress(c)
      );
    // The pad, approved for WebHID on an earlier visit, read as the page loads.
    controllers.connected(device('webhid:0', { ...pad, source: 'webhid', buttons }).info, state);
    sync();
    expect(screen.chosen).toBe('webhid:0');
    // ✕ on it lists, in one poll, the Bluetooth device holding PS, and the pad holding ✕.
    controllers.input({ device: 'webhid:0', firstChange: 0, buttons: [[980_000, 0, 1]], axes: [] });
    for (const [id, held] of [
      ['gamepad:0', 1],
      ['gamepad:1', 0]
    ] as const) {
      controllers.connected(device(id, { ...pad, buttons }).info, { ...state, t: 999_999 });
      controllers.input({ device: id, firstChange: 0, buttons: [[1_000_000, held, 1]], axes: [] });
    }
    sync();
    expect(screen.chosen).toBe('gamepad:1');
  });
});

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
    expect(screen.tab).toBe('raw');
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

/** A list with the DualShock 4, whose second ids the Tarantula Pro's PS4 mode copies. */
function ds4Models(): ModelList {
  return new ModelList({
    format: 1,
    sources: {},
    makers: {},
    ids: { '054c:09cc': { family: 'ps4', copied: true } },
    hints: [],
    generic: ['Wireless Controller'],
    prefixes: [],
    models: {
      'sony-dualshock-4': {
        brand: 'Sony',
        name: 'DualShock 4',
        layout: 'pad',
        labels: 'playstation',
        family: 'ps4',
        ids: [{ id: '054c:09cc' }]
      },
      'gamesir-tarantula-pro': {
        brand: 'GameSir',
        name: 'Tarantula Pro',
        layout: 'pad',
        ids: [{ id: '054c:09cc', mode: 'ps4', copied: true }]
      }
    },
    records: ''
  });
}

/** A list with the Switch Pro Controller, whose ids GameSir's G7 Pro 8K copies in its Switch
 * mode. */
function proModels(): ModelList {
  return new ModelList({
    format: 1,
    sources: {},
    makers: {},
    ids: { '057e:2009': { family: 'switch-pro', copied: true } },
    hints: [],
    generic: [],
    prefixes: [],
    models: {
      'nintendo-switch-pro-controller': {
        brand: 'Nintendo',
        name: 'Nintendo Switch Pro Controller',
        layout: 'pad',
        labels: 'nintendo',
        family: 'switch-pro',
        ids: [{ id: '057e:2009' }]
      },
      'gamesir-g7-pro-8k': {
        brand: 'GameSir',
        name: 'G7 Pro 8K',
        layout: 'pad',
        ids: [{ id: '057e:2009', mode: 'switch-pro', copied: true }]
      }
    },
    records: ''
  });
}

describe('Screen, how a device is drawn', () => {
  // A DualShock 3, which is drawn as a pad with its vendor's labels, not as itself.
  const sony = { key: '054c:0268', vendor: 0x054c, product: 0x0268 };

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

  it('draws a pad as recognising it proposes, once the models are read', async () => {
    const models = new ModelList({
      format: 1,
      sources: {},
      makers: {},
      ids: { '0f0d:0084': { family: 'ps4', layout: 'fight-pad' } },
      hints: [],
      generic: [],
      prefixes: [],
      models: {},
      records: ''
    });
    const hori = { key: '0f0d:0084', vendor: 0x0f0d, product: 0x0084 };
    const screen = new Screen();
    expect(screen.drawn(hori)).toEqual({ layout: 'pad', labels: 'xbox' });
    await screen.load('/models.json', async () => Response.json(models.file));
    expect(screen.recognise(hori).layoutFrom).toBe('ids');
    expect(screen.drawn(hori)).toEqual({
      layout: 'fight-pad',
      labels: 'playstation',
      printed: 'ps4'
    });
    // The player's choice still comes first.
    screen.setDrawn(hori, { labels: 'xbox' }, memory());
    expect(screen.drawn(hori)).toEqual({ layout: 'fight-pad', labels: 'xbox', printed: 'ps4' });
  });

  it('draws pads as their vendors’ when the models cannot be read', async () => {
    const screen = new Screen();
    await screen.load('/models.json', async () => new Response('', { status: 404 }));
    await screen.load('/models.json', async () => {
      throw new TypeError('offline');
    });
    expect(screen.models).toBeUndefined();
    expect(screen.modelsFailed).toBe(true);
    expect(screen.drawn(sony)).toEqual({ layout: 'pad', labels: 'playstation' });
  });

  it('draws a DualSense or a DualShock 4 as itself, whatever was chosen, until it is known as another pad', () => {
    const dualsense = { key: '054c:0ce6', vendor: 0x054c, product: 0x0ce6 };
    const ds4 = {
      key: '054c:09cc',
      vendor: 0x054c,
      product: 0x09cc,
      name: 'Wireless Controller'
    };
    const storage = memory();
    const screen = new Screen();
    // By their ids alone, before the models are read.
    expect(screen.drawn(dualsense)).toEqual({
      layout: 'pad',
      labels: 'playstation',
      skin: 'dualsense'
    });
    expect(screen.drawn(ds4)).toEqual({
      layout: 'pad',
      labels: 'playstation',
      skin: 'dualshock-4'
    });

    // A layout chosen for its key waits, unused, while it is drawn as itself.
    screen.setDrawn(ds4, { layout: 'arcade', labels: 'xbox' }, storage);
    screen.models = ds4Models();
    expect(screen.drawn(ds4)).toEqual({
      layout: 'pad',
      labels: 'playstation',
      printed: 'ps4',
      skin: 'dualshock-4'
    });

    // Answered as the Tarantula Pro: drawn as what it is, with the layout chosen for it.
    screen.setAnswer(ds4, 'gamesir-tarantula-pro', storage);
    expect(screen.drawn(ds4)).toEqual({ layout: 'arcade', labels: 'xbox', printed: 'ps4' });
    // Answered "None of these", it is none of the pads its ids offered, the DualShock 4 included.
    screen.setAnswer(ds4, NONE, storage);
    expect(screen.drawn(ds4).skin).toBeUndefined();
    // And asked again, it presents as a DualShock 4 once more.
    screen.setAnswer(ds4, undefined, storage);
    expect(screen.drawn(ds4).skin).toBe('dualshock-4');
  });

  it('draws a Switch Pro Controller as itself, in Nintendo’s labels, until it is known as another pad', () => {
    const pro = { key: '057e:2009', vendor: 0x057e, product: 0x2009, name: 'Pro Controller' };
    const storage = memory();
    const screen = new Screen();
    // By its ids alone, before the models are read, whatever was chosen for its key.
    screen.setDrawn(pro, { layout: 'arcade', labels: 'xbox' }, storage);
    expect(screen.drawn(pro)).toEqual({ layout: 'pad', labels: 'nintendo', skin: 'switch-pro' });
    screen.models = proModels();
    expect(screen.drawn(pro)).toEqual({
      layout: 'pad',
      labels: 'nintendo',
      printed: 'switch-pro',
      skin: 'switch-pro'
    });

    // Answered as a copy, it is drawn as what it is, with the layout chosen for it.
    screen.setAnswer(pro, 'gamesir-g7-pro-8k', storage);
    expect(screen.drawn(pro)).toEqual({ layout: 'arcade', labels: 'xbox', printed: 'switch-pro' });
    screen.setAnswer(pro, NONE, storage);
    expect(screen.drawn(pro).skin).toBeUndefined();
    screen.setAnswer(pro, undefined, storage);
    expect(screen.drawn(pro).skin).toBe('switch-pro');
  });

  it('remembers which pad a device is, per device key, apart from how it is drawn', () => {
    const models = boardModels();
    const board = { key: '045e:028e', vendor: 0x045e, product: 0x028e };
    const storage = memory();
    const screen = new Screen();
    screen.models = models;
    expect(screen.recognise(board).candidates.map((m) => m.id)).toEqual(['gp2040-ce']);
    screen.setAnswer(board, 'gp2040-ce', storage);
    expect(screen.answer(board)).toBe('gp2040-ce');
    expect(screen.recognise(board).model?.id).toBe('gp2040-ce');
    // An answer is no choice of drawing.
    expect(screen.chose(board)).toBe(false);

    const again = new Screen();
    again.models = models;
    again.restore(storage);
    expect(again.recognise(board).settled).toBe('answer');
    again.setAnswer(board, undefined, storage);
    expect(again.answer(board)).toBeUndefined();
    expect(again.recognise(board).candidates).toHaveLength(1);
  });

  it('holds an answer only for the name it was given for, and a model that still exists', () => {
    const models = boardModels();
    const pad = { key: '045e:028e', vendor: 0x045e, product: 0x028e, name: 'Controller' };
    const screen = new Screen();
    screen.models = models;
    const storage = memory();
    screen.setAnswer(pad, NONE, storage);
    expect(screen.answer(pad)).toBe(NONE);
    expect(JSON.parse(storage.map.get(DRAWN_KEY)!)).toEqual({
      '045e:028e': { model: NONE, name: 'Controller' }
    });
    // A board that borrows the pad's ids and names itself is not taken for the pad.
    const board = { ...pad, name: 'GP2040-CE (XInput)' };
    expect(screen.answer(board)).toBeUndefined();
    expect(screen.recognise(board).candidates).toHaveLength(1);

    // An answer naming a model the models no longer hold is none, so the pad is asked again.
    const stale = new Screen();
    stale.models = models;
    stale.restore(
      memory({
        [DRAWN_KEY]: JSON.stringify({ '045e:028e': { model: 'gone', name: 'Controller' } })
      })
    );
    expect(stale.answer(pad)).toBeUndefined();
    expect(stale.recognise(pad).candidates.map((m) => m.id)).toEqual(['gp2040-ce']);
  });

  it('keeps a nameless pad’s answer for that pad, while it is connected, and stores none', () => {
    const models = boardModels();
    const [one, two] = ['gamepad:0', 'gamepad:1'].map((id) => ({
      id,
      key: 'unknown',
      vendor: undefined,
      product: undefined
    }));
    const screen = new Screen();
    screen.models = models;
    const storage = memory();
    screen.setAnswer(one, 'gp2040-ce', storage);
    expect(screen.recognise(one).model?.id).toBe('gp2040-ce');
    // Every pad that reports nothing shares the key, so the answer names no other.
    expect(screen.answer(two)).toBeUndefined();
    expect(storage.map.has(DRAWN_KEY)).toBe(false);
    screen.setAnswer(one, undefined, storage);
    expect(screen.answer(one)).toBeUndefined();
  });

  it('knows an XInput pad by the device Windows makes for it, while the two are linked', () => {
    // Chrome on Windows reads a wired Xbox pad as an XInput pad, with no ids and no name, and
    // WebHID opens the device Windows makes for every Xbox pad on its driver.
    const base = {
      bus: 'unknown',
      buttons: [{ id: 'south', raw: 'B0' }],
      axes: [],
      capabilities: { buttonChanges: { kind: 'complete' }, reportRate: 'none' }
    } as const;
    const xinput: DeviceInfo = {
      ...base,
      id: 'gamepad:0',
      source: 'gamepad',
      key: 'unknown',
      reported: {
        id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)',
        mapping: 'standard',
        buttons: 17,
        axes: 4,
        xinput: true
      }
    };
    const windows: DeviceInfo = {
      ...base,
      id: 'webhid:0',
      source: 'webhid',
      key: '045e:02ff',
      vendor: 0x045e,
      product: 0x02ff,
      name: 'Controller (Xbox One For Windows)'
    };
    const state: DeviceState = { t: 0, held: [], axes: [], changeCount: 0 };
    const controllers = new Controllers();
    controllers.connected(xinput, state);
    const shared = { id: '045e:02ff', copied: true as const };
    const xbox = (name: string) => ({
      brand: 'Microsoft',
      name,
      family: 'xbox-one' as const,
      ids: [shared]
    });
    const screen = new Screen(controllers);
    screen.models = new ModelList({
      format: 1,
      sources: {},
      makers: {},
      ids: { '045e:02ff': { family: 'xbox-one', name: 'Xbox One Controller', copied: true } },
      hints: [],
      generic: [],
      prefixes: [],
      models: {
        'microsoft-xbox-one-controller': xbox('Xbox One Wireless Controller'),
        'microsoft-xbox-wireless-controller': xbox('Xbox Wireless Controller')
      },
      records: ''
    });
    const storage = memory();

    // Alone, it is known by itself: nothing to find a model by.
    expect(screen.knownBy(xinput)).toBe(xinput);
    expect(screen.recognise(xinput).candidates).toEqual([]);

    // Linked, it is known by that device: its models are asked about, and the answer, the layout
    // and the source chosen through either reading are kept by that device's key, for both.
    controllers.connected(windows, state);
    expect(screen.knownBy(xinput)).toEqual(windows);
    expect(screen.recognise(xinput).candidates.map((m) => m.id)).toEqual([
      'microsoft-xbox-one-controller',
      'microsoft-xbox-wireless-controller'
    ]);
    screen.setAnswer(xinput, 'microsoft-xbox-wireless-controller', storage);
    expect(screen.answer(windows)).toBe('microsoft-xbox-wireless-controller');
    expect(screen.drawn(xinput).skin).toBe('xbox-series');
    expect(screen.drawn(windows).skin).toBe('xbox-series');
    expect(JSON.parse(storage.map.get(DRAWN_KEY)!)).toEqual({
      '045e:02ff': { model: 'microsoft-xbox-wireless-controller', name: windows.name }
    });
    screen.setSource(xinput, 'gamepad', controllers, storage);
    expect(screen.sources).toEqual({ '045e:02ff': 'gamepad' });

    // Once the device goes, it is known by itself again.
    controllers.disconnected('webhid:0', 0);
    expect(screen.knownBy(xinput)).toBe(xinput);
    expect(screen.answer(xinput)).toBeUndefined();
  });

  it('keeps only layouts and label sets that exist', () => {
    const stored = JSON.stringify({
      a: { layout: 'arcade', labels: 'sega' },
      b: { layout: 'wheel' },
      c: 'pad',
      d: { model: 'sony-dualsense', name: 'DualSense Wireless Controller' },
      e: { model: '../elsewhere' },
      f: { layout: 'pad', name: 'Controller' },
      g: { model: 'none', name: 3 }
    });
    expect(readChoices(stored)).toEqual({
      a: { layout: 'arcade' },
      d: { model: 'sony-dualsense', name: 'DualSense Wireless Controller' },
      f: { layout: 'pad' },
      g: { model: 'none' }
    });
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

describe('Screen, the Raw panel', () => {
  it('starts hidden by default, keeps its width as dragged, and reads it back past invalid values', () => {
    const storage = memory();
    const screen = new Screen();
    expect([screen.panelOpen, screen.panelWidth]).toEqual([false, undefined]);
    screen.panelWidth = 420;
    screen.keepPanel(storage);
    expect(JSON.parse(storage.map.get(PANEL_KEY)!)).toEqual({ width: 420 });
    const again = new Screen();
    again.restore(storage);
    expect(again.panelWidth).toBe(420);
    // Its own width again.
    again.panelWidth = undefined;
    again.keepPanel(storage);
    const third = new Screen();
    third.restore(storage);
    expect(third.panelWidth).toBeUndefined();
    // Anything else stored there is passed over.
    const odd = new Screen();
    odd.restore(memory({ [PANEL_KEY]: JSON.stringify({ width: 'wide' }) }));
    expect(odd.panelWidth).toBeUndefined();
  });

  it('auto-opens Raw when entering Focus mode on desktop and restores it on exit', () => {
    const screen = new Screen();
    expect(screen.panelOpen).toBe(false);
    screen.setFocusMode(true, true);
    expect(screen.focusMode).toBe(true);
    expect(screen.panelOpen).toBe(true);
    // Exiting restores the prior hidden state.
    screen.setFocusMode(false, true);
    expect(screen.focusMode).toBe(false);
    expect(screen.panelOpen).toBe(false);
    // If Raw was already open before Focus mode, exiting keeps it open.
    screen.panelOpen = true;
    screen.setFocusMode(true, true);
    screen.panelOpen = false;
    screen.setFocusMode(false, true);
    expect(screen.panelOpen).toBe(true);
  });
});
