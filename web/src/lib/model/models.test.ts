import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STANDARD_AXES, STANDARD_BUTTONS, type DeviceInfo } from '$lib/input/contract';
import { nameControls, type ControlMap } from '$lib/input/control-map';
import { SDL_FIELD } from '$lib/input/sdl-mapping';
import { decoderFor } from '$lib/input/hid/decoders';
import { LAYOUTS } from '$lib/ui/pad/layouts';
import { PINS, readRecords, recordsDigest } from '../../../scripts/models';
import { LABEL_SETS } from './controls';
import {
  EXTRAS,
  FAMILIES,
  FAMILY_LABELS,
  KINDS,
  ModelList,
  NONE,
  NUMBERINGS,
  modelName,
  narrow,
  sharedMaps,
  vendorOf,
  type Identity,
  type Model,
  type ModelsFile
} from './models';

// Model matching (docs/plan.md, Model matching), first on a small list made for each rule, then
// on the records in web/models/ and the models.json written from them.

const file: ModelsFile = {
  format: 1,
  sources: {},
  makers: { '045e': 'Microsoft', '054c': 'Sony', '0f0d': 'HORI', '1532': 'Razer' },
  ids: {
    '045e:028e': { family: 'xinput', name: 'Xbox 360 Controller', copied: true },
    '045e:0b13': { family: 'xbox-one', name: 'Xbox Series X Controller' },
    '054c:0ce6': { family: 'ps5', name: 'PS5 Controller' },
    '054c:09cc': { family: 'ps4', copied: true },
    '057e:2006': { family: 'joy-con', name: 'Nintendo Switch Joy-Con (L)' },
    '0f0d:0084': { family: 'ps4', layout: 'fight-pad' },
    '0f0d:011c': { family: 'ps4', layout: 'arcade' },
    '1532:0401': { family: 'ps4', name: 'Razer Panthera', copied: true },
    '3537:103e': { family: 'xinput', name: 'Gamesir Xbox Controller' },
    '10c4:82c0': { copied: true },
    '12ba:0200': { family: 'ps3', kind: 'guitar' }
  },
  hints: [{ pattern: 'leverless', layout: 'leverless' }],
  generic: ['Controller', 'Wireless Controller'],
  prefixes: ['Sony Interactive Entertainment'],
  records: '',
  models: {
    'sony-dualsense': {
      brand: 'Sony',
      name: 'DualSense',
      layout: 'pad',
      labels: 'playstation',
      family: 'ps5',
      extras: ['touchpad', 'misc1'],
      ids: [
        { id: '054c:0ce6', bus: 'usb' },
        { id: '054c:0ce6', bus: 'bluetooth' }
      ],
      names: ['^(Sony Interactive Entertainment )?DualSense Wireless Controller$']
    },
    'sony-dualshock-4': {
      brand: 'Sony',
      name: 'DualShock 4',
      layout: 'pad',
      labels: 'playstation',
      ids: [{ id: '054c:09cc' }],
      names: ['^Wireless Controller$']
    },
    'microsoft-xbox-360-controller': {
      brand: 'Microsoft',
      name: 'Xbox 360 Controller',
      layout: 'pad',
      labels: 'xbox',
      ids: [{ id: '045e:028e', bus: 'usb' }]
    },
    'gp2040-ce': {
      brand: 'Open Stick Community',
      name: 'GP2040-CE',
      ids: [
        { id: '1532:0401', mode: 'ps4', copied: true },
        { id: '054c:09cc', mode: 'ps4', copied: true },
        { id: '045e:028e', mode: 'xinput', copied: true },
        { id: '10c4:82c0', mode: 'hid', names: ['^GP2040-CE \\(Generic\\)$'] },
        { id: '10c4:82c0', mode: 'ps3', names: ['^GP2040-CE \\(PS3\\)$'] }
      ],
      names: ['^GP2040-CE \\((PS4|PS3|Xbox One|Generic)\\)$']
    },
    'gamesir-super-nova': {
      brand: 'GameSir',
      name: 'Super Nova',
      layout: 'pad',
      labels: 'xbox',
      ids: [{ id: '3537:103e', mode: 'xinput', bus: 'dongle' }]
    },
    'gamesir-tarantula-pro': {
      brand: 'GameSir',
      name: 'Tarantula Pro',
      layout: 'pad',
      labels: 'xbox',
      ids: [{ id: '3537:103e', mode: 'xinput', bus: 'dongle' }]
    }
  }
};

const list = new ModelList(file);
const ids = (vendor: number, product: number, name?: string) => ({ vendor, product, name });

