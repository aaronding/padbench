// Writes web/static/models.json, by which the page recognises controllers (docs/plan.md, Model
// matching), from four sources:
//   - SDL's own lists, at the SDL commit inside the ppy.SDL3-CS release pinned below:
//     controller_list.h, the family of each vendor and product id and a name for some, and
//     SDL_joystick.c's lists of arcade sticks and GameCube controllers, whose layout they give,
//     and of wheels, flight sticks, throttles, guitars and drum kits, which are no pads;
//   - SDL_GameControllerDB, at a pinned commit: a name for an id it gives exactly one, where SDL's
//     list has none and the id is not copied, and its Windows mapping, where it has exactly one,
//     which names a generic HID pad's controls where its record does not;
//   - usb.ids, at a pinned version: the maker behind each vendor id;
//   - padbench's own records in web/models/: the override file, which corrects the lists and maps
//     the controls of ids every pad presenting them reports alike, and one record per curated pad,
//     with its ids per mode and connection, its name patterns and its modes' maps.
// `just models` runs it when a pin or a record changes, and the file it writes is committed, so
// the website builds from its own files and offline. Each download is checked against its
// SHA-256, so a changed or refused download fails loudly rather than write a wrong file. Until the
// engine pins ppy.SDL3-CS itself (milestone 9), this file pins it.

import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  Family,
  Hint,
  Kind,
  Listed,
  ModelRecord,
  ModelsFile,
  Source
} from '../src/lib/model/models.ts';
import type { Layout } from '../src/lib/ui/pad/layouts.ts';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const records = join(repo, 'web', 'models');
const output = join(repo, 'web', 'static', 'models.json');

/** The versions read, each by an address that never changes, with the SHA-256 of each file. */
export const PINS = {
  // ppy.SDL3-CS's release, which is its NuGet version, and the SDL commit its External/SDL
  // submodule points to at that tag: `git ls-tree 2026.722.0 External/SDL`.
  sdl: {
    ppy: '2026.722.0',
    commit: 'a8591d943b7079b17fdd018dc04ec9c71dc94ae4',
    files: {
      'src/joystick/controller_list.h':
        '67c5f9c2d3862a59de1e9428ad01f1a1f9a534942692fa930f7f6a949599373f',
      'src/joystick/SDL_joystick.c':
        '5690d8e56357a6ff46eec9d5209c11cc72502ee59449bb8b4d6c1ea44bceb6f9'
    }
  },
  gcdb: {
    commit: '94c48e92e0c969b438263bc4a7c74ba2ee2103da',
    sha256: 'ade9fc954c4adc91a37eb56fc9a4caa417d07a7c1cd7533af83d664da79c91c8'
  },
  // usb.ids as the usbids/usbids repository mirrors it; its version is the file's own.
  usbids: {
    commit: '5eb613762db1e34b9218da63a88f22dd26f743c5',
    sha256: 'f5a48b0cc8dae1607c2f0bae6b8dc13f2ecef69dbeaeaf34b4be8e280d34dba4'
  }
} as const;

/** The family each of SDL's controller types presents as, or null for one that says nothing a
 * page can use. A type not here fails the run, so a new one in a later SDL is looked at. */
const FAMILY_OF_TYPE: Readonly<Record<string, Family | null>> = {
  XBox360Controller: 'xinput',
  XBoxOneController: 'xbox-one',
  XBoxEliteController: 'xbox-one',
  PS3Controller: 'ps3',
  PS4Controller: 'ps4',
  // An XInput pad printed with PlayStation's labels, as a HORI pad's PC mode is.
  XInputPS4Controller: 'ps4',
  PS5Controller: 'ps5',
  PS5EdgeController: 'ps5',
  SwitchProController: 'switch-pro',
  SwitchJoyConPair: 'switch-pro',
  SwitchInputOnlyController: 'switch',
  XInputSwitchController: 'switch',
  SwitchJoyConLeft: 'joy-con',
  SwitchJoyConRight: 'joy-con',
  Switch2ProController: 'switch-2',
  Switch2InputOnlyController: 'switch-2',
  SteamController: 'steam',
  SteamControllerV2: 'steam',
  SteamControllerNeptune: 'steam',
  SteamControllerTriton: 'steam',
  HoriSteamController: 'steam',
  // 8BitDo's pads print labels of either kind, and the rest are no pad's family.
  '8BitDoController': null,
  MobileTouch: null,
  UnknownNonSteamController: null
};

