// Which numbered control is which named one. A source names what it can and numbers the rest, as
// the generic HID decoder numbers a pad's controls from its descriptor, the way Chrome numbers
// them (hid/generic.ts). The page, which recognises the pad, names them here with a map: from the
// pad's record, from the person's own guided capture of it, or from SDL_GameControllerDB, and
// failing those from a guess (control-guess.ts; docs/plan.md, Model matching). It names the
// controls of whichever source read the pad, WebHID or the engine, so the engine stays a reader of
// facts that knows no model.
//
// `NamedControls` stands between the sources and what they feed. A device with no numbered
// control passes as it came. One with numbered controls is declared with the names its map gives,
// and its input turned to match; with no map, as it came. A map that changes, as when the models
// are read after a pad connects, or a capture names it, declares it again, as a source does when
// a pad's controls change.

import { createContext } from 'svelte';
import {
  NUMBERED_AXIS,
  NUMBERED_BUTTON,
  STANDARD_AXES,
  STANDARD_BUTTONS,
  type AxisId,
  type AxisInfo,
  type ButtonId,
  type ButtonInfo,
  type DeviceId,
  type DeviceInfo,
  type DeviceState,
  type InputBatch,
  type InputGap,
  type InputSink,
  type Micros,
  type RateMeasurement,
  type SourceKind,
  type SourceStatus,
  type StandardAxisId,
  type StandardButtonId
} from './contract';
import type { GenericLayout } from './hid/generic';

/** A control a map can name. */
export type NamedControl = StandardButtonId | StandardAxisId;

/**
 * Which numbered control each named one is, in one way of numbering a pad's controls, such as
 * padbench's for HID pads (`hid`). `map` gives, by SDL's name, the numbered button or axis each
 * control is, an axis with `~` after it where its value runs the other way; a trigger can be a
 * button, for one that only clicks, or half an axis, `+` after it for the half from its middle up
 * and `-` for the half from its middle down, as Windows puts both triggers of an Xbox pad on one
 * axis. `repeats` lists numbered controls that only repeat another, as a board's buttons can
 * repeat its hat's directions: they are left out. `ranges` gives, for an axis a pad's control
 * covers only part of, as a Switch 2 Pro Controller's sticks cover about three quarters of their
 * 12 bits, where its minimum, rest and maximum fall, as fractions of the numbered axis's range,
 * 0 its minimum and 1 its maximum, before any `~` turns it round: the axis is declared with that
 * range, as assumed, since it stands in for the pad's own calibration, which the source did not
 * read, and still reads past it, so a stick that reaches beyond it reads beyond its edge.
 */
export interface ControlMap {
  map: Partial<Record<NamedControl, string>>;
  repeats?: readonly string[];
  ranges?: Partial<Record<NamedControl, readonly [min: number, center: number, max: number]>>;
}

/** Where a pad's names came from: its record, the person's own guided capture of it, which holds
 * on this device only, SDL_GameControllerDB, which nothing here checks, or a guess. */
export type NamedFrom = NonNullable<DeviceInfo['named']>;

/** A map, and where it came from, as the page resolves it for a device. */
export interface Resolved {
  map: ControlMap;
  from: NamedFrom;
}

const BUTTONS: readonly string[] = STANDARD_BUTTONS;
const AXES: readonly string[] = STANDARD_AXES;
const TRIGGERS: readonly string[] = ['left_trigger', 'right_trigger'];
const INVERTED = '~';
/** Half an axis: the numbered axis, and `+` for the half above its middle or `-` below it. */
const HALF = /^(axis(?:0|[1-9][0-9]*))([+-])$/;

/** Where a numbered axis rests as a map names it, a stick's or one split in halves: in the middle,
 * though its source declared it resting at an end, as the Gamepad API's does an axis that rested
 * at -1 as its pad connected, which a trigger does (input/gamepad-shape.ts). */
function middleOf(axis: AxisInfo): number {
  return axis.center === axis.min || axis.center === axis.max
    ? (axis.min + axis.max) / 2
    : axis.center;
}

