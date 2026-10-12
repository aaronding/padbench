// Model matching (docs/plan.md, Model matching): which pad a device is, for every source alike,
// from models.json, which `just models` writes from SDL's lists, SDL_GameControllerDB, usb.ids and
// padbench's own records in web/models/. The sources send only facts: the vendor and product ids,
// the name, the connection. Here those lead to a model, when padbench has a record for the pad; to
// the family its ids present as, when SDL's list knows them; to the maker behind its vendor id;
// and so to the layout and the label set the screen proposes, which the player can always change.
//
// A copied id, one that other products present as their own, such as Microsoft's 045e:028e, never
// names a model by itself: a name settles which pad it is, or the player does, through "Which pad
// is this?", and until then the pad is shown as what it presents as.

import { deviceKey, type Bus, type DeviceInfo, type StandardButtonId } from '$lib/input/contract';
import type { ControlMap } from '$lib/input/control-map';
import type { Layout } from '$lib/ui/pad/layouts';
import type { LabelSet } from './controls';

/**
 * What a pad presents itself as: a console's controller, or a generic kind of device. SDL's list
 * gives the family of each id it knows, and a record gives the family of each mode a multi-mode
 * pad has, as GP2040-CE's PS4 mode presents it as a PS4 controller.
 */
export const FAMILIES = [
  'xinput',
  'xbox-one',
  'ps3',
  'ps4',
  'ps5',
  'switch',
  'switch-pro',
  'switch-2',
  'joy-con',
  'steam',
  'hid',
  'keyboard',
  'sinput'
] as const;
export type Family = (typeof FAMILIES)[number];

/** The label set a family's pads print. A lone Joy-Con keeps Xbox's, since Chrome turns it
 * sideways and Nintendo's would name every button wrongly; a generic HID pad, a keyboard and
 * SInput print none of their own. */
export const FAMILY_LABELS: Readonly<Partial<Record<Family, LabelSet>>> = {
  xinput: 'xbox',
  'xbox-one': 'xbox',
  steam: 'xbox',
  'joy-con': 'xbox',
  ps3: 'playstation',
  ps4: 'playstation',
  ps5: 'playstation',
  switch: 'nintendo',
  'switch-pro': 'nintendo',
  'switch-2': 'nintendo'
};

/** The controls a record can list beyond a standard pad's (the face buttons, shoulders and
 * triggers, back, start, guide, the stick clicks and the d-pad), which not every pad has. */
export const EXTRAS = [
  'misc1',
  'misc2',
  'misc3',
  'misc4',
  'misc5',
  'misc6',
  'touchpad',
  'left_paddle1',
  'right_paddle1',
  'left_paddle2',
  'right_paddle2'
] as const satisfies readonly StandardButtonId[];
export type Extra = (typeof EXTRAS)[number];

/** A connection a record can name, when a pad's ids differ by it. */
export type Connection = Exclude<Bus, 'unknown'>;

/** The devices SDL's lists name that are not pads, which their family never draws as one. */
export const KINDS = ['wheel', 'flight-stick', 'throttle', 'guitar', 'drum-kit'] as const;
export type Kind = (typeof KINDS)[number];

/**
 * One way a curated pad presents itself: its vendor and product ids, in one mode, over one
 * connection. `copied` marks ids that belong to another product, as a multi-mode board's PS4 mode
 * borrows a Razer Panthera's, so the pad is shown as presenting as that product.
 */
export interface Identity {
  /** `vvvv:pppp`, in lowercase hex, as `deviceKey` writes it. */
  id: string;
  mode?: Family;
  bus?: Connection;
  /** The label set in this mode, where it differs from the record's. */
  labels?: LabelSet;
  copied?: true;
  /** Patterns this mode's reported name matches, where a record lists the same ids in more than
   * one mode, as GP2040-CE lists 10c4:82c0 for its Generic HID mode and its PS3 mode's Gamepad
   * Alt: the entry whose names match is the one taken. */
  names?: string[];
  /** Which of the controls a source can only number is which, in this mode, by the way they are
   * numbered: `hid` for padbench's own numbering of a HID pad's descriptor, in WebHID and the
   * engine alike (see input/control-map.ts), and `firefox-mac` for Firefox's on the Mac. */
  controls?: Partial<Record<Numbering, ControlMap>>;
}

