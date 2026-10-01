// What the screen shows, apart from what the controllers report (docs/plan.md, The screen): the
// chosen controller, or all of them at once, which follow the presses; the details panel, where it
// opens over the stage; the phone's section; the controller models, by which each device is
// recognised; and each device's layout and label set, as recognising it proposes them or as the
// player chose them, and the player's answer to "Which pad is this?", remembered per device key
// and the name the pad reports, or for a pad that reports neither ids nor a name, only while it
// is connected.

import { createContext } from 'svelte';
import { UNKNOWN_KEY, type DeviceId, type DeviceInfo, type Micros } from '$lib/input/contract';
import type { Controller } from '$lib/input/controllers.svelte';
import { LABEL_SETS, type LabelSet } from '$lib/model/controls';
import { labelSetOf, type Labelling } from '$lib/model/labels';
import { ModelList, NONE, type ModelsFile, type Recognition } from '$lib/model/models';
import { LAYOUTS, type Layout } from '$lib/ui/pad/layouts';

/** Where the chosen layouts and label sets are kept, in this browser or web view. */
export const DRAWN_KEY = 'padbench.layouts';

/** How a device is drawn: its layout, and the labels on it, with the family whose words it
 * prints. */
export interface Drawn extends Labelling {
  layout: Layout;
}

/** The phone layout's sections, one at a time above its tabs: the drawing, or the details. */
export type Section = 'overview' | 'details';

/** The details panel's tabs, in order; Debug only once A B X Y Y B A shows it. */
export const TABS = ['buttons', 'timing', 'sticks', 'motion', 'device', 'debug'] as const;
export type Tab = (typeof TABS)[number];

/** The notices a player can hide with "Not now", kept hidden in this browser. */
export const NOTICES_KEY = 'padbench.notices';
export type Notice = 'layout' | 'advanced';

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

/** Presses on two controllers this close together, in microseconds, mean both are in use. */
export const TOGETHER_US = 2_000_000;

export class Screen {
  /** The chosen controller, whose drawing is on the stage and whose details are in the panel;
   * undefined while none is connected. */
  chosen: DeviceId | undefined = $state();
  /** Every controller drawn at once, with the details panel hidden. */
  all = $state(false);
  /** Whether the chosen pad's other reading is drawn beside it (docs/plan.md, Comparison view). */
  compare = $state(false);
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
  tab: Tab = $state('buttons');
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
  /** Each controller's latest press, in page microseconds, for telling when two are in use. */
  // Read only by `pressed`, never by a component, so it need not be reactive.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  #pressedAt = new Map<DeviceId, Micros>();

  /** Reads the choices kept in this browser. Called after the page mounts, since pages are
   * prerendered in Node, which has no storage. */
  restore(storage: Pick<Storage, 'getItem'> = localStorage): void {
    try {
      this.#choices = readChoices(storage.getItem(DRAWN_KEY));
      const hidden: unknown = JSON.parse(storage.getItem(NOTICES_KEY) ?? '[]');
      if (Array.isArray(hidden)) {
        this.dismissed = hidden.filter((n): n is Notice => n === 'layout' || n === 'advanced');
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

  /** Opens a tab of the details: in the panel, which opens where it goes over the stage, and on
   * a phone as its section. */
  open(tab: Tab): void {
    this.tab = tab;
    this.panelOpen = true;
    this.section = 'details';
  }

  /** How a device is drawn: the player's choice; failing that, what recognising it proposes; and
   * failing that, a pad with its vendor's labels. */
  drawn(info: Recognised): Drawn {
    const choice = this.#choices[info.key];
    const known = this.recognise(info);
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

  /** A press on a shown controller: it is chosen, unless another was pressed within TOGETHER_US
   * before it, when every controller is shown at once, as two players are testing side by side.
   * All stays until the player chooses one, or one is left. */
  pressed(device: DeviceId, t: Micros, shown: readonly DeviceId[]): void {
    const together = [...this.#pressedAt].some(
      ([other, at]) => other !== device && shown.includes(other) && t - at < TOGETHER_US
    );
    this.#pressedAt.set(device, t);
    if (!shown.includes(device)) return;
    if (together) this.showAll();
    else if (!this.all) this.choose(device);
  }

  /** Keeps the choice among the devices connected now: a keyboard just switched on is chosen,
   * with its Device tab open, where its test area is; and when the chosen device goes, the first
   * one left is chosen, or none; one that stops showing hands over to `successor`'s pick, as a
   * pad's Gamepad API reading does to its WebHID reading once the two are linked. When one goes
   * and one is left, that one is chosen, out of All. Any other new device waits in its tab, until
   * a press on it chooses it (see `pressed`). */
  sync(
    devices: readonly Controller[],
    successor: (id: DeviceId) => DeviceId | undefined = () => undefined
  ): void {
    const ids = devices.map((c) => c.info.id);
    const added = devices.filter((c) => !this.#known.includes(c.info.id));
    const lost = this.#known.length > ids.length;
    this.#known = ids;
    const keyboard = added.find((c) => c.info.keyboard);
    if (keyboard) {
      this.choose(keyboard.info.id);
      this.open('device');
    } else if (this.chosen === undefined || !ids.includes(this.chosen)) {
      const next = this.chosen === undefined ? undefined : successor(this.chosen);
      this.chosen = next !== undefined && ids.includes(next) ? next : ids[0];
    }
    if (lost && ids.length === 1) this.choose(ids[0]);
    if (devices.length === 0) this.all = false;
  }
}

/** The screen makes one Screen, which its parts read from here. */
export const [getScreen, setScreen] = createContext<Screen>();
