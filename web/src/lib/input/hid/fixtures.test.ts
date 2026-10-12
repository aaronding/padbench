import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { normalizeAxis, type AxisInfo, type HidItem } from '../contract';
import { nameControls, nameState, type ControlMap } from '../control-map';
import { fromSdl } from '../sdl-mapping';
import { fromHex } from '../hex';
import { ModelList, type ModelsFile } from '$lib/model/models';
import { sharedMap } from '$lib/ui/pad-names.svelte';
import { captureSteps, type CaptureFile, type CaptureStep } from './capture';
import { decoderFor } from './decoders';
import { checkCapture, modelOf } from './fixtures';
import { formatOf } from './formats';
import { genericLayout, genericModel } from './generic';

// Guided captures from real pads, in shared/fixtures/hid/<vvvv-pppp-bus>/, read in place, so the
// engine's HID reader is checked against the same bytes later. Captures of pads padbench has no
// decoder for yet wait there for theirs.
const fixtures = new URL('../../../../../shared/fixtures/hid/', import.meta.url);

function captures(): [string, CaptureFile][] {
  const folders = readdirSync(fixtures, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  return folders.flatMap((folder) =>
    readdirSync(new URL(`${folder}/`, fixtures))
      .filter((name) => name.endsWith('.json'))
      .map((name): [string, CaptureFile] => [
        `${folder}/${name}`,
        JSON.parse(readFileSync(new URL(`${folder}/${name}`, fixtures), 'utf8'))
      ])
  );
}

/** What models.json recognises a capture's pad as. */
function recognised(file: CaptureFile) {
  const models = new ModelList(
    JSON.parse(
      readFileSync(new URL('../../../../static/models.json', import.meta.url), 'utf8')
    ) as ModelsFile
  );
  const { vendor, product, name } = file.device;
  return models.recognise({ vendor: parseInt(vendor, 16), product: parseInt(product, 16), name });
}

/** The map that names a generic pad's controls, as the page finds it in models.json: its record's
 * for the mode its ids and name give, under its ids or, failing that, under others its descriptor
 * fits; its ids'; or failing them SDL_GameControllerDB's. */
function mapOf(file: CaptureFile): ControlMap | undefined {
  const recognition = recognised(file);
  const { identity, listed } = recognition;
  const layout = genericLayout(file.device.collections);
  const sdl = listed?.sdl;
  return (
    identity?.controls?.hid ??
    sharedMap(recognition, file.device.collections) ??
    listed?.controls?.hid ??
    (sdl && layout ? fromSdl(sdl, layout) : undefined)
  );
}

it('every capture in shared/fixtures/hid decodes as it was held, in the folder for its pad', () => {
  const problems: Record<string, string[]> = {};
  for (const [path, file] of captures()) {
    const { vendor, product, bus } = file.device;
    const found = path.startsWith(`${vendor}-${product}-${bus}/`)
      ? []
      : [`It belongs in ${vendor}-${product}-${bus}/.`];
    // A model decoder's captures, and a generic pad's once a map names its controls.
    const model = modelOf(file);
    const map = model && !decoderFor(model.vendor, model.product) ? mapOf(file) : undefined;
    if (model && (map || decoderFor(model.vendor, model.product))) {
      found.push(...checkCapture(file, map));
    }
    if (found.length > 0) problems[path] = found;
  }
  expect(problems).toEqual({});
});

it("names the HORI stick at ids its record maps nothing under by its mode's map, where it fits", () => {
  // Its record maps its PS4 and PS5 modes under the ids the stick on hand presents, 0f0d:01fa and
  // 0f0d:01f9, and lists with no map the ids SDL's lists give it in those modes, 0f0d:011c and
  // 0f0d:0184. A unit presenting those, or ids the record lacks, which its name recognises, reads
  // as the stick on hand did, through the map its mode has, which its descriptor fits.
  const capture = (path: string) => captures().find(([found]) => found === path)![1];
  const ps4 = capture('0f0d-01fa-usb/0f0d-01fa-usb-2026-10-11.json');
  const ps5 = capture('0f0d-01f9-usb/0f0d-01f9-usb-2026-10-11.json');
  const at = (file: CaptureFile, product: string): CaptureFile => ({
    ...file,
    device: { ...file.device, product }
  });
  const moves: [CaptureFile, string][] = [
    [ps4, '011c'],
    [ps5, '0184'],
    [ps4, '01ff'],
    [ps5, '01ff']
  ];
  for (const [file, product] of moves) {
    const moved = at(file, product);
    expect(mapOf(moved), product).toEqual(mapOf(file));
    expect(checkCapture(moved, mapOf(moved)), product).toEqual([]);
  }

  // A unit whose descriptor has no Button 14, the touchpad's, is named by no map.
  const padding: HidItem = {
    reportId: 1,
    reportSize: 1,
    reportCount: 1,
    logicalMinimum: 0,
    logicalMaximum: 0,
    isConstant: true,
    isArray: true,
    isAbsolute: true,
    hasNull: false
  };
  const items = ps4.device.collections[0].items!.flatMap((item) =>
    item.usageMaximum === 0x9_000e
      ? [{ ...item, usageMaximum: 0x9_000d, reportCount: 13 }, padding]
      : [item]
  );
  const fewer = at(ps4, '011c');
  fewer.device = { ...fewer.device, collections: [{ ...ps4.device.collections[0], items }] };
  expect(mapOf(fewer)).toBeUndefined();
});

it("names a decoded pad's numbered controls by its record's map as its decoder names them", () => {
  // The numbers the generic decoder gives a pad are the ones Chrome's Gamepad API gives it on
  // Windows and macOS where it gives no standard layout (../gamepad.ts, numberingOf), so a pad
  // with a decoder of its own can have a map of them too. Read through the generic decoder and that
  // map, every report its captures hold must hold the buttons its decoder reads, pull the triggers
  // it pulls, and push each stick the way it does wherever the decoder has it half way out; the
  // generic decoder takes a stick's whole range, so its ends fall short of the decoder's.
  const STICKS = new Set(['leftx', 'lefty', 'rightx', 'righty']);
  let mapped = 0;
  for (const [path, file] of captures()) {
    const model = modelOf(file);
    const map = model && decoderFor(model.vendor, model.product) ? mapOf(file) : undefined;
    if (!model || !map) continue;
    mapped++;
    const generic = genericModel(model.vendor, model.product, file.device.collections)!;
    for (const step of file.steps) {
      step.reports.forEach(({ id, data: hex }, n) => {
        const at = `${path}, ${step.key}, report ${n + 1}`;
        const data = fromHex(hex);
        const own = formatOf(model, id, data.byteLength, file.device.bus)!;
        const numbered = formatOf(generic, id, data.byteLength, 'unknown')!;
        const naming = nameControls(numbered, map)!;
        const read = (format: typeof own) => {
          const held = new Uint8Array(format.buttons.length);
          const values = Int32Array.from(format.axes, (axis) => axis.center);
          format.read(data, held, values);
          return { held: [...held.keys()].filter((i) => held[i]), values: [...values] };
        };
        const ours = read(own);
        const theirs = read(numbered);
        const named = nameState(naming, { t: 0, ...theirs, axes: theirs.values, changeCount: 0 });
        const ids = (buttons: readonly { id: string }[], held: readonly number[]) =>
          held.map((i) => buttons[i].id).sort();
        expect(ids(naming.buttons, named.held), at).toEqual(ids(own.buttons, ours.held));
        const value = (axes: readonly AxisInfo[], values: readonly number[], axisId: string) => {
          const i = axes.findIndex((axis) => axis.id === axisId);
          return normalizeAxis(axes[i], values[i]);
        };
        for (const axis of own.axes) {
          const want = value(own.axes, ours.values, axis.id);
          const got = value(naming.axes, named.axes, axis.id);
          if (!STICKS.has(axis.id)) expect(got, `${at}: ${axis.id}`).toBe(want);
          else if (Math.abs(want) > 0.5)
            expect(Math.sign(got), `${at}: ${axis.id}`).toBe(Math.sign(want));
        }
      });
    }
  }
  expect(mapped).toBeGreaterThan(0);
});

it("names a pad in Firefox on the Mac by its record's map there as its hid map names it", () => {
  // Firefox on the Mac numbers a pad it gives no standard layout by the order it finds the
  // descriptor's controls in (../gamepad.ts, numberingOf), as its CocoaGamepad.cpp walks them:
  // each field of each item, in the order the descriptor declares them, a Button page usage the
  // next button and Generic Desktop's X to Rz the next axis, from 0. Read so from each capture's
  // descriptor, a record's firefox-mac map must name each control by the field its hid map names,
  // which the test above checks against the capture's reports. Of what else Firefox counts, hats,
  // a Simulation page's accelerator and brake, and the Consumer page's Home and Back, no pad with
  // such a map has any.
  const FIRST_AXIS = 0x0001_0030;
  const LAST_AXIS = 0x0001_0035;
  const BUTTON_PAGE = 0x0009;
  let mapped = 0;
  for (const [path, file] of captures()) {
    const { identity } = recognised(file);
    const firefox = identity?.controls?.['firefox-mac'];
    const hid = identity?.controls?.hid;
    if (!firefox || !hid) continue;
    mapped++;
    // Each numbered control's usage, in Firefox's order and by padbench's own numbers.
    const buttons: number[] = [];
    const axes: number[] = [];
    for (const { items = [] } of file.device.collections) {
      for (const item of items) {
        if (item.isConstant || item.isArray) continue;
        for (let field = 0; field < item.reportCount; field++) {
          const usage =
            item.usageMinimum !== undefined
              ? Math.min(item.usageMinimum + field, item.usageMaximum!)
              : item.usages?.[Math.min(field, item.usages.length - 1)];
          if (usage === undefined) continue;
          if (usage >>> 16 === BUTTON_PAGE) buttons.push(usage);
          else if (usage >= FIRST_AXIS && usage <= LAST_AXIS) axes.push(usage);
        }
      }
    }
    const layout = genericLayout(file.device.collections)!;
    const hidOf = (numbered: string) => {
      const [, kind, n, end] = /^(button|axis)(\d+)(.*)$/.exec(numbered)!;
      const usage = (kind === 'button' ? buttons : axes)[Number(n)];
      const own = (kind === 'button' ? layout.buttons : layout.axes).find((c) => c.usage === usage);
      return `${own?.id}${end}`;
    };
    const named = Object.entries(firefox.map).map(([control, numbered]) => [
      control,
      hidOf(numbered)
    ]);
    expect(Object.fromEntries(named), path).toEqual(hid.map);
    expect(firefox.repeats?.map(hidOf), path).toEqual(hid.repeats);
    // A range is a fraction of its axis, the same whichever numbers the axis.
    expect(firefox.ranges, path).toEqual(hid.ranges);
  }
  expect(mapped).toBeGreaterThan(0);
});

it("names a pad presenting the Razer Panthera's ids by their map, from the DualShock 4's descriptor", () => {
  // GP2040-CE's PS4 mode presents those ids under the DualShock 4's own descriptor, which the
  // Tarantula Pro's capture at Sony's ids holds. Read through the generic decoder at the board's
  // ids and name, the map those ids carry must give the capture's labels.
  const [, tarantula] = captures().find(([path]) => path.endsWith('-tarantula-pro.json'))!;
  const board: CaptureFile = {
    ...tarantula,
    device: { ...tarantula.device, vendor: '1532', product: '0401', name: 'GP2040-CE (PS4)' }
  };
  expect(decoderFor(0x1532, 0x0401)).toBeUndefined();
  const map = mapOf(board);
  expect(map).toBeDefined();
  expect(checkCapture(board, map)).toEqual([]);
});

// The checker itself, against captures made up from the DualSense's layout.

/** A DualSense's USB body: sticks centred, the hat centred, lying flat (1 g on the accelerometer's
 * y), no finger on the touchpad, the battery at 8 and discharging; and `set` applied on top. */
function usb(set: Record<number, number> = {}): string {
  const bytes = new Array<number>(63).fill(0);
  bytes.splice(0, 4, 128, 128, 128, 128);
  bytes[7] = 0x08;
  bytes[24] = 0x20;
  bytes[32] = 0x80;
  bytes[36] = 0x80;
  bytes[52] = 0x08;
  for (const [at, value] of Object.entries(set)) bytes[Number(at)] = value;
  return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** A Bluetooth DualSense's reduced report, the same way. */
function reduced(set: Record<number, number> = {}): string {
  const bytes = [128, 128, 128, 128, 0x08, 0, 0, 0, 0];
  for (const [at, value] of Object.entries(set)) bytes[Number(at)] = value;
  return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
}

const step = (key: CaptureStep['key']) => captureSteps({}).find((s) => s.key === key)!;
const mute: CaptureStep = { key: 'misc1', buttons: ['misc1'], axes: {} };

function capture(
  bus: 'usb' | 'bluetooth',
  steps: [CaptureStep, string][],
  inputReports: [number, number][] = bus === 'usb'
    ? [[1, 63]]
    : [
        [1, 9],
        [0x31, 77]
      ]
): CaptureFile {
  return {
    padbench_capture: 1,
    date: '2026-09-27',
    device: {
      vendor: '054c',
      product: '0ce6',
      bus,
      collections: [{ usagePage: 1, usage: 5, inputReports }]
    },
    steps: steps.map(([s, data]) => ({ ...s, reports: [{ id: 1, data }] }))
  };
}

describe('checkCapture', () => {
  it('passes a capture the decoder reads as it was held', () => {
    const file = capture('usb', [
      [step('rest'), usb({ 0: 131, 3: 124 })],
      [step('south'), usb({ 7: 0x28 })],
      [step('dpad_up'), usb({ 7: 0x00 })],
      [step('left_trigger_max'), usb({ 4: 255 })],
      [step('lefty_min'), usb({ 1: 0 })],
      [step('rightx_max'), usb({ 2: 255, 3: 150 })],
      [mute, usb({ 9: 0x04 })]
    ]);
    expect(checkCapture(file)).toEqual([]);
  });

  it('names a button read as the wrong one', () => {
    const file = capture('usb', [[step('east'), usb({ 7: 0x28 })]]);
    expect(checkCapture(file)).toEqual([
      'east, report 1 (0x01): south held.',
      'east, report 1 (0x01): east not held.'
    ]);
  });

  it('names an axis short of the end it was held at, or read as another axis', () => {
    const short = capture('usb', [[step('leftx_max'), usb({ 0: 200 })]]);
    expect(checkCapture(short)).toEqual([
      'leftx_max, report 1 (0x01): leftx at 0.57, not at its max.'
    ]);
    const swapped = capture('usb', [[step('leftx_max'), usb({ 1: 255 })]]);
    expect(checkCapture(swapped)).toEqual([
      'leftx_max, report 1 (0x01): leftx at 0.00, not at its max.',
      'leftx_max, report 1 (0x01): lefty at 1.00.'
    ]);
  });

  it('holds the rest step to rest, with room for a drifting stick', () => {
    const drifting = capture('usb', [[step('rest'), usb({ 0: 150 })]]);
    expect(checkCapture(drifting)).toEqual([]);
    const pushed = capture('usb', [[step('rest'), usb({ 0: 200, 5: 40 })]]);
    expect(checkCapture(pushed)).toEqual([
      'rest, report 1 (0x01): leftx at 0.57, not at rest.',
      'rest, report 1 (0x01): right_trigger at 0.16, not at rest.'
    ]);
  });

  it('holds touch, motion and the battery to how the pad was held', () => {
    const touchpad: CaptureStep = { key: 'touchpad', buttons: ['touchpad'], axes: {} };
    // A finger lands as contact 0, number 5, at 960, 540: the middle of the surface.
    const finger = { 32: 0x05, 33: 0xc0, 34: 0xc3, 35: 0x21 };
    expect(checkCapture(capture('usb', [[touchpad, usb({ 9: 0x02, ...finger })]]))).toEqual([]);
    expect(checkCapture(capture('usb', [[touchpad, usb({ 9: 0x02 })]]))).toEqual([
      'touchpad, report 1 (0x01): no finger on the touchpad.'
    ]);
    expect(checkCapture(capture('usb', [[step('rest'), usb(finger)]]))).toEqual([
      'rest, report 1 (0x01): a finger on contact 0 at rest.'
    ]);
    // The accelerometer read from the wrong bytes, the gyroscope spinning, a status unknown.
    expect(
      checkCapture(capture('usb', [[step('rest'), usb({ 24: 0, 16: 0x40, 52: 0x38 })]]))
    ).toEqual([
      'rest, report 1 (0x01): the accelerometer at 0.00 g.',
      "rest, report 1 (0x01): the gyroscope's axis 0 at 1000°/s.",
      'rest, report 1 (0x01): a battery status it cannot read.'
    ]);
  });

  it('lets a control the report leaves out light nothing else', () => {
    // Mute over Bluetooth's reduced report, which has no Mute: nothing may read as held.
    expect(checkCapture(capture('bluetooth', [[mute, reduced()]]))).toEqual([]);
    expect(checkCapture(capture('bluetooth', [[mute, reduced({ 6: 0x01 })]]))).toEqual([
      'misc1, report 1 (0x01): guide held.'
    ]);
  });

  it('checks the bus against the descriptor, and every report against a format', () => {
    const wrongBus = capture('bluetooth', [[step('rest'), reduced()]], [[1, 63]]);
    expect(checkCapture(wrongBus)).toEqual([
      'The descriptor gives the bus as usb, but it was captured over bluetooth.'
    ]);
    const unknown = capture('usb', [[step('rest'), '0000']]);
    expect(checkCapture(unknown)).toEqual([
      'rest, report 1 (0x01): no format for 2 bytes over usb.'
    ]);
  });

  it('reports a damaged report, and a pad or version it cannot check', () => {
    const full = capture('bluetooth', []);
    full.steps.push({ ...step('rest'), reports: [{ id: 0x31, data: '00'.repeat(77) }] });
    expect(checkCapture(full)).toEqual(['rest, report 1 (0x31): read as damaged.']);
    const other = capture('usb', []);
    other.device.product = '0000';
    expect(checkCapture(other)).toEqual(['No decoder for 054c:0000.']);
    expect(modelOf(other)).toBeUndefined();
    const newer = { ...capture('usb', []), padbench_capture: 3 } as unknown as CaptureFile;
    expect(checkCapture(newer)).toEqual([
      'A capture of version 3, which this checker does not know.'
    ]);
  });
});

// The checker on a generic pad, against captures made up from GP2040-CE's descriptor at v0.7.12
// and read through its record's map.

function item(size: number, count: number, rest: Partial<HidItem>): HidItem {
  return {
    reportId: 0,
    reportSize: size,
    reportCount: count,
    logicalMinimum: 0,
    logicalMaximum: 1,
    isConstant: false,
    isArray: false,
    isAbsolute: true,
    hasNull: false,
    ...rest
  };
}

const BOARD_ITEMS = [
  item(1, 32, { usageMinimum: 0x9_0001, usageMaximum: 0x9_0020 }),
  item(4, 1, { usages: [0x1_0039], logicalMaximum: 7, hasNull: true }),
  item(4, 1, { isConstant: true, isArray: true }),
  item(8, 4, { usages: [0x1_0030, 0x1_0031, 0x1_0032, 0x1_0035], logicalMaximum: 255 })
];

/** A GP2040-CE report: the Buttons held, by their bit, the hat, and X, Y, Z and Rz. */
function board(held: number[] = [], hat = 8, axes = [128, 128, 128, 128]): string {
  const bytes = [0, 0, 0, 0, hat, ...axes];
  for (const bit of held) bytes[bit >> 3] |= 1 << (bit & 7);
  return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
}

function boardCapture(steps: [CaptureStep, string][]): CaptureFile {
  return {
    padbench_capture: 2,
    date: '2026-10-01',
    device: {
      vendor: '10c4',
      product: '82c0',
      name: 'GP2040-CE (Generic)',
      bus: 'usb',
      collections: [{ usagePage: 1, usage: 5, inputReports: [[0, 9]], items: BOARD_ITEMS }]
    },
    steps: steps.map(([s, data]) => ({ ...s, reports: [{ id: 0, data }] }))
  };
}

describe('checkCapture, on a generic pad', () => {
  const file = boardCapture([
    [step('rest'), board([], 8, [130, 126, 128, 128])],
    [step('south'), board([1])],
    // Up on the hat, and Button 17, which repeats it.
    [step('dpad_up'), board([16], 0)],
    // L2, a trigger that only clicks.
    [step('left_trigger_max'), board([6])],
    [step('lefty_min'), board([], 8, [128, 0, 128, 128])],
    [step('righty_max'), board([], 8, [128, 128, 128, 255])],
    [step('guide'), board([12])],
    [mute, board([13])]
  ]);
  const map = mapOf(file)!;

  it("passes a capture its record's map reads as it was held", () => {
    expect(map).toBeDefined();
    expect(checkCapture(file, map)).toEqual([]);
  });

  it('names a control the map gets wrong, or does not name', () => {
    const swapped: ControlMap = { ...map, map: { ...map.map, south: 'button2', east: 'button1' } };
    expect(checkCapture(file, swapped)).toEqual([
      'south, report 1 (0x00): east held.',
      'south, report 1 (0x00): south not held.'
    ]);
    const touchpad: CaptureStep = { key: 'touchpad', buttons: ['touchpad'], axes: {} };
    // GP2040-CE's A3, which the map leaves numbered.
    expect(checkCapture(boardCapture([[touchpad, board([14])]]), map)).toEqual([
      'touchpad, report 1 (0x00): the map does not name touchpad.'
    ]);
  });

  it('waits for a map, without which its labels say nothing of numbers', () => {
    expect(modelOf(file)).toBeDefined();
    expect(checkCapture(file)).toEqual(['No map names the controls of 10c4:82c0.']);
  });
});
