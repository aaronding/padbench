import { describe, expect, it, vi } from 'vitest';
import { STILL_US } from '$lib/model/rest';
import type { DeviceInfo, DeviceState } from './contract';
import { Controllers, HIDDEN_NOTICE_US } from './controllers.svelte';

// A pad with one trigger, 0 at rest and 255 fully pulled.
const info: DeviceInfo = {
  id: 'engine:test:1',
  source: 'engine',
  key: 'unknown',
  bus: 'unknown',
  buttons: [{ id: 'south', raw: '0x1000' }],
  axes: [{ id: 'left_trigger', raw: 'bLeftTrigger', min: 0, max: 255, center: 0, inverted: false }],
  capabilities: { buttonChanges: { kind: 'complete' }, reportRate: 'none' }
};

const at = (t: number, trigger: number): DeviceState => ({
  t,
  held: [],
  axes: [trigger],
  changeCount: 0
});

// 128 is past the press point, 31 between the release and press points.
describe('Controllers, a trigger across a new state', () => {
  it('keeps a pressed trigger resting between the thresholds pressed', () => {
    const controllers = new Controllers();
    controllers.connected(info, at(0, 128));
    expect(controllers.devices[0].triggers[0]).toBe(true);
    controllers.changed(info, at(100, 31));
    expect(controllers.devices[0].triggers[0]).toBe(true);
  });

  it('reads a state after lost input as it is', () => {
    const controllers = new Controllers();
    controllers.connected(info, at(0, 128));
    // Everything between was lost: the trigger may have been let go and touched again.
    controllers.gap({ device: info.id, from: 0, to: 100, lost: 'all' });
    controllers.changed(info, at(100, 31));
    expect(controllers.devices[0].triggers[0]).toBe(false);
  });

  it('reads a state after lost axis rows as it is too, since they may hold its crossings', () => {
    const controllers = new Controllers();
    controllers.connected(info, at(0, 128));
    controllers.gap({ device: info.id, from: 0, to: 100, lost: 'axes' });
    controllers.changed(info, at(100, 31));
    expect(controllers.devices[0].triggers[0]).toBe(false);
  });
});

// The axes readout draws whatever `axes` holds, so every way a value arrives must land there.
describe('Controllers, the latest axis values', () => {
  it('takes them from the connected state, then each batch, then a new state', () => {
    const controllers = new Controllers();
    controllers.connected(info, at(0, 12));
    const controller = controllers.devices[0];
    expect(controller.axes).toEqual([12]);

    controllers.input({
      device: info.id,
      firstChange: 0,
      buttons: [],
      axes: [
        [10, 40],
        [20, 255]
      ]
    });
    expect(controller.axes).toEqual([255]);

    // A batch of button changes alone leaves the axes where they were.
    controllers.input({ device: info.id, firstChange: 0, buttons: [[30, 0, 1]], axes: [] });
    expect(controller.axes).toEqual([255]);

    controllers.changed(info, at(40, 7));
    expect(controller.axes).toEqual([7]);
  });
});

// The debugging details show how many rows arrive, to compare the thinned stream with the full one.
describe('Controllers, samples received', () => {
  const still = (from: number, count: number, step: number): number[][] =>
    Array.from({ length: count }, (_, i) => [from + i * step, 0]);
  const rows = (controllers: Controllers, axes: number[][]) =>
    controllers.input({ device: info.id, firstChange: 0, buttons: [], axes });

  it('counts the rows of each second by their times, across batches', () => {
    const controllers = new Controllers();
    controllers.connected(info, at(0, 0));
    const controller = controllers.devices[0];
    rows(controllers, still(0, 150, 4000));
    expect(controller.samples).toBeUndefined();
    // The 251st row, a second after the first, closes the second: 250 rows in it.
    rows(controllers, still(600_000, 101, 4000));
    expect(controller.samples).toBe(250);
  });

  it('counts afresh after a new state, such as a new stream, and keeps the last count till then', () => {
    const controllers = new Controllers();
    controllers.connected(info, at(0, 0));
    const controller = controllers.devices[0];
    rows(controllers, still(0, 251, 4000));
    controllers.changed({ ...info, stream: 'full' }, at(1_000_500, 0));
    expect(controller.samples).toBe(250);
    rows(controllers, still(1_001_000, 1001, 1000));
    expect(controller.samples).toBe(1000);
  });
});