/** SDL_joystick.c's lists that say how a device is laid out, and the layout each gives. */
const LAYOUT_LISTS: readonly [list: string, layout: Layout][] = [
  ['arcadestick_devices', 'arcade'],
  ['gamecube_devices', 'gamecube']
];

/** SDL_joystick.c's lists of devices that are no pads, and what each is. */
const KIND_LISTS: readonly [list: string, kind: Kind][] = [
  ['wheel_devices', 'wheel'],
  ['flightstick_devices', 'flight-stick'],
  ['throttle_devices', 'throttle'],
  ['guitar_devices', 'guitar'],
  ['drum_devices', 'drum-kit']
];

const key = (vendor: string, product: string) =>
  `${parseInt(vendor, 16).toString(16).padStart(4, '0')}:${parseInt(product, 16)
    .toString(16)
    .padStart(4, '0')}`;

/** An entry of SDL's controller_list.h. */
export interface ListEntry {
  key: string;
  type: string;
  name?: string;
}

/**
 * Every entry of SDL's controller_list.h, in order: its ids, SDL's controller type, and its name,
 * where SDL gives one. Entries commented out are skipped. A line the pattern cannot read fails the
 * run, so a new form in a later SDL is noticed rather than dropped.
 */
export function parseControllerList(text: string): ListEntry[] {
  const entry =
    /^\s*(\/\/)?\s*\{\s*MAKE_CONTROLLER_ID\s*\(\s*0x([0-9a-f]{1,4})\s*,\s*0x([0-9a-f]{1,4})\s*\)\s*,\s*k_eControllerType_(\w+)\s*,\s*(?:NULL|"((?:[^"\\]|\\.)*)")\s*\}\s*,?\s*(?:\/\/.*)?$/i;
  const entries: ListEntry[] = [];
  for (const line of text.split('\n')) {
    if (!line.includes('MAKE_CONTROLLER_ID') || line.startsWith('#define')) continue;
    const match = entry.exec(line);
    if (!match) throw new Error(`controller_list.h: cannot read ${JSON.stringify(line)}`);
    if (match[1]) continue;
    const found: ListEntry = { key: key(match[2], match[3]), type: match[4] };
    if (match[5] !== undefined) found.name = match[5].replace(/\\(.)/g, '$1').trim();
    entries.push(found);
  }
  return entries;
}

