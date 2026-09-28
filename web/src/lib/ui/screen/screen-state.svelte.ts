// What the screen shows, apart from what the controllers report (docs/plan.md, The screen): the
// chosen controller, or all of them at once, which follow the presses unless the player turns that
// off; the details panel, where it opens over the stage; the phone's section; the controller
// models, by which each device is recognised; and each device's layout and label set, as
// recognising it proposes them or as the player chose them, remembered per device key.

import { createContext } from 'svelte';
import type { DeviceId, DeviceInfo, Micros } from '$lib/input/contract';
import type { Controller } from '$lib/input/controllers.svelte';
import { LABEL_SETS, type LabelSet } from '$lib/model/controls';
import { labelSetOf, type Labelling } from '$lib/model/labels';
import { ModelList, type ModelsFile, type Recognition } from '$lib/model/models';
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

type Choices = Record<string, Partial<Pick<Drawn, 'layout' | 'labels'>>>;

/** What a device is recognised as, or with no models read, as nothing. */
const UNKNOWN: Recognition = { candidates: [] };

/** The stored choices, keeping only layouts and label sets that still exist. */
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
    const { layout, labels } = value as Record<string, unknown>;
    const choice: Choices[string] = {};
    if ((LAYOUTS as readonly unknown[]).includes(layout)) choice.layout = layout as Layout;
    if ((LABEL_SETS as readonly unknown[]).includes(labels)) choice.labels = labels as LabelSet;
    if (choice.layout || choice.labels) choices[key] = choice;
  }
  return choices;
}

/** Presses on two controllers this close together, in microseconds, mean both are in use. */
export const TOGETHER_US = 2_000_000;

export class Screen {
  /** The chosen controller, whose drawing is on the stage and whose details are in the panel;
   * undefined while none is connected. */
  chosen: DeviceId | undefined = $state();
  /** Every controller drawn at once. The panel keeps the chosen one's details. */
  all = $state(false);
  /** Whether the chosen pad's other reading is drawn beside it (docs/plan.md, Comparison view). */
  compare = $state(false);
  /** Whether presses choose what is shown ("Select the controller you press"), which is on until
   * the player turns it off: see `pressed`. */
  follow = $state(true);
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

  /** What a device is recognised as (see ModelList.recognise). */
  recognise(info: Pick<DeviceInfo, 'vendor' | 'product' | 'name' | 'keyboard'>): Recognition {
    return this.models?.recognise(info) ?? UNKNOWN;
  }

  /** Whether the player chose how a device is drawn, rather than taking what recognising it
   * proposes. */
  chose(info: Pick<DeviceInfo, 'key'>): boolean {
    return this.#choices[info.key] !== undefined;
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
  drawn(info: Pick<DeviceInfo, 'key' | 'vendor' | 'product' | 'name' | 'keyboard'>): Drawn {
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
    change: Choices[string],
    storage: Pick<Storage, 'setItem'> = localStorage
  ): void {
    this.#choices[info.key] = { ...this.#choices[info.key], ...change };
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

  /** Draws every controller at once. */
  showAll(): void {
    this.all = true;
  }

  /** A press on a shown controller: it is chosen, unless another was pressed within TOGETHER_US
   * before it, when every controller is shown at once, as two players are testing side by side.
   * All stays until the player chooses one, or one is left. Nothing follows while `follow` is
   * off. */
  pressed(device: DeviceId, t: Micros, shown: readonly DeviceId[]): void {
    const together = [...this.#pressedAt].some(
      ([other, at]) => other !== device && shown.includes(other) && t - at < TOGETHER_US
    );
    this.#pressedAt.set(device, t);
    if (!this.follow || !shown.includes(device)) return;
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