describe('Controllers, touch, motion and battery', () => {
  const extras: DeviceInfo = {
    ...info,
    touch: { raw: '[32]-[39]', contacts: 2, width: 1920, height: 1080 },
    motion: { raw: '[15]-[26]', gyroRange: 2000, accelRange: 4 },
    battery: { raw: '[52]', max: 10 },
    capabilities: { ...info.capabilities, touch: 'read', motion: 'read', battery: 'read' }
  };
  const state = (t: number): DeviceState => ({
    ...at(t, 0),
    touch: [-1, 0, 0, -1, 0, 0],
    motion: [0, 0, 0, 0, 8192, 0],
    battery: { level: 5, status: 'discharging' }
  });

  it('keeps the latest of each from the state, then each batch, and counts motion rows', () => {
    const controllers = new Controllers();
    controllers.connected(extras, state(0));
    const controller = controllers.devices[0];
    expect(controller.touch).toEqual([-1, 0, 0, -1, 0, 0]);
    expect(controller.battery).toEqual({ level: 5, status: 'discharging' });

    const motion = Array.from({ length: 251 }, (_, i) => [i * 4000, i, 0, 0, 0, 8192, 0]);
    controllers.input({
      device: info.id,
      firstChange: 0,
      buttons: [],
      axes: [],
      touch: [
        [100, 4, 960, 540, -1, 0, 0],
        [200, 4, 961, 540, -1, 0, 0]
      ],
      motion,
      battery: { t: 300, level: 6, status: 'charging' }
    });
    expect(controller.touch).toEqual([4, 961, 540, -1, 0, 0]);
    expect(controller.motion).toEqual([250, 0, 0, 0, 8192, 0]);
    expect(controller.battery).toEqual({ level: 6, status: 'charging' });
    expect(controller.motionSamples).toBe(250);
    // Axis rows are counted on their own: none came.
    expect(controller.samples).toBeUndefined();

    // A batch without them changes none of them.
    controllers.input({ device: info.id, firstChange: 0, buttons: [], axes: [] });
    expect(controller.touch).toEqual([4, 961, 540, -1, 0, 0]);
    expect(controller.battery).toEqual({ level: 6, status: 'charging' });

    // A new state replaces them, and a description without them clears them.
    controllers.changed(info, at(2_000_000, 0));
    expect([controller.touch, controller.motion, controller.battery]).toEqual([
      undefined,
      undefined,
      undefined
    ]);
  });
});

// The page runs the Gamepad API and WebHID at once, so each source keeps its own status.
describe('Controllers, several sources at once', () => {
  it('keeps each source status by kind', () => {
    const controllers = new Controllers();
    controllers.status('gamepad', 'live');
    controllers.status('webhid', 'starting');
    controllers.status('webhid', 'live');
    expect(controllers.sources).toEqual({ gamepad: 'live', webhid: 'live' });
  });

  it('keeps as the highest rate one kept for two readings in a row', () => {
    const controllers = new Controllers();
    controllers.connected(info, at(0, 0));
    const controller = controllers.devices[0];
    const rate = {
      device: info.id,
      t: 1_000_000,
      kind: 'state_changes' as const,
      windowUs: 1_000_000
    };
    controllers.rate({ ...rate, hz: 250 });
    // One reading alone sets none.
    expect(controller.rateHighest).toBeUndefined();
    for (const hz of [1000, 250, 1000, 1000, 250]) controllers.rate({ ...rate, hz });
    expect(controller.rateHighest).toBe(1000);
    // A count that jumps for one reading, as a 1 kHz pad's once did to 4,000, is not taken for it.
    for (const hz of [4000, 1000]) controllers.rate({ ...rate, hz });
    expect(controller.rateHighest).toBe(1000);
  });

  it('keeps each controller rate, and its latest raw report of each id', () => {
    const controllers = new Controllers();
    controllers.connected(info, at(0, 0));
    const controller = controllers.devices[0];
    const rate = { device: info.id, t: 1_000_000, hz: 250, kind: 'reports', windowUs: 1_000_000 };
    controllers.rate({ ...rate, kind: 'reports' });
    expect(controller.rate).toEqual(rate);

    const view = (byte: number) => new DataView(new Uint8Array([byte]).buffer);
    const [first, second, other] = [view(1), view(2), view(3)];
    controllers.input({
      device: info.id,
      firstChange: 0,
      buttons: [],
      axes: [],
      reports: [
        { t: 10, id: 1, data: first },
        { t: 15, id: 2, data: other },
        { t: 20, id: 1, data: second }
      ]
    });
    expect(controller.reports).toEqual(
      new Map([
        [1, { t: 20, id: 1, data: second }],
        [2, { t: 15, id: 2, data: other }]
      ])
    );

    // A batch without reports, as the Gamepad API's are, keeps them.
    controllers.input({ device: info.id, firstChange: 0, buttons: [], axes: [[30, 5]] });
    expect(controller.reports.get(1)?.t).toBe(20);

    // A new description, such as a pad switched to its full reports, starts them again.
    controllers.changed(info, at(40, 0));
    expect(controller.reports.size).toBe(0);
  });
});