/** The ids in one of SDL_joystick.c's lists of devices, `initial_<list>`. */
export function parseDeviceList(text: string, list: string): string[] {
  const start = text.indexOf(`static Uint32 initial_${list}[] = {`);
  const end = text.indexOf('};', start);
  if (start < 0 || end < 0) throw new Error(`SDL_joystick.c: no list ${list}`);
  const ids: string[] = [];
  for (const line of text.slice(start, end).split('\n').slice(1)) {
    if (!line.includes('MAKE_VIDPID') || /^\s*\/\//.test(line)) continue;
    const match = /^\s*MAKE_VIDPID\(\s*0x([0-9a-f]{1,4})\s*,\s*0x([0-9a-f]{1,4})\s*\)/i.exec(line);
    if (!match) throw new Error(`SDL_joystick.c: cannot read ${JSON.stringify(line)}`);
    ids.push(key(match[1], match[2]));
  }
  return ids;
}

/** One mapping of SDL_GameControllerDB: the ids it is for, its name, its fields and platform. */
interface DbEntry {
  id: string;
  name: string;
  fields: string[];
  platform?: string;
}

/**
 * SDL_GameControllerDB's mappings for vendor and product ids. Its GUIDs carry the ids for USB and
 * Bluetooth devices: the bus, a checksum of the name, then the vendor, a zero, the product and a
 * zero, each 16 bits and little-endian. The rest are skipped: GUIDs that hold a name instead;
 * iOS's, whose ids are Apple's own stand-ins; Linux's virtual devices, whose ids a driver such as
 * joycond presents, as it presents two Joy-Cons combined under a lone one's; and the placeholder
 * vendors.
 */
function dbEntries(text: string, ignored: ReadonlySet<string>): DbEntry[] {
  const entries: DbEntry[] = [];
  const le = (hex: string) => hex.slice(2, 4) + hex.slice(0, 2);
  for (const line of text.split('\n')) {
    if (line === '' || line.startsWith('#')) continue;
    const [guid, name, ...fields] = line.split(',');
    const platform = fields.find((field) => field.startsWith('platform:'))?.slice(9);
    if (!/^[0-9a-f]{32}$/i.test(guid) || name === '*' || platform === 'iOS') continue;
    const bus = le(guid.slice(0, 4));
    if (bus !== '0003' && bus !== '0005') continue;
    if (guid.slice(12, 16) !== '0000' || guid.slice(20, 24) !== '0000') continue;
    const vendor = le(guid.slice(8, 12)).toLowerCase();
    if (ignored.has(vendor)) continue;
    const id = `${vendor}:${le(guid.slice(16, 20)).toLowerCase()}`;
    entries.push({ id, name: name.trim(), fields, platform });
  }
  return entries;
}

/** The names SDL_GameControllerDB gives each vendor and product id, one per mapping. */
export function parseGameControllerDb(
  text: string,
  ignored: ReadonlySet<string> = new Set()
): Map<string, string[]> {
  const names = new Map<string, string[]>();
  for (const { id, name } of dbEntries(text, ignored)) {
    names.set(id, [...(names.get(id) ?? []), name]);
  }
  return names;
}

/** The controls SDL_GameControllerDB names that padbench can name, as SDL writes them. */
const SDL_CONTROLS = new Set([
  'a',
  'b',
  'x',
  'y',
  'back',
  'guide',
  'start',
  'leftstick',
  'rightstick',
  'leftshoulder',
  'rightshoulder',
  'dpup',
  'dpdown',
  'dpleft',
  'dpright',
  'misc1',
  'paddle1',
  'paddle2',
  'paddle3',
  'paddle4',
  'touchpad',
  'leftx',
  'lefty',
  'rightx',
  'righty',
  'lefttrigger',
  'righttrigger'
]);

/**
 * SDL_GameControllerDB's Windows mappings, by vendor and product id, one per mapping: the fields
 * padbench can use, in order, as SDL writes them, a control SDL names from a button (`a:b1`) or a
 * whole axis (`leftx:a0`, or `lefty:a1~` for one that runs the other way). A hat's directions,
 * which padbench reads as the d-pad already, half axes and the platform are left out. SDL numbered
 * these mappings' controls through DirectInput, which the page turns into padbench's own
 * numbering against each pad's descriptor (input/control-map.ts).
 */
export function parseWindowsMappings(
  text: string,
  ignored: ReadonlySet<string> = new Set()
): Map<string, string[]> {
  const mappings = new Map<string, string[]>();
  for (const { id, fields, platform } of dbEntries(text, ignored)) {
    if (platform !== 'Windows') continue;
    const kept = fields
      .filter((field) => {
        const match = /^([a-z0-9]+):(b\d+|a\d+~?)$/.exec(field);
        return match !== null && SDL_CONTROLS.has(match[1]);
      })
      .sort();
    if (kept.length > 0) mappings.set(id, [...(mappings.get(id) ?? []), kept.join(',')]);
  }
  return mappings;
}

/** For each id given exactly one name, ignoring case and spacing, that name as most often
 * written, and the first alphabetically of those written as often. */
export function singleNames(names: ReadonlyMap<string, readonly string[]>): Map<string, string> {
  const single = new Map<string, string>();
  const normal = (name: string) => name.replace(/\s+/g, ' ').toLowerCase();
  for (const [id, list] of names) {
    if (new Set(list.map(normal)).size !== 1) continue;
    const counts = new Map<string, number>();
    for (const name of list) counts.set(name, (counts.get(name) ?? 0) + 1);
    const [best] = [...counts].sort(([a, m], [b, n]) => n - m || (a < b ? -1 : a > b ? 1 : 0));
    single.set(id, best[0]);
  }
  return single;
}

/**
 * usb.ids's version and its vendors, by their four hex digits. Only the vendors' part is read:
 * a later section holds bytes that are not UTF-8.
 */
export function parseUsbIds(bytes: Uint8Array): { version: string; vendors: Map<string, string> } {
  const text = Buffer.from(bytes).toString('latin1');
  const end = text.indexOf('\nC 00  ');
  if (end < 0) throw new Error('usb.ids: no classes after the vendors');
  const vendors = new Map<string, string>();
  const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, end));
  for (const line of decoded.split('\n')) {
    const match = /^([0-9a-f]{4}) {2}(.+)$/.exec(line);
    if (match) vendors.set(match[1], match[2].trim());
  }
  const version = /^# Version: (\S+)$/m.exec(decoded)?.[1];
  if (!version) throw new Error('usb.ids: no version');
  return { version, vendors };
}

