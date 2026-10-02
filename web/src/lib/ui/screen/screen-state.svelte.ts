// What the screen shows, apart from what the controllers report (docs/plan.md, The screen): the
// source each pad is read through, the Gamepad API or WebHID, remembered per device key in this
// browser, so each pad shows once; the chosen controller, which follows input, or all of them at once; the details panel,
// where it opens over the stage; the phone's section; the controller models, by which each device
// is recognised; and each device's layout and label set, as recognising it proposes them or as
// the player chose them, and the player's answer to "Which pad is this?", remembered per device
// key and the name the pad reports, or for a pad that reports neither ids nor a name, only while
// it is connected.

import { createContext } from 'svelte';
import { UNKNOWN_KEY, type DeviceId, type DeviceInfo, type Micros } from '$lib/input/contract';
import type { Controller, Controllers } from '$lib/input/controllers.svelte';
import { LABEL_SETS, type LabelSet } from '$lib/model/controls';
import { labelSetOf, type Labelling } from '$lib/model/labels';
import { ModelList, NONE, type ModelsFile, type Recognition } from '$lib/model/models';
import { LAYOUTS, type Layout } from '$lib/ui/pad/layouts';
import { skinOf, type Skin } from '$lib/ui/pad/sony';

/** Where the chosen layouts and label sets are kept, in this browser or web view. */
export const DRAWN_KEY = 'padbench.layouts';

/** How a device is drawn: its layout, and the labels on it, with the family whose words it
 * prints; or, for a DualSense or a DualShock 4, as itself, its skin (see ui/pad/sony.ts). */
export interface Drawn extends Labelling {
  layout: Layout;
  skin?: Skin;
}

/** The phone layout's sections, one at a time above its tabs: the drawing, or the details. */
export type Section = 'overview' | 'details';

/** The details panel's tabs, in order; Debug only once A B X Y Y B A shows it. */
export const TABS = ['controller', 'timing', 'sticks', 'motion', 'debug'] as const;
export type Tab = (typeof TABS)[number];

/** The parts of the Controller tab a press elsewhere opens it at: what the pad is, and its
 * buttons. */
export type Part = 'identity' | 'buttons';

/** The notices a player can hide with "Not now", kept hidden in this browser. */
export const NOTICES_KEY = 'padbench.notices';
export const NOTICES = ['unnamed', 'layout'] as const;
export type Notice = (typeof NOTICES)[number];

/** The sources a pad can be read through on the website, chosen pad by pad (docs/plan.md, WebHID:
 * opt-in, pad by pad). */
export type PadSource = 'gamepad' | 'webhid';

/** Where the source chosen for each pad is kept, by device key, in this browser. */
export const SOURCES_KEY = 'padbench.sources';

/** Where an older version kept its Standard or Advanced view, which the source chosen per pad
 * replaced; removed, so nothing is kept that /privacy does not list. */
const OLD_VIEW_KEY = 'padbench.view';

/** The sources kept, keeping only those that still exist. */
export function readSources(text: string | null): Record<string, PadSource> {
  const sources: Record<string, PadSource> = {};
  let stored: unknown;
  try {
    stored = JSON.parse(text ?? '{}');
  } catch {
    return sources;
  }
  if (typeof stored !== 'object' || stored === null) return sources;
  for (const [key, value] of Object.entries(stored)) {
    if (value === 'gamepad' || value === 'webhid') sources[key] = value;
  }
  return sources;
}

/** What the screen asks of the controllers to know which reading of each pad to show. */
type Readings = Pick<Controllers, 'devices' | 'linkOf' | 'heldBack'>;

/** What the player chose for a device: its layout and label set, and which pad it is, a model's
 * id or NONE, with the name the pad reported then, since pads that borrow each other's ids tell
 * themselves apart by their names. */
type Choice = Partial<Pick<Drawn, 'layout' | 'labels'>> & { model?: string; name?: string };
type Choices = Record<string, Choice>;

/** A model's id, as its file in web/models/ is named, or NONE. */
const MODEL_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** What names a device: its key and name, and the device itself, for a pad whose key every pad
 * that reports nothing shares. */
type Named = Pick<DeviceInfo, 'key' | 'name'> & Partial<Pick<DeviceInfo, 'id'>>;
type Recognised = Named & Pick<DeviceInfo, 'vendor' | 'product' | 'keyboard'>;

/** What a device is recognised as, or with no models read, as nothing. */
const UNKNOWN: Recognition = { candidates: [] };