// Numbers tell apart pads one source sees under one name. A pad read by two sources must not
// become "2" through the second, though numbers do not link pads across sources.
describe('Controllers, numbering pads of one name', () => {
  const pad = (id: string, source: DeviceInfo['source']): DeviceInfo => ({
    ...info,
    id,
    source,
    name: 'DualSense Wireless Controller'
  });

  it('numbers within a source, not across sources', () => {
    const controllers = new Controllers();
    controllers.connected(pad('gamepad:0', 'gamepad'), at(0, 0));
    controllers.connected(pad('webhid:0', 'webhid'), at(0, 0));
    const [viaGamepad, viaWebHid] = controllers.devices;
    expect([viaGamepad.number, viaWebHid.number]).toEqual([1, 1]);
    expect(controllers.numbered(viaGamepad)).toBe(false);
    expect(controllers.numbered(viaWebHid)).toBe(false);

    controllers.connected(pad('gamepad:1', 'gamepad'), at(0, 0));
    expect(controllers.devices[2].number).toBe(2);
    expect(controllers.numbered(viaGamepad)).toBe(true);
    expect(controllers.numbered(viaWebHid)).toBe(false);
  });
});

// One pad read by the Gamepad API and WebHID is two controllers, which both see its presses.
describe('Controllers, the details sequence', () => {
  const pad = (id: string, source: DeviceInfo['source']): DeviceInfo => ({
    ...info,
    id,
    source,
    buttons: (['south', 'east', 'west', 'north'] as const).map((b) => ({ id: b }))
  });
  const SEQUENCE = [0, 1, 2, 3, 3, 1, 0];

  /** Presses the sequence on a controller, 100 ms a press from `start`, in microseconds. */
  function enter(controllers: Controllers, device: string, start: number): void {
    SEQUENCE.forEach((index, i) => {
      const t = start + i * 100_000;
      controllers.input({ device, firstChange: 0, buttons: [[t, index, 1]], axes: [] });
      controllers.input({ device, firstChange: 0, buttons: [[t + 50_000, index, 0]], axes: [] });
    });
  }

  it('toggles once for a sequence two sources both see', () => {
    const controllers = new Controllers();
    controllers.connected(pad('gamepad:0', 'gamepad'), at(0, 0));
    controllers.connected(pad('webhid:0', 'webhid'), at(0, 0));
    enter(controllers, 'webhid:0', 1_000_000);
    // The Gamepad API sees the same presses a frame later.
    enter(controllers, 'gamepad:0', 1_016_000);
    expect(controllers.details).toBe(true);
  });

  it('still toggles again when the same pad enters it again', () => {
    const controllers = new Controllers();
    controllers.connected(pad('gamepad:0', 'gamepad'), at(0, 0));
    enter(controllers, 'gamepad:0', 1_000_000);
    enter(controllers, 'gamepad:0', 1_800_000);
    expect(controllers.details).toBe(false);
  });
});