/** A maker's name as players know it: usb.ids's without its company form. */
export function tidyMaker(name: string): string {
  const form =
    /[,\s]+(inc\.?|corp\.?|corporation|co\.?,?\s*ltd\.?|ltd\.?|llc|gmbh|s\.a\.|ag|aps|plc)$/i;
  let tidy = name.trim();
  while (form.test(tidy)) tidy = tidy.replace(form, '');
  return tidy;
}

/** A correction the override file makes to what the lists say of one id. */
export interface IdOverride {
  copied?: true;
  /** A name to show, or null to drop the lists' own. */
  name?: string | null;
  layout?: Layout | null;
  family?: Family | null;
  /** Which numbered control is which, for ids whose report every pad presenting them sends. */
  controls?: Listed['controls'];
  /** Why, for whoever reads the file next; not written out. */
  note?: string;
}

/** web/models/overrides.json. */
export interface Overrides {
  /** Makers usb.ids lacks or names otherwise than players do, by vendor id, or null for a vendor
   * id several makers' products share, which names none of them. */
  makers: Record<string, string | null>;
  /** Vendor ids that stand for no maker, such as 0000 and ffff: their ids are left out too. */
  ignore: string[];
  ids: Record<string, IdOverride>;
  hints: Hint[];
  generic: string[];
  prefixes: string[];
}

/** The downloaded sources, parsed. */
export interface Lists {
  controllers: ListEntry[];
  layouts: Map<string, Layout>;
  kinds: Map<string, Kind>;
  names: Map<string, string[]>;
  mappings: Map<string, string[]>;
  usbids: { version: string; vendors: Map<string, string> };
}

const ID = /^[0-9a-f]{4}:[0-9a-f]{4}$/;

/** Checks what the build relies on in the hand-edited files; the website's tests check the rest. */
function check(overrides: Overrides, models: Record<string, ModelRecord>): void {
  for (const id of Object.keys(overrides.ids)) {
    if (!ID.test(id)) throw new Error(`overrides.json: ${id} is not vvvv:pppp`);
  }
  for (const [slug, record] of Object.entries(models)) {
    for (const identity of record.ids ?? []) {
      if (!ID.test(identity.id)) throw new Error(`${slug}.json: ${identity.id} is not vvvv:pppp`);
    }
    for (const name of record.names ?? []) new RegExp(name, 'i');
  }
  for (const hint of overrides.hints) new RegExp(hint.pattern, 'i');
}

/** A value as JSON with every object's keys in order, so the same records give the same text. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (typeof value !== 'object' || value === null) return JSON.stringify(value);
  const entries = Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
}

/** The SHA-256 of the records, as models.json keeps it: of what they hold, whatever their
 * formatting, and without the override file's notes, which change nothing written. */
export function recordsDigest(overrides: Overrides, models: Record<string, ModelRecord>): string {
  const ids = Object.fromEntries(
    Object.entries(overrides.ids).map(([id, change]) => {
      const kept: Record<string, unknown> = { ...change };
      delete kept.note;
      return [id, kept];
    })
  );
  const text = canonical({ overrides: { ...overrides, ids }, models });
  return createHash('sha256').update(text).digest('hex');
}

