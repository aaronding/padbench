// Report formats: how a controller's input reports carry its controls, for the pads padbench
// decodes through WebHID, and the output report that rumbles it and sets its lights and adaptive
// triggers, where padbench can. The engine decodes the same pads in engine/Engine.Core/Hid/,
// checked against the same captures and declaring the same controls. A pad can send more than one
// format, such as a Bluetooth Sony pad's reduced report and, once switched, its full one; each
// format declares the controls it carries.
//
// Raw names point into the report as WebHID gives it, after the report id: `[4]` is byte 4, a
// one-byte axis; `[7].5` is bit 5 of byte 7; `[7].0-3` is the low four bits of byte 7, a hat
// switch, which gives all four d-pad directions; `[3]-[4]` is bytes 3 and 4, a 16-bit axis; and
// `[1].4-[2].7` runs from bit 4 of byte 1 to bit 7 of byte 2, a field that starts inside a byte.
// The raw report view numbers bytes the same way. Raw names are for people: what the guided
// capture watches is each format's `spots`.

import type {
  AxisId,
  AxisInfo,
  BatteryInfo,
  ButtonId,
  ButtonInfo,
  Bus,
  CapSenseInfo,
  MotionInfo,
  PadColours,
  PlayerLightsInfo,
  PlayerLightsState,
  TouchInfo
} from '../contract';
import type { Calibration, CalibrationReport } from './calibration';

/** One input report format, and how to read the controls it carries. */
export interface ReportFormat {
  /** The input report this format reads: its id, and its length in bytes after the id. */
  readonly id: number;
  readonly length: number;
  readonly bus: Bus;
  /** A reduced report, which a Bluetooth Sony pad sends until it is switched to its full one. */
  readonly reduced: boolean;
  /** A report the pad sends only once it is switched to it, such as a Bluetooth Sony pad's full
   * report, which padbench switches it to only when the player asks (reader.ts, `enhance`). */
  readonly afterSwitch: boolean;
  /**
   * Whether a pad sends this report all the time, even at rest, as a DualSense sends each of its
   * reports. A pad in such a format that goes silent is taken as gone: turned off over Bluetooth,
   * Windows may keep its device, which then simply stops reporting, with no disconnect.
   */
  readonly continuous: boolean;
  readonly buttons: readonly ButtonInfo[];
  readonly axes: readonly AxisInfo[];
  /**
   * Reads one report of this format: each declared button into `buttons`, 1 held and 0 not, and
   * each declared axis's raw value into `axes`. Returns false for a damaged report, such as a
   * Bluetooth report whose checksum does not match, and reads nothing from it. A format that
   * shares its controls with the pad's other reports, as a generic pad's report ids do, reads only
   * the ones its report carries and leaves the rest as they were.
   */
  read(data: DataView, buttons: Uint8Array, axes: Int32Array): boolean;
  /** Where the controls this format reads sit in its reports. */
  readonly spots: Spots;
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
  /** The touch sensors the format declares, as the Steam Controller's are, and how to read those
   * touched from a report `read` accepted, a bit each in their declared order. A format whose
   * reports carry none of them, as that pad's battery report, declares them all the same and
   * reads none, so they stay as they were. */
  readonly capsense?: CapSenseInfo;
  readCapSense?(data: DataView): number;
}

/**
 * Where a format's controls sit in its reports, counted from the first byte after the report id:
 * a mask per byte of the bits its buttons and hat switch use, and each axis's field. The guided
 * capture watches only these, so the motion sensors, counters and clocks that move whenever a pad
 * is handled start nothing (capture.ts).
 */
export interface Spots {
  readonly bits: Uint8Array;
  readonly axes: readonly AxisSpot[];
}

/** An axis's field: its first bit, its size in bits, whether it is signed, and how far it must
 * move from where it rested to count as held, a quarter of its travel, which no drifting stick
 * reaches. */
export interface AxisSpot {
  readonly bit: number;
  readonly size: number;
  readonly signed: boolean;
  readonly travel: number;
}

/**
 * Reads a field of `size` bits, up to 32, starting at bit `at` of a report, as HID packs them:
 * from the least significant bit of each byte, and from the least significant byte. Signed, the
 * top bit is the sign, in two's complement.
 */
export function readBits(data: DataView, at: number, size: number, signed = false): number {
  let value = 0;
  for (let i = 0; i < size;) {
    const bit = at + i;
    const shift = bit & 7;
    const take = Math.min(8 - shift, size - i);
    value += ((data.getUint8(bit >> 3) >> shift) & ((1 << take) - 1)) * 2 ** i;
    i += take;
  }
  return signed && value >= 2 ** (size - 1) ? value - 2 ** size : value;
}

/** A field's raw name: where it sits, as the raw report view numbers bytes (see above). */
export function fieldName(at: number, size: number): string {
  const [first, last] = [at >> 3, (at + size - 1) >> 3];
  const [low, high] = [at & 7, (at + size - 1) & 7];
  if (low === 0 && high === 7) return first === last ? `[${first}]` : `[${first}]-[${last}]`;
  if (first === last) return size === 1 ? `[${first}].${low}` : `[${first}].${low}-${high}`;
  return `[${first}].${low}-[${last}].${high}`;
}