describe('ModelList.recognise, by ids and name', () => {
  it('names a model from ids only its record lists, with the connection when they say it', () => {
    const known = list.recognise(ids(0x054c, 0x0ce6, 'DualSense Wireless Controller'));
    expect(known.model?.id).toBe('sony-dualsense');
    expect(known.settled).toBe('ids');
    expect(known.bus).toBeUndefined();
    expect(known).toMatchObject({ family: 'ps5', labels: 'playstation', layout: 'pad' });
    expect(known.layoutFrom).toBe('model');
    expect(known.maker).toBe('Sony');
    expect(list.recognise(ids(0x3537, 0x103e)).candidates).toHaveLength(2);
  });

  it('names a model by its name alone, as Safari reports a pad with no ids', () => {
    const known = list.recognise({ name: 'DualSense Wireless Controller' });
    expect(known.model?.id).toBe('sony-dualsense');
    expect(known.settled).toBe('name');
    // Chrome on Linux puts the USB maker's name first.
    const linux = list.recognise({
      name: 'Sony Interactive Entertainment DualSense Wireless Controller'
    });
    expect(linux.model?.id).toBe('sony-dualsense');
  });

  it('never names a model from a copied id alone, and says what the pad presents as', () => {
    const known = list.recognise(ids(0x045e, 0x028e));
    expect(known.model).toBeUndefined();
    expect(known.presentsAs).toBe('Microsoft Xbox 360 Controller');
    expect(known.candidates.map((m) => m.id).sort()).toEqual([
      'gp2040-ce',
      'microsoft-xbox-360-controller'
    ]);
    // Its family gives the labels, but says nothing of the layout.
    expect(known).toMatchObject({ family: 'xinput', labels: 'xbox' });
    expect(known.layoutFrom).toBeUndefined();
  });

  it('lets a name settle which pad a copied id is, in the mode it presents', () => {
    const board = list.recognise(ids(0x1532, 0x0401, 'GP2040-CE (PS4)'));
    expect(board.model?.id).toBe('gp2040-ce');
    expect(board).toMatchObject({ family: 'ps4', labels: 'playstation' });
    expect(board.presentsAs).toBe('Razer Panthera');
    // GP2040-CE goes into any case, so its layout is a guess, and says so.
    expect(board.layout).toBeUndefined();
    expect(board.layoutFrom).toBeUndefined();
  });

  it('never settles a copied id by a common name, which its copies report too', () => {
    const pad = list.recognise(ids(0x054c, 0x09cc, 'Wireless Controller'));
    expect(pad.model).toBeUndefined();
    expect(pad.candidates.map((m) => m.id).sort()).toEqual(['gp2040-ce', 'sony-dualshock-4']);
    expect(pad.presentsAs).toBe('Sony DualShock 4');
    // Nor with the maker's name Chrome on Linux puts first.
    const linux = list.recognise(
      ids(0x054c, 0x09cc, 'Sony Interactive Entertainment Wireless Controller')
    );
    expect(linux.model).toBeUndefined();
    expect(list.generic('Sony Interactive Entertainment Wireless Controller')).toBe(true);
    expect(list.generic('Sony Interactive Entertainment DualSense Wireless Controller')).toBe(
      false
    );
  });

  it('takes the mode whose names match, of a record that lists one id in several', () => {
    expect(list.recognise(ids(0x10c4, 0x82c0, 'GP2040-CE (PS3)'))).toMatchObject({
      family: 'ps3',
      labels: 'playstation'
    });
    expect(list.recognise(ids(0x10c4, 0x82c0, 'GP2040-CE (Generic)')).family).toBe('hid');
  });

  it('matches a name with runs of spaces as SDL writes it, whichever comes first', () => {
    const spacing = new ModelList(file);
    const doubled = { name: 'DualSense  Wireless  Controller' };
    expect(spacing.recognise(doubled).model?.id).toBe('sony-dualsense');
    expect(spacing.recognise({ name: 'DualSense Wireless Controller' }).model?.id).toBe(
      'sony-dualsense'
    );
  });

  it('never names a model by a common name alone, but offers it', () => {
    const known = list.recognise({ name: 'Wireless Controller' });
    expect(known.model).toBeUndefined();
    expect(known.candidates.map((m) => m.id)).toEqual(['sony-dualshock-4']);
  });

  it('presents a pad with no ids as the only model its name could be, still unsettled', () => {
    // As Apple's Game Controller framework names a DualShock 4, in Safari and Chrome on a Mac.
    const known = list.recognise({ name: 'Wireless Controller' });
    expect(known.presenting?.id).toBe('sony-dualshock-4');
    expect(known).toMatchObject({
      presentsAs: 'Sony DualShock 4',
      labels: 'playstation',
      layout: 'pad',
      layoutFrom: 'name'
    });
    expect(known.model).toBeUndefined();
    expect(known.settled).toBeUndefined();
    // "None of these" says it is none of them, and ids say what a pad presents as by themselves.
    expect(list.recognise({ name: 'Wireless Controller' }, NONE).presenting).toBeUndefined();
    expect(list.recognise(ids(0x0f0d, 0x0084, 'Wireless Controller')).presenting).toBeUndefined();
  });

  it('gives a pad with no ids what every model its name could be shares, and nothing else', () => {
    const pad = (name: string, labels: 'xbox' | 'playstation', layout: 'pad' | 'fight-pad') => ({
      brand: 'Maker',
      name,
      layout,
      labels,
      family: 'xinput' as const,
      names: ['^Twin Pad$']
    });
    const twins = (second: ReturnType<typeof pad>) =>
      new ModelList({ ...file, models: { one: pad('One', 'xbox', 'pad'), two: second } }).recognise(
        { name: 'Twin Pad' }
      );
    const alike = twins(pad('Two', 'xbox', 'pad'));
    expect(alike.candidates.map((m) => m.id)).toEqual(['one', 'two']);
    expect(alike.presenting).toBeUndefined();
    expect(alike.presentsAs).toBeUndefined();
    expect(alike).toMatchObject({
      family: 'xinput',
      labels: 'xbox',
      layout: 'pad',
      layoutFrom: 'name'
    });
    // Where they differ, neither; the family they share gives its own labels and a pad.
    const apart = twins(pad('Two', 'playstation', 'fight-pad'));
    expect(apart).toMatchObject({ family: 'xinput', labels: 'xbox', layoutFrom: 'family' });
  });

  it('takes the family and layout of ids no record lists from the lists', () => {
    expect(list.recognise(ids(0x0f0d, 0x0084, 'Wireless Controller'))).toMatchObject({
      family: 'ps4',
      labels: 'playstation',
      layout: 'fight-pad',
      layoutFrom: 'ids',
      maker: 'HORI',
      // A common name offers no model for a pad whose ids say more.
      candidates: []
    });
    // What SDL lists as no pad is never drawn as one from its family.
    expect(list.recognise(ids(0x12ba, 0x0200))).toMatchObject({ family: 'ps3' });
    expect(list.recognise(ids(0x12ba, 0x0200)).layoutFrom).toBeUndefined();
    // A lone Joy-Con keeps Xbox's labels, since Chrome turns it sideways.
    expect(list.recognise(ids(0x057e, 0x2006))).toMatchObject({
      labels: 'xbox',
      layout: 'pad',
      layoutFrom: 'family'
    });
    expect(list.recognise({ name: 'Snack Box Leverless' })).toMatchObject({
      layout: 'leverless',
      layoutFrom: 'name'
    });
    // Nothing knows these, so nothing is proposed, and the pad is drawn as a guess.
    expect(list.recognise(ids(0x1234, 0x5678, 'Some Pad'))).toEqual({ candidates: [] });
  });

  it('gives the family whose words a pad prints: its model’s, or the one it presents as', () => {
    expect(list.recognise(ids(0x0f0d, 0x0084)).printed).toBe('ps4');
    expect(list.recognise(ids(0x054c, 0x0ce6)).printed).toBe('ps5');
    expect(list.recognise(ids(0x1532, 0x0401, 'GP2040-CE (PS4)')).printed).toBe('ps4');
  });

  it('knows the connection when the model’s entries for its ids name one', () => {
    expect(list.recognise(ids(0x3537, 0x103e), 'gamesir-super-nova').bus).toBe('dongle');
    expect(list.recognise(ids(0x045e, 0x028e), 'microsoft-xbox-360-controller').bus).toBe('usb');
  });

  it('names whose ids a device reports: the one pad that owns them, the lists, or the maker', () => {
    expect(list.recognise(ids(0x054c, 0x0ce6)).idsName).toBe('Sony DualSense');
    // A copy's ids name the pad it copies them from.
    expect(list.recognise(ids(0x054c, 0x09cc, 'GP2040-CE (PS4)')).idsName).toBe('Sony DualShock 4');
    // Ids no record owns, or two records do, go by the lists' name, after the maker where the name
    // leaves it out.
    expect(list.recognise(ids(0x045e, 0x0b13)).idsName).toBe('Microsoft Xbox Series X Controller');
    expect(list.recognise(ids(0x1532, 0x0401)).idsName).toBe('Razer Panthera');
    expect(list.recognise(ids(0x3537, 0x103e)).idsName).toBe('Gamesir Xbox Controller');
    // Failing a name, the maker; failing that, nothing, as for a pad with no ids.
    expect(list.recognise(ids(0x0f0d, 0x0084)).idsName).toBe('HORI');
    expect(list.recognise(ids(0x1234, 0x5678)).idsName).toBeUndefined();
    expect(list.recognise({ name: 'DualSense Wireless Controller' }).idsName).toBeUndefined();
  });

  it('recognises no keyboard', () => {
    expect(list.recognise({ keyboard: true })).toEqual({ candidates: [] });
  });
});