describe('Controllers, the latest input', () => {
  /** The pad above with a left stick too, from -32768 to 32767. */
  const stick: DeviceInfo = {
    ...info,
    axes: [
      ...info.axes,
      { id: 'leftx', raw: 'sThumbLX', min: -32768, max: 32767, center: 0, inverted: false },
      { id: 'lefty', raw: 'sThumbLY', min: -32768, max: 32767, center: 0, inverted: false }
    ]
  };
  /** An axis row at `t`: the trigger, then the stick's x and y, as fractions of their travel. */
  const row = (t: number, trigger: number, x: number, y = 0): [number, ...number[]] => [
    t,
    Math.round(trigger * 255),
    Math.round(x * 32767),
    Math.round(y * 32767)
  ];

  it('names the controller last pressed, and not one only released', () => {
    const controllers = new Controllers();
    controllers.connected(info, at(0, 0));
    expect(controllers.lastInput).toBeUndefined();
    controllers.input({ device: info.id, firstChange: 0, buttons: [[40, 0, 1]], axes: [] });
    const first = controllers.lastInput;
    expect(first).toEqual({ device: info.id, t: 40 });
    expect(controllers.devices[0].lastInput).toBe(40);
    controllers.input({ device: info.id, firstChange: 1, buttons: [[50, 0, 0]], axes: [] });
    expect(controllers.lastInput).toBe(first);
    // Pressed again: new input, even of the same controller.
    controllers.input({ device: info.id, firstChange: 2, buttons: [[60, 0, 1]], axes: [] });
    expect(controllers.lastInput).toEqual({ device: info.id, t: 60 });
    expect(controllers.lastInput).not.toBe(first);
  });

  it('takes a stick or trigger past a quarter of its travel as input, as it goes past', () => {
    const controllers = new Controllers();
    controllers.connected(stick, { t: 0, held: [], axes: [0, 0, 0], changeCount: 0 });
    const move = (rows: [number, ...number[]][]) =>
      controllers.input({ device: info.id, firstChange: 0, buttons: [], axes: rows });
    // Drift, and a push short of a quarter, are no input.
    move([row(10, 0, 0.08), row(20, 0, 0.2, 0.1)]);
    expect(controllers.lastInput).toBeUndefined();
    // Past a quarter, along a diagonal whose axes each stay short of it.
    move([row(30, 0, 0.2, 0.2)]);
    expect(controllers.lastInput).toEqual({ device: info.id, t: 30 });
    // Held there, it is no new input; back and past again, it is.
    move([row(40, 0, 0.3, 0.3)]);
    expect(controllers.lastInput?.t).toBe(30);
    move([row(50, 0, 0, 0), row(60, 0, -0.9, 0)]);
    expect(controllers.lastInput?.t).toBe(60);
    // A trigger pulled past a quarter.
    move([row(70, 0.1, 0), row(80, 0.5, 0)]);
    expect(controllers.lastInput?.t).toBe(80);
  });

  it('takes a stick resting past a quarter as it connects for no input', () => {
    const controllers = new Controllers();
    const resting = { t: 0, held: [], axes: [0, 9830, 0], changeCount: 0 };
    controllers.connected(stick, resting);
    controllers.input({
      device: info.id,
      firstChange: 0,
      buttons: [],
      axes: [row(10, 0, 0.31), row(20, 0, 0.29)]
    });
    expect(controllers.lastInput).toBeUndefined();
  });
});

describe('Controllers, what is measured as the pad is used', () => {
  // A pad with a button, a trigger and a left stick, read through the engine.
  const pad: DeviceInfo = {
    ...info,
    axes: [
      ...info.axes,
      { id: 'leftx', raw: 'sThumbLX', min: -32768, max: 32767, center: 0, inverted: false },
      { id: 'lefty', raw: 'sThumbLY', min: -32768, max: 32767, center: 0, inverted: false }
    ]
  };
  const still: DeviceState = { t: 0, held: [], axes: [0, 0, 0], changeCount: 0 };

  it('counts presses of buttons and triggers, and a bounce, and moves the version on', () => {
    const controllers = new Controllers();
    controllers.connected(pad, still);
    const controller = controllers.devices[0];
    controllers.input({
      device: pad.id,
      firstChange: 0,
      buttons: [
        [1_000, 0, 1],
        [50_000, 0, 0],
        [54_000, 0, 1]
      ],
      axes: [
        [60_000, 200, 0, 0],
        [70_000, 0, 0, 0]
      ]
    });
    expect(controller.stats.presses.get('south')).toBe(2);
    expect(controller.stats.presses.get('left_trigger')).toBe(1);
    expect(controller.stats.chatter).toEqual([{ control: 'south', gapUs: 4_000, t: 54_000 }]);
    expect(controller.stats.shortest.get('south')).toBe(49_000);
    expect(controller.stats.shortest.get('left_trigger')).toBe(10_000);
    // Three presses, and two releases that each made a shortest press.
    expect(controller.version).toBe(5);
  });

  it('traces each stick and each axis from every row', () => {
    const controllers = new Controllers();
    controllers.connected(pad, still);
    const controller = controllers.devices[0];
    controllers.input({
      device: pad.id,
      firstChange: 0,
      buttons: [],
      axes: [
        [1_000, 0, 32767, 0],
        [2_000, 0, 0, 0]
      ]
    });
    expect(controller.stats.left.covered()).toBeGreaterThan(0);
    expect(controller.stats.left.drift(2_000 + STILL_US + 100_000)).toBe(0);
    expect(controller.stats.high[1]).toBe(1);
    expect(controller.stats.low[1]).toBe(0);
  });
});

