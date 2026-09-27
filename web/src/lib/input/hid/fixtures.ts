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
//
// The engine's tests apply the same rules to its decoders (engine/Engine.Tests/CaptureTests.cs),
// and shared/fixtures/hid/README.md writes them out.

import { normalizeAxis } from '../contract';
import { fromHex } from '../hex';
import { CAPTURE_VERSION, type CaptureFile } from './capture';
import { decoderFor } from './decoders';
import { formatOf, type PadModel } from './formats';

export const END = 0.8;
export const REST_STICK = 0.25;
export const REST_TRIGGER = 0.1;

const TRIGGERS = new Set(['left_trigger', 'right_trigger']);

/** The decoder a capture is for, or undefined when padbench has none for its pad yet. */
export function modelOf(file: CaptureFile): PadModel | undefined {
  return decoderFor(parseInt(file.device.vendor, 16), parseInt(file.device.product, 16));
}

/** Everything in a capture its pad's decoder gets wrong, in words; empty when it gets it all. */
export function checkCapture(file: CaptureFile): string[] {
  if (file.padbench_capture !== CAPTURE_VERSION) {
    return [`A capture of version ${file.padbench_capture}, which this checker does not know.`];
  }
  const model = modelOf(file);
  if (!model) return [`No decoder for ${file.device.vendor}:${file.device.product}.`];
  const problems: string[] = [];
  const { bus, collections } = file.device;

  // The bus comes from the descriptor, so the one the capture was made on must follow from it.
  const declared = new Map<number, number>();
  for (const collection of collections) {
    for (const [id, length] of collection.inputReports) declared.set(id, length);
  }
  const busOf = model.busOf(declared);
  if (collections.length > 0 && busOf !== bus) {
    problems.push(`The descriptor gives the bus as ${busOf}, but it was captured over ${bus}.`);
  }

  for (const step of file.steps) {
    step.reports.forEach(({ id, data: hex }, n) => {
      const at = `${step.key}, report ${n + 1} (0x${id.toString(16).padStart(2, '0')})`;
      const data = fromHex(hex);
      const format = formatOf(model, id, data.byteLength, bus);
      if (!format) {
        problems.push(`${at}: no format for ${data.byteLength} bytes over ${bus}.`);
        return;
      }
      const buttons = new Uint8Array(format.buttons.length);
      const axes = new Int32Array(format.axes.length);
      if (!format.read(data, buttons, axes)) {
        problems.push(`${at}: read as damaged.`);
        return;
      }

      format.buttons.forEach(({ id }, i) => {
        const held = buttons[i] === 1;
        if (held !== step.buttons.includes(id)) {
          problems.push(`${at}: ${id} ${held ? 'held' : 'not held'}.`);
        }
      });

      for (const end of Object.keys(step.axes)) {
        if (!format.axes.some((axis) => axis.id === end)) {
          problems.push(`${at}: ${end} was held, but this format has no such axis.`);
        }
      }
      format.axes.forEach((axis, i) => {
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
    });
  }
  return problems;
}