/** Whether a device has a control its source could only number, which a map could name. */
export function hasNumbered(device: Pick<DeviceInfo, 'buttons' | 'axes'>): boolean {
  return (
    device.buttons.some((button) => NUMBERED_BUTTON.test(button.id)) ||
    device.axes.some((axis) => NUMBERED_AXIS.test(axis.id))
  );
}

/**
 * How a map names a device's controls: what the device is declared with, and where each value
 * comes from. Its buttons are the source's in order, renamed where the map names them, less those
 * that became triggers and the repeats; its axes are the source's in order, renamed, less the
 * repeats, an axis split in halves giving a trigger for each in its place, then a trigger for each
 * button that only clicks, from 0 to 1.
 */
export interface Naming {
  readonly buttons: readonly ButtonInfo[];
  readonly axes: readonly AxisInfo[];
  /** For each of the source's buttons: the index of the button it is declared as, or −1. */
  readonly buttonOf: Int32Array;
  /** For each of the source's buttons: the index of the trigger it is declared as, or −1. */
  readonly clickOf: Int32Array;
  /** For each axis declared: the index of the source's axis it reads, two of them reading the
   * same one where it is split in halves, or −1 − the index of the source's button, for a trigger
   * that only clicks. */
  readonly sourceOf: Int32Array;
  /** For each axis declared, two numbers: the least and the most it reads, the source's axis's
   * own ends, or its half's for a trigger read from half an axis. */
  readonly bounds: Float64Array;
}

/**
 * How `map` names a device's controls, or undefined where it names none of them. An entry that
 * cannot apply is passed over: one naming a control the device declares already, as its hat
 * gives the d-pad; one whose numbered control the device lacks, or another entry took; a button
 * named from an axis, or a stick from a button, or anything but a trigger from half an axis. A
 * trigger named from an axis rests at its end: its minimum, or its maximum where it runs the other
 * way; one named from half an axis rests at the axis's middle, and is pulled all the way at the
 * end of its half.
 */