describe('Controllers, the SOCD check', () => {
  // A leverless board through the engine: an attack button and the d-pad, in the standard order.
  const board: DeviceInfo = {
    ...info,
    buttons: (['south', 'dpad_up', 'dpad_down', 'dpad_left', 'dpad_right'] as const).map((id) => ({
      id,
      raw: id
    })),
    axes: []
  };
  const still: DeviceState = { t: 0, held: [], axes: [], changeCount: 0 };
  const [SOUTH, , , LEFT, RIGHT] = [0, 1, 2, 3, 4];

  it('reads a report that swaps one direction for the other as never both', () => {
    const controllers = new Controllers();
    controllers.connected(board, still);
    const { socd } = controllers.devices[0];
    // Right let go of and left pressed in one report, handed over left first.
    controllers.input({
      device: board.id,
      firstChange: 0,
      buttons: [
        [1_000, RIGHT, 1],
        [2_000, LEFT, 1],
        [2_000, RIGHT, 0]
      ],
      axes: []
    });
    expect(socd.pairs.horizontal.together).toBe(0);
    controllers.input({ device: board.id, firstChange: 3, buttons: [[3_000, RIGHT, 1]], axes: [] });
    expect(socd.pairs.horizontal.together).toBe(1);
  });

  it('reads a marker with the directions its report brought, whatever their order in it', () => {
    const controllers = new Controllers();
    controllers.connected(board, still);
    const controller = controllers.devices[0];
    controller.checkSocd();
    // Left pressed on its own in the marker's report, handed over after it.
    controllers.input({
      device: board.id,
      firstChange: 0,
      buttons: [
        [1_000, SOUTH, 1],
        [1_000, LEFT, 1]
      ],
      axes: []
    });
    expect(controller.socd.retry).toBeUndefined();
    expect(controller.socd.step).toBe(1);
  });
});

describe('Controllers, a page hidden while the browser stopped reporting', () => {
  it('keeps the latest hidden time long enough to say so, until it is dismissed', () => {
    const controllers = new Controllers();
    controllers.connected(info, at(0, 0));
    const controller = controllers.devices[0];
    const hidden = (from: number, to: number) =>
      controllers.gap({ device: info.id, from, to, lost: 'all', cause: 'hidden' });
    // A quick switch away and back, and a gap of another cause, say nothing.
    hidden(1_000_000, 1_000_000 + HIDDEN_NOTICE_US - 1);
    controllers.gap({ device: info.id, from: 3_000_000, to: 9_000_000, lost: 'all' });
    expect(controller.hidden).toBeUndefined();
    hidden(10_000_000, 15_000_000);
    expect(controller.hidden).toEqual({ from: 10_000_000, to: 15_000_000, cause: 'hidden' });
    // Safari's window out of focus says so too.
    controllers.gap({ device: info.id, from: 20e6, to: 23e6, lost: 'all', cause: 'unfocused' });
    expect(controller.hidden).toEqual({ from: 20e6, to: 23e6, cause: 'unfocused' });
    controllers.dismissHidden();
    expect(controller.hidden).toBeUndefined();
  });
});

