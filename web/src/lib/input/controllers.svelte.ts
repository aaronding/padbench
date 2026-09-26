// What the UI shows about the controllers: a sink every source feeds, holding its results in
// Svelte state. Presses are not the hot path, so each button's pressed state is reactive on its
// own and only that button's element updates, and so is each trigger's, which changes only when
// the trigger is pressed or released. Axis values arrive up to hundreds of times a second and
// stay in plain arrays outside reactivity; whatever draws them reads them on its own frame.

import { createContext } from 'svelte';
import { TriggerState } from '$lib/model/triggers';
import type {
  AxisRow,
  DeviceId,
  DeviceInfo,
  DeviceState,
  InputBatch,
  InputGap,
  InputSink,
  Micros,
  RateMeasurement,
  SourceKind,
  SourceStatus
} from './contract';

/** One connected device as the UI sees it. */
export class Controller {
  /** Replaced whole by `changed`, never edited in place. */
  info: DeviceInfo;
  /** Whether each button is held, by its index in `info.buttons`. */
  pressed: boolean[];
  /** Whether each trigger is pressed, by its index in `info.axes`; false for any other axis. */
  triggers: boolean[];
  /** Every axis's latest raw value, in `info.axes` order. Not reactive. */
  axes: number[];
  /** Button changes so far. Not reactive. */
  changeCount: number;
  /** Tells it apart from other connected pads with the same name, or none (see `numbered`). */
  readonly number: number;
  /** The triggers as every axis row moves them, which `triggers` follows. Not reactive. */
  #triggerState: TriggerState;
  /** Set when input went missing: even when only axis rows were lost, they may have held a
   * trigger's crossings, so the next state is taken as it is. */
  #lost = false;

  constructor(info: DeviceInfo, state: DeviceState, number: number) {
    this.number = number;
    this.info = $state.raw(info);
    this.pressed = $state(heldButtons(info, state));
    this.#triggerState = new TriggerState(info.axes, state.axes);
    this.triggers = $state(pressedTriggers(info, this.#triggerState));
    this.axes = [...state.axes];
    this.changeCount = state.changeCount;
  }

  /** Takes a new description and an authoritative state, replacing what was built up. A trigger
   * resting between the thresholds keeps what it was, unless input was lost before the state. */
  reset(info: DeviceInfo, state: DeviceState): void {
    this.info = info;
    this.pressed = heldButtons(info, state);
    const previous = this.#lost ? undefined : this.#triggerState;
    this.#lost = false;
    this.#triggerState = new TriggerState(info.axes, state.axes, previous);
    this.triggers = pressedTriggers(info, this.#triggerState);
    this.axes = [...state.axes];
    this.changeCount = state.changeCount;
  }

  /** Input went missing. */
  lose(): void {
    this.#lost = true;
  }

  /** Takes a batch's axis rows. Each row moves the triggers, so a pull too short to outlast a
   * batch still counts; only the last is kept as the axes' latest values. */
  takeRows(rows: readonly AxisRow[]): void {
    for (const row of rows) if (this.#triggerState.sample(row, 1)) this.#syncTriggers();
    const last = rows[rows.length - 1];
    if (last) for (let i = 1; i < last.length; i++) this.axes[i - 1] = last[i];
  }

  /** Writes the triggers that flipped, and only those, to the reactive state. */
  #syncTriggers(): void {
    const { axes, pressed } = this.#triggerState;
    for (let i = 0; i < axes.length; i++) {
      if (this.triggers[axes[i]] !== pressed[i]) this.triggers[axes[i]] = pressed[i];
    }
  }
}

function heldButtons(info: DeviceInfo, state: DeviceState): boolean[] {
  const pressed = new Array<boolean>(info.buttons.length).fill(false);
  for (const index of state.held) pressed[index] = true;
  return pressed;
}

function pressedTriggers(info: DeviceInfo, triggers: TriggerState): boolean[] {
  const pressed = new Array<boolean>(info.axes.length).fill(false);
  triggers.axes.forEach((axis, i) => (pressed[axis] = triggers.pressed[i]));
  return pressed;
}

/** A connect or disconnect, for the live region that announces it. Each has its own `id`, so two
 * that read the same are still announced twice. */
export interface Announcement {
  id: number;
  kind: 'connected' | 'disconnected';
  name: string | undefined;
  /** Read through XInput, which gives no name. */
  xinput: boolean;
  /** The controller's number, shown when it is above 1. */
  number: number;
}

/** Announcements kept in the live region: enough for a snapshot of several pads at once. */
const ANNOUNCEMENTS_KEPT = 8;

export class Controllers implements InputSink {
  /** Connected devices, in the order they connected. */
  devices: Controller[] = $state([]);
  source: SourceKind | undefined = $state();
  sourceStatus: SourceStatus | undefined = $state();
  /** The latest connects and disconnects, oldest first. */
  announcements: Announcement[] = $state([]);

  // An index for the sources' calls, never read by a component: `devices` is what they watch.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  #byId = new Map<DeviceId, Controller>();
  #announced = 0;

  connected(device: DeviceInfo, state: DeviceState): void {
    // The lowest number no connected pad of the same name has, so two unnamed pads, or two of
    // one model, can be told apart; a pad keeps its number while it stays connected.
    const taken = this.devices.filter((c) => c.info.name === device.name).map((c) => c.number);
    let number = 1;
    while (taken.includes(number)) number++;
    const controller = new Controller(device, state, number);
    this.#byId.set(device.id, controller);
    this.devices.push(controller);
    this.#announce('connected', controller);
  }

  /** Whether a controller's name needs its number to tell it from another connected one. */
  numbered(controller: Controller): boolean {
    return (
      controller.number > 1 ||
      this.devices.some((c) => c !== controller && c.info.name === controller.info.name)
    );
  }

  #announce(kind: Announcement['kind'], controller: Controller): void {
    const { name, reported } = controller.info;
    const xinput = reported?.xinput === true;
    this.announcements.push({
      id: this.#announced++,
      kind,
      name,
      xinput,
      number: controller.number
    });
    if (this.announcements.length > ANNOUNCEMENTS_KEPT) this.announcements.shift();
  }

  changed(device: DeviceInfo, state: DeviceState): void {
    this.#byId.get(device.id)?.reset(device, state);
  }

  input(batch: InputBatch): void {
    const controller = this.#byId.get(batch.device);
    if (!controller) return;
    for (const [, index, value] of batch.buttons) controller.pressed[index] = value === 1;
    controller.changeCount = batch.firstChange + batch.buttons.length;
    controller.takeRows(batch.axes);
  }

  // Report rates have no view yet.
  rate(measurement: RateMeasurement): void {
    void measurement;
  }

  // Gaps have no view yet, but after one the next state cannot be read against the old one.
  gap(gap: InputGap): void {
    this.#byId.get(gap.device)?.lose();
  }

  disconnected(device: DeviceId, t: Micros): void {
    void t;
    const controller = this.#byId.get(device);
    if (!controller) return;
    this.#byId.delete(device);
    this.devices = this.devices.filter((c) => c !== controller);
    this.#announce('disconnected', controller);
  }

  status(kind: SourceKind, status: SourceStatus): void {
    this.source = kind;
    this.sourceStatus = status;
  }
}

/** The root layout makes one Controllers and every page reads it from here, so moving between
 * pages keeps what the sources have delivered. */
export const [getControllers, setControllers] = createContext<Controllers>();