export function nameControls(
  device: Pick<DeviceInfo, 'buttons' | 'axes'>,
  map: ControlMap
): Naming | undefined {
  const buttonAt = new Map<string, number>(device.buttons.map((button, i) => [button.id, i]));
  const axisAt = new Map<string, number>(device.axes.map((axis, i) => [axis.id, i]));
  const used = new Set<string>();
  const buttonNames = new Map<number, ButtonId>();
  const axisNames = new Map<number, { id: AxisId; inverted: boolean }>();
  const clicks = new Map<number, AxisId>();
  /** The axes split in halves: each half's trigger, and whether it is the upper half. */
  const halves = new Map<number, { id: AxisId; upper: boolean }[]>();
  /** Whether a numbered control, or a half of it, is taken already. */
  const taken = (numbered: string) =>
    used.has(numbered) || used.has(`${numbered}+`) || used.has(`${numbered}-`);
  for (const [named, value] of Object.entries(map.map)) {
    if (!value || buttonAt.has(named) || axisAt.has(named)) continue;
    const half = HALF.exec(value);
    if (half) {
      const axis = axisAt.get(half[1]);
      if (!TRIGGERS.includes(named) || axis === undefined || used.has(half[1]) || used.has(value)) {
        continue;
      }
      halves.set(axis, [
        ...(halves.get(axis) ?? []),
        { id: named as AxisId, upper: half[2] === '+' }
      ]);
      used.add(value);
      continue;
    }
    const inverted = value.endsWith(INVERTED);
    const numbered = inverted ? value.slice(0, -INVERTED.length) : value;
    if (taken(numbered)) continue;
    const button = NUMBERED_BUTTON.test(numbered) ? buttonAt.get(numbered) : undefined;
    const axis = NUMBERED_AXIS.test(numbered) ? axisAt.get(numbered) : undefined;
    if (BUTTONS.includes(named) && button !== undefined && !inverted) {
      buttonNames.set(button, named as ButtonId);
    } else if (AXES.includes(named) && axis !== undefined) {
      axisNames.set(axis, { id: named as AxisId, inverted });
    } else if (TRIGGERS.includes(named) && button !== undefined && !inverted) {
      clicks.set(button, named as AxisId);
    } else {
      continue;
    }
    used.add(numbered);
  }
  const repeats = new Set(
    (map.repeats ?? []).filter(
      (id) =>
        !taken(id) &&
        ((NUMBERED_BUTTON.test(id) && buttonAt.has(id)) ||
          (NUMBERED_AXIS.test(id) && axisAt.has(id)))
    )
  );
  if (used.size === 0 && repeats.size === 0) return undefined;

  const buttons: ButtonInfo[] = [];
  const buttonOf = new Int32Array(device.buttons.length).fill(-1);
  const clickOf = new Int32Array(device.buttons.length).fill(-1);
  device.buttons.forEach((button, i) => {
    if (clicks.has(i) || repeats.has(button.id)) return;
    buttonOf[i] = buttons.length;
    const id = buttonNames.get(i);
    buttons.push(id ? { ...button, id } : button);
  });
  const axes: AxisInfo[] = [];
  const sourceOf: number[] = [];
  const bounds: number[] = [];
  device.axes.forEach((axis, i) => {
    if (repeats.has(axis.id)) return;
    const split = halves.get(i);
    if (split) {
      // Each half, by the axis's raw values: the upper from its middle up to its maximum, and the
      // lower from its middle down to its minimum, which runs the other way. The left trigger
      // first, as the screen orders controls.
      split.sort((a, b) => TRIGGERS.indexOf(a.id) - TRIGGERS.indexOf(b.id));
      const middle = middleOf(axis);
      for (const { id, upper } of split) {
        sourceOf.push(i);
        const half = upper
          ? { ...axis, id, min: middle, center: middle, inverted: false }
          : { ...axis, id, max: middle, center: middle, inverted: true };
        axes.push(half);
        bounds.push(half.min, half.max);
      }
      return;
    }
    sourceOf.push(i);
    bounds.push(axis.min, axis.max);
    const named = axisNames.get(i);
    if (!named) {
      axes.push(axis);
      return;
    }
    // Its range, where the map gives one, in the source's own units.
    const range = map.ranges?.[named.id as NamedControl];
    const at = (fraction: number) => axis.min + fraction * (axis.max - axis.min);
    const min = range ? at(range[0]) : axis.min;
    const max = range ? at(range[2]) : axis.max;
    const inverted = axis.inverted !== named.inverted;
    const rest = inverted ? max : min;
    const declared: AxisInfo = {
      ...axis,
      id: named.id,
      inverted,
      min,
      max,
      center: TRIGGERS.includes(named.id) ? rest : range ? at(range[1]) : middleOf(axis)
    };
    if (range) declared.assumed = true;
    axes.push(declared);
  });
  for (const [i, id] of clicks) {
    clickOf[i] = axes.length;
    sourceOf.push(-1 - i);
    bounds.push(0, 1);
    axes.push({ id, raw: device.buttons[i].raw ?? '', min: 0, max: 1, center: 0, inverted: false });
  }
  return {
    buttons,
    axes,
    buttonOf,
    clickOf,
    sourceOf: Int32Array.from(sourceOf),
    bounds: Float64Array.from(bounds)
  };
}

/** The values a naming's axes take, from the source's buttons held and axis values, each held
 * within its bounds: half an axis rests while the other half moves, and an axis given a range
 * still reads past it, up to the source's own ends. */
function namedAxes(naming: Naming, held: ArrayLike<number>, values: ArrayLike<number>): number[] {
  return Array.from(naming.sourceOf, (source, i) => {
    if (source < 0) return held[-1 - source];
    const [min, max] = [naming.bounds[2 * i], naming.bounds[2 * i + 1]];
    return Math.min(max, Math.max(min, values[source]));
  });
}

/** A device's state in a naming's terms, from its source's. */
export function nameState(naming: Naming, state: DeviceState): DeviceState {
  const held = new Uint8Array(naming.buttonOf.length);
  for (const i of state.held) held[i] = 1;
  const named: DeviceState = {
    ...state,
    held: state.held.flatMap((i) => (naming.buttonOf[i] >= 0 ? [naming.buttonOf[i]] : [])),
    axes: namedAxes(naming, held, state.axes)
  };
  return named;
}

