// What the screen shows, apart from what the controllers report (docs/plan.md, The screen): the
// source each pad is read through, the Gamepad API or WebHID, remembered per device key in this
// browser as the source a pad of that model starts in, and kept pad by pad for the visit, so each
// pad shows once; the chosen controller, which follows input, or all of them at once; whether the
// details panel shows, docked or over the stage; the phone's menu; the controller models, by which
// each device is recognised; and each device's layout and label set, as recognising it proposes
// them or as the player chose them, and the player's answer to "Which pad is this?", remembered per
// device key and the name the pad reports, or for a pad that reports neither ids nor a name, only
// while it is connected.

import { createContext } from 'svelte';
import { MediaQuery } from 'svelte/reactivity';
import {
  keyOfIds,
  UNKNOWN_KEY,
  type DeviceId,
  type DeviceInfo,
  type Micros
} from '$lib/input/contract';
import type { Controller, Controllers } from '$lib/input/controllers.svelte';
import { LABEL_SETS, type LabelSet } from '$lib/model/controls';
import { labelSetOf, type Labelling } from '$lib/model/labels';
import { ModelList, NONE, type ModelsFile, type Recognition } from '$lib/model/models';
import { LAYOUTS, type Layout } from '$lib/ui/pad/layouts';
import { DRAWINGS, skinOf, type Skin } from '$lib/ui/pad/skins';
import type { Vibrating } from '$lib/ui/vibrate';

/** Where the chosen layouts and label sets are kept, in this browser or web view. */
export const DRAWN_KEY = 'padbench.layouts';

/** How a device is drawn: its layout, and the labels on it, with the family whose words it
 * prints; or, for a pad drawn as itself, its skin (see ui/pad/skins.ts). */
export interface Drawn extends Labelling {
  layout: Layout;
  skin?: Skin;
}

/** The tester page shown: the full tester home, or a focused tool route. */
export type TesterView = 'home' | 'drift' | 'polling' | 'playstation' | 'nintendo';

/** The details panel's tabs, in order. */
export const TABS = ['controller', 'raw'] as const;
export type Tab = (typeof TABS)[number];

/** Whether the page runs in a phone's browser, an iPhone's or an Android phone's, which
 * static/mode.js marks on <html> before the first paint: a phone has layouts of its own, upright
 * and sideways, with the menu at the top bar's end holding the details' tabs and what the status
 * bar would (PhoneMenu.svelte). A tablet, an iPad among them, and a computer, the app included,
 * keep the screen's layout at every width. */
export function onPhone(): boolean {
  return typeof document !== 'undefined' && document.documentElement.hasAttribute('data-phone');
}

/** The parts of a tab a press elsewhere opens it at: the Controller tab's what the pad is. */
export type Part = 'identity';

/** The notices a player can hide with "Not now", kept hidden in this browser. */
export const NOTICES_KEY = 'padbench.notices';
export const NOTICES = ['unread', 'unnamed', 'guessed', 'layout', 'other'] as const;
export type Notice = (typeof NOTICES)[number];

/** The sources a pad can be read through on the website, chosen pad by pad (docs/plan.md, WebHID:
 * opt-in, pad by pad). */
export type PadSource = 'gamepad' | 'webhid';

/** Where the source last chosen for a pad of each model is kept, by device key, in this browser. */
export const SOURCES_KEY = 'padbench.sources';
/** Where the details panel's width, as dragged, and its side are kept: `{width, side}`. */
export const PANEL_KEY = 'padbench.panel';

/** The stage's side the details panel is docked on: its end, as it starts, or its start. */
export type PanelSide = 'start' | 'end';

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

/** What the screen asks of the controllers to know a reading that reports nothing to know it by
 * (see Screen.knownBy). */
type Links = Pick<Controllers, 'devices' | 'linkOf'>;

/** What a reading is known by: its key and name, and the reading itself. */
type Keyed = Pick<DeviceInfo, 'key'> & Partial<Pick<DeviceInfo, 'id' | 'name'>>;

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

/** How long a press asked for waits for a WebHID reading to link, in milliseconds, before it ends
 * with none come: a pad WebHID opens reports at once, and a DualSense all the time, so one that
 * has sent nothing by then is not coming, as the Bluetooth device Windows keeps never does. */
const PRESS_WAIT_MS = 2000;

/** How long the drawing rings a control a tile in the Buttons card was chosen for, in
 * milliseconds. */