/** The ways a pad's controls are numbered that a record can map: padbench's for HID pads, which
 * the Gamepad API's of Chromium on Windows and macOS and of Firefox on Windows match, and Firefox's
 * on the Mac (input/gamepad.ts, `numberingOf`). */
export const NUMBERINGS = ['hid', 'firefox-mac'] as const;
export type Numbering = (typeof NUMBERINGS)[number];

/** A curated pad's record, as `web/models/<id>.json` holds it. */
export interface ModelRecord {
  /** The maker, and the model's name as printed on it or its box. Never translated. */
  brand: string;
  name: string;
  /** How it is drawn, where its record can say: none for a board that goes into any case. */
  layout?: Layout;
  /** The label set printed on it: none where it prints none, and its mode's then applies. */
  labels?: LabelSet;
  /** The family it belongs to, for a match by name alone. */
  family?: Family;
  extras?: Extra[];
  ids?: Identity[];
  /** Patterns its reported name matches, as regular expressions, matched ignoring case. */
  names?: string[];
}

/** A curated pad: its record, and the id its file is named by. */
export interface Model extends ModelRecord {
  id: string;
}

/** What SDL's list, SDL_GameControllerDB and the override file say of a vendor and product id. */
export interface Listed {
  family?: Family;
  layout?: Layout;
  /** What SDL's lists say it is, when it is not a pad, such as a wheel. */
  kind?: Kind;
  name?: string;
  /** Other products present these ids too (see `Identity`), so they never name a model alone. */
  copied?: true;
  /** SDL_GameControllerDB's Windows mapping for the ids, when it has exactly one and they are not
   * copied: the fields padbench can use, in SDL's own syntax, such as `a:b1,lefty:a1`, which
   * input/control-map.ts turns into a map against the pad's own controls. */
  sdl?: string;
  /** Which numbered control is which for every pad presenting the ids, from the override file:
   * for ids whose report every pad that copies them copies too, as a DualShock 4's, so the map
   * holds whichever pad it is (see `Identity.controls`). */
  controls?: Partial<Record<Numbering, ControlMap>>;
}

/** Where models.json came from: each source at the version the generator pinned. */
export interface Source {
  url: string;
  version: string;
  commit: string;
  licence: string;
  copyright: string;
}

/** A name that proposes a layout, for a pad no id or record places. */
export interface Hint {
  pattern: string;
  layout: Layout;
}

/** models.json, as web/scripts/models.ts writes it. */
export interface ModelsFile {
  format: 1;
  sources: Record<string, Source>;
  /** The maker behind each vendor id, by its four hex digits. */
  makers: Record<string, string>;
  ids: Record<string, Listed>;
  hints: Hint[];
  /** Names too common to say which pad reports them, such as "Controller". */
  generic: string[];
  /** Makers' names a browser can put before a pad's own, as Chrome on Linux does, which a name is
   * compared with the common ones without. */
  prefixes: string[];
  models: Record<string, ModelRecord>;
  /** The SHA-256 of the records it was written from, so the website's tests can tell when it is
   * behind them. */
  records: string;
}

/** What the page knows of a device (see `ModelList.recognise`). */
export interface Recognition {
  /** The pad, once its ids, its name or the player's answer settle it. */
  model?: Model;
  settled?: 'ids' | 'name' | 'answer';
  /** The model's record's entry for the ids the device reports, when it lists them. */
  identity?: Identity;
  /** What the lists say of its ids. */
  listed?: Listed;
  maker?: string;
  /** Whose its ids are, by name: the one pad whose record lists them as its own, or else the
   * lists' name for them, after the maker behind the vendor id where the name leaves it out, or
   * else that maker alone. A copy's ids name the pad it copies them from. */
  idsName?: string;
  family?: Family;
  /** The family whose words the pad prints on the buttons its label set names otherwise: the
   * model's own, or failing one the family it presents as, so a PS4 pad prints Share. */
  printed?: Family;
  /** The product a copied id belongs to, which the pad presents as, or the model in `presenting`. */
  presentsAs?: string;
  /** For a pad with no ids that nothing settles, the model it presents as: the only one its name
   * could be, as for a DualShock 4 Apple's Game Controller framework names only "Wireless
   * Controller". It is drawn and read as that model, as a copy is as the pad whose ids it
   * borrows, while "Which pad is this?" still asks. */
  presenting?: Model;
  /** The layout to propose, and what says so; none when nothing does, and then a pad is drawn
   * and a notice says it may be drawn wrong. A model with no layout of its own, such as a board
   * that goes into any case, proposes none, whatever its ids or name suggest. */
  layout?: Layout;
  layoutFrom?: 'model' | 'ids' | 'name' | 'family';
  labels?: LabelSet;
  /** The connection its ids tell, when every entry for them names the same one. */
  bus?: Connection;
  /** The models that fit, when none is settled: "Which pad is this?". */
  candidates: readonly Model[];
}

