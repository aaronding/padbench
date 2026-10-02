// Checks a decoder against a guided capture (capture.ts): every report must decode to what the
// person holding the pad was asked to hold. What a decode must give, for each report of a step:
//
// - The buttons its format declares that are held: exactly the step's buttons among them, so a
//   control the format leaves out, such as Mute in a Bluetooth DualSense's reduced report, must
//   not light another.
// - An axis the step holds at an end at least `END` of the way there.
// - Every other axis short of `END`, so a stick read as the wrong axis is caught; and at rest,
//   sticks within `REST_STICK` of centre and triggers within `REST_TRIGGER`, which a drifting
//   stick stays inside.
// - Where the format carries touch, motion and a battery: at rest no finger on the touchpad, and
//   in the touchpad's step at least one, within the surface; an accelerometer reading between
//   `STILL_G` of a g by the declared full scale, and each gyroscope axis under `STILL_DPS`, since
//   the pad is held still through every step; and a battery status padbench can read.
//
// A generic pad's capture is checked through the map that names its numbered controls
// (../control-map.ts): its record's, or failing one SDL_GameControllerDB's, which a capture then
// checks too. Every step's control must be one the map names; a control the map leaves numbered
// is not checked, since no step can ask for it by name. With no map, labels say nothing of numbers,
// and the capture waits for one.
//
// The engine's tests apply the same rules to its decoders (engine/Engine.Tests/CaptureTests.cs),
// and shared/fixtures/hid/README.md writes them out.

import {
  BATTERY_STATUSES,
  NUMBERED_AXIS,
  NUMBERED_BUTTON,
  motionValues,
  normalizeAxis,
  touchValues
} from '../contract';
import { nameControls, nameState, type ControlMap } from '../control-map';
import { fromHex, toHex } from '../hex';
import { CAPTURE_VERSIONS, type CaptureFile } from './capture';
import { decoderFor, decoderOf } from './decoders';
import {
  formatOf,
  type OutputFormat,
  type OutputPart,
  type OutputState,
  type PadModel,
  type ReportFormat
} from './formats';

export const END = 0.8;
export const REST_STICK = 0.25;
export const REST_TRIGGER = 0.1;
/** How far from 1 g the accelerometer may read, and how fast in degrees a second each gyroscope
 * axis may turn, while the pad is held for a step. The accelerometer's room is for a pad copying
 * another's report with a sensor of its own, whose scale may differ: the Tarantula Pro's reads
 * 1.13 to 1.19 g held still by the DualShock 4's, and 1.26 g as a shoulder button goes down. */
export const STILL_G = [0.7, 1.3] as const;
export const STILL_DPS = 60;

/** A raw 16-bit motion value as its share of the sensor's full scale. */
const FULL_SCALE = 32768;

const TRIGGERS = new Set(['left_trigger', 'right_trigger']);

/** The decoder a capture is for: its model's, or the one the descriptor's items it keeps make;
 * undefined when padbench has neither for its pad yet. */
export function modelOf(file: CaptureFile): PadModel | undefined {
  const { vendor, product, name, collections } = file.device;
  return decoderOf({
    vendor: parseInt(vendor, 16),
    product: parseInt(product, 16),
    hid: { productName: name ?? '', collections }
  });
}

/** Everything in a capture its pad's decoder gets wrong, in words; empty when it gets it all. A
 * generic pad's is read through `controls`, the map that names its numbered controls. */
export function checkCapture(file: CaptureFile, controls?: ControlMap): string[] {
  if (!(CAPTURE_VERSIONS as readonly number[]).includes(file.padbench_capture)) {
    return [`A capture of version ${file.padbench_capture}, which this checker does not know.`];
  }
  const model = modelOf(file);
  const ids = `${file.device.vendor}:${file.device.product}`;
  if (!model) return [`No decoder for ${ids}.`];
  const generic = !decoderFor(model.vendor, model.product);
  if (generic && !controls) return [`No map names the controls of ${ids}.`];
  const problems: string[] = [];
  const { bus, collections } = file.device;

  // The bus comes from the descriptor, so the one the capture was made on must follow from it.
  const declared = new Map<number, number>();
  for (const collection of collections) {
    for (const [id, length] of collection.inputReports) declared.set(id, length);
  }
  const busOf = model.busOf(declared);
  if (collections.length > 0 && busOf !== 'unknown' && busOf !== bus) {
    problems.push(`The descriptor gives the bus as ${busOf}, but it was captured over ${bus}.`);
  }

  for (const step of file.steps) {
    step.reports.forEach(({ id, data: hex }, n) => {
      const at = `${step.key}, report ${n + 1} (0x${id.toString(16).padStart(2, '0')})`;
      const data = fromHex(hex);
      // A generic pad's descriptor gives no bus, so its formats are read with none.
      const readAs = busOf === 'unknown' ? busOf : bus;
      const format = formatOf(model, id, data.byteLength, readAs);
      if (!format) {
        problems.push(`${at}: no format for ${data.byteLength} bytes over ${readAs}.`);
        return;
      }
      const read = new Uint8Array(format.buttons.length);
      const values = Int32Array.from(format.axes, (axis) => axis.center);
      if (!format.read(data, read, values)) {
        problems.push(`${at}: read as damaged.`);
        return;
      }
      // What the pad's map names, for a generic pad; the format's own controls, for the rest.
      const naming = controls && nameControls(format, controls);
      const declared = naming ?? format;
      const named = naming
        ? nameState(naming, {
            t: 0,
            held: [...read.keys()].filter((i) => read[i]),
            axes: [...values],
            changeCount: 0
          })
        : undefined;
      const buttons = named ? declared.buttons.map((_, i) => +named.held.includes(i)) : read;
      const axes = named?.axes ?? values;

      if (controls) {
        for (const id of [...step.buttons, ...Object.keys(step.axes)]) {
          const names = [...declared.buttons, ...declared.axes].some(
            (control) => control.id === id
          );
          if (!names) problems.push(`${at}: the map does not name ${id}.`);
        }
      }
      declared.buttons.forEach(({ id }, i) => {
        if (NUMBERED_BUTTON.test(id)) return;
        const held = buttons[i] === 1;
        if (held !== step.buttons.includes(id)) {
          problems.push(`${at}: ${id} ${held ? 'held' : 'not held'}.`);
        }
      });

      for (const end of Object.keys(step.axes)) {
        if (!controls && !declared.axes.some((axis) => axis.id === end)) {
          problems.push(`${at}: ${end} was held, but this format has no such axis.`);
        }
      }
      declared.axes.forEach((axis, i) => {
        if (NUMBERED_AXIS.test(axis.id)) return;
        const value = normalizeAxis(axis, axes[i]);
        const end = step.axes[axis.id];
        const trigger = TRIGGERS.has(axis.id);
        const shown = `${axis.id} at ${value.toFixed(2)}`;
        if (end === 'max' ? value < END : end === 'min' ? value > -END : Math.abs(value) >= END) {
          problems.push(`${at}: ${shown}${end ? `, not at its ${end}` : ''}.`);
        } else if (step.key === 'rest' && Math.abs(value) > (trigger ? REST_TRIGGER : REST_STICK)) {
          problems.push(`${at}: ${shown}, not at rest.`);
        }
      });

      if (format.readExtras) {
        const touch = new Float64Array(format.touch ? touchValues(format.touch) : 0);
        const motion = new Float64Array(format.motion ? motionValues(format.motion) : 0);
        const battery = new Int32Array(format.battery ? 2 : 0);
        format.readExtras(data, touch, motion, battery);
        problems.push(
          ...checkExtras(format, step.key, touch, motion, battery).map((p) => `${at}: ${p}`)
        );
      }
    });
  }
  return problems;
}