/**
 * What padbench has set on a pad through its output report, as it now stands: each part once it
 * has set it, and absent until then, when the pad keeps its own.
 */
export interface OutputState {
  /** The low-frequency motor and the high-frequency one, from 0 to 255. */
  motors?: readonly [strong: number, weak: number];
  /** The light bar's red, green and blue, from 0 to 255. */
  light?: readonly [red: number, green: number, blue: number];
  /** The player lights lit, a bit each from the left: a DualSense's five. */
  players?: number;
  /** Each adaptive trigger's effect, its eleven bytes (model/trigger-effects.ts). */
  left?: Uint8Array;
  right?: Uint8Array;
}

/** A trigger effect's length, and Off's bytes, which hand a trigger back as the pad starts:
 * model/trigger-effects.ts builds the rest. */
export const TRIGGER_EFFECT_LENGTH = 11;
export const TRIGGER_OFF: Uint8Array = Uint8Array.of(0x05, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);

/** A part of the output report one write sets: one of `OutputState`'s; `setup`, which hands a
 * DualSense's light bar from its own startup show to the computer; or `audio`, the report that
 * sets nothing, which hands a DualSense's actuators back from its rumble to its audio. */
export type OutputPart = keyof OutputState | 'setup' | 'audio';

/**
 * How padbench writes to a model through WebHID: the output report that sets its motors and, as
 * `sets` says, its lights and adaptive triggers, on each bus it can, and how to tell which way of
 * rumbling the pad's firmware takes. The engine builds the same reports, and both are checked
 * against shared/fixtures/hid/dualsense-output.json and dualshock4-output.json.
 */
export interface OutputFormat {
  /** The output report's id on `bus`, or undefined where padbench cannot write to it there. */
  reportId(bus: Bus): number | undefined;
  /**
   * The report's bytes after its id, `length` long as the descriptor declares them, that set
   * `parts` from `state`, and any other part the model wants set beside them; `newer` for
   * firmware that takes the newer way of rumbling, and `seq` counting the reports written to the
   * pad, which a Bluetooth report carries. Undefined where `length` is too short.
   */
  report(
    bus: Bus,
    state: OutputState,
    parts: readonly OutputPart[],
    newer: boolean,
    seq: number,
    length: number
  ): Uint8Array<ArrayBuffer> | undefined;
  /** What it sets beyond the motors; `setup` where the light bar must be handed over, in a report
   * of its own, before the first colour is written. */
  readonly sets: { light: boolean; players: boolean; triggers: boolean; setup: boolean };
  /** The feature report that says whether the firmware is newer, and how to read it. */
  readonly firmware?: { id: number; newer(report: DataView): boolean | undefined };
}

/** A controller model padbench decodes, by its USB ids, with every format it sends. */
export interface PadModel {
  readonly vendor: number;
  readonly product: number;
  /** For a model padbench has a decoder of its own for, the name it reports through HID, its
   * product string, which WebHID names its reading by: a pad the Gamepad API lists by name alone
   * links to that reading only where the two names agree (docs/plan.md, WebHID: opt-in, pad by
   * pad). */
  readonly productName?: string;
  readonly formats: readonly ReportFormat[];
  /**
   * How the pad is connected, from the input reports its descriptor declares (id to length in
   * bytes after the id), or undefined when they do not say. Never from a report's own length:
   * Windows may pad a short report to the length of the device's longest.
   */
  busOf(declared: ReadonlyMap<number, number>): Bus | undefined;
  /** How to write to it, to rumble it and set its lights and triggers, where padbench can. */
  readonly output?: OutputFormat;
  /** The feature report that holds its motion sensors' calibration on `bus`, where it has one
   * (calibration.ts). */
  calibration?(bus: Bus): CalibrationReport | undefined;
  /** For a model whose Bluetooth pads start in a reduced report: the feature reports the switch
   * to the full one reads after the calibration, should the full report not have followed it,
   * before it writes an output report that sets nothing (reader.ts, `enhance`). */
  readonly switchReads?: readonly number[];
  /** For a model that sends its full report only once a host has shaken hands with it, as the
   * Switch Pro Controller does: the link for a pad on `bus`, whose descriptor declares `outputs`,
   * each output report's length after its id, which shakes hands with it as the reader opens it
   * and paces every write after (reader.ts). */
  link?(bus: Bus, outputs: ReadonlyMap<number, number>): PadLink;
  /** The model with its sticks declared by a pad's own calibration, which its link read: each
   * stick axis's range, in the order the model declares them. */
  calibrate?(sticks: readonly AxisRange[]): PadModel;
  /** For a model whose link reads what its player lights show: how many it has. */
  readonly playerLights?: PlayerLightsInfo;
}

/** A stick axis's calibration, read from the pad: its raw value at rest, and at its two ends; or,
 * where `assumed`, a default taken in the place of a calibration the pad keeps and nothing read,
 * so what the stick measures is an estimate. */