/** The SDL names SDL_GameControllerDB maps, and padbench's for each. */
export const SDL_NAMES: Readonly<Record<string, NamedControl>> = {
  a: 'south',
  b: 'east',
  x: 'west',
  y: 'north',
  back: 'back',
  guide: 'guide',
  start: 'start',
  leftstick: 'left_stick',
  rightstick: 'right_stick',
  leftshoulder: 'left_shoulder',
  rightshoulder: 'right_shoulder',
  dpup: 'dpad_up',
  dpdown: 'dpad_down',
  dpleft: 'dpad_left',
  dpright: 'dpad_right',
  misc1: 'misc1',
  paddle1: 'right_paddle1',
  paddle2: 'left_paddle1',
  paddle3: 'right_paddle2',
  paddle4: 'left_paddle2',
  touchpad: 'touchpad',
  leftx: 'leftx',
  lefty: 'lefty',
  rightx: 'rightx',
  righty: 'righty',
  lefttrigger: 'left_trigger',
  righttrigger: 'right_trigger'
};

/** The fields of an SDL mapping models.json keeps, in SDL's own syntax: `a:b1`, `lefty:a1~`. */
export const SDL_FIELD = /^([a-z0-9]+):([ab])(\d+)(~?)$/;

/**
 * A map from an SDL_GameControllerDB Windows mapping, as models.json keeps it, for a generic pad
 * whose controls are those of `layout`, or undefined where none of it can apply. SDL numbered
 * those mappings' controls through DirectInput: buttons in the order of their usages, which is
 * padbench's own numbering where the pad's buttons run from Button 1 with no gap and none is off
 * the Button page; and axes one after another in the order X, Y, Z, Rx, Ry, Rz and then the
 * sliders, leaving out those the pad lacks, which padbench's own numbering places by usage, so they
 * are matched by their order; where the pad has an axis that took a number left over, as an
 * accelerator does, how DirectInput placed it is not known, and no axis is matched. A hat is the
 * d-pad already, and half axes are passed over.
 */
export function fromSdl(mapping: string, layout: GenericLayout): ControlMap | undefined {
  const buttonsInOrder =
    layout.buttons.every(({ usage }) => usage >>> 16 === 0x09) &&
    layout.buttons.every(({ id }, i) => id === `button${i}`);
  const axes = layout.axes.some(({ free }) => free) ? [] : layout.axes.map(({ id }) => id);
  const map: ControlMap['map'] = {};
  for (const field of mapping.split(',')) {
    const match = SDL_FIELD.exec(field);
    const named = match && SDL_NAMES[match[1]];
    if (!match || !named) continue;
    const n = Number(match[3]);
    if (match[2] === 'b' && buttonsInOrder && n < layout.buttons.length && !match[4]) {
      map[named] = `button${n}`;
    } else if (match[2] === 'a' && n < axes.length) {
      map[named] = `${axes[n]}${match[4]}`;
    }
  }
  return Object.keys(map).length > 0 ? { map } : undefined;
}

/**
 * Whether a pad whose descriptor gives `layout` declares every numbered control `map` names or
 * lists as a repeat, each at the usage its number stands for: a button on the Button page, Button
 * 1 for `button0`, and an axis at its own Generic Desktop usage, X for `axis0`, not one that took
 * a number left over, as an accelerator does (hid/generic.ts). The map's numbers then stand for
 * the same usages there as in the descriptor of the pad it was made from.
 */
export function fits(map: ControlMap, layout: GenericLayout): boolean {
  return [...Object.values(map.map), ...(map.repeats ?? [])].every((value) => {
    const id = (value ?? '').replace(/[~+-]$/, '');
    const button = NUMBERED_BUTTON.exec(id);
    if (button) {
      return layout.buttons.some((b) => b.id === id && b.usage === 0x9_0001 + Number(button[1]));
    }
    const axis = NUMBERED_AXIS.exec(id);
    return (
      axis !== null &&
      layout.axes.some((a) => a.id === id && a.usage === 0x1_0030 + Number(axis[1]))
    );
  });
}