/** What a step's touch, motion and battery get wrong, by the rules above. */
function checkExtras(
  format: ReportFormat,
  key: string,
  touch: Float64Array,
  motion: Float64Array,
  battery: Int32Array
): string[] {
  const problems: string[] = [];
  if (format.touch) {
    const { width, height } = format.touch;
    const down: number[] = [];
    for (let i = 0; i < touch.length; i += 3) {
      if (touch[i] < 0) continue;
      down.push(i / 3);
      if (touch[i + 1] >= width || touch[i + 2] >= height) {
        problems.push(`contact ${i / 3} at ${touch[i + 1]}, ${touch[i + 2]}, off the surface.`);
      }
    }
    if (key === 'rest' && down.length > 0) problems.push(`a finger on contact ${down[0]} at rest.`);
    if (key === 'touchpad' && down.length === 0) problems.push('no finger on the touchpad.');
  }
  if (format.motion) {
    const { gyroRange, accelRange } = format.motion;
    const g = Math.hypot(motion[3], motion[4], motion[5]) * (accelRange / FULL_SCALE);
    if (g < STILL_G[0] || g > STILL_G[1]) problems.push(`the accelerometer at ${g.toFixed(2)} g.`);
    for (let i = 0; i < 3; i++) {
      const dps = Math.abs(motion[i]) * (gyroRange / FULL_SCALE);
      if (dps >= STILL_DPS) problems.push(`the gyroscope's axis ${i} at ${dps.toFixed(0)}°/s.`);
    }
  }
  if (format.battery) {
    const status = BATTERY_STATUSES[battery[1]];
    if (status === 'unknown') problems.push('a battery status it cannot read.');
  }
  return problems;
}

// Output reports: shared/fixtures/hid/dualsense-output.json and dualshock4-output.json give what
// padbench has set, the parts a write sets and the whole report each must build, which the
// engine's tests build too (shared/fixtures/hid/README.md).

/** An output report in a fixture: what padbench has set, the parts the write sets, and the
 * whole report, its id first. */
export interface OutputFixture {
  bus: 'usb' | 'bluetooth';
  sequence: number;
  vibration2?: boolean;
  strong?: number;
  weak?: number;
  light?: [number, number, number];
  players?: number;
  left?: string;
  right?: string;
  parts?: OutputPart[];
  report: string;
}

/** The state an output fixture gives, the motors from the engine's 16-bit magnitudes, whose high
 * bytes the pad takes. */
function stateOf(entry: OutputFixture): OutputState {
  const bytes = (hex: string) => new Uint8Array(fromHex(hex).buffer);
  return {
    ...(entry.strong !== undefined && { motors: [entry.strong >> 8, entry.weak! >> 8] as const }),
    ...(entry.light && { light: entry.light }),
    ...(entry.players !== undefined && { players: entry.players }),
    ...(entry.left && { left: bytes(entry.left) }),
    ...(entry.right && { right: bytes(entry.right) })
  };
}

/** Builds every report of an output fixture, and gives each report's id and bytes beside the ones
 * the fixture gives. */
export function buildOutputs(output: OutputFormat, entries: OutputFixture[]) {
  return entries.map((entry) => {
    const view = fromHex(entry.report);
    const expected = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
    const data = output.report(
      entry.bus,
      stateOf(entry),
      entry.parts ?? ['motors'],
      entry.vibration2 ?? true,
      entry.sequence,
      expected.length - 1
    );
    return {
      id: [output.reportId(entry.bus), expected[0]],
      bytes: [data && toHex(new DataView(data.buffer)), toHex(new DataView(expected.buffer, 1))]
    };
  });
}