/** The stored choices, keeping only layouts and label sets that still exist, and answers that
 * could name a model, with their names; one the models no longer hold is left unused, not
 * forgotten. */
export function readChoices(text: string | null): Choices {
  const choices: Choices = {};
  let stored: unknown;
  try {
    stored = JSON.parse(text ?? '{}');
  } catch {
    return choices;
  }
  if (typeof stored !== 'object' || stored === null) return choices;
  for (const [key, value] of Object.entries(stored)) {
    if (typeof value !== 'object' || value === null) continue;
    const { layout, labels, model, name } = value as Record<string, unknown>;
    const choice: Choice = {};
    if ((LAYOUTS as readonly unknown[]).includes(layout)) choice.layout = layout as Layout;
    if ((LABEL_SETS as readonly unknown[]).includes(labels)) choice.labels = labels as LabelSet;
    if (typeof model === 'string' && MODEL_ID.test(model)) {
      choice.model = model;
      if (typeof name === 'string') choice.name = name;
    }
    if (choice.layout || choice.labels || choice.model) choices[key] = choice;
  }
  return choices;
}

/** Input on another controller chooses it only once the chosen one has had none for this long,
 * in microseconds, so a pad in use keeps the screen. */
export const QUIET_US = 2_000_000;

export class Screen {
  /** The source chosen for each pad, by device key; a pad with none chosen is read through WebHID
   * once it is approved, and the Gamepad API until then. */
  sources: Record<string, PadSource> = $state({});
  /** The pad whose WebHID was asked for while another pad shares its ids, which says to press a
   * button on it, until input links its two readings. */
  linking: DeviceId | undefined = $state();
  /** The reading the chosen pad was last switched to, from its other source, so focus left on
   * something the switch took away can follow it; cleared once it has. */
  switched: DeviceId | undefined = $state();
  /** The chosen controller, whose drawing is on the stage and whose details are in the panel;
   * undefined while none is connected. */
  chosen: DeviceId | undefined = $state();
  /** Every controller drawn at once, with the details panel hidden. */
  all = $state(false);
  /** Whether the chosen pad's other reading is drawn beside it (docs/plan.md, Comparison view). */
  compare = $state(false);
  /** Whether the PlayStation stage shows its light panel, and the trigger test in the stick
   * circles' place (on a phone, in one panel under the trigger columns), as Light and Triggers in
   * the pad tools set them: for the visit, from one pad on that stage to the next. */
  lightOpen = $state(false);
  triggersOpen = $state(false);
  /** The controller the latest rumble did not take on, from Vibrate or the Bluetooth Sony
   * warning, whose pad tools say so. */
  vibrateFailed: DeviceId | undefined = $state();
  /** Rumbles done, from Vibrate or the warning, so whether a pad can rumble, and whether it must
   * be warned about first, is asked again after each. */
  rumbles = $state(0);
  /** Whether the details panel is open, at the widths where it opens over the stage. */
  panelOpen = $state(true);
  /** The phone layout's section. */
  section: Section = $state('overview');
  /** The details panel's tab. */
  tab: Tab = $state('controller');
  /** The part of the tab to bring into view once it shows, until the tab has. */
  part: Part | undefined = $state();
  /** The notices hidden with "Not now". */
  dismissed: Notice[] = $state([]);
  /** models.json, once the page has read it; until then, and if it cannot, each pad is drawn as
   * its vendor's alone. */
  models: ModelList | undefined = $state.raw();
  /** Whether reading models.json failed, so nothing will place a pad this visit. */
  modelsFailed = $state(false);

  /** The layouts and label sets chosen, by device key. Only choices are kept: a device nobody
   * chose for keeps what its model or vendor gives, which can improve later. */
  #choices: Choices = $state({});
  /** The answers for pads that report no ids and no name, by device, for this visit: their key
   * says nothing of which pad they are, so one pad's answer names no other, and none is kept. */
  #visit: Record<DeviceId, string> = $state({});
  /** The devices seen last time, to tell a new one from one that was there. Not reactive: only
   * sync() reads it. */
  #known: readonly DeviceId[] = [];

  /** Reads the choices kept in this browser. Called after the page mounts, since pages are
   * prerendered in Node, which has no storage. */
  restore(storage: Pick<Storage, 'getItem' | 'removeItem'> = localStorage): void {
    try {
      storage.removeItem(OLD_VIEW_KEY);
      this.#choices = readChoices(storage.getItem(DRAWN_KEY));
      this.sources = readSources(storage.getItem(SOURCES_KEY));
      const hidden: unknown = JSON.parse(storage.getItem(NOTICES_KEY) ?? '[]');
      if (Array.isArray(hidden)) {
        this.dismissed = hidden.filter((n): n is Notice =>
          (NOTICES as readonly unknown[]).includes(n)
        );
      }
    } catch {
      // Storage can be blocked, or hold something else; the defaults stand.
    }
  }