/** models.json from the lists and the records. */
export function build(
  lists: Lists,
  overrides: Overrides,
  models: Record<string, ModelRecord>
): ModelsFile {
  check(overrides, models);
  const ids = new Map<string, Listed>();
  const entry = (id: string) => {
    const found = ids.get(id) ?? {};
    ids.set(id, found);
    return found;
  };

  // SDL looks its list up from the start, so the first entry for an id is the one it uses.
  for (const { key: id, type, name } of lists.controllers) {
    if (ids.has(id)) continue;
    if (!(type in FAMILY_OF_TYPE)) throw new Error(`controller_list.h: unknown type ${type}`);
    const listed = entry(id);
    const family = FAMILY_OF_TYPE[type];
    if (family) listed.family = family;
    if (name) listed.name = name;
  }
  for (const [id, layout] of lists.layouts) entry(id).layout = layout;
  for (const [id, kind] of lists.kinds) entry(id).kind = kind;

  const copied = new Set(
    Object.entries(overrides.ids)
      .filter(([, change]) => change.copied)
      .map(([id]) => id)
  );
  for (const record of Object.values(models)) {
    for (const identity of record.ids ?? []) if (identity.copied) copied.add(identity.id);
  }
  for (const [id, name] of singleNames(lists.names)) {
    if (!copied.has(id) && !ids.get(id)?.name) entry(id).name = name;
  }
  // A mapping only where every one for the id agrees: a copied id's are other pads'.
  for (const [id, mappings] of lists.mappings) {
    if (!copied.has(id) && new Set(mappings).size === 1) entry(id).sdl = mappings[0];
  }

  for (const [id, change] of Object.entries(overrides.ids)) {
    const listed = entry(id);
    for (const field of ['name', 'layout', 'family'] as const) {
      const value = change[field];
      if (value === null) delete listed[field];
      else if (value !== undefined) (listed as Record<string, unknown>)[field] = value;
    }
    if (change.controls) listed.controls = change.controls;
  }
  for (const id of copied) entry(id).copied = true;

  // A pad whose listed name says what it is, such as "Hori Fighting Commander Octa", is placed by
  // that name, as a pad reporting the name itself would be, unless its ids are copied or
  // something already says.
  const hints = overrides.hints.map((hint) => ({
    ...hint,
    pattern: new RegExp(hint.pattern, 'i')
  }));
  for (const [id, listed] of ids) {
    if (!listed.name || listed.layout || listed.kind || copied.has(id)) continue;
    const hint = hints.find(({ pattern }) => pattern.test(listed.name!));
    if (hint) listed.layout = hint.layout;
  }

  // Makers only for the vendors SDL's list, a record or the override file names: many ids only
  // SDL_GameControllerDB gives are cheap pads' made-up ones, whose owner in usb.ids made no pad.
  // The override file's null names no maker for a vendor id several makers share.
  const makers: Record<string, string> = {};
  const ignored = new Set(overrides.ignore);
  const vendors = [
    ...lists.controllers.map((listed) => listed.key),
    ...Object.values(models).flatMap((record) => (record.ids ?? []).map((i) => i.id))
  ].map((id) => id.slice(0, 4));
  for (const vendor of [...new Set([...vendors, ...Object.keys(overrides.makers)])].sort()) {
    if (ignored.has(vendor)) continue;
    const listed = lists.usbids.vendors.get(vendor);
    const maker =
      vendor in overrides.makers ? overrides.makers[vendor] : listed && tidyMaker(listed);
    if (maker) makers[vendor] = maker;
  }

  const sorted: Record<string, Listed> = {};
  for (const id of [...ids.keys()].sort()) {
    if (ignored.has(id.slice(0, 4))) continue;
    const { family, layout, kind, name, copied, sdl: mapping, controls } = ids.get(id)!;
    const listed: Listed = {};
    if (family) listed.family = family;
    if (layout) listed.layout = layout;
    if (kind) listed.kind = kind;
    if (name) listed.name = name;
    if (copied) listed.copied = true;
    if (mapping) listed.sdl = mapping;
    if (controls) listed.controls = controls;
    if (Object.keys(listed).length > 0) sorted[id] = listed;
  }

  const sdl = PINS.sdl;
  const sources: Record<string, Source> = {
    sdl: {
      url: `https://github.com/libsdl-org/SDL/tree/${sdl.commit}/src/joystick`,
      version: `ppy.SDL3-CS ${sdl.ppy}`,
      commit: sdl.commit,
      licence: 'Zlib',
      copyright:
        'controller_list.h: Copyright (C) Valve Corporation; SDL_joystick.c: Copyright (C) 1997-2026 Sam Lantinga'
    },
    gcdb: {
      url: `https://github.com/mdqinc/SDL_GameControllerDB/blob/${PINS.gcdb.commit}/gamecontrollerdb.txt`,
      version: PINS.gcdb.commit,
      commit: PINS.gcdb.commit,
      licence: 'Zlib',
      copyright: 'Copyright (C) 1997-2025 Sam Lantinga'
    },
    usbids: {
      url: `https://github.com/usbids/usbids/blob/${PINS.usbids.commit}/usb.ids`,
      version: lists.usbids.version,
      commit: PINS.usbids.commit,
      licence: 'BSD-3-Clause',
      copyright: 'Maintained by Stephen J. Gowdy and the linux-usb.org contributors'
    }
  };

  return {
    format: 1,
    sources,
    makers,
    ids: sorted,
    hints: overrides.hints,
    generic: overrides.generic,
    prefixes: overrides.prefixes,
    models: Object.fromEntries(
      Object.keys(models)
        .sort()
        .map((slug) => [slug, models[slug]])
    ),
    records: recordsDigest(overrides, models)
  };
}