/** What `NamedControls` keeps of a device with numbered controls. */
interface Tracked {
  /** The device as its source declared it. */
  source: DeviceInfo;
  /** Its source's axis values as it was declared, where they rested, which a guess tells a
   * stick's axes from a trigger's by (control-guess.ts). */
  rest: readonly number[];
  /** Its source's buttons held and axis values, as last delivered. */
  held: Uint8Array;
  values: number[];
  touch?: readonly number[];
  motion?: readonly number[];
  battery?: DeviceState['battery'];
  playerLights?: DeviceState['playerLights'];
  /** The latest time anything from it carried. */
  t: Micros;
  /** The time of its latest declaration: what comes after is later. */
  stateT: Micros;
  /** The map in effect, as text to compare, and how it names the device, when it does. */
  key: string;
  resolved: Resolved | undefined;
  naming: Naming | undefined;
  /** Its button changes so far, as delivered. */
  count: number;
  /** Its named axes' values as last delivered. */
  named: number[];
}

/** What names a device's controls, if anything: from the device as its source declared it, and
 * where its axes rested then. */
export type Resolve = (device: DeviceInfo, rest: readonly number[]) => Resolved | undefined;

/**
 * Names the numbered controls of the devices it is fed (see above), and feeds them on. `resolve`
 * says which map names a device, if any; the page sets it once it can recognise pads, and calls
 * `refresh` whenever what it says may have changed.
 */
export class NamedControls implements InputSink {
  readonly #sink: InputSink;
  readonly #devices = new Map<DeviceId, Tracked>();
  #resolve: Resolve = () => undefined;

  constructor(sink: InputSink) {
    this.#sink = sink;
  }

  /** Sets what names a device's controls, and names every device afresh by it. */
  resolveWith(resolve: Resolve): void {
    this.#resolve = resolve;
    this.refresh();
  }

  /** A device with numbered controls as its source declared it, before any map named them. */
  source(id: DeviceId): DeviceInfo | undefined {
    return this.#devices.get(id)?.source;
  }

  /** Asks again which map names each device, and declares again each one whose map changed. */
  refresh(): void {
    for (const device of this.#devices.values()) {
      if (this.#rename(device)) this.#sink.changed(this.#info(device), this.#state(device));
    }
  }

  /** Takes a device's map as `resolve` says now, and whether it changed. */
  #rename(device: Tracked): boolean {
    const resolved = this.#resolve(device.source, device.rest);
    const key = resolved ? JSON.stringify(resolved) : '';
    if (key === device.key) return false;
    device.key = key;
    device.naming = resolved ? nameControls(device.source, resolved.map) : undefined;
    device.resolved = device.naming ? resolved : undefined;
    return true;
  }

