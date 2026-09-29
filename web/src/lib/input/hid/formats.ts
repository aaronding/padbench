// Report formats: how a controller's input reports carry its controls, for the pads padbench
// decodes through WebHID, and the output report that rumbles it, where padbench can. The engine
// decodes the same pads in engine/Engine.Core/Hid/, checked against the same captures and
// declaring the same controls. A pad can send more than one format, such as a Bluetooth Sony pad's
// reduced report and, once switched, its full one; each format declares the controls it carries.
//
// Raw names point into the report as WebHID gives it, after the report id: `[4]` is byte 4, a
// one-byte axis; `[7].5` is bit 5 of byte 7; `[7].0-3` is the low four bits of byte 7, a hat
// switch, which gives all four d-pad directions. The raw report view numbers bytes the same way.

import type {
  AxisId,
  AxisInfo,
  BatteryInfo,
  ButtonId,
  ButtonInfo,
  Bus,
  MotionInfo,
  TouchInfo
} from '../contract';

/** One input report format, and how to read the controls it carries. */
export interface ReportFormat {
  /** The input report this format reads: its id, and its length in bytes after the id. */
  readonly id: number;
  readonly length: number;
  readonly bus: Bus;
  /** A reduced report, which a Bluetooth Sony pad sends until it is switched to its full one. */
  readonly reduced: boolean;
  /** A report the pad sends only once it is switched to it, such as a Bluetooth Sony pad's full
   * report; padbench does not switch a pad yet, so what only these carry cannot be read. */
  readonly afterSwitch: boolean;
  readonly buttons: readonly ButtonInfo[];
  readonly axes: readonly AxisInfo[];
  /**
   * Reads one report of this format: each declared button into `buttons`, 1 held and 0 not, and
   * each declared axis's raw value into `axes`. Returns false for a damaged report, such as a
   * Bluetooth report whose checksum does not match, and reads nothing from it.
   */
  read(data: DataView, buttons: Uint8Array, axes: Int32Array): boolean;
  /** The touch surface, motion sensors and battery this format's reports carry, if any. */
  readonly touch?: TouchInfo;
  readonly motion?: MotionInfo;
  readonly battery?: BatteryInfo;
  /**
   * Reads what the format declares of those from a report `read` accepted: a touch row's values
   * into `touch`, a motion row's into `motion`, and into `battery` the level and the index of the
   * status in BATTERY_STATUSES. Each array is sized for what is declared, and empty otherwise.
   */
  readExtras?(data: DataView, touch: Float64Array, motion: Float64Array, battery: Int32Array): void;
}

/**
 * How padbench rumbles a model through WebHID: the output report that sets its motors, on each bus
 * it can, and how to tell which way of rumbling the pad's firmware takes. The engine builds the
 * same reports, and both are checked against shared/fixtures/hid/dualsense-output.json.
 */
export interface RumbleFormat {
  /** The output report's id on `bus`, or undefined where padbench cannot rumble it there. */
  reportId(bus: Bus): number | undefined;
  /**
   * The report's bytes after its id, `length` long as the descriptor declares them, setting the
   * low-frequency motor to `strong` and the high-frequency one to `weak`, each from 0 to 255;
   * `newer` for firmware that takes the newer way of rumbling, and `seq` counting the reports
   * written to the pad, which a Bluetooth report carries. Undefined where `length` is too short.
   */
  report(
    bus: Bus,
    strong: number,
    weak: number,
    newer: boolean,
    seq: number,
    length: number
  ): Uint8Array<ArrayBuffer> | undefined;
  /** The feature report that says whether the firmware is newer, and how to read it. */
  readonly firmware?: { id: number; newer(report: DataView): boolean | undefined };
}

/** A controller model padbench decodes, by its USB ids, with every format it sends. */
export interface PadModel {
  readonly vendor: number;
  readonly product: number;
  readonly formats: readonly ReportFormat[];
  /**
   * How the pad is connected, from the input reports its descriptor declares (id to length in
   * bytes after the id), or undefined when they do not say. Never from a report's own length:
   * Windows may pad a short report to the length of the device's longest.
   */
  busOf(declared: ReadonlyMap<number, number>): Bus | undefined;
  /**
   * Whether it sends reports all the time, even at rest, as a DualSense does. Such a pad that
   * goes silent is taken as gone: turned off over Bluetooth, Windows may keep its device, which
   * then simply stops reporting, with no disconnect.
   */
  readonly continuous: boolean;
  /** How to rumble it, where padbench can. */
  readonly rumble?: RumbleFormat;
}