/** The player's answer to "Which pad is this?": a model's id, or none of those offered. */
export const NONE = 'none';

/** A name as matched: trimmed, with runs of spaces as one, as SDL writes names. */
function spaced(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

/** A name as compared: spaced, and ignoring case. */
function normal(name: string): string {
  return spaced(name).toLowerCase();
}

function unique<T>(items: readonly T[]): T[] {
  return [...new Set(items)];
}

/** A model's name as the screen shows it: its brand, then its name, unless the name has it. */
export function modelName(model: Pick<Model, 'brand' | 'name'>): string {
  return normal(model.name).startsWith(normal(model.brand))
    ? model.name
    : `${model.brand} ${model.name}`;
}

const hex = (n: number) => n.toString(16).padStart(4, '0');

/** The vendor id of the maker of `models`: the one all their own ids share, leaving out those
 * they copy, or none where they share none, as for no models at all. */
export function vendorOf(models: readonly Pick<Model, 'ids'>[]): number | undefined {
  const vendors = new Set(
    models.flatMap((model) =>
      (model.ids ?? []).filter((entry) => !entry.copied).map((entry) => entry.id.slice(0, 4))
    )
  );
  return vendors.size === 1 ? parseInt([...vendors][0], 16) : undefined;
}

/**
 * The candidates what a pad has been seen to do leaves: those that have every control beyond a
 * standard pad's it has pressed, such as a touchpad's click or a back button. Should that leave
 * none, as for a pad padbench's records miss, all of them.
 */
export function narrow(candidates: readonly Model[], pressed: Iterable<string>): Model[] {
  const extras = [...pressed].filter((id): id is Extra =>
    (EXTRAS as readonly string[]).includes(id)
  );
  const left = candidates.filter((model) => extras.every((id) => model.extras?.includes(id)));
  return left.length > 0 ? left : [...candidates];
}

/** models.json, read once, with its ids and names indexed for matching. */
export class ModelList {
  readonly file: ModelsFile;
  /** Every model, by brand and then name, as the search box lists them. */
  readonly models: readonly Model[];
  readonly #models = new Map<string, Model>();
  readonly #byKey = new Map<string, { model: Model; identity: Identity }[]>();
  readonly #patterns: { model: Model; pattern: RegExp }[] = [];
  /** Each mode's own patterns, for a record that lists the same ids in several. */
  readonly #modes = new Map<Identity, RegExp[]>();
  readonly #hints: { pattern: RegExp; layout: Layout }[];
  readonly #generic: Set<string>;
  readonly #prefixes: string[];
  /** The models each name matches, found once per name. */
  readonly #named = new Map<string, Model[]>();

  constructor(file: ModelsFile) {
    this.file = file;
    for (const [id, record] of Object.entries(file.models)) {
      const model: Model = { id, ...record };
      this.#models.set(id, model);
      for (const identity of record.ids ?? []) {
        const entries = this.#byKey.get(identity.id) ?? [];
        entries.push({ model, identity });
        this.#byKey.set(identity.id, entries);
        if (identity.names) {
          this.#modes.set(
            identity,
            identity.names.map((name) => new RegExp(name, 'i'))
          );
        }
      }
      for (const name of record.names ?? []) {
        this.#patterns.push({ model, pattern: new RegExp(name, 'i') });
      }
    }
    this.models = [...this.#models.values()].sort((a, b) =>
      normal(`${a.brand} ${a.name}`) < normal(`${b.brand} ${b.name}`) ? -1 : 1
    );
    this.#hints = file.hints.map((hint) => ({
      pattern: new RegExp(hint.pattern, 'i'),
      layout: hint.layout
    }));
    this.#generic = new Set(file.generic.map(normal));
    this.#prefixes = file.prefixes.map(normal);
  }

  /** A model, by its id. */
  model(id: string): Model | undefined {
    return this.#models.get(id);
  }

  /** The maker behind a vendor id. */
  maker(vendor: number | undefined): string | undefined {
    return vendor === undefined ? undefined : this.file.makers[hex(vendor)];
  }

  /** Whether a name is too common to say which pad reports it, with or without the maker's
   * name a browser puts first. */
  generic(name: string): boolean {
    const compared = normal(name);
    const prefix = this.#prefixes.find((maker) => compared.startsWith(`${maker} `));
    return this.#generic.has(prefix ? compared.slice(prefix.length + 1) : compared);
  }

  /** The models whose names match a spaced name. */
  #matching(name: string): Model[] {
    let found = this.#named.get(name);
    if (!found) {
      found = unique(
        this.#patterns.filter(({ pattern }) => pattern.test(name)).map((p) => p.model)
      );
      this.#named.set(name, found);
    }
    return found;
  }

  /**
   * What the page knows of a device. Ids name a model when one record lists them and they are not
   * copied; a name settles which of the records that list its ids it is, unless the ids are copied
   * and the name is a common one, which their copies report too; and a name names a model by
   * itself when only one record's patterns match it and it is not a common one. What fits and is
   * not settled is offered as the candidates. A pad with no ids that nothing settles takes what
   * every candidate shares, its family, label set and layout, and presents as the only one where
   * there is one. The player's answer to "Which pad is this?", remembered for its device key,
   * overrides all of it, and "None of these" leaves it unnamed, asking no more. The keyboard is no
   * model.
   */
  recognise(
    device: Pick<DeviceInfo, 'vendor' | 'product' | 'name' | 'keyboard'>,
    answer?: string
  ): Recognition {
    if (device.keyboard) return { candidates: [] };
    const key =
      device.vendor !== undefined && device.product !== undefined
        ? deviceKey(device.vendor, device.product)
        : undefined;
    const listed = key === undefined ? undefined : this.file.ids[key];
    const copied = listed?.copied === true;
    const byIds = key === undefined ? [] : (this.#byKey.get(key) ?? []);
    const idModels = unique(byIds.map((entry) => entry.model));
    const name = spaced(device.name ?? '');
    const byName = name ? this.#matching(name) : [];
    const specific = name !== '' && !this.generic(name);

    let model: Model | undefined;
    let settled: Recognition['settled'];
    const answered = answer && answer !== NONE ? this.model(answer) : undefined;
    if (answered) {
      [model, settled] = [answered, 'answer'];
    } else if (answer !== NONE) {
      const both = idModels.filter((m) => byName.includes(m));
      if (both.length === 1 && (specific || !copied)) [model, settled] = [both[0], 'ids'];
      else if (!copied && idModels.length === 1) [model, settled] = [idModels[0], 'ids'];
      else if (specific && byName.length === 1) [model, settled] = [byName[0], 'name'];
    }
    // A common name offers its models only for a pad with no ids, which have nothing else.
    const offered = specific || key === undefined ? byName : [];
    const candidates = model || answer === NONE ? [] : unique([...idModels, ...offered]);

    // The model's entry for these ids: the one whose mode's names match, where a record lists the
    // ids in several modes, or else the first; and the connection, when every entry for them in
    // that mode names the same one.
    const own = byIds.filter((entry) => entry.model === model).map((entry) => entry.identity);
    const identity =
      own.find((entry) => this.#modes.get(entry)?.some((pattern) => pattern.test(name))) ??
      own.find((entry) => !entry.names) ??
      own[0];
    const buses = unique(
      own.filter((entry) => entry.mode === identity?.mode).map((entry) => entry.bus)
    );
    const bus = buses.length === 1 ? buses[0] : undefined;

    // A pad with no ids that nothing settles takes what every model it could be shares, and
    // presents as the only one where there is one: Apple's Game Controller framework, which Safari
    // and Chrome on a Mac read pads through, gives no ids, and names a DualShock 4 only "Wireless
    // Controller" and a Switch Pro Controller only "Pro Controller", names their copies report too.
    const unsettled = key === undefined && !model ? candidates : [];
    const presenting = unsettled.length === 1 ? unsettled[0] : undefined;
    const shared = <T>(of: (candidate: Model) => T | undefined): T | undefined => {
      const values = unique(unsettled.map(of));
      return values.length === 1 ? values[0] : undefined;
    };

    const family = identity?.mode ?? listed?.family ?? model?.family ?? shared((m) => m.family);
    const labels =
      identity?.labels ??
      model?.labels ??
      shared((m) => m.labels) ??
      (family ? FAMILY_LABELS[family] : undefined);

    // A model's record says how it is laid out, or that nothing can say, as for a board that goes
    // into any case; failing a model, the ids' list, the models a name could be, a name that says
    // so, or a family whose pads are pads. A copied id's family says what it presents as, not what
    // the pad is, and a wheel's or a guitar's is no pad's.
    const hinted = name ? this.#hints.find(({ pattern }) => pattern.test(name))?.layout : undefined;
    const named = shared((m) => m.layout);
    let layout: Layout | undefined;
    let layoutFrom: Recognition['layoutFrom'];
    if (model) {
      if (model.layout) [layout, layoutFrom] = [model.layout, 'model'];
    } else if (listed?.layout) {
      [layout, layoutFrom] = [listed.layout, 'ids'];
    } else if (named) {
      [layout, layoutFrom] = [named, 'name'];
    } else if (hinted) {
      [layout, layoutFrom] = [hinted, 'name'];
    } else if (family && !copied && !listed?.kind) {
      [layout, layoutFrom] = ['pad', 'family'];
    }

    // What a copied id presents as: the pad whose record lists it as its own, or the lists' name.
    const owner = byIds.find((entry) => !entry.identity.copied)?.model;
    const presentsAs =
      copied && (!identity || identity.copied)
        ? ((owner && owner !== model ? modelName(owner) : undefined) ?? listed?.name)
        : presenting && modelName(presenting);

    // Whose the ids are: one pad's, where only its record lists them as its own, since ids two
    // records list could be either pad's; failing that, the lists' name, or the maker.
    const maker = this.maker(device.vendor);
    const owners = unique(byIds.filter((entry) => !entry.identity.copied).map((e) => e.model));
    let idsName: string | undefined;
    if (key !== undefined) {
      if (owners.length === 1) idsName = modelName(owners[0]);
      else if (listed?.name)
        idsName = maker ? modelName({ brand: maker, name: listed.name }) : listed.name;
      else idsName = maker;
    }

    return {
      model,
      settled,
      identity,
      listed,
      maker,
      idsName,
      family,
      printed: model?.family ?? family,
      presentsAs,
      presenting,
      layout,
      layoutFrom,
      labels,
      bus,
      candidates
    };
  }

  /** The models whose brand and name hold every word typed, for the search box. */
  search(text: string): Model[] {
    const words = normal(text).split(' ').filter(Boolean);
    return this.models.filter((model) => {
      const said = normal(`${model.brand} ${model.name}`);
      return words.every((word) => said.includes(word));
    });
  }
}

/**
 * The maps a recognised model's record gives under `numbering` that a pad at ids with none of
 * their own may share (docs/plan.md, Model matching): those it gives the same mode, over the same
 * connection, under its other ids; or, for a pad at ids the record does not list, which its name
 * or the player's answer settled, every one it gives. Which of them names the pad, if any, is for
 * its descriptor to say (ui/pad-names.svelte.ts, `sharedMap`).
 */
export function sharedMaps(recognition: Recognition, numbering: Numbering): ControlMap[] {
  const { model, identity } = recognition;
  if (!model || identity?.controls?.[numbering]) return [];
  return (model.ids ?? []).flatMap((entry) => {
    const map = entry.controls?.[numbering];
    const sameMode = !identity || (entry.mode === identity.mode && entry.bus === identity.bus);
    return map && entry !== identity && sameMode ? [map] : [];
  });
}