describe('ModelList.recognise, with the player’s answer', () => {
  it('takes the answer over what the ids and name say', () => {
    const known = list.recognise(ids(0x045e, 0x028e), 'microsoft-xbox-360-controller');
    expect(known.model?.id).toBe('microsoft-xbox-360-controller');
    expect(known.settled).toBe('answer');
    expect(known.candidates).toEqual([]);
    // Its own ids: what it is, not what it presents as.
    expect(known.presentsAs).toBeUndefined();
    expect(known.layoutFrom).toBe('model');

    const board = list.recognise(ids(0x045e, 0x028e), 'gp2040-ce');
    expect(board.presentsAs).toBe('Microsoft Xbox 360 Controller');
    expect(board.family).toBe('xinput');
  });

  it('asks no more after "None of these", and ignores an answer that names no model', () => {
    const none = list.recognise(ids(0x045e, 0x028e), NONE);
    expect(none.model).toBeUndefined();
    expect(none.candidates).toEqual([]);
    expect(none.presentsAs).toBe('Microsoft Xbox 360 Controller');
    expect(list.recognise(ids(0x054c, 0x0ce6), 'gone').model?.id).toBe('sony-dualsense');
  });
});

describe('sharedMaps', () => {
  // A stick whose record maps its PS4 mode under one id and its PS5 mode under another, as HORI's
  // Fighting Stick α's maps the ids the stick on hand presents, beside ids the lists give it.
  const map = (south: string) => ({ map: { south } });
  const stick = new ModelList({
    ...file,
    ids: {},
    models: {
      stick: {
        brand: 'HORI',
        name: 'Fighting Stick',
        ids: [
          { id: '0f0d:0001', mode: 'ps4', bus: 'usb', controls: { hid: map('button1') } },
          { id: '0f0d:0002', mode: 'ps4', bus: 'usb' },
          { id: '0f0d:0003', mode: 'ps5', bus: 'usb', controls: { hid: map('button2') } },
          { id: '0f0d:0004', mode: 'ps5', bus: 'bluetooth' },
          { id: '0f0d:0005', mode: 'xinput', bus: 'usb' }
        ],
        names: ['^HORI Fighting Stick$']
      }
    }
  });
  const shared = (product: number, name?: string, answer?: string) =>
    sharedMaps(stick.recognise(ids(0x0f0d, product, name), answer), 'hid');

  it("gives a pad's ids the maps its record gives their mode, over their connection, under others", () => {
    expect(shared(0x0002)).toEqual([map('button1')]);
    expect(shared(0x0004)).toEqual([]);
    expect(shared(0x0005)).toEqual([]);
    // Ids with a map of their own share none.
    expect(shared(0x0001)).toEqual([]);
  });

  it('gives a pad its record does not list, which its name or an answer settles, every map', () => {
    expect(shared(0x00ff, 'HORI Fighting Stick')).toEqual([map('button1'), map('button2')]);
    expect(shared(0x00ff, undefined, 'stick')).toEqual([map('button1'), map('button2')]);
    expect(shared(0x00ff)).toEqual([]);
  });
});

