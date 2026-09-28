// What the screen shows, apart from what the controllers report (docs/plan.md, The screen): the
// chosen controller, or all of them at once; whether the pressed controller is chosen by itself;
// the details panel, where it opens over the stage; the phone's section; and each device's layout
// and label set, as the player chose them, remembered per device key.

import { createContext } from 'svelte';
import type { DeviceId, DeviceInfo } from '$lib/input/contract';
import type { Controller } from '$lib/input/controllers.svelte';
import { LABEL_SETS, type LabelSet } from '$lib/model/controls';
import { labelSetOf } from '$lib/model/labels';
import { LAYOUTS, type Layout } from '$lib/ui/pad/layouts';

/** Where the chosen layouts and label sets are kept, in this browser or web view. */
export const DRAWN_KEY = 'padbench.layouts';

/** How a device is drawn: its layout, and the labels on it. */
export interface Drawn {
  layout: Layout;
  labels: LabelSet;
}

/** The phone layout's sections, one at a time above its tabs. */
export type Section = 'overview' | 'details';

type Choices = Record<string, Partial<Drawn>>;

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
    const choice: Partial<Drawn> = {};
    if ((LAYOUTS as readonly unknown[]).includes(layout)) choice.layout = layout as Layout;
    if ((LABEL_SETS as readonly unknown[]).includes(labels)) choice.labels = labels as LabelSet;
    if (choice.layout || choice.labels) choices[key] = choice;
  }
  return choices;
}

export class Screen {
  /** The chosen controller, whose drawing is on the stage and whose details are in the panel;
   * undefined while none is connected. */
  chosen: DeviceId | undefined = $state();
  /** Every controller drawn at once. The panel keeps the chosen one's details. */
  all = $state(false);
  /** Whether a press on any controller chooses it ("Select the controller you press"). */
  follow = $state(false);
  /** Whether the details panel is open, at the widths where it opens over the stage. */
  panelOpen = $state(true);
  /** The phone layout's section. */
  section: Section = $state('overview');

  /** The layouts and label sets chosen, by device key. Only choices are kept: a device nobody
   * chose for keeps what its model or vendor gives, which can improve later. */
  #choices: Choices = $state({});
  /** The devices seen last time, to tell a new one from one that was there. Not reactive: only
   * sync() reads it. */
  #known: readonly DeviceId[] = [];

  /** Reads the choices kept in this browser. Called after the page mounts, since pages are
   * prerendered in Node, which has no storage. */
  restore(storage: Pick<Storage, 'getItem'> = localStorage): void {
    try {
      this.#choices = readChoices(storage.getItem(DRAWN_KEY));
    } catch {
      // Storage can be blocked; every device is then drawn as its vendor gives.
    }
  }

  /** How a device is drawn: the player's choice, or a pad with its vendor's labels. */
  drawn(info: Pick<DeviceInfo, 'key' | 'vendor' | 'product'>): Drawn {
    const choice = this.#choices[info.key];
    return { layout: choice?.layout ?? 'pad', labels: choice?.labels ?? labelSetOf(info) };
  }

  /** Draws a device in another layout or with other labels, from now on. */
  setDrawn(
    info: Pick<DeviceInfo, 'key'>,
    change: Partial<Drawn>,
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

  /** Keeps the choice among the devices connected now: a keyboard just switched on is chosen,
   * since its test area is in its details, and when the chosen device goes, the first one left
   * is chosen, or none. Any other new device waits in its tab. */
  sync(devices: readonly Controller[]): void {
    const ids = devices.map((c) => c.info.id);
    const added = devices.filter((c) => !this.#known.includes(c.info.id));
    this.#known = ids;
    const keyboard = added.find((c) => c.info.keyboard);
    if (keyboard) this.choose(keyboard.info.id);
    else if (this.chosen === undefined || !ids.includes(this.chosen)) this.chosen = ids[0];
    if (devices.length === 0) this.all = false;
  }
}

/** The screen makes one Screen, which its parts read from here. */
export const [getScreen, setScreen] = createContext<Screen>();