// A pad read through both the Gamepad API and WebHID shows once, through the source chosen for it,
// so its two readings must be known as one pad (docs/plan.md, WebHID: opt-in, pad by pad).
describe('Controllers, linking a pad’s two readings', () => {
  const reading = (id: string, extra: Partial<DeviceInfo> = {}): DeviceInfo => ({
    ...info,
    id,
    source: id.startsWith('webhid') ? 'webhid' : 'gamepad',
    key: '054c:0ce6',
    vendor: 0x054c,
    product: 0x0ce6,
    ...extra
  });
  const press = (controllers: Controllers, device: string, t: number) =>
    controllers.input({ device, firstChange: 0, buttons: [[t, 0, 1]], axes: [] });
  const linked = (controllers: Controllers, id: string) => {
    const controller = controllers.devices.find((c) => c.info.id === id)!;
    return controllers.linkOf(controller)?.info.id;
  };

  it('links them by their ids while one pad has them', () => {
    const controllers = new Controllers();
    controllers.connected(reading('gamepad:0'), at(0, 0));
    controllers.connected(reading('webhid:0'), at(0, 0));
    expect(linked(controllers, 'gamepad:0')).toBe('webhid:0');
    expect(linked(controllers, 'webhid:0')).toBe('gamepad:0');
  });

  it('keeps that link when another pad with the same ids comes', () => {
    const controllers = new Controllers();
    controllers.connected(reading('gamepad:0'), at(0, 0));
    controllers.connected(reading('webhid:0'), at(0, 0));
    controllers.connected(reading('gamepad:1'), at(0, 0));
    controllers.connected(reading('webhid:1'), at(0, 0));
    expect(linked(controllers, 'gamepad:0')).toBe('webhid:0');
    expect(linked(controllers, 'gamepad:1')).toBeUndefined();
    expect(controllers.heldBack(controllers.devices[3])).toBe(true);
  });

  it('links two pads that share their ids by a press of one control seen through both', () => {
    const controllers = new Controllers();
    for (const id of ['gamepad:0', 'gamepad:1', 'webhid:0', 'webhid:1']) {
      controllers.connected(reading(id), at(0, 0));
    }
    expect(linked(controllers, 'gamepad:1')).toBeUndefined();
    expect(controllers.matchesOthers(controllers.devices[1])).toBe(true);
    // WebHID sees the press first; the Gamepad API, over Bluetooth, well after.
    press(controllers, 'webhid:1', 1_000_000);
    press(controllers, 'gamepad:1', 1_180_000);
    expect(linked(controllers, 'gamepad:1')).toBe('webhid:1');
    expect(linked(controllers, 'webhid:1')).toBe('gamepad:1');
    // The other pad is then the only one of each left, but stays unlinked until it is pressed.
    expect(controllers.links['gamepad:0']).toBeUndefined();
  });

  it('never links two pads used at once, another control, nor presses too far apart', () => {
    const controllers = new Controllers();
    const two = {
      buttons: [
        { id: 'south', raw: 'B0' },
        { id: 'east', raw: 'B1' }
      ]
    } as const;
    for (const id of ['gamepad:0', 'gamepad:1', 'webhid:0', 'webhid:1']) {
      controllers.connected(reading(id, two), at(0, 0));
    }
    press(controllers, 'webhid:0', 1_000_000);
    press(controllers, 'webhid:1', 1_010_000);
    press(controllers, 'gamepad:0', 1_020_000);
    expect(linked(controllers, 'gamepad:0')).toBeUndefined();
    controllers.input({
      device: 'webhid:1',
      firstChange: 1,
      buttons: [[2_000_000, 1, 1]],
      axes: []
    });
    press(controllers, 'gamepad:1', 2_000_000);
    expect(linked(controllers, 'gamepad:1')).toBeUndefined();
    press(controllers, 'gamepad:1', 3_000_000);
    press(controllers, 'webhid:1', 3_300_000);
    expect(linked(controllers, 'gamepad:1')).toBeUndefined();
  });

  it('mends a link its ids made between two pads, once a press shows which is which', () => {
    const controllers = new Controllers();
    // One pad listed by the Gamepad API, the other approved for WebHID: their ids link them.
    controllers.connected(reading('gamepad:0'), at(0, 0));
    controllers.connected(reading('webhid:1'), at(0, 0));
    expect(linked(controllers, 'gamepad:0')).toBe('webhid:1');
    // The second pad joins the Gamepad API when it is pressed, and its next press shows its
    // WebHID reading is the one the first was linked to.
    controllers.connected(reading('gamepad:1'), at(0, 0));
    press(controllers, 'webhid:1', 1_000_000);
    press(controllers, 'gamepad:1', 1_008_000);
    expect(linked(controllers, 'gamepad:1')).toBe('webhid:1');
    expect(linked(controllers, 'gamepad:0')).toBeUndefined();
  });

  it('forgets a link when either reading goes', () => {
    const controllers = new Controllers();
    for (const id of ['gamepad:0', 'gamepad:1', 'webhid:0', 'webhid:1']) {
      controllers.connected(reading(id), at(0, 0));
    }
    press(controllers, 'gamepad:0', 1_000_000);
    press(controllers, 'webhid:0', 1_004_000);
    expect(linked(controllers, 'gamepad:0')).toBe('webhid:0');
    controllers.disconnected('webhid:0', 2_000_000);
    expect(controllers.links).toEqual({});
  });

  it('holds back no WebHID reading the Gamepad API does not read', () => {
    const controllers = new Controllers();
    controllers.connected(reading('webhid:0'), at(0, 0));
    expect(controllers.heldBack(controllers.devices[0])).toBe(false);
    expect(linked(controllers, 'webhid:0')).toBeUndefined();
  });
});