describe('ModelList.search', () => {
  it('finds models by every word typed, in brand and name, in order', () => {
    expect(list.search('gamesir').map(modelName)).toEqual([
      'GameSir Super Nova',
      'GameSir Tarantula Pro'
    ]);
    expect(list.search('  sony   dual ').map((m) => m.id)).toEqual([
      'sony-dualsense',
      'sony-dualshock-4'
    ]);
    expect(list.search('')).toHaveLength(Object.keys(file.models).length);
  });
});

describe('narrow', () => {
  const [dualsense, ds4, xbox] = [
    'sony-dualsense',
    'sony-dualshock-4',
    'microsoft-xbox-360-controller'
  ].map((id) => list.model(id)!);

  it('keeps the models that have every extra control the pad was seen to press', () => {
    const models = [dualsense, ds4, xbox];
    // The standard controls say nothing.
    expect(narrow(models, ['south', 'left_trigger'])).toEqual(models);
    // Mute: only the DualSense has it.
    expect(narrow(models, ['south', 'misc1'])).toEqual([dualsense]);
  });

  it('keeps only the models with all of them, not any', () => {
    const touchpad: Model = { ...ds4, extras: ['touchpad'] };
    expect(narrow([touchpad, dualsense], ['touchpad', 'misc1'])).toEqual([dualsense]);
  });

  it('keeps them all rather than none', () => {
    expect(narrow([ds4, xbox], ['misc1'])).toEqual([ds4, xbox]);
  });
});