  /** Reads models.json, which the page fetches as it loads, whatever pads connect, so the request
   * says nothing about them (docs/plan.md, Model matching and Privacy). */
  async load(url: string, fetcher: typeof fetch = fetch): Promise<void> {
    try {
      const response = await fetcher(url);
      if (response.ok) {
        this.models = new ModelList((await response.json()) as ModelsFile);
        return;
      }
    } catch {
      // Offline, or blocked: as below.
    }
    // Pads are drawn as their vendors' until the next visit, and each drawing is a guess.
    this.modelsFailed = true;
  }

  /** What a device is recognised as, with the player's answer to "Which pad is this?" (see
   * ModelList.recognise). */
  recognise(info: Recognised): Recognition {
    return this.models?.recognise(info, this.answer(info)) ?? UNKNOWN;
  }

  /** Whether the player chose how a device is drawn, rather than taking what recognising it
   * proposes. */
  chose(info: Pick<DeviceInfo, 'key'>): boolean {
    const choice = this.#choices[info.key];
    return choice?.layout !== undefined || choice?.labels !== undefined;
  }

  /** The player's answer to "Which pad is this?" for a device: a model's id, NONE, or undefined
   * while there is none. An answer holds for the name it was given for, so a board that borrows a
   * pad's ids and names itself is not taken for the pad; and one naming a model the models no
   * longer hold is none, so the pad is asked about again. */
  answer(info: Named): string | undefined {
    const { model, name } =
      info.key === UNKNOWN_KEY
        ? { model: info.id === undefined ? undefined : this.#visit[info.id], name: info.name }
        : (this.#choices[info.key] ?? {});
    if (model === undefined || name !== info.name) return undefined;
    return model === NONE || this.models?.model(model) ? model : undefined;
  }

  /** Remembers the player's answer for a device, a model's id or NONE, with the name it reports,
   * or forgets it, to ask again. A pad that reports no ids and no name keeps it for this visit. */
  setAnswer(
    info: Named,
    model: string | undefined,
    storage: Pick<Storage, 'setItem'> = localStorage
  ): void {
    if (info.key === UNKNOWN_KEY) {
      if (info.id === undefined) return;
      if (model === undefined) delete this.#visit[info.id];
      else this.#visit[info.id] = model;
      return;
    }
    const choice: Choice = { ...this.#choices[info.key] };
    delete choice.model;
    delete choice.name;
    if (model !== undefined) {
      choice.model = model;
      if (info.name !== undefined) choice.name = info.name;
    }
    this.#choices[info.key] = choice;
    this.#store(storage);
  }

  /** Hides a notice, in this browser, from now on. */
  dismiss(notice: Notice, storage: Pick<Storage, 'setItem'> = localStorage): void {
    if (!this.dismissed.includes(notice)) this.dismissed.push(notice);
    try {
      storage.setItem(NOTICES_KEY, JSON.stringify(this.dismissed));
    } catch {
      // Hidden for this visit only.
    }
  }

  /** Opens a tab of the details, at one of its parts where given: in the panel, which opens where
   * it goes over the stage, and on a phone as its section. */
  open(tab: Tab, part?: Part): void {
    this.tab = tab;
    this.part = part;
    this.panelOpen = true;
    this.section = 'details';
  }

  /** How a device is drawn: as itself, a DualSense or a DualShock 4, which no choice changes;
   * otherwise the player's choice; failing that, what recognising it proposes; and failing that,
   * a pad with its vendor's labels. */
  drawn(info: Recognised): Drawn {
    const known = this.recognise(info);
    const skin = skinOf(info, known, this.answer(info));
    if (skin) return { layout: 'pad', labels: 'playstation', printed: known.printed, skin };
    const choice = this.#choices[info.key];
    return {
      layout: choice?.layout ?? known.layout ?? 'pad',
      labels: choice?.labels ?? known.labels ?? labelSetOf(info),
      printed: known.printed
    };
  }

  /** Draws a device in another layout or with other labels, from now on. */
  setDrawn(
    info: Pick<DeviceInfo, 'key'>,
    change: Partial<Pick<Drawn, 'layout' | 'labels'>>,
    storage: Pick<Storage, 'setItem'> = localStorage
  ): void {
    this.#choices[info.key] = { ...this.#choices[info.key], ...change };
    this.#store(storage);
  }

  #store(storage: Pick<Storage, 'setItem'>): void {
    try {
      storage.setItem(DRAWN_KEY, JSON.stringify(this.#choices));
    } catch {
      // Not remembered, then; the choice still holds for this visit.
    }
  }

  /** The source a pad is read through: the one chosen for it, or WebHID once it is approved. */
  sourceOf(info: Pick<DeviceInfo, 'key'>): PadSource {
    return this.sources[info.key] ?? 'webhid';
  }

  /** Reads a pad through a source from now on, in this browser. */
  setSource(
    info: Pick<DeviceInfo, 'key'>,
    source: PadSource,
    storage: Pick<Storage, 'setItem'> = localStorage
  ): void {
    this.sources[info.key] = source;
    try {
      storage.setItem(SOURCES_KEY, JSON.stringify(this.sources));
    } catch {
      // Not remembered, then; the choice still holds for this visit.
    }
  }

  /** The controllers shown, of those connected: each pad once, through the source chosen for it
   * where both read it and their readings are linked; a WebHID reading that waits for its link
   * not at all; and every other source's, the keyboard's and the engine's, as they come. */
  shownOf(controllers: Readings): Controller[] {
    return controllers.devices.filter((c) => {
      const { source } = c.info;
      if (source !== 'gamepad' && source !== 'webhid') return true;
      if (controllers.heldBack(c)) return false;
      if (!controllers.linkOf(c)) return true;
      return this.sourceOf(c.info) === source;
    });
  }

  /** Shows one controller. */
  choose(id: DeviceId): void {
    this.chosen = id;
    this.all = false;
  }

  /** Draws every controller at once, with no details: the panel is hidden, and a phone shows the
   * Overview. */
  showAll(): void {
    this.all = true;
    this.section = 'overview';
  }

  /** Whether the details panel shows, at the widths where it is docked: hidden by its button,
   * and while every controller is drawn. */
  get panelShown(): boolean {
    return this.panelOpen && !this.all;
  }

  /** Input on a controller at `t` (see `Controller.lastInput`): one shown is chosen, unless the
   * chosen one had input within QUIET_US before it. All stays, since only the player chooses it,
   * and leaves it. */
  input(device: DeviceId, t: Micros, shown: readonly Controller[]): void {
    if (this.all || device === this.chosen || !shown.some((c) => c.info.id === device)) return;
    const last = shown.find((c) => c.info.id === this.chosen)?.lastInput;
    if (last === undefined || t - last >= QUIET_US) this.choose(device);
  }

  /** Keeps the choice among the controllers shown now, `shown`, of `devices`, every one
   * connected: a keyboard just switched on is chosen, with its Controller tab open at the top,
   * where its test area is; when the chosen pad is shown through its other source, that reading
   * is chosen; when the chosen controller goes, the shown one with the latest input is chosen,
   * failing any the first, or none; and All ends with fewer than two. Any other new controller
   * waits in its tab, until its input chooses it (see `input`). */
  sync(
    devices: readonly Controller[],
    shown: readonly Controller[] = devices,
    linkOf: (c: Controller) => Controller | undefined = () => undefined
  ): void {
    const added = devices.filter((c) => !this.#known.includes(c.info.id));
    this.#known = devices.map((c) => c.info.id);
    const keyboard = added.find((c) => c.info.keyboard && shown.includes(c));
    if (keyboard) {
      this.choose(keyboard.info.id);
      this.open('controller', 'identity');
    } else if (!shown.some((c) => c.info.id === this.chosen)) {
      const chosen = devices.find((c) => c.info.id === this.chosen);
      const other = chosen && linkOf(chosen);
      if (other && shown.includes(other)) {
        this.chosen = other.info.id;
        this.switched = other.info.id;
      } else {
        this.chosen = latestInput(shown)?.info.id;
      }
    }
    if (this.linking !== undefined) {
      const linking = devices.find((c) => c.info.id === this.linking);
      if (!linking || linkOf(linking)) this.linking = undefined;
    }
    if (shown.length < 2) this.all = false;
  }
}

/** The controller with the latest input, or with none, the first. */
function latestInput(devices: readonly Controller[]): Controller | undefined {
  let latest = devices[0];
  for (const c of devices) {
    if (c.lastInput !== undefined && c.lastInput > (latest.lastInput ?? -Infinity)) latest = c;
  }
  return latest;
}

/** The screen makes one Screen, which its parts read from here. */
export const [getScreen, setScreen] = createContext<Screen>();