/** models.json as text, with one line per maker, id, hint and model, so a change to one is a
 * change to its line. */
export function serialize(file: ModelsFile): string {
  const lines = ['{'];
  const entries = Object.entries(file);
  entries.forEach(([name, value], i) => {
    const comma = i < entries.length - 1 ? ',' : '';
    if (typeof value !== 'object' || value === null) {
      lines.push(`  ${JSON.stringify(name)}: ${JSON.stringify(value)}${comma}`);
      return;
    }
    const array = Array.isArray(value);
    // Sorted here, since an object puts keys that read as numbers, such as the maker 1038, first.
    const items: string[] = array
      ? value.map((item) => JSON.stringify(item))
      : Object.entries(value)
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`);
    lines.push(`  ${JSON.stringify(name)}: ${array ? '[' : '{'}`);
    items.forEach((item, j) => lines.push(`    ${item}${j < items.length - 1 ? ',' : ''}`));
    lines.push(`  ${array ? ']' : '}'}${comma}`);
  });
  lines.push('}');
  return lines.join('\n') + '\n';
}

/** Reads the override file and every record in web/models/. */
export function readRecords(folder = records): {
  overrides: Overrides;
  models: Record<string, ModelRecord>;
} {
  const read = (file: string) => JSON.parse(readFileSync(join(folder, file), 'utf8'));
  const models: Record<string, ModelRecord> = {};
  for (const file of readdirSync(folder).sort()) {
    if (!file.endsWith('.json') || file === 'overrides.json') continue;
    const slug = file.slice(0, -'.json'.length);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) throw new Error(`${file}: not a model id`);
    models[slug] = read(file);
  }
  return { overrides: read('overrides.json'), models };
}

async function download(url: string, sha256: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const hash = createHash('sha256').update(bytes).digest('hex');
  if (hash !== sha256) throw new Error(`${url}: SHA-256 ${hash}, not the pinned ${sha256}`);
  return bytes;
}

async function main(): Promise<void> {
  const { overrides, models } = readRecords();
  const raw = 'https://raw.githubusercontent.com';
  const text = (bytes: Uint8Array) => new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const sdl = async (file: keyof typeof PINS.sdl.files) =>
    text(await download(`${raw}/libsdl-org/SDL/${PINS.sdl.commit}/${file}`, PINS.sdl.files[file]));
  const [controllerList, joystick, gcdb, usbids] = await Promise.all([
    sdl('src/joystick/controller_list.h'),
    sdl('src/joystick/SDL_joystick.c'),
    download(
      `${raw}/mdqinc/SDL_GameControllerDB/${PINS.gcdb.commit}/gamecontrollerdb.txt`,
      PINS.gcdb.sha256
    ).then(text),
    download(`${raw}/usbids/usbids/${PINS.usbids.commit}/usb.ids`, PINS.usbids.sha256)
  ]);
  const layouts = new Map<string, Layout>();
  for (const [list, layout] of LAYOUT_LISTS) {
    for (const id of parseDeviceList(joystick, list)) layouts.set(id, layout);
  }
  const kinds = new Map<string, Kind>();
  for (const [list, kind] of KIND_LISTS) {
    for (const id of parseDeviceList(joystick, list)) kinds.set(id, kind);
  }
  const lists: Lists = {
    controllers: parseControllerList(controllerList),
    layouts,
    kinds,
    names: parseGameControllerDb(gcdb, new Set(overrides.ignore)),
    mappings: parseWindowsMappings(gcdb, new Set(overrides.ignore)),
    usbids: parseUsbIds(usbids)
  };
  const file = build(lists, overrides, models);
  writeFileSync(output, serialize(file));
  console.log(
    `Wrote ${Object.keys(file.ids).length} ids, ${Object.keys(file.makers).length} makers and ` +
      `${Object.keys(file.models).length} models to web/static/models.json.`
  );
}

// Run by `just models`; the website's tests import the functions above without running it. Both
// paths are compared as real ones, since Node resolves the links in the script's, such as a
// Windows junction, and argv keeps them.
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