describe('modelName', () => {
  it('puts the brand first, unless the name starts with it', () => {
    expect(modelName({ brand: 'Sony', name: 'DualSense' })).toBe('Sony DualSense');
    expect(modelName({ brand: 'Nintendo', name: 'Nintendo Switch Pro Controller' })).toBe(
      'Nintendo Switch Pro Controller'
    );
  });
});

describe('vendorOf', () => {
  const ids = (...entries: Identity[]) => ({ ids: entries });

  it('gives the vendor id all of a model’s own ids share, leaving out those it copies', () => {
    expect(vendorOf([ids({ id: '054c:0ce6', bus: 'usb' }, { id: '054c:0ce6' })])).toBe(0x054c);
    expect(vendorOf([ids({ id: '045e:0b12' }, { id: '045e:02ff', copied: true })])).toBe(0x045e);
    expect(vendorOf([ids({ id: '10c4:82c0' }, { id: '0f0d:0092' })])).toBeUndefined();
    expect(vendorOf([ids({ id: '054c:09cc', copied: true })])).toBeUndefined();
    expect(vendorOf([{}])).toBeUndefined();
  });

  it('gives the one several models share, and none for models of two makers, or none', () => {
    const xbox = [ids({ id: '045e:0b12' }), ids({ id: '045e:0b22' }), ids({ id: '045e:02ea' })];
    expect(vendorOf(xbox)).toBe(0x045e);
    expect(vendorOf([...xbox, ids({ id: '054c:0ce6' })])).toBeUndefined();
    expect(vendorOf([])).toBeUndefined();
  });
});

/** Every field a record may hold (see web/models/README.md), and each of its ids. */
const TEMPLATE = {
  brand: 0,
  name: 0,
  layout: 0,
  labels: 0,
  family: 0,
  extras: 0,
  ids: 0,
  names: 0
};
const ID_TEMPLATE = { id: 0, mode: 0, bus: 0, labels: 0, copied: 0, names: 0, controls: 0 };

/** What is wrong with a mode's map of numbered controls, in words; nothing when nothing is. */
function mapProblems(controls: NonNullable<Identity['controls']>): string[] {
  const problems: string[] = [];
  const buttons: readonly string[] = STANDARD_BUTTONS;
  const axes: readonly string[] = STANDARD_AXES;
  const triggers = ['left_trigger', 'right_trigger'];
  for (const [numbering, { map, repeats = [], ranges = {}, unverified, ...rest }] of Object.entries(
    controls
  )) {
    if (!(NUMBERINGS as readonly string[]).includes(numbering)) problems.push(`${numbering}?`);
    if (Object.keys(rest).length > 0) problems.push(`${Object.keys(rest)} in ${numbering}`);
    if (unverified !== undefined && unverified !== 'players')
      problems.push(`unverified ${String(unverified)}`);
    const used = new Set<string>();
    for (const [named, numbered = ''] of Object.entries(map)) {
      const button = /^button(0|[1-9][0-9]*)$/.test(numbered);
      const axis = /^axis(0|[1-9][0-9]*)~?$/.test(numbered);
      const half = /^axis(0|[1-9][0-9]*)[+-]$/.test(numbered);
      const fits = buttons.includes(named)
        ? button
        : axes.includes(named) && (axis || ((button || half) && triggers.includes(named)));
      if (!fits) problems.push(`${named}: ${numbered}`);
      // An axis gives each of its halves once, and is never named whole beside them.
      const control = numbered.replace(/[~+-]$/, '');
      const clashes = half ? [numbered, control] : [control, `${control}+`, `${control}-`];
      if (clashes.some((clash) => used.has(clash))) problems.push(`${control} twice`);
      used.add(half ? numbered : control);
    }
    for (const repeat of repeats) {
      const clashes = [repeat, `${repeat}+`, `${repeat}-`];
      if (!/^(button|axis)(0|[1-9][0-9]*)$/.test(repeat) || clashes.some((c) => used.has(c))) {
        problems.push(`repeats ${repeat}`);
      }
      used.add(repeat);
    }
    // A range is a whole axis's the map names: its minimum, rest and maximum, rising, within it.
    for (const [named, range] of Object.entries(ranges)) {
      const whole = /^axis(0|[1-9][0-9]*)~?$/.test(map[named as keyof typeof map] ?? '');
      const values: unknown[] = Array.isArray(range) ? range : [];
      const fractions = values.every((f) => typeof f === 'number' && f >= 0 && f <= 1);
      const [min, center, max] = values as number[];
      if (!whole || values.length !== 3 || !fractions || !(min < center && center < max)) {
        problems.push(`ranges ${named}`);
      }
    }
  }
  return problems;
}

