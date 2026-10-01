import { describe, expect, it } from 'vitest';
import type { DeviceInfo, DeviceState } from '$lib/input/contract';
import { Controller } from '$lib/input/controllers.svelte';
import { ModelList, NONE } from '$lib/model/models';
import { DRAWN_KEY, QUIET_US, Screen, VIEW_KEY, readChoices } from './screen-state.svelte';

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
    setItem: (key: string, value: string) => void map.set(key, value)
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

  it('takes no input from a controller the view does not show', () => {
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

describe('Screen, the view', () => {
  it('shows WebHID’s pads in Advanced and every other source’s in Standard', () => {
    const screen = new Screen();
    const pad = device('gamepad:0');
    const keyboard = device('keyboard:1', { source: 'keyboard', keyboard: true, key: 'keyboard' });
    const hid = device('webhid:0', { source: 'webhid' });
    expect(screen.shownOf([pad, hid, keyboard])).toEqual([pad, keyboard]);
    screen.setView('advanced', memory());
    expect(screen.shownOf([pad, hid, keyboard])).toEqual([hid]);
  });

  it('is remembered in this browser', () => {
    const storage = memory();
    const screen = new Screen();
    screen.setView('advanced', storage);
    expect(storage.map.get(VIEW_KEY)).toBe('advanced');
    const again = new Screen();
    again.restore(storage);
    expect(again.view).toBe('advanced');
    expect(new Screen().view).toBe('standard');
  });

  it('chooses within the view it switches to, and ends All there with fewer than two', () => {
    const screen = new Screen();
    const [a, b] = [device('gamepad:0'), device('gamepad:1')];
    const hid = device('webhid:0', { source: 'webhid' });
    const all = [a, b, hid];
    screen.sync(all, screen.shownOf(all));
    screen.choose('gamepad:1');
    screen.showAll();
    screen.setView('advanced', memory());
    screen.sync(all, screen.shownOf(all));
    expect(screen.chosen).toBe('webhid:0');
    expect(screen.all).toBe(false);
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
    expect(screen.tab).toBe('controller');
    expect(screen.part).toBe('identity');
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