/**
 * The format a report of `id` and `length` bytes is in. On a known `bus`, the longest of the
 * model's formats on it with that id that fits, since a report may carry more than a format
 * reads, padding included. With no bus, only a format of exactly that length: a padded report is
 * the one thing length alone cannot place (docs/plan.md, WebHID: opt-in advanced mode).
 */
export function formatOf(
  model: PadModel,
  id: number,
  length: number,
  bus?: Bus
): ReportFormat | undefined {
  let best: ReportFormat | undefined;
  for (const format of model.formats) {
    if (format.id !== id) continue;
    if (bus === undefined ? format.length !== length : format.length > length) continue;
    if (bus !== undefined && format.bus !== bus) continue;
    if (!best || format.length > best.length) best = format;
  }
  return best;
}

/** Hat switch values, 0 to 7 clockwise from up; anything else, usually 8 or 15, is centred. */
const HAT: readonly (readonly [up: number, right: number, down: number, left: number])[] = [
  [1, 0, 0, 0],
  [1, 1, 0, 0],
  [0, 1, 0, 0],
  [0, 1, 1, 0],
  [0, 0, 1, 0],
  [0, 0, 1, 1],
  [0, 0, 0, 1],
  [1, 0, 0, 1]
];
const CENTRED = [0, 0, 0, 0] as const;

/** Where a format's controls sit in its reports. */
export interface Layout {
  /** Buttons that are one bit each: id, byte, bit. */
  bits: readonly (readonly [id: ButtonId, byte: number, bit: number])[];
  /** The byte whose low four bits are a hat switch, read as the four d-pad directions. */
  hat?: number;
  /** Axes that are one unsigned byte each: sticks resting at 128, triggers at 0. */
  bytes: readonly (readonly [id: AxisId, byte: number])[];
}

const TRIGGER_AXES: readonly AxisId[] = ['left_trigger', 'right_trigger'];
const DPAD = ['dpad_up', 'dpad_right', 'dpad_down', 'dpad_left'] as const;

/**
 * The declared buttons and axes of a layout whose first byte is at `offset` in the report, in its
 * order: the bits, then the hat's four directions; the axes. A stick's raw value grows downward,
 * as SDL's does, so none is inverted.
 */
export function declare(
  layout: Layout,
  offset: number
): { buttons: ButtonInfo[]; axes: AxisInfo[] } {
  const buttons: ButtonInfo[] = layout.bits.map(([id, byte, bit]) => ({
    id,
    raw: `[${offset + byte}].${bit}`
  }));
  if (layout.hat !== undefined) {
    for (const id of DPAD) buttons.push({ id, raw: `[${offset + layout.hat}].0-3` });
  }
  const axes: AxisInfo[] = layout.bytes.map(([id, byte]) => ({
    id,
    raw: `[${offset + byte}]`,
    min: 0,
    max: 255,
    center: TRIGGER_AXES.includes(id) ? 0 : 128,
    inverted: false
  }));
  return { buttons, axes };
}

/** Reads a layout's controls from a report whose first byte is at `offset`, into the order
 * `declare` gives them. */
export function readLayout(
  layout: Layout,
  data: DataView,
  offset: number,
  buttons: Uint8Array,
  axes: Int32Array
): void {
  const { bits, hat, bytes } = layout;
  for (let i = 0; i < bits.length; i++) {
    const [, byte, bit] = bits[i];
    buttons[i] = (data.getUint8(offset + byte) >> bit) & 1;
  }
  if (hat !== undefined) {
    const directions = HAT[data.getUint8(offset + hat) & 0x0f] ?? CENTRED;
    for (let i = 0; i < 4; i++) buttons[bits.length + i] = directions[i];
  }
  for (let i = 0; i < bytes.length; i++) axes[i] = data.getUint8(offset + bytes[i][1]);
}