/** Whether a mode's maps give any axis a range, which stands in for the pad's own calibration, so
 * only a pad whose calibration padbench reads elsewhere may have one: the Sticks card's note on
 * estimates points there (control-map.ts). */
function ranged(controls: NonNullable<Identity['controls']>): boolean {
  return Object.values(controls).some(({ ranges = {} }) => Object.keys(ranges).length > 0);
}

/** Whether WebHID's decoder for ids, `vvvv:pppp`, reads the pad's own calibration of its sticks,
 * as the engine's does too. */
function calibrated(ids: string): boolean {
  const [vendor, product] = ids.split(':').map((hex) => parseInt(hex, 16));
  return decoderFor(vendor, product)?.calibrate !== undefined;
}

// The hand-edited files in web/models/, and models.json, which must be written from them.
describe('web/models and models.json', () => {
  const { overrides, models } = readRecords();
  const written = JSON.parse(
    readFileSync(new URL('../../../static/models.json', import.meta.url), 'utf8')
  ) as ModelsFile;
  const id = /^[0-9a-f]{4}:[0-9a-f]{4}$/;
  const vendor = /^[0-9a-f]{4}$/;
  const layouts: readonly string[] = LAYOUTS.filter((layout) => layout !== 'leverless-keys');
  const oneOf = (values: readonly string[]) => (value: string | undefined) =>
    value === undefined || values.includes(value);

  it('holds records whose every value is one padbench knows', () => {
    // Beside the records, only the override file and the README.
    const others = readdirSync(new URL('../../../models/', import.meta.url)).filter(
      (file) => !file.endsWith('.json') && file !== 'README.md'
    );
    expect(others).toEqual([]);
    for (const [slug, record] of Object.entries(models)) {
      const where = `${slug}.json`;
      expect(
        Object.keys(record).every((field) => field in TEMPLATE),
        where
      ).toBe(true);
      expect(record.brand.trim(), where).not.toBe('');
      expect(record.name.trim(), where).not.toBe('');
      // Keyboard keys set no board apart, so only the toggle on a leverless drawing chooses them.
      expect(oneOf(layouts)(record.layout), where).toBe(true);
      expect(oneOf(LABEL_SETS)(record.labels), where).toBe(true);
      expect(oneOf(FAMILIES)(record.family), where).toBe(true);
      for (const extra of record.extras ?? []) expect(EXTRAS, where).toContain(extra);
      for (const entry of record.ids ?? []) {
        expect(entry.id, where).toMatch(id);
        expect(
          Object.keys(entry).every((field) => field in ID_TEMPLATE),
          where
        ).toBe(true);
        expect(mapProblems(entry.controls ?? {}), `${where}: ${entry.id}`).toEqual([]);
        if (ranged(entry.controls ?? {})) {
          expect(calibrated(entry.id), `${where}: ${entry.id} has ranges`).toBe(true);
        }
        for (const name of entry.names ?? []) expect(name, where).toMatch(/^\^.*\$$/);
        expect(oneOf(FAMILIES)(entry.mode), where).toBe(true);
        expect(oneOf(['usb', 'bluetooth', 'dongle'])(entry.bus), where).toBe(true);
        expect(oneOf(LABEL_SETS)(entry.labels), where).toBe(true);
        expect([undefined, true], where).toContain(entry.copied);
      }
      for (const name of record.names ?? []) {
        expect(() => new RegExp(name, 'i'), where).not.toThrow();
        expect(name, where).toMatch(/^\^.*\$$/);
      }
      const entries = (record.ids ?? []).map((e) => JSON.stringify(e));
      expect(new Set(entries).size, `${where}: an entry twice`).toBe(entries.length);
      // Where the same ids stand for several modes, each mode's name picks it.
      for (const entry of record.ids ?? []) {
        const modes = new Set(
          record.ids?.filter((other) => other.id === entry.id).map((other) => other.mode)
        );
        if (modes.size > 1) expect(entry.names, `${where}: ${entry.id} in each mode`).toBeTruthy();
      }
    }
  });

  it("marks a map taken from players' checks unverified, and nothing else", () => {
    const map = { south: 'button1' } as const;
    expect(mapProblems({ hid: { map, unverified: 'players' } })).toEqual([]);
    const marked = { map, unverified: 'me' } as unknown as ControlMap;
    expect(mapProblems({ hid: marked })).toEqual(['unverified me']);
  });

  it('holds an override file of known vendors, ids, layouts and families', () => {
    for (const kind of Object.values(written.ids).map((listed) => listed.kind)) {
      expect(oneOf(KINDS)(kind)).toBe(true);
    }
    for (const v of [...Object.keys(overrides.makers), ...overrides.ignore]) {
      expect(v).toMatch(vendor);
    }
    for (const [key, change] of Object.entries(overrides.ids)) {
      expect(key).toMatch(id);
      expect(change.note?.trim(), `${key} says why`).toBeTruthy();
      expect(change.layout === null || oneOf(layouts)(change.layout), key).toBe(true);
      expect(change.family === null || oneOf(FAMILIES)(change.family), key).toBe(true);
      expect(mapProblems(change.controls ?? {}), key).toEqual([]);
      if (ranged(change.controls ?? {})) expect(calibrated(key), `${key} has ranges`).toBe(true);
    }
    for (const hint of overrides.hints) expect(layouts).toContain(hint.layout);
  });

  it('is written from them, at the generator’s pins', () => {
    expect(written.models).toEqual(models);
    expect(written.hints).toEqual(overrides.hints);
    expect(written.generic).toEqual(overrides.generic);
    for (const [key, change] of Object.entries(overrides.ids)) {
      const listed = written.ids[key] ?? {};
      if (change.copied) expect(listed.copied, key).toBe(true);
      if (change.name !== undefined) expect(listed.name, key).toBe(change.name ?? undefined);
      if (change.layout !== undefined) expect(listed.layout, key).toBe(change.layout ?? undefined);
      if (change.family !== undefined) expect(listed.family, key).toBe(change.family ?? undefined);
      expect(listed.controls, key).toEqual(change.controls);
    }
    for (const [slug, record] of Object.entries(models)) {
      for (const entry of record.ids ?? []) {
        if (entry.copied) expect(written.ids[entry.id]?.copied, `${slug}: ${entry.id}`).toBe(true);
      }
    }
    for (const [key, maker] of Object.entries(overrides.makers)) {
      expect(written.makers[key]).toBe(maker ?? undefined);
    }
    // Anything else, such as an override taken out, changes the digest.
    expect(written.records).toBe(recordsDigest(overrides, models));
    // A copied id says nothing of the layout of the pads presenting it, unless the override file
    // says so for it.
    for (const [key, listed] of Object.entries(written.ids)) {
      if (listed.copied && listed.layout) expect(overrides.ids[key]?.layout, key).toBeDefined();
    }
    expect(written.sources.sdl.commit).toBe(PINS.sdl.commit);
    expect(written.sources.sdl.version).toBe(`ppy.SDL3-CS ${PINS.sdl.ppy}`);
    expect(written.sources.gcdb.commit).toBe(PINS.gcdb.commit);
    expect(written.sources.usbids.commit).toBe(PINS.usbids.commit);
  });

  it('holds only families padbench knows, and the labels they print', () => {
    for (const listed of Object.values(written.ids)) {
      expect(oneOf(FAMILIES)(listed.family)).toBe(true);
      expect(oneOf(layouts)(listed.layout)).toBe(true);
    }
    for (const family of Object.keys(FAMILY_LABELS)) expect(FAMILIES).toContain(family);
    // A record's extras are standard controls, named as the sources name them.
    for (const extra of EXTRAS) expect(STANDARD_BUTTONS).toContain(extra);
  });

  // GuliKit's TT Pro in its Xbox mode, as Chrome on Linux named it in an owner's recording: the
  // USB maker's string, then the product's, both "GuliKit X", at Microsoft's Xbox 360 ids.
  it("knows GuliKit's TT Pro in its Xbox mode by the name Chrome on Linux gives it", () => {
    const real = new ModelList(written);
    const xbox360 = { vendor: 0x045e, product: 0x028e };
    const known = real.recognise({ ...xbox360, name: 'GuliKit X GuliKit X' });
    expect(known.model?.id).toBe('gulikit-tt-pro');
    expect(known).toMatchObject({
      settled: 'ids',
      family: 'xinput',
      layout: 'pad',
      labels: 'nintendo',
      presentsAs: 'Microsoft Xbox 360 Controller',
      candidates: []
    });
    // The ids alone name no pad, nor do the names Windows and Linux's xpad give every pad at
    // them, nor a KK3 Max's own strings, "Guli" and "Gulikit X": the TT Pro is only offered.
    for (const name of [
      'Xbox 360 Controller',
      'Microsoft X-Box 360 pad',
      'Guli Gulikit X',
      'Gulikit X'
    ]) {
      const other = real.recognise({ ...xbox360, name });
      expect(other.model, name).toBeUndefined();
      expect(other.labels, name).toBe('xbox');
      expect(
        other.candidates.map((model) => model.id),
        name
      ).toContain('gulikit-tt-pro');
    }
  });

  it("knows Beitong's A1N2 in its XInput mode on Windows, macOS and Linux", () => {
    const real = new ModelList(written);
    const xbox360 = { vendor: 0x045e, product: 0x028e };
    for (const name of [
      'Controller (BEITONG A1N2 XINPUT GAMEPAD)',
      'BEITONG A1N2 XINPUT GAMEPAD',
      'BEITONG BEITONG A1N2 XINPUT GAMEPAD'
    ]) {
      const known = real.recognise({ ...xbox360, name });
      expect(known.model?.id, name).toBe('beitong-a1n2');
      expect(known.labels, name).toBe('xbox');
    }
  });

  // The two halves of a PS VR2 Sense pair, as Chrome on Windows lists them. Sony's descriptor, the
  // same for both, declares one input report of six axes and twenty buttons, each half setting
  // only the bits of its own controls, and five of them its touch sensors', which stay numbered;
  // Monado's driver (pssense_driver.c) says which bit is which.
  it('knows each half of a PS VR2 Sense pair, and names only its own controls', () => {
    const real = new ModelList(written);
    const device: Pick<DeviceInfo, 'buttons' | 'axes'> = {
      buttons: Array.from({ length: 20 }, (_, i) => ({ id: `button${i}` as const, raw: `B${i}` })),
      axes: Array.from({ length: 6 }, (_, i) => ({
        id: `axis${i}` as const,
        raw: `A${i}`,
        min: -1,
        max: 1,
        center: i < 2 ? 0 : -1,
        inverted: false
      }))
    };
    const halves = [
      {
        product: 0x0e45,
        name: 'PlayStation VR2 Sense Controller (L)',
        model: 'sony-playstation-vr2-sense-controller-l',
        buttons: ['west', 'north', 'left_shoulder', 'back', 'left_stick', 'guide'],
        axes: ['leftx', 'lefty', 'left_trigger']
      },
      {
        product: 0x0e46,
        name: 'PlayStation VR2 Sense Controller (R)',
        model: 'sony-playstation-vr2-sense-controller-r',
        buttons: ['south', 'east', 'right_shoulder', 'start', 'right_stick', 'guide'],
        axes: ['rightx', 'righty', 'right_trigger']
      }
    ];
    for (const half of halves) {
      const known = real.recognise({ vendor: 0x054c, product: half.product, name: half.name });
      expect(known.model?.id, half.name).toBe(half.model);
      expect(known, half.name).toMatchObject({
        settled: 'ids',
        layout: 'pad',
        labels: 'playstation'
      });
      const map = known.identity?.controls?.hid;
      const naming = map && nameControls(device, map);
      const named = <T extends { id: string }>(controls: readonly T[] = []) =>
        controls.map(({ id }) => id).filter((id) => !/^(button|axis)\d+$/.test(id));
      expect(named(naming?.buttons).sort(), half.name).toEqual([...half.buttons].sort());
      expect(named(naming?.axes).sort(), half.name).toEqual([...half.axes].sort());
      // The trigger's click, half its pull, repeats the trigger, so it is left out.
      expect(naming?.buttons, half.name).toHaveLength(19);
    }
  });

  it("keeps SDL_GameControllerDB's mappings in fields the page reads", () => {
    for (const [key, listed] of Object.entries(written.ids)) {
      if (listed.sdl === undefined) continue;
      expect(listed.copied, key).toBeUndefined();
      for (const field of listed.sdl.split(',')) expect(field, key).toMatch(SDL_FIELD);
    }
  });
});