  #info({ source, naming, resolved }: Tracked): DeviceInfo {
    if (!naming || !resolved) return source;
    return { ...source, buttons: naming.buttons, axes: naming.axes, named: resolved.from };
  }

  /** The device's state now, as the declaration made at its latest time gives it. */
  #state(device: Tracked): DeviceState {
    const { naming, held, values, count, touch, motion, battery, playerLights } = device;
    device.stateT = device.t;
    const state: DeviceState = {
      t: device.t,
      held: [...held.keys()].filter((i) => held[i]),
      axes: [...values],
      changeCount: count
    };
    if (touch) state.touch = touch;
    if (motion) state.motion = motion;
    if (battery) state.battery = battery;
    if (playerLights) state.playerLights = playerLights;
    if (!naming) return state;
    const named = nameState(naming, state);
    device.named = [...named.axes];
    return named;
  }

  connected(info: DeviceInfo, state: DeviceState): void {
    if (!hasNumbered(info)) return this.#sink.connected(info, state);
    const device: Tracked = {
      source: info,
      rest: [...state.axes],
      held: new Uint8Array(info.buttons.length),
      values: [],
      t: state.t,
      stateT: state.t,
      key: '',
      resolved: undefined,
      naming: undefined,
      count: state.changeCount,
      named: []
    };
    this.#take(device, state);
    this.#devices.set(info.id, device);
    this.#rename(device);
    this.#sink.connected(this.#info(device), this.#state(device));
  }

  changed(info: DeviceInfo, state: DeviceState): void {
    const device = this.#devices.get(info.id);
    if (!device) return this.#sink.changed(info, state);
    device.source = info;
    device.rest = [...state.axes];
    device.held = new Uint8Array(info.buttons.length);
    this.#take(device, state);
    device.t = Math.max(device.t, state.t);
    device.key = '';
    this.#rename(device);
    this.#sink.changed(this.#info(device), this.#state(device));
  }

  /** Takes what a source's state gives of the device. */
  #take(device: Tracked, state: DeviceState): void {
    device.held.fill(0);
    for (const i of state.held) device.held[i] = 1;
    device.values = [...state.axes];
    device.touch = state.touch;
    device.motion = state.motion;
    device.battery = state.battery;
    device.playerLights = state.playerLights;
  }

  input(batch: InputBatch): void {
    const device = this.#devices.get(batch.device);
    if (!device) return this.#sink.input(batch);
    const { naming } = device;
    const later = (t: Micros) => {
      const lifted = t <= device.stateT ? device.stateT + 1 : t;
      if (lifted > device.t) device.t = lifted;
      return lifted;
    };
    const out: InputBatch = { ...batch, firstChange: device.count, buttons: [], axes: [] };
    const rows = batch.axes;
    let next = 0;
    /** Delivers an axis row at `t` if a named axis changed, or replaces the last at `t`. */
    const row = (t: Micros) => {
      if (!naming) return;
      const values = namedAxes(naming, device.held, device.values);
      if (values.every((value, i) => value === device.named[i])) return;
      device.named = values;
      const last = out.axes.at(-1);
      if (last && last[0] === t) out.axes[out.axes.length - 1] = [t, ...values];
      else out.axes.push([t, ...values]);
    };
    /** Takes the source's rows up to `until`. */
    const rowsUntil = (until: Micros) => {
      for (; next < rows.length && rows[next][0] <= until; next++) {
        const [t, ...values] = rows[next];
        device.values = values;
        if (naming) row(later(t));
        else out.axes.push([later(t), ...values]);
      }
    };
    for (const [t, index, value] of batch.buttons) {
      rowsUntil(t);
      device.held[index] = value;
      const at = later(t);
      const button = naming ? naming.buttonOf[index] : index;
      if (button >= 0) {
        out.buttons.push([at, button, value]);
        device.count++;
      } else if (naming && naming.clickOf[index] >= 0) {
        row(at);
      }
    }
    rowsUntil(Infinity);
    for (const extra of [out.touch, out.motion]) {
      for (const touchOrMotion of extra ?? []) touchOrMotion[0] = later(touchOrMotion[0]);
    }
    if (out.touch?.length) device.touch = out.touch.at(-1)!.slice(1);
    if (out.motion?.length) device.motion = out.motion.at(-1)!.slice(1);
    if (out.battery) {
      out.battery = { ...out.battery, t: later(out.battery.t) };
      device.battery = { level: out.battery.level, status: out.battery.status };
    }
    if (out.playerLights) {
      out.playerLights = { ...out.playerLights, t: later(out.playerLights.t) };
      device.playerLights = { lit: out.playerLights.lit, flashing: out.playerLights.flashing };
    }
    for (const report of out.reports ?? []) if (report.t > device.t) device.t = report.t;
    this.#sink.input(out);
  }

  rate(measurement: RateMeasurement): void {
    this.#sink.rate(measurement);
  }

  gap(gap: InputGap): void {
    this.#sink.gap(gap);
  }

  disconnected(device: DeviceId, t: Micros): void {
    this.#devices.delete(device);
    this.#sink.disconnected(device, t);
  }

  status(kind: SourceKind, status: SourceStatus): void {
    this.#sink.status(kind, status);
  }
}

/** The root layout puts what every source feeds here, and the screen tells it what names pads. */
export const [getNamedControls, setNamedControls] = createContext<NamedControls>();
