import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STILL_US } from '$lib/model/rest';
import { FightGame } from '$lib/model/fight/game';
import { MotionInput } from '$lib/model/motions';
import type { DeviceInfo, DeviceState } from './contract';
import { BRIEF_TOUCH_MS, Controllers, HIDDEN_NOTICE_US, RETURN_MS } from './controllers.svelte';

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

// The Raw tab shows how many rows arrive, to compare the thinned stream with the full one.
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
describe('Controllers, touch sensors', () => {
  const sensing: DeviceInfo = {
    ...info,
    capsense: { raw: '[3].4-[4].5', sensors: ['left_stick', 'right_stick', 'left_grip'] },
    capabilities: { ...info.capabilities, capsense: 'read' }
  };
  const touched = (rows: [number, number][]) => ({
    device: info.id,
    firstChange: 0,
    buttons: [],
    axes: [],
    capsense: rows
  });
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps those touched now, and shows a touch let go within one batch for a moment', () => {
    const controllers = new Controllers();
    controllers.connected(sensing, { ...at(0, 0), capsense: 0b100 });
    const controller = controllers.devices[0];
    expect([controller.capsense, controller.capsenseShown]).toEqual([0b100, 0b100]);

    // The left stick's top touched and let go within one batch, the grip let go with it: what
    // the pad says now is nothing touched, and the tap shows for a moment, the grip not.
    controllers.input(
      touched([
        [100, 0b101],
        [200, 0b000]
      ])
    );
    expect([controller.capsense, controller.capsenseShown]).toEqual([0b000, 0b001]);
    // A touch that stays shows beside it, and the tap goes in its time.
    controllers.input(touched([[300, 0b010]]));
    expect([controller.capsense, controller.capsenseShown]).toEqual([0b010, 0b011]);
    vi.advanceTimersByTime(BRIEF_TOUCH_MS);
    expect([controller.capsense, controller.capsenseShown]).toEqual([0b010, 0b010]);

    // Two sensors tapped 100 ms apart: each lets go in its own time, the first not held by the
    // second.
    controllers.input(
      touched([
        [310, 0b011],
        [320, 0b010]
      ])
    );
    expect(controller.capsenseShown).toBe(0b011);
    vi.advanceTimersByTime(100);
    controllers.input(
      touched([
        [330, 0b110],
        [340, 0b010]
      ])
    );
    expect(controller.capsenseShown).toBe(0b111);
    vi.advanceTimersByTime(BRIEF_TOUCH_MS - 100);
    expect(controller.capsenseShown).toBe(0b110);
    vi.advanceTimersByTime(100);
    expect(controller.capsenseShown).toBe(0b010);

    // A new state replaces both at once.
    controllers.input(
      touched([
        [400, 0b110],
        [500, 0b010]
      ])
    );
    controllers.changed(sensing, { ...at(1_000, 0), capsense: 0 });
    expect([controller.capsense, controller.capsenseShown]).toEqual([0, 0]);
    vi.advanceTimersByTime(BRIEF_TOUCH_MS);
    expect(controller.capsenseShown).toBe(0);
  });
});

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
    expect(controller.stats.timed.get('south')?.map(({ us }) => us)).toEqual([49_000]);
    expect(controller.stats.timed.get('left_trigger')?.map(({ us }) => us)).toEqual([10_000]);
    // Three presses, and two releases that each timed a press.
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

  it('takes a stick where a new state puts it, as one its map names while pushed, so letting go is a release', () => {
    // The pad as its source numbers it, the stick's axes unnamed, until its map comes while the
    // stick is pushed right, as once models.json is read: the push came in a row of numbered
    // axes, and only the new state, which names them, puts the stick there.
    const numbered: DeviceInfo = {
      ...pad,
      axes: pad.axes.map((axis, i) => (i === 0 ? axis : { ...axis, id: `axis${i}` as const }))
    };
    const controllers = new Controllers();
    controllers.connected(numbered, still);
    const controller = controllers.devices[0];
    controllers.input({
      device: pad.id,
      firstChange: 0,
      buttons: [],
      axes: [[1_000, 0, 32767, 0]]
    });
    controllers.changed(pad, { t: 1_000, held: [], axes: [0, 32767, 0], changeCount: 0 });
    // Let go, it springs back to centre.
    controllers.input({ device: pad.id, firstChange: 0, buttons: [], axes: [[50_000, 0, 0, 0]] });
    expect(controller.stats.left.rest(50_000 + STILL_US + 100_000)).toMatchObject({
      releases: 1,
      drift: 0
    });
  });

  it('takes a stick where the state the pad connects with puts it, so letting go is a release', () => {
    const controllers = new Controllers();
    controllers.connected(pad, { ...still, axes: [0, 32767, 0] });
    const controller = controllers.devices[0];
    // Let go, it rests 2% to the right.
    controllers.input({ device: pad.id, firstChange: 0, buttons: [], axes: [[50_000, 0, 655, 0]] });
    const rest = controller.stats.left.rest(50_000 + STILL_US + 100_000);
    expect(rest?.releases).toBe(1);
    expect(rest?.drift).toBeCloseTo(0.02, 3);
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
// so its two readings must be known as one pad (docs/plan.md, WebHID: opt-in, pad by pad). A press
// links them once its window has passed, which these tests let pass on fake timers.
describe('Controllers, linking a pad’s two readings', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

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
  const byId = (controllers: Controllers, id: string) =>
    controllers.devices.find((c) => c.info.id === id)!;
  const linked = (controllers: Controllers, id: string) =>
    controllers.linkOf(byId(controllers, id))?.info.id;
  /** Lets every press's window pass, so whatever it links is decided. */
  const decide = () => vi.runAllTimers();

  it('links them by their ids while one pad has them', () => {
    const controllers = new Controllers();
    controllers.connected(reading('gamepad:0'), at(0, 0));
    controllers.connected(reading('webhid:0'), at(0, 0));
    expect(linked(controllers, 'gamepad:0')).toBe('webhid:0');
    expect(linked(controllers, 'webhid:0')).toBe('gamepad:0');
  });

  /** As Chrome on a Mac lists a Bluetooth DualSense: its name, and no ids. */
  const NAME = 'DualSense Wireless Controller';
  const noIds: Partial<DeviceInfo> = {
    key: 'unknown',
    vendor: undefined,
    product: undefined,
    name: NAME
  };

  it('links a Gamepad API pad with no ids to the WebHID device of the name it reports', () => {
    const controllers = new Controllers();
    controllers.connected(reading('gamepad:0', noIds), at(0, 0));
    controllers.connected(reading('webhid:0', { name: NAME }), at(0, 0));
    expect(linked(controllers, 'gamepad:0')).toBe('webhid:0');
    expect(linked(controllers, 'webhid:0')).toBe('gamepad:0');
    // Another name links nothing: that device is a pad of its own, never held back.
    const other = { vendor: 0x054c, product: 0x05c4, name: 'Wireless Controller' };
    controllers.connected(reading('webhid:1', other), at(0, 0));
    expect(linked(controllers, 'webhid:1')).toBeUndefined();
    expect(controllers.heldBack(byId(controllers, 'webhid:1'))).toBe(false);
  });

  it('links two pads of one name with no ids by a press, as two pads of one model', () => {
    const controllers = new Controllers();
    controllers.connected(reading('gamepad:0', noIds), at(0, 0));
    controllers.connected(reading('gamepad:1', noIds), at(0, 0));
    controllers.connected(reading('webhid:0', { name: NAME }), at(0, 0));
    expect(linked(controllers, 'webhid:0')).toBeUndefined();
    expect(controllers.heldBack(byId(controllers, 'webhid:0'))).toBe(true);
    press(controllers, 'webhid:0', 1_000_000);
    press(controllers, 'gamepad:1', 1_016_000);
    decide();
    expect(linked(controllers, 'webhid:0')).toBe('gamepad:1');
    expect(linked(controllers, 'gamepad:0')).toBeUndefined();
  });

  /** As Chrome on Windows lists a wired Xbox pad: an XInput pad, with neither ids nor a name; and
   * the device Windows makes for every pad on its Xbox driver, as WebHID opens it there. */
  const xinput: Partial<DeviceInfo> = {
    key: 'unknown',
    vendor: undefined,
    product: undefined,
    reported: {
      id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)',
      mapping: 'standard',
      buttons: 17,
      axes: 4,
      xinput: true
    }
  };
  const xboxOnWindows: Partial<DeviceInfo> = {
    key: '045e:02ff',
    vendor: 0x045e,
    product: 0x02ff,
    name: 'Controller (Xbox One For Windows)'
  };

  it('links an XInput pad to the device Windows makes for every Xbox pad, once WebHID reads it', () => {
    const controllers = new Controllers();
    controllers.connected(reading('gamepad:0', xinput), at(0, 0));
    // With no such device, nothing could be the same pad: as for any XInput pad before.
    expect(controllers.awaitsPress(byId(controllers, 'gamepad:0'))).toBe(false);
    expect(controllers.heldBack(byId(controllers, 'gamepad:0'))).toBe(false);
    // Another WebHID device, of other ids and another name, is a pad of its own.
    controllers.connected(reading('webhid:1'), at(0, 0));
    expect(linked(controllers, 'gamepad:0')).toBeUndefined();
    expect(controllers.heldBack(byId(controllers, 'webhid:1'))).toBe(false);
    controllers.connected(reading('webhid:0', xboxOnWindows), at(0, 0));
    expect(linked(controllers, 'gamepad:0')).toBe('webhid:0');
    expect(linked(controllers, 'webhid:0')).toBe('gamepad:0');
  });

  it('names an XInput pad by the device it is linked to, so it keeps one name through both', () => {
    const controllers = new Controllers();
    controllers.connected(reading('gamepad:0', xinput), at(0, 0));
    const pad = byId(controllers, 'gamepad:0');
    // Unlinked, it is named by itself, with no name to give.
    expect(controllers.namedBy(pad)).toBe(pad);
    controllers.connected(reading('webhid:0', xboxOnWindows), at(0, 0));
    const device = byId(controllers, 'webhid:0');
    expect(controllers.namedBy(pad)).toBe(device);
    expect(controllers.namedBy(device)).toBe(device);
  });

  it('links one of two XInput pads to that device by a press of one control through both', () => {
    const controllers = new Controllers();
    controllers.connected(reading('gamepad:0', xinput), at(0, 0));
    controllers.connected(reading('gamepad:1', xinput), at(0, 0));
    controllers.connected(reading('webhid:0', xboxOnWindows), at(0, 0));
    expect(linked(controllers, 'webhid:0')).toBeUndefined();
    expect(controllers.heldBack(byId(controllers, 'webhid:0'))).toBe(true);
    expect(controllers.awaitsPress(byId(controllers, 'gamepad:1'))).toBe(true);
    press(controllers, 'webhid:0', 1_000_000);
    press(controllers, 'gamepad:1', 1_008_000);
    decide();
    expect(linked(controllers, 'webhid:0')).toBe('gamepad:1');
    expect(linked(controllers, 'gamepad:0')).toBeUndefined();
    expect(controllers.heldBack(byId(controllers, 'webhid:0'))).toBe(false);
  });

  /** The device Windows makes for a pad on its Xbox 360 driver, as most third-party pads' XInput
   * modes are: the same report at the pad's own ids, under the name its maker registered. */
  const xbox360 = (key: string, name: string): Partial<DeviceInfo> => ({
    key,
    vendor: parseInt(key.slice(0, 4), 16),
    product: parseInt(key.slice(5), 16),
    name,
    hid: {
      productName: name,
      collections: [
        {
          usagePage: 1,
          usage: 5,
          inputReports: [[0, 14]],
          items: [
            ...[0x1_0030, 0x1_0031, 0x1_0033, 0x1_0034, 0x1_0032].map((usage) => ({
              ...ITEM,
              reportSize: 16,
              usages: [usage]
            })),
            { ...ITEM, reportCount: 10, usageMinimum: 0x9_0001, usageMaximum: 0x9_000a },
            { ...ITEM, reportSize: 4, usages: [0x1_0039], hasNull: true },
            { ...ITEM, reportSize: 18, isConstant: true, isArray: true }
          ]
        }
      ]
    }
  });
  const ITEM = {
    reportId: 0,
    reportSize: 1,
    reportCount: 1,
    logicalMinimum: 0,
    logicalMaximum: 0,
    isConstant: false,
    isArray: false,
    isAbsolute: true,
    hasNull: false
  };
  const G7 = xbox360('3537:10b7', 'Controller (Xbox 360 Controller for Windows)');
  const BEITONG = xbox360('045e:028e', 'Controller (BEITONG A1N2 XINPUT GAMEPAD )');

  it('links an XInput pad to the device of Windows’ Xbox 360 driver, whatever its ids', () => {
    const controllers = new Controllers();
    controllers.connected(reading('gamepad:0', xinput), at(0, 0));
    controllers.connected(reading('webhid:0', G7), at(0, 0));
    expect(linked(controllers, 'gamepad:0')).toBe('webhid:0');
    expect(linked(controllers, 'webhid:0')).toBe('gamepad:0');
    expect(controllers.heldBack(byId(controllers, 'webhid:0'))).toBe(false);
    // The pad takes the device's name through both readings.
    expect(controllers.namedBy(byId(controllers, 'gamepad:0'))).toBe(byId(controllers, 'webhid:0'));
  });

  it('shows such a device as a pad of its own while the Gamepad API lists no XInput pad', () => {
    const controllers = new Controllers();
    controllers.connected(reading('webhid:0', G7), at(0, 0));
    expect(controllers.heldBack(byId(controllers, 'webhid:0'))).toBe(false);
    // A pad the Gamepad API gives the same ids is no XInput pad, and not its other reading.
    controllers.connected(
      reading('gamepad:0', { key: G7.key, vendor: G7.vendor, product: G7.product }),
      at(0, 0)
    );
    expect(linked(controllers, 'webhid:0')).toBeUndefined();
  });

  it('links two XInput pads to their devices, of either driver, each by a press through both', () => {
    const controllers = new Controllers();
    controllers.connected(reading('gamepad:0', xinput), at(0, 0));
    controllers.connected(reading('gamepad:1', xinput), at(0, 0));
    controllers.connected(reading('webhid:0', G7), at(0, 0));
    controllers.connected(reading('webhid:1', BEITONG), at(0, 0));
    controllers.connected(reading('webhid:2', xboxOnWindows), at(0, 0));
    // Any of the three devices could be either pad, so each waits unseen for a press.
    expect(linked(controllers, 'gamepad:0')).toBeUndefined();
    expect(controllers.heldBack(byId(controllers, 'webhid:0'))).toBe(true);
    expect(controllers.heldBack(byId(controllers, 'webhid:1'))).toBe(true);
    press(controllers, 'webhid:1', 1_000_000);
    press(controllers, 'gamepad:0', 1_008_000);
    decide();
    expect(linked(controllers, 'gamepad:0')).toBe('webhid:1');
    expect(linked(controllers, 'gamepad:1')).toBeUndefined();
    press(controllers, 'webhid:0', 3_000_000);
    press(controllers, 'gamepad:1', 3_008_000);
    decide();
    expect(linked(controllers, 'gamepad:1')).toBe('webhid:0');
    expect(linked(controllers, 'gamepad:0')).toBe('webhid:1');
    // The third device, which no XInput pad is left for, shows as a pad of its own.
    expect(controllers.heldBack(byId(controllers, 'webhid:2'))).toBe(false);
  });

  it('never takes a pad the Gamepad API names, or gives ids, for an XInput pad', () => {
    const controllers = new Controllers();
    controllers.connected(
      reading('gamepad:0', { ...xinput, name: 'Xbox Wireless Controller' }),
      at(0, 0)
    );
    controllers.connected(reading('webhid:0', xboxOnWindows), at(0, 0));
    expect(linked(controllers, 'webhid:0')).toBeUndefined();
    expect(controllers.heldBack(byId(controllers, 'webhid:0'))).toBe(false);
  });

  it('links by ids only both ways, where a name stands in for one pad’s and ids for another’s', () => {
    // A Gamepad API pad with ids, another of its name with none, and one WebHID device with the
    // name and the ids: from the pad with ids it is the only match, but either pad could be its.
    const controllers = new Controllers();
    controllers.connected(reading('gamepad:0', { name: NAME }), at(0, 0));
    controllers.connected(reading('gamepad:1', noIds), at(0, 0));
    controllers.connected(reading('webhid:0', { name: NAME }), at(0, 0));
    expect(linked(controllers, 'gamepad:0')).toBeUndefined();
    expect(linked(controllers, 'gamepad:1')).toBeUndefined();
    expect(linked(controllers, 'webhid:0')).toBeUndefined();
  });

  it('keeps a link a press made when another pad of the model comes, and not one its ids made', () => {
    const controllers = new Controllers();
    controllers.connected(reading('gamepad:0'), at(0, 0));
    controllers.connected(reading('webhid:0'), at(0, 0));
    // The ids alone: another pad with them ends the link, and the WebHID reading waits unseen.
    controllers.connected(reading('gamepad:1'), at(0, 0));
    expect(linked(controllers, 'webhid:0')).toBeUndefined();
    expect(controllers.heldBack(byId(controllers, 'webhid:0'))).toBe(true);
    controllers.disconnected('gamepad:1', 0);
    expect(linked(controllers, 'webhid:0')).toBe('gamepad:0');

    // A press through both records the link, though the ids made it already, and it lasts
    // whatever other pads of the model come.
    press(controllers, 'webhid:0', 1_000_000);
    press(controllers, 'gamepad:0', 1_016_000);
    decide();
    expect(controllers.links).toEqual({ 'gamepad:0': 'webhid:0', 'webhid:0': 'gamepad:0' });
    controllers.connected(reading('gamepad:2'), at(2_000_000, 0));
    controllers.connected(reading('webhid:1'), at(2_000_000, 0));
    expect(linked(controllers, 'gamepad:0')).toBe('webhid:0');
    expect(linked(controllers, 'gamepad:2')).toBeUndefined();
    expect(controllers.heldBack(byId(controllers, 'webhid:1'))).toBe(true);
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
    // Decided once the window, and a poll after it, have passed.
    vi.advanceTimersByTime(299);
    expect(linked(controllers, 'gamepad:1')).toBeUndefined();
    vi.advanceTimersByTime(1);
    expect(linked(controllers, 'gamepad:1')).toBe('webhid:1');
    expect(linked(controllers, 'webhid:1')).toBe('gamepad:1');
    // The other pad is then the only one of each left, but stays unlinked until it is pressed.
    decide();
    expect(controllers.links['gamepad:0']).toBeUndefined();
  });

  it('links a press the Gamepad API saw up to a quarter of a second after WebHID, and no later', () => {
    for (const [behind, link] of [
      [240_000, 'webhid:0'],
      [260_000, undefined]
    ] as const) {
      const controllers = new Controllers();
      for (const id of ['gamepad:0', 'gamepad:1', 'webhid:0']) {
        controllers.connected(reading(id), at(0, 0));
      }
      press(controllers, 'webhid:0', 1_000_000);
      // The Gamepad API's press reaches the page that much later too.
      vi.advanceTimersByTime(behind / 1000);
      press(controllers, 'gamepad:0', 1_000_000 + behind);
      decide();
      expect(linked(controllers, 'gamepad:0'), `${behind / 1000} ms`).toBe(link);
    }
  });

  it('links neither of two pads pressed at once, whichever the browser reads first', () => {
    for (const order of [
      ['gamepad:0', 'gamepad:1'],
      ['gamepad:1', 'gamepad:0']
    ]) {
      const controllers = new Controllers();
      for (const id of ['gamepad:0', 'gamepad:1', 'webhid:0']) {
        controllers.connected(reading(id), at(0, 0));
      }
      // ✕ on both pads together: WebHID reads one of them, and the next poll both.
      press(controllers, 'webhid:0', 1_000_000);
      for (const id of order) press(controllers, id, 1_016_000);
      decide();
      expect(controllers.links, order.join(' then ')).toEqual({});
    }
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
    decide();
    expect(linked(controllers, 'gamepad:0')).toBeUndefined();
    controllers.input({
      device: 'webhid:1',
      firstChange: 1,
      buttons: [[2_000_000, 1, 1]],
      axes: []
    });
    press(controllers, 'gamepad:1', 2_000_000);
    decide();
    expect(linked(controllers, 'gamepad:1')).toBeUndefined();
    press(controllers, 'gamepad:1', 3_000_000);
    press(controllers, 'webhid:1', 3_300_000);
    decide();
    expect(linked(controllers, 'gamepad:1')).toBeUndefined();
  });

  it('keeps a press link while both its readings stay connected, whatever presses come', () => {
    const controllers = new Controllers();
    for (const id of ['gamepad:0', 'gamepad:1', 'webhid:0']) {
      controllers.connected(reading(id), at(0, 0));
    }
    // Pad A pressed through both its readings, and pad B used.
    press(controllers, 'webhid:0', 1_000_000);
    press(controllers, 'gamepad:0', 1_016_000);
    press(controllers, 'gamepad:1', 3_000_000);
    decide();
    expect(controllers.links).toEqual({ 'gamepad:0': 'webhid:0', 'webhid:0': 'gamepad:0' });
    // A press WebHID saw on A and A's Gamepad API missed, as a tap shorter than a frame, and one
    // on B a tenth of a second later: the link stays where the first press put it.
    press(controllers, 'webhid:0', 5_000_000);
    press(controllers, 'gamepad:1', 5_100_000);
    decide();
    expect(controllers.links).toEqual({ 'gamepad:0': 'webhid:0', 'webhid:0': 'gamepad:0' });
    expect(linked(controllers, 'gamepad:1')).toBeUndefined();
  });

  /** Presses each `[device, after]` once `after` microseconds have passed from `from`, as the
   * presses reach the page, a millisecond at a time, and returns every link it saw on the way. */
  function pressInTurn(controllers: Controllers, from: number, presses: [string, number][]) {
    const seen = new Set<string>();
    let next = 0;
    for (let ms = 0; ms <= 1_000; ms++) {
      while (next < presses.length && presses[next][1] <= ms * 1000) {
        press(controllers, presses[next][0], from + presses[next][1]);
        next++;
      }
      vi.advanceTimersByTime(1);
      seen.add(JSON.stringify(controllers.links));
    }
    return [...seen].map((links) => JSON.parse(links) as Record<string, string>);
  }

  it('never pairs a Gamepad API press with a WebHID press well after it', () => {
    // Pad B, read through the Gamepad API alone, then pad A, through WebHID and, a little or well
    // later, through the Gamepad API, just past B's window.
    for (const [webhid, gamepad] of [
      [246_000, 254_000],
      [184_000, 364_000]
    ]) {
      const controllers = new Controllers();
      for (const id of ['gamepad:0', 'gamepad:1', 'webhid:0']) {
        controllers.connected(reading(id), at(0, 0));
      }
      const seen = pressInTurn(controllers, 10_000_000, [
        ['gamepad:1', 0],
        ['webhid:0', webhid],
        ['gamepad:0', gamepad]
      ]);
      const label = `A's WebHID ${webhid / 1000} ms after B`;
      expect(
        seen.some((links) => links['gamepad:1'] !== undefined),
        label
      ).toBe(false);
      expect(controllers.links, label).toEqual({
        'gamepad:0': 'webhid:0',
        'webhid:0': 'gamepad:0'
      });
    }
  });

  it('links a press the Gamepad API stamped a few milliseconds before WebHID', () => {
    for (const [ahead, link] of [
      [8_000, 'webhid:0'],
      [20_000, undefined]
    ] as const) {
      const controllers = new Controllers();
      for (const id of ['gamepad:0', 'gamepad:1', 'webhid:0']) {
        controllers.connected(reading(id), at(0, 0));
      }
      press(controllers, 'gamepad:0', 1_000_000 - ahead);
      press(controllers, 'webhid:0', 1_000_000);
      decide();
      expect(linked(controllers, 'gamepad:0'), `${ahead / 1000} ms`).toBe(link);
    }
  });

  it('links nothing by ids when the browser lists two pads at once, until a press shows which', () => {
    const controllers = new Controllers();
    // Pad A, approved for WebHID on an earlier visit, is read as the page loads.
    controllers.connected(reading('webhid:0'), at(0, 0));
    // A press on pad B lists every pad at once, in slot order: B in slot 0, with the press that
    // listed it, then A.
    controllers.connected(reading('gamepad:0'), at(999_999, 0));
    press(controllers, 'gamepad:0', 1_000_000);
    controllers.connected(reading('gamepad:1'), at(999_999, 0));
    decide();
    expect(controllers.links).toEqual({});
    expect(linked(controllers, 'webhid:0')).toBeUndefined();
    expect(controllers.heldBack(byId(controllers, 'webhid:0'))).toBe(true);
    // A press on A, through both its readings, links them.
    press(controllers, 'webhid:0', 2_000_000);
    press(controllers, 'gamepad:1', 2_016_000);
    decide();
    expect(linked(controllers, 'gamepad:1')).toBe('webhid:0');
    expect(linked(controllers, 'gamepad:0')).toBeUndefined();
  });

  it('forgets a link when either reading goes', () => {
    const controllers = new Controllers();
    for (const id of ['gamepad:0', 'gamepad:1', 'webhid:0', 'webhid:1']) {
      controllers.connected(reading(id), at(0, 0));
    }
    press(controllers, 'gamepad:0', 1_000_000);
    press(controllers, 'webhid:0', 1_004_000);
    decide();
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

// WebHID takes a pad that sends nothing for a second as gone, and its next report as a new reading,
// whose id the disconnect names: a DualSense on a Mac can pause that long and report again
// (docs/plan.md, WebHID: opt-in, pad by pad).
describe('Controllers, a WebHID reading gone silent', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const NAME = 'DualSense Wireless Controller';
  const reading = (id: string, extra: Partial<DeviceInfo> = {}): DeviceInfo => ({
    ...info,
    id,
    source: id.startsWith('webhid') ? 'webhid' : 'gamepad',
    key: '054c:0ce6',
    vendor: 0x054c,
    product: 0x0ce6,
    name: NAME,
    ...extra
  });
  /** As Chrome on a Mac lists a DualSense: its name, and no ids. */
  const mac = reading('gamepad:0', { key: 'unknown', vendor: undefined, product: undefined });
  const press = (controllers: Controllers, device: string, t: number) =>
    controllers.input({ device, firstChange: 0, buttons: [[t, 0, 1]], axes: [] });
  const byId = (controllers: Controllers, id: string) =>
    controllers.devices.find((c) => c.info.id === id)!;
  const ids = (controllers: Controllers) => controllers.devices.map((c) => c.info.id);
  const told = (controllers: Controllers) =>
    controllers.announcements.flatMap((a) =>
      a.kind === 'connected' || a.kind === 'disconnected' ? [[a.kind, a.source]] : []
    );

  it('stays a moment, what it held let go, and the pad’s next reading takes its place', () => {
    const controllers = new Controllers();
    const followed: [string, string][] = [];
    controllers.onFollow((from, to) => followed.push([from, to.id]));
    controllers.connected(mac, at(0, 0));
    controllers.connected(reading('webhid:0'), at(0, 0));
    press(controllers, 'webhid:0', 1_000_000);
    controllers.disconnected('webhid:0', 2_000_000, 'webhid:1');

    // Still there and linked, holding nothing.
    const gone = byId(controllers, 'webhid:0');
    expect(gone.pressed).toEqual([false]);
    expect(controllers.linkOf(gone)?.info.id).toBe('gamepad:0');

    // Its pad reports again within the moment: the new reading is the same pad, in its place,
    // under its number and linked as it was, with nothing announced, since the pad never left.
    vi.advanceTimersByTime(RETURN_MS - 1);
    controllers.connected(reading('webhid:1'), at(3_000_000, 0));
    expect(ids(controllers)).toEqual(['gamepad:0', 'webhid:1']);
    const next = byId(controllers, 'webhid:1');
    expect([next.pad, next.number]).toEqual(['webhid:0', gone.number]);
    expect(controllers.linkOf(next)?.info.id).toBe('gamepad:0');
    expect(followed).toEqual([['webhid:0', 'webhid:1']]);
    expect(told(controllers)).toEqual([
      ['connected', 'gamepad'],
      ['connected', 'webhid']
    ]);
    vi.advanceTimersByTime(RETURN_MS);
    expect(ids(controllers)).toEqual(['gamepad:0', 'webhid:1']);
  });

  it('keeps a press link through to the reading that takes its place', () => {
    const controllers = new Controllers();
    for (const id of ['gamepad:0', 'gamepad:1', 'webhid:0', 'webhid:1']) {
      controllers.connected(reading(id), at(0, 0));
    }
    press(controllers, 'gamepad:0', 1_000_000);
    press(controllers, 'webhid:0', 1_004_000);
    vi.runAllTimers();
    controllers.disconnected('webhid:0', 3_000_000, 'webhid:2');
    controllers.connected(reading('webhid:2'), at(3_500_000, 0));
    expect(controllers.links).toEqual({ 'gamepad:0': 'webhid:2', 'webhid:2': 'gamepad:0' });
  });

  it('goes once its pad stays away, and at once where its source stops listening', () => {
    const controllers = new Controllers();
    controllers.connected(mac, at(0, 0));
    controllers.connected(reading('webhid:0'), at(0, 0));
    controllers.disconnected('webhid:0', 1_000_000, 'webhid:1');
    vi.advanceTimersByTime(RETURN_MS - 1);
    expect(ids(controllers)).toEqual(['gamepad:0', 'webhid:0']);
    vi.advanceTimersByTime(1);
    expect(ids(controllers)).toEqual(['gamepad:0']);
    expect(told(controllers).at(-1)).toEqual(['disconnected', 'webhid']);

    // Reporting again later, it is a pad's reading of its own.
    controllers.connected(reading('webhid:1'), at(5_000_000, 0));
    expect(byId(controllers, 'webhid:1').pad).toBe('webhid:1');
    controllers.disconnected('webhid:1', 6_000_000);
    expect(ids(controllers)).toEqual(['gamepad:0']);
  });
});

// Chrome lists every pad at once, the Bluetooth device Windows keeps for a pad among them: one
// with the pad's ids that never changes (docs/plan.md, Known limits).
describe('Controllers, a Gamepad API reading that never changed', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const [SOUTH, WEST, GUIDE, DOWN, RIGHT] = [0, 1, 2, 3, 4];
  const pad: Partial<DeviceInfo> = {
    key: '054c:0ce6',
    vendor: 0x054c,
    product: 0x0ce6,
    buttons: (['south', 'west', 'guide', 'dpad_down', 'dpad_right'] as const).map((id) => ({
      id,
      raw: id
    }))
  };
  const reading = (id: string, extra: Partial<DeviceInfo> = pad): DeviceInfo => ({
    ...info,
    id,
    source: id.startsWith('webhid') ? 'webhid' : 'gamepad',
    ...extra
  });
  const change = (
    controllers: Controllers,
    device: string,
    t: number,
    index: number,
    down = true
  ) => controllers.input({ device, firstChange: 0, buttons: [[t, index, down ? 1 : 0]], axes: [] });
  /** Lists a reading as the Gamepad API source does: at rest a microsecond before what the
   * listing held, which comes as its first changes. */
  function list(controllers: Controllers, id: string, t: number, held: number[] = []) {
    controllers.connected(reading(id), at(t - 1, 0));
    if (held.length > 0) {
      controllers.input({
        device: id,
        firstChange: 0,
        buttons: held.map((index) => [t, index, 1] as [number, number, 1]),
        axes: []
      });
    }
    return controllers.devices.find((c) => c.info.id === id)!;
  }

  it('holds it back while another reading with its ids has changed, whatever its listing held', () => {
    const controllers = new Controllers();
    // The Bluetooth device, listed holding PS, as the pad was turned off; the pad on its cable,
    // listed holding ✕, the press that listed both.
    const kept = list(controllers, 'gamepad:0', 1_000_000, [GUIDE]);
    const cabled = list(controllers, 'gamepad:1', 1_000_000, [SOUTH]);
    expect([kept.changed, cabled.changed]).toEqual([false, false]);
    expect(controllers.heldBack(kept)).toBe(false);
    expect(controllers.heldBack(cabled)).toBe(false);

    // ✕ let go: the pad has changed, and the reading that never does waits unseen.
    change(controllers, 'gamepad:1', 1_150_000, SOUTH, false);
    expect(controllers.heldBack(kept)).toBe(true);
    expect(controllers.heldBack(cabled)).toBe(false);

    // Read through WebHID too, linked by a press, the pad shows once, and the other still waits.
    controllers.connected(reading('webhid:0'), at(2_000_000, 0));
    change(controllers, 'webhid:0', 3_000_000, SOUTH);
    change(controllers, 'gamepad:1', 3_016_000, SOUTH);
    vi.runAllTimers();
    expect(controllers.linkOf(cabled)?.info.id).toBe('webhid:0');
    expect(controllers.heldBack(kept)).toBe(true);
  });

  it('numbers a pad and asks for its press as if the reading it waits beside were not there', () => {
    const controllers = new Controllers();
    const kept = list(controllers, 'gamepad:0', 1_000_000, [GUIDE]);
    const cabled = list(controllers, 'gamepad:1', 1_000_000, [SOUTH]);
    // Both shown while neither has changed: numbered, and two pads to tell apart by a press.
    expect([controllers.numberOf(cabled), controllers.numbered(cabled)]).toEqual([2, true]);
    expect(controllers.matchesOthersInUse(cabled)).toBe(true);
    // ✕ let go: the Bluetooth device waits unseen, so the pad on its cable is the only one.
    change(controllers, 'gamepad:1', 1_150_000, SOUTH, false);
    expect([controllers.numberOf(cabled), controllers.numbered(cabled)]).toEqual([1, false]);
    expect(controllers.matchesOthersInUse(cabled)).toBe(false);
    // Its readings still link only by a press: the other reading shares its ids.
    expect(controllers.matchesOthers(cabled)).toBe(true);
    expect(controllers.numberOf(kept)).toBe(1);
  });

  it('shows an untouched second pad of the model once it is used', () => {
    const controllers = new Controllers();
    const used = list(controllers, 'gamepad:0', 1_000_000, [SOUTH]);
    const untouched = list(controllers, 'gamepad:1', 1_000_000);
    // Through WebHID, a reading that has not changed holds nothing back.
    controllers.connected(reading('webhid:0'), at(500_000, 0));
    expect(controllers.heldBack(untouched)).toBe(false);
    change(controllers, 'gamepad:0', 1_100_000, SOUTH, false);
    expect(controllers.heldBack(untouched)).toBe(true);
    expect(controllers.heldBack(used)).toBe(false);
    // An axis row is a change as much as a button.
    controllers.input({
      device: 'gamepad:1',
      firstChange: 0,
      buttons: [],
      axes: [[1_200_000, 90]]
    });
    expect(controllers.heldBack(untouched)).toBe(false);
  });

  it('never leaves a pad WebHID reads unseen through both sources as the browser lists it', () => {
    const controllers = new Controllers();
    // The pad, approved for WebHID on an earlier visit, read as the page loads.
    controllers.connected(reading('webhid:0'), at(0, 0));
    // ✕ on it: WebHID sees it at once, and the Gamepad API lists the Bluetooth device and the
    // pad, holding ✕, in slot order.
    change(controllers, 'webhid:0', 1_000_000, SOUTH);
    const kept = list(controllers, 'gamepad:0', 1_016_000, [GUIDE]);
    const cabled = list(controllers, 'gamepad:1', 1_016_000, [SOUTH]);
    // Unlinked, the WebHID reading waits, and so holds back neither Gamepad API reading.
    expect(controllers.heldBack(controllers.devices[0])).toBe(true);
    expect(controllers.heldBack(cabled)).toBe(false);
    expect(controllers.heldBack(kept)).toBe(false);
    // The press, let go before its link is decided, links the pad's readings: it shows once, and
    // the Bluetooth device not at all.
    change(controllers, 'webhid:0', 1_130_000, SOUTH, false);
    change(controllers, 'gamepad:1', 1_150_000, SOUTH, false);
    vi.runAllTimers();
    expect(controllers.linkOf(cabled)?.info.id).toBe('webhid:0');
    expect(controllers.heldBack(controllers.devices[0])).toBe(false);
    expect(controllers.heldBack(kept)).toBe(true);
  });

  it('links nothing by what the listing held on a reading that has not changed since', () => {
    const controllers = new Controllers();
    controllers.connected(reading('webhid:0'), at(0, 0));
    // PS tapped to wake the page, and let go before the browser lists the pads: WebHID sees it,
    // and the Gamepad API lists the Bluetooth device still holding PS, and the pad at rest.
    change(controllers, 'webhid:0', 1_000_000, GUIDE);
    change(controllers, 'webhid:0', 1_030_000, GUIDE, false);
    const kept = list(controllers, 'gamepad:0', 1_050_000, [GUIDE]);
    const cabled = list(controllers, 'gamepad:1', 1_050_000);
    vi.runAllTimers();
    expect(controllers.links).toEqual({});
    // Once the pad moves, it shows alone, its WebHID reading waiting for a press to link it.
    controllers.input({
      device: 'gamepad:1',
      firstChange: 0,
      buttons: [],
      axes: [[1_200_000, 90]]
    });
    expect(controllers.heldBack(kept)).toBe(true);
    expect(controllers.heldBack(cabled)).toBe(false);
    expect(controllers.heldBack(controllers.devices[0])).toBe(true);
  });

  it('links a pad by the press that listed it once the pad lets it go, however long it is held', () => {
    const controllers = new Controllers();
    controllers.connected(reading('webhid:0'), at(0, 0));
    // ✕ held on the pad: WebHID sees it at once, and the Gamepad API lists the Bluetooth device
    // holding PS and the pad holding ✕.
    change(controllers, 'webhid:0', 1_000_000, SOUTH);
    const kept = list(controllers, 'gamepad:0', 1_016_000, [GUIDE]);
    const cabled = list(controllers, 'gamepad:1', 1_016_000, [SOUTH]);
    // Still held once the press's link is decided, the pad is as unchanged as the device Windows
    // keeps, so the press links nothing yet.
    vi.runAllTimers();
    expect(controllers.links).toEqual({});
    // ✕ let go two seconds on: the press links the pad, which shows once, and the Bluetooth
    // device not at all.
    change(controllers, 'webhid:0', 3_000_000, SOUTH, false);
    change(controllers, 'gamepad:1', 3_016_000, SOUTH, false);
    expect(controllers.linkOf(cabled)?.info.id).toBe('webhid:0');
    expect(controllers.heldBack(controllers.devices[0])).toBe(false);
    expect(controllers.heldBack(kept)).toBe(true);
  });

  it('numbers a pad by the readings of its name shown before it', () => {
    const controllers = new Controllers();
    list(controllers, 'gamepad:0', 1_000_000, [SOUTH]);
    const second = list(controllers, 'gamepad:1', 1_000_000);
    const third = list(controllers, 'gamepad:2', 1_000_000);
    change(controllers, 'gamepad:0', 1_100_000, SOUTH, false);
    // The second, untouched, waits unseen, so the third, used, shows as "2".
    change(controllers, 'gamepad:2', 1_200_000, SOUTH);
    expect(controllers.heldBack(second)).toBe(true);
    expect(controllers.numberOf(third)).toBe(2);
    // Once the second is used, it shows as "2", and the third as "3".
    change(controllers, 'gamepad:1', 1_300_000, SOUTH);
    expect([controllers.numberOf(second), controllers.numberOf(third)]).toEqual([2, 3]);
  });

  it('announces each reading by the name the screen gives it as it comes and goes', () => {
    const controllers = new Controllers();
    list(controllers, 'gamepad:0', 1_000_000, [GUIDE]);
    list(controllers, 'gamepad:1', 1_000_000, [SOUTH]);
    // ✕ let go: the pad shows alone, named without a number, as it is when its cable is pulled.
    change(controllers, 'gamepad:1', 1_150_000, SOUTH, false);
    controllers.disconnected('gamepad:1', 2_000_000);
    const told = controllers.announcements.flatMap((a) =>
      a.kind === 'connected' || a.kind === 'disconnected' ? [[a.kind, a.number, a.numbered]] : []
    );
    expect(told).toEqual([
      ['connected', 1, false],
      ['connected', 2, true],
      ['disconnected', 1, false]
    ]);
  });

  it('never holds back a reading with no ids', () => {
    const controllers = new Controllers();
    const nameless = { ...pad, key: 'unknown', vendor: undefined, product: undefined };
    controllers.connected(reading('gamepad:0', nameless), at(0, 0));
    controllers.connected(reading('gamepad:1', nameless), at(0, 0));
    change(controllers, 'gamepad:0', 1_000_000, SOUTH);
    expect(controllers.heldBack(controllers.devices[1])).toBe(false);
  });

  it('finds a command only on the pad the fighting-game test watches, never through another reading', () => {
    const controllers = new Controllers();
    for (const id of ['gamepad:0', 'gamepad:1', 'webhid:0']) {
      controllers.connected(reading(id), at(0, 0));
    }
    // 236 and □, a frame or two apart.
    const motion = (device: string, from: number) =>
      controllers.input({
        device,
        firstChange: 0,
        buttons: [
          [from, DOWN, 1],
          [from + 33_000, RIGHT, 1],
          [from + 66_000, DOWN, 0],
          [from + 100_000, WEST, 1]
        ],
        axes: []
      });
    // The WebHID reading waits for a press to link it, its pad shown through the Gamepad API, the
    // one the fighting-game test was opened for.
    expect(controllers.heldBack(controllers.devices[2])).toBe(true);
    controllers.fightingTest.use(MotionInput, FightGame);
    controllers.fightingTest.start('gamepad:0');
    motion('webhid:0', 1_000_000);
    expect(controllers.fightingTest.found['236']).toBeUndefined();
    motion('gamepad:0', 1_016_000);
    expect(controllers.fightingTest.found['236']?.count).toBe(1);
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