const LOCATED_MS = 2000;

export class Screen {
  /** The controllers, by which a reading that reports neither ids nor a name is known by the one
   * it is linked to (see knownBy); with none, as in tests, every reading is known by itself. */
  readonly #links: Links | undefined;

  constructor(links?: Links) {
    this.#links = links;
  }

  /** The source last chosen for a pad of each model, by device key, which a pad of that model
   * starts in; with none chosen, it is read through WebHID once it is approved, and the Gamepad
   * API until then. */
  sources: Record<string, PadSource> = $state({});
  /** The pad whose WebHID was asked for while another pad shares its ids, which says to press a
   * button on it, until input links its two readings, nothing is left to link (see sync), or the
   * Gamepad API is chosen on it (see setSource). Set through askForPress. */
  linking: DeviceId | undefined = $state();
  /** The reading the chosen pad was last switched to, from its other source, so focus left on
   * something the switch took away can follow it; cleared once it has. */
  switched: DeviceId | undefined = $state();
  /** The chosen controller, whose drawing is on the stage and whose details are in the panel;
   * undefined while none is connected. */
  chosen: DeviceId | undefined = $state();
  /** Every controller drawn at once, with the details panel hidden. */
  all = $state(false);
  /** Which tester route is open on the website: the full tester, Stick drift or Polling rate. */
  view: TesterView = $state('home');
  /** On the website, whether Focus mode expands the tester to a full-viewport 100dvh screen. */
  focusMode = $state(false);
  /** Whether the PlayStation stage shows its light card and its trigger test's, among the cards,
   * as Light and Triggers in the pad tools set them: for the visit, from one pad on that stage to
   * the next. They show only where the Gamepad API does not read the pad (see playstation.ts,
   * panelsShow). */
  lightOpen = $state(false);
  triggersOpen = $state(false);
  /** Whether the PlayStation, Nintendo and Xbox stages show the motor test's card, as Vibrate in
   * the pad tools sets it there, as Triggers sets the trigger test's (see nintendo.ts). */
  motorsOpen = $state(false);
  /** The controller the latest rumble did not take on, from Vibrate or the Bluetooth Sony
   * warning, whose pad tools say so. */
  vibrateFailed: DeviceId | undefined = $state();
  /** Rumbles done, from Vibrate or the warning, so whether a pad can rumble, and whether it must
   * be warned about first, is asked again after each. */
  rumbles = $state(0);
  /** The vibration test playing, and its step, which the words beside Vibrate and the drawing's
   * motors show (see vibrate.ts). */
  vibrating: Vibrating | undefined = $state.raw();
  /** The control a tile in the Buttons card was chosen for, by its controller's id and its own,
   * which the drawing rings for LOCATED_MS (see locate). */
  located: { id: DeviceId; control: string } | undefined = $state.raw();
  #locating: ReturnType<typeof setTimeout> | undefined;
  /** Whether the details panel shows where it is docked beside the stage, from 45em, until its
   * button hides it; and on a narrower window, a computer's, where it shows over the stage, whether
   * its button showed it there, which leaves the stage the window until it does. */
  panelOpen = $state(true);
  panelOver = $state(false);
  /** Whether the window is wide enough for the panel to be docked. */
  readonly #docked = new MediaQuery('(min-width: 45em)');
  /** The details panel's width in pixels as its edge was dragged, or none for its own, which
   * follows the window; and the stage's side it is docked on. Kept in this browser. */
  panelWidth: number | undefined = $state();
  panelSide: PanelSide = $state('end');
  /** Whether the phone's menu is open, and whether it shows its settings rather than the details'
   * tab, where the chosen controller's details can show; with none, it shows the settings alone. */
  menuOpen = $state(false);
  menuSettings = $state(false);
  /** Whether the screen is a phone's, upright or sideways, where the menu holds the details. */
  readonly phone = onPhone();
  readonly #landscape = new MediaQuery('(orientation: landscape)');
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
  /** The source chosen for each pad this visit, by its readings' ids, both of a linked pad's, so
   * two pads of one model each keep their own whatever the key remembers; and when, by the count
   * of choices made, so a pad whose readings were each chosen on before they were linked takes
   * the later choice through both. */
  #chosen: Record<DeviceId, { source: PadSource; order: number }> = $state({});
  /** How many sources have been chosen this visit. Not reactive: only setSource reads it. */
  #choicesMade = 0;
  /** Whether the pad asked for a press has had a WebHID reading to link to since it was asked,
   * which the picker's approval may still be bringing. Not reactive: only sync() reads it. */
  #linkable = false;
  /** Whether PRESS_WAIT_MS has passed since the press was asked for, set by a timer, so sync
   * looks again then. */
  #waited = $state(false);
  #waiting: ReturnType<typeof setTimeout> | undefined;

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
      const panel: unknown = JSON.parse(storage.getItem(PANEL_KEY) ?? '{}');
      if (panel !== null && typeof panel === 'object') {
        const { width, side } = panel as { width?: unknown; side?: unknown };
        if (typeof width === 'number' && Number.isFinite(width) && width > 0) {
          this.panelWidth = width;
        }
        if (side === 'start' || side === 'end') this.panelSide = side;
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

  /** What a reading is known by: itself; or where it reports no ids, the reading it is linked to,
   * where that one has them, as the Gamepad API's reading of an XInput pad, which reports no name
   * either, is linked to the device Windows makes for every Xbox pad, and Chrome's reading of a
   * PlayStation pad on a Mac, which reports only its name, to WebHID's (see
   * Controllers.#sameIds). So the answer to "Which pad is this?", the layout chosen and the source
   * remembered hold for both of a pad's readings, by that one's key: kept by each reading's own,
   * a Mac's two readings of a DualSense could each remember the other source, and neither show. */
  knownBy<T extends Keyed>(info: T): T | DeviceInfo {
    if (keyOfIds(info.key) || info.id === undefined) return info;
    const reading = this.#links?.devices.find((c) => c.info.id === info.id);
    const twin = reading && this.#links?.linkOf(reading);
    return twin && keyOfIds(twin.info.key) ? twin.info : info;
  }

  /** What a device is recognised as, with the player's answer to "Which pad is this?" (see
   * ModelList.recognise), by what it is known by. */
  recognise(info: Recognised): Recognition {
    return this.models?.recognise(this.knownBy(info), this.answer(info)) ?? UNKNOWN;
  }

  /** Whether the player chose how a device is drawn, rather than taking what recognising it
   * proposes. */
  chose(info: Keyed): boolean {
    const choice = this.#choices[this.knownBy(info).key];
    return choice?.layout !== undefined || choice?.labels !== undefined;
  }

  /** The player's answer to "Which pad is this?" for a device: a model's id, NONE, or undefined
   * while there is none. An answer holds for the name it was given for, so a board that borrows a
   * pad's ids and names itself is not taken for the pad; and one naming a model the models no
   * longer hold is none, so the pad is asked about again. */
  answer(device: Named): string | undefined {
    const info = this.knownBy(device);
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
    device: Named,
    model: string | undefined,
    storage: Pick<Storage, 'setItem'> = localStorage
  ): void {
    const info = this.knownBy(device);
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

  /** Opens a tab of the details, at one of its parts where given: in the panel, and on a phone in
   * its menu. */
  open(tab: Tab, part?: Part): void {
    this.tab = tab;
    this.part = part;
    if (this.phone) {
      this.menuSettings = false;
      this.menuOpen = true;
    } else this.showPanel(true);
  }

  /** Shows the details panel, or hides it: docked beside the stage, or on a narrower window over
   * it. */
  showPanel(shown: boolean): void {
    if (this.#docked.current) this.panelOpen = shown;
    else this.panelOver = shown;
  }

  /** How a device is drawn: as itself, a DualSense, a DualShock 4, a Switch Pro Controller or an
   * Xbox One, Series X|S or Elite Series 2 controller, in the labels its drawing prints, which no
   * choice changes; otherwise the player's choice; failing that, what recognising it proposes;
   * and failing that, a pad with its vendor's labels. */
  drawn(device: Recognised): Drawn {
    const info = this.knownBy(device);
    const known = this.recognise(info);
    const skin = skinOf(info, known, this.answer(info));
    if (skin) return { layout: 'pad', labels: DRAWINGS[skin].labels, printed: known.printed, skin };
    const choice = this.#choices[info.key];
    return {
      layout: choice?.layout ?? known.layout ?? 'pad',
      labels: choice?.labels ?? known.labels ?? labelSetOf(info),
      printed: known.printed
    };
  }

  /** Draws a device in another layout or with other labels, from now on. */
  setDrawn(
    device: Keyed,
    change: Partial<Pick<Drawn, 'layout' | 'labels'>>,
    storage: Pick<Storage, 'setItem'> = localStorage
  ): void {
    const { key } = this.knownBy(device);
    this.#choices[key] = { ...this.#choices[key], ...change };
    this.#store(storage);
  }

  #store(storage: Pick<Storage, 'setItem'>): void {
    try {
      storage.setItem(DRAWN_KEY, JSON.stringify(this.#choices));
    } catch {
      // Not remembered, then; the choice still holds for this visit.
    }
  }

  /** The source a pad is read through, the same by either of its readings: the one chosen for it
   * last this visit, through that reading or its linked `twin`; failing that, the one its model's
   * key remembers, which both readings are known by (see knownBy); and failing that, WebHID once
   * it is approved. */
  sourceOf(info: Keyed & Pick<DeviceInfo, 'id'>, twin?: DeviceId): PadSource {
    const own = this.#chosen[info.id];
    const its = twin === undefined ? undefined : this.#chosen[twin];
    const last = own && its && its.order > own.order ? its : (own ?? its);
    return last?.source ?? this.sources[this.knownBy(info).key] ?? 'webhid';
  }

  /** Reads a pad through a source from now on: both its readings, found among `readings`, for the
   * visit; and in this browser, any pad of its model, as the source it starts in. Every other
   * linked pad of the model keeps the source it has, for the visit, so choosing on one DualSense
   * leaves another as it was. The Gamepad API, chosen on a pad asked for a press, ends the
   * request, in place of the WebHID it was asked for. */
  setSource(
    pad: Keyed & Pick<DeviceInfo, 'id'>,
    source: PadSource,
    readings?: Readings,
    storage: Pick<Storage, 'setItem'> = localStorage
  ): void {
    const devices = readings?.devices ?? [];
    const self = devices.find((c) => c.info.id === pad.id);
    const twin = self && readings?.linkOf(self);
    const { key } = this.knownBy(pad);
    const order = ++this.#choicesMade;
    for (const c of devices) {
      if (c === self || c === twin || this.knownBy(c.info).key !== key) continue;
      const other = readings?.linkOf(c);
      if (other) {
        this.#chosen[c.info.id] ??= { source: this.sourceOf(c.info, other.info.id), order };
      }
    }
    this.#chosen[pad.id] = { source, order };
    if (twin) this.#chosen[twin.info.id] = { source, order };
    if (source === 'gamepad' && (this.linking === pad.id || this.linking === twin?.info.id)) {
      this.linking = undefined;
    }
    this.sources[key] = source;
    try {
      storage.setItem(SOURCES_KEY, JSON.stringify(this.sources));
    } catch {
      // Not remembered, then; the choice still holds for this visit.
    }
  }

  /** The controllers shown, of those connected, in the order they came: each pad once, through
   * the source chosen for it where both read it and their readings are linked, in the place of
   * the first of its readings to come, so it keeps its place whichever source reads it; a reading
   * held back (see Controllers.heldBack) not at all; and every other source's, the keyboard's and
   * the engine's, as they come. */
  shownOf(controllers: Readings): Controller[] {
    const { devices } = controllers;
    /** Each controller shown, and its place. */
    const shown: [Controller, number][] = [];
    for (const [i, c] of devices.entries()) {
      const { source } = c.info;
      if (source !== 'gamepad' && source !== 'webhid') {
        shown.push([c, i]);
        continue;
      }
      if (controllers.heldBack(c)) continue;
      const twin = controllers.linkOf(c);
      if (!twin) shown.push([c, i]);
      else if (this.sourceOf(c.info, twin.info.id) === source) {
        shown.push([c, Math.min(i, devices.indexOf(twin))]);
      }
    }
    return shown.sort(([, a], [, b]) => a - b).map(([c]) => c);
  }

  /** Asks for a press on a pad, to link its two readings, as its WebHID does where another pad
   * shares its ids (see `linking`), and has sync look again once PRESS_WAIT_MS has passed. */
  askForPress(id: DeviceId): void {
    this.linking = id;
    this.#linkable = false;
    this.#waited = false;
    clearTimeout(this.#waiting);
    this.#waiting = setTimeout(() => (this.#waited = true), PRESS_WAIT_MS);
  }

  /** Rings a control on its controller's drawing for a moment, again from the start if it was
   * already, so a tile in the Buttons card shows where on the pad its control is. */
  locate(id: DeviceId, control: string): void {
    clearTimeout(this.#locating);
    this.located = { id, control };
    this.#locating = setTimeout(() => (this.located = undefined), LOCATED_MS);
  }

  /** Keeps to a pad whose new reading took the place of the one that went a moment before (see
   * Controllers.disconnected): the choice of that reading, and the source chosen for it, go to the
   * new one. */
  follow(from: DeviceId, to: DeviceId): void {
    if (this.chosen === from) this.chosen = to;
    const source = this.#chosen[from];
    if (source) {
      this.#chosen[to] = source;
      delete this.#chosen[from];
    }
  }

  /** Shows one controller. */
  choose(id: DeviceId): void {
    this.chosen = id;
    this.all = false;
  }

  /** Draws every controller at once, with no details: the panel is hidden, and a phone's menu
   * shows its settings alone. */
  showAll(): void {
    this.all = true;
  }

  /** Moves the details panel to the stage's other side, and keeps it there. */
  movePanel(storage: Pick<Storage, 'setItem'> = localStorage): void {
    this.panelSide = this.panelSide === 'end' ? 'start' : 'end';
    this.keepPanel(storage);
  }

  /** Keeps the details panel's width, as dragged, and its side, in this browser. */
  keepPanel(storage: Pick<Storage, 'setItem'> = localStorage): void {
    try {
      storage.setItem(PANEL_KEY, JSON.stringify({ width: this.panelWidth, side: this.panelSide }));
    } catch {
      // Storage can be blocked; the panel stays as it is for the visit.
    }
  }

  /** Whether the details panel shows: as its button left it, docked or over the stage, but never
   * while every controller is drawn, nor with no controller, which has no details. */
  get panelShown(): boolean {
    return this.detailed && (this.#docked.current ? this.panelOpen : this.panelOver);
  }

  /** Whether a phone is held sideways, where the stage fills one screen, the cards beside the
   * drawing; upright, it scrolls as a page. */
  get sideways(): boolean {
    return this.phone && this.#landscape.current;
  }

  /** Whether the chosen controller's details can show, in the panel or a phone's tabs: there is
   * one chosen, and not every controller is drawn at once. */
  get detailed(): boolean {
    return !this.all && this.chosen !== undefined;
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
   * waits in its tab, until its input chooses it (see `input`). A press asked for ends once the
   * pad is linked or gone, or once nothing is left to link it to: no WebHID reading with its ids
   * waits unlinked, after one did, or PRESS_WAIT_MS after asking with none come, as when the
   * picker approved a pad already linked (see Controllers.awaitsPress). Choosing the Gamepad API
   * on the pad ends it too (see setSource). */
  sync(
    devices: readonly Controller[],
    shown: readonly Controller[] = devices,
    linkOf: (c: Controller) => Controller | undefined = () => undefined,
    awaitsPress: (c: Controller) => boolean = () => false
  ): void {
    const added = devices.filter((c) => !this.#known.includes(c.info.id));
    this.#known = devices.map((c) => c.info.id);
    const keyboard = added.find((c) => c.info.keyboard && !c.info.recording && shown.includes(c));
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
      const waited = this.#waited;
      const linking = devices.find((c) => c.info.id === this.linking);
      // The WebHID reading the picker approved comes with its first report, after the request.
      const waits = linking !== undefined && awaitsPress(linking);
      if (waits) this.#linkable = true;
      const nothing = this.#linkable ? !waits : waited;
      if (!linking || linkOf(linking) || nothing) this.linking = undefined;
    }
    if (shown.length < 2) this.all = false;
  }
}

/** The controller with the latest input, or with none, the first. Of two whose latest input is
 * the press that listed them both in one poll, one whose listing held a button other than the
 * home button, as the pad's does, comes before one whose listing held the home button alone, as
 * that of the Bluetooth device Windows keeps for a pad on its cable does. */
function latestInput(devices: readonly Controller[]): Controller | undefined {
  let latest = devices[0];
  for (const c of devices) {
    if (c.lastInput === undefined) continue;
    const before = latest.lastInput ?? -Infinity;
    if (c.lastInput > before || (c.lastInput === before && homeAlone(latest) && !homeAlone(c))) {
      latest = c;
    }
  }
  return latest;
}

/** Whether a reading's listing held the home button and no other. */
function homeAlone(c: Controller): boolean {
  return c.listedHolding.length > 0 && c.listedHolding.every((id) => id === 'guide');
}

/** The screen makes one Screen, which its parts read from here. */
export const [getScreen, setScreen] = createContext<Screen>();