export interface AxisRange {
  readonly min: number;
  readonly center: number;
  readonly max: number;
  readonly assumed?: true;
}

/** A stick axis's range as its axis declares it (see AxisInfo): `calibrated`, the pad's own, or
 * `assumed`, a default in its place. */
export function stickRange({ min, center, max, assumed }: AxisRange) {
  return assumed ? { min, center, max, assumed } : { min, center, max, calibrated: true as const };
}

/** An output report to write: its id, and its bytes after the id; or, `feature`, a feature
 * report, as the Steam Controller takes its settings (steam-link.ts). */
export interface OutputWrite {
  readonly id: number;
  readonly data: Uint8Array<ArrayBuffer>;
  readonly feature?: true;
}

/** What a write of a link's carries out of what was asked of it, where it carries anything: the
 * actuators' rumble or tone, the player lights or the Home ring. */
export type LinkPart = 'actuators' | 'players' | 'home';

/** A report a link writes, and what of what was asked it carries out. */
export interface LinkWrite extends OutputWrite {
  readonly carries?: LinkPart;
}

/** What a pad's link can set, as the source's capabilities name it. */
export type LinkWrites = 'motors' | 'players' | 'home' | 'tones';

/** Which actuators a tone plays on. */
export type ToneSide = 'left' | 'right' | 'both';

/**
 * A pad's link, as a step machine its reader drives, so WebHID and the engine take the same steps
 * (switchpro-link.ts): first the handshake, then what is asked of it, paced. The reader gives it
 * every input report, and asks it what to do: write a report, then ask again, or wait until a
 * time and ask again, unless a report comes first.
 */
export interface PadLink {
  /** Takes an input report the pad sent at `t`, in microseconds of page time. */
  take(t: number, id: number, data: DataView): void;
  /** What to do at `t`: a report to write now, after which the reader asks again at once, or the
   * time to ask again by. Nothing while nothing is owed. */
  advance(t: number): { write?: LinkWrite; wake?: number };
  /** Whether the handshake has ended. */
  readonly done: boolean;
  /** Once done: each stick axis's range, as the pad's own calibration gives it or failing that
   * as a stick without one is taken; its motion sensors' calibration, where it is sound; and the
   * colours it stores, where it stores them. */
  readonly sticks?: readonly AxisRange[];
  readonly motion?: Calibration;
  readonly colours?: PadColours;
  /** What its player lights show, as the pad last said, once it has: a new object each time. */
  readonly playerLights?: PlayerLightsState;
  /** Whether it can set `part` on this pad. */
  can(part: LinkWrites): boolean;
  /** Asks for Vibrate's motors, each from 0 to 255; 0 and 0 stop them. */
  rumble(strong: number, weak: number): void;
  /** Asks for a tone at `hz` and `amplitude` thousandths of the most on `side`, the other at
   * rest; an amplitude of 0 stops it. */
  tone(side: ToneSide, hz: number, amplitude: number): void;
  /** Asks for the player lights lit and flashing, a bit each from player 1's. */
  setPlayerLights(lit: number, flashing: number): void;
  /** Asks for the Home ring at a brightness from 0, out, to 15. */
  setHome(brightness: number): void;
  /** Asks to put back what was asked, where the pad said how it was: the actuators at rest, and
   * the player lights as the pad said they were before they were first set. The Home ring, which
   * no pad reports, stays as it was set, and so do player lights the pad never said. */
  putBack(): void;
}

/** Whether two formats declare the very same controls, as a generic pad's report ids do, each
 * reading its own of them: a pad declared in one reads a report of the other without being
 * declared again. */
export function sameControls(a: ReportFormat, b: ReportFormat): boolean {
  return a.buttons === b.buttons && a.axes === b.axes;
}

/**
 * The format a report of `id` and `length` bytes is in. On a known `bus`, the longest of the
 * model's formats on it with that id that fits, since a report may carry more than a format
 * reads, padding included. With no bus, only a format of exactly that length: a padded report is
 * the one thing length alone cannot place (docs/plan.md, WebHID: opt-in, pad by pad).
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
 * as SDL's does, so none is inverted. With them, where they sit.
 */
export function declare(
  layout: Layout,
  offset: number
): { buttons: ButtonInfo[]; axes: AxisInfo[]; spots: Spots } {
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
  const bytes = [
    ...layout.bits.map(([, byte]) => byte),
    ...(layout.hat === undefined ? [] : [layout.hat])
  ];
  const bits = new Uint8Array(offset + Math.max(-1, ...bytes) + 1);
  for (const [, byte, bit] of layout.bits) bits[offset + byte] |= 1 << bit;
  if (layout.hat !== undefined) bits[offset + layout.hat] |= 0x0f;
  const spots: Spots = {
    bits,
    axes: layout.bytes.map(([, byte]) => ({
      bit: (offset + byte) * 8,
      size: 8,
      signed: false,
      travel: 64
    }))
  };
  return { buttons, axes, spots };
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