describe('Controllers, whether the Gamepad API follows a switched pad', () => {
  const reduced = {
    touch: 'after_switch',
    motion: 'after_switch',
    battery: 'after_switch'
  } as const;
  const full = { touch: 'read', motion: 'read', battery: 'read' } as const;
  const reading = (id: string, extras: Partial<DeviceInfo['capabilities']> = {}): DeviceInfo => ({
    ...info,
    id,
    source: id.startsWith('webhid') ? 'webhid' : 'gamepad',
    key: '054c:0ce6',
    vendor: 0x054c,
    product: 0x0ce6,
    capabilities: { ...info.capabilities, ...extras }
  });
  const press = (controllers: Controllers, device: string, t: number) =>
    controllers.input({ device, firstChange: 0, buttons: [[t, 0, 1]], axes: [] });

  /** A Bluetooth DualSense read through both, its WebHID reading in its reduced report. */
  function pad() {
    const controllers = new Controllers();
    controllers.connected(reading('gamepad:0'), at(0, 0));
    controllers.connected(reading('webhid:0', reduced), at(0, 0));
    return { controllers, hid: controllers.devices[1] };
  }

  it('counts, from the switch, the presses the Gamepad API saw too and those it did not', () => {
    vi.useFakeTimers();
    try {
      const { controllers, hid } = pad();
      // Before the switch, nothing is counted.
      press(controllers, 'webhid:0', 500_000);
      press(controllers, 'gamepad:0', 505_000);
      expect(hid.following).toBeUndefined();
      controllers.changed(reading('webhid:0', full), at(1_000_000, 0));
      expect(hid.following).toEqual({ since: 1_000_000, followed: 0, missed: 0 });
      // Seen through both, the Gamepad API's after WebHID's, or before it.
      press(controllers, 'webhid:0', 2_000_000);
      press(controllers, 'gamepad:0', 2_010_000);
      press(controllers, 'gamepad:0', 3_000_000);
      press(controllers, 'webhid:0', 3_004_000);
      expect(hid.following).toEqual({ since: 1_000_000, followed: 2, missed: 0 });
      // Seen through WebHID alone: missed once a quarter of a second has gone.
      press(controllers, 'webhid:0', 4_000_000);
      vi.advanceTimersByTime(249);
      expect(hid.following?.missed).toBe(0);
      vi.advanceTimersByTime(1);
      expect(hid.following).toEqual({ since: 1_000_000, followed: 2, missed: 1 });
      expect(hid.delays).toEqual([5_000, 10_000, -4_000]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('counts nothing for a pad that came in its full report, or another change of its controls', () => {
    const controllers = new Controllers();
    controllers.connected(reading('gamepad:0'), at(0, 0));
    controllers.connected(reading('webhid:0', full), at(0, 0));
    controllers.changed(reading('webhid:0', full), at(1_000_000, 0));
    expect(controllers.devices[1].following).toBeUndefined();
  });
});
