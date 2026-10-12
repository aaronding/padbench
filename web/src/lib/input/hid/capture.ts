// The guided capture: a pad's input reports recorded while the person holding it holds one
// control at a time, each labelled with what they were asked to hold. The labels come from that
// person, never from a decoder, so the files test the decoders rather than repeat them. They go
// into shared/fixtures/hid/ (see its README.md), where the decoders are checked against them
// (fixtures.ts), and later the engine's HID reader too (docs/plan.md, WebHID: opt-in, pad by
// pad).
//
// Nothing here is sent anywhere: the capture is a file saved on the device.

import {
  NUMBERED_AXIS,
  NUMBERED_BUTTON,
  STANDARD_BUTTONS,
  type AxisId,
  type ButtonId,
  type DeviceInfo,
  type RawReport
} from '../contract';
import type { ControlMap } from '../control-map';
import { toHex } from '../hex';
import { decoderFor, decoderOf } from './decoders';
import { formatOf, readBits, type AxisSpot, type Spots } from './formats';
import { genericModel } from './generic';

/** Which end of its travel an axis is held at: a stick's `min` is left or up, since a stick's
 * raw value grows downward, as SDL's does; a trigger's `max` is pulled all the way. */
export type AxisEnd = 'min' | 'max';

/** One thing to hold, and the reports recorded while it was held. */
export interface CaptureStep {
  /** What the person is asked to do: `rest`, a button's id, or an axis's id and end. */
  key: 'rest' | ButtonId | `${AxisId}_${AxisEnd}`;
  /** The buttons held: none, or one. */
  buttons: ButtonId[];
  /** The axes held at an end of their travel. */
  axes: Partial<Record<AxisId, AxisEnd>>;
}

/** The controls every gamepad has, in the order a person works round the pad: the face buttons,
 * the d-pad, the shoulders and triggers, the sticks, then the small buttons. */
const FACE: ButtonId[] = ['south', 'east', 'west', 'north'];
const DPAD: ButtonId[] = ['dpad_up', 'dpad_right', 'dpad_down', 'dpad_left'];
const SHOULDERS: ButtonId[] = ['left_shoulder', 'right_shoulder'];
const TRIGGERS: AxisId[] = ['left_trigger', 'right_trigger'];
const STICK_AXES: [AxisId, AxisEnd][] = [
  ['lefty', 'min'],
  ['leftx', 'max'],
  ['lefty', 'max'],
  ['leftx', 'min'],
  ['righty', 'min'],
  ['rightx', 'max'],
  ['righty', 'max'],
  ['rightx', 'min']
];
const SMALL: ButtonId[] = ['left_stick', 'right_stick', 'back', 'start', 'guide'];
const COMMON = new Set<ButtonId>([...FACE, ...DPAD, ...SHOULDERS, ...SMALL]);

const button = (id: ButtonId): CaptureStep => ({ key: id, buttons: [id], axes: {} });
const axis = (id: AxisId, end: AxisEnd): CaptureStep => ({
  key: `${id}_${end}`,
  buttons: [],
  axes: { [id]: end }
});

/**
 * What to hold, in order, for a pad: the pad at rest first, which the others are compared with;
 * then every control a gamepad has, which the person skips where the pad has none; then the
 * buttons it has beyond those, such as a DualSense's touchpad and Mute: the named ones it declares,
 * its model decoder's from every report format it knows, so a control one connection's report
 * leaves out is captured there too, and those its record lists (`listed`), so a capture of a pad
 * that only numbers them names them. A button only numbered, and listed nowhere, is no step:
 * nobody can be asked to hold it.
 */
export function captureSteps(
  info: Pick<DeviceInfo, 'vendor' | 'product'> & Partial<Pick<DeviceInfo, 'buttons' | 'hid'>>,
  listed: readonly ButtonId[] = []
): CaptureStep[] {
  const extras: ButtonId[] = [];
  const named: readonly string[] = STANDARD_BUTTONS;
  const formats = decoderOf(info)?.formats ?? [];
  const declared = [...(info.buttons ?? []), ...formats.flatMap((f) => f.buttons)];
  for (const id of [...declared.map((button) => button.id), ...listed]) {
    if (named.includes(id) && !COMMON.has(id) && !extras.includes(id)) extras.push(id);
  }
  return [
    { key: 'rest', buttons: [], axes: {} },
    ...[...FACE, ...DPAD, ...SHOULDERS].map(button),
    ...TRIGGERS.map((id) => axis(id, 'max')),
    ...STICK_AXES.map(([id, end]) => axis(id, end)),
    ...[...SMALL, ...extras].map(button)
  ];
}

/** How long a control must be held, and so how long a step records for, in milliseconds. */
export const RECORD_MS = 1000;

/** How many reports of each id a step keeps. A second holds hundreds of nearly identical ones. */
export const KEPT_PER_ID = 4;

/**
 * The reports of a held step's second from its second half, once the control has settled: a
 * step starts on the first report that shows the control held, which for a stick or a trigger is
 * as it passes a quarter of its travel, on its way to the end. All of them when none are that
 * late, as from a pad that sent only one report.
 */
export function settledReports(reports: readonly RawReport[]): readonly RawReport[] {
  if (reports.length === 0) return reports;
  const from = reports[0].t + (RECORD_MS * 1000) / 2;
  const late = reports.filter((report) => report.t >= from);
  return late.length > 0 ? late : reports;
}

/** Up to `KEPT_PER_ID` reports of each id, spread evenly from the first to the last, in order. */
export function sample(reports: readonly RawReport[]): RawReport[] {
  const byId = new Map<number, RawReport[]>();
  for (const report of reports) {
    const same = byId.get(report.id);
    if (same) same.push(report);
    else byId.set(report.id, [report]);
  }
  const kept = new Set<RawReport>();
  for (const same of byId.values()) {
    const n = Math.min(KEPT_PER_ID, same.length);
    for (let i = 0; i < n; i++) {
      kept.add(same[n === 1 ? 0 : Math.round((i * (same.length - 1)) / (n - 1))]);
    }
  }
  return reports.filter((report) => kept.has(report));
}

/**
 * What to watch in each report id for a held control: the bits buttons and hat switches sit in, a
 * mask per byte, and the fields axes sit in, which count as held only once they move a quarter of
 * their travel from rest, which no drifting stick does and every step's full push or pull passes.
 */
export type Watched = ReadonlyMap<number, { bits: Uint8Array; axes: readonly AxisSpot[] }>;

/**
 * Where a pad's controls sit, by report id, from its decoder's formats (see `Spots` in
 * formats.ts), so the capture notices a held control but not the motion sensors, counters and
 * clocks around it, which move whenever the pad is handled, nor a stick drifting at rest. Which
 * control moved is never asked, only that one did. On an unknown bus, every format's; for a pad
 * padbench decodes nothing of, where its descriptor declares controls (see `declaredBits`); for one
 * whose descriptor declares none, or that gives none, undefined, and every bit is watched.
 */
export function controlBits(
  info: Pick<DeviceInfo, 'vendor' | 'product' | 'bus'> & Partial<Pick<DeviceInfo, 'hid'>>
): Watched | undefined {
  const model = decoderOf(info);
  if (!model) return declaredBits(info);
  const watched = new Map<number, { bits: Uint8Array; axes: AxisSpot[] }>();
  for (const format of model.formats) {
    if (info.bus !== 'unknown' && format.bus !== info.bus) continue;
    const spots = watched.get(format.id) ?? { bits: new Uint8Array(0), axes: [] };
    const bits = new Uint8Array(Math.max(spots.bits.length, format.spots.bits.length));
    bits.set(spots.bits);
    format.spots.bits.forEach((mask, i) => (bits[i] |= mask));
    const axes = [...spots.axes];
    for (const axis of format.spots.axes) {
      if (!axes.some((other) => other.bit === axis.bit && other.size === axis.size))
        axes.push(axis);
    }
    watched.set(format.id, { bits, axes });
  }
  return watched;
}

/**
 * Where the descriptor of a pad padbench decodes nothing of declares controls, as the generic
 * decoder would read them, though it decodes none of Nintendo's pads (decoders.ts), such as the
 * Switch 2's GameCube controller; and every bit of a report that declares none, as that pad's
 * vendor-defined 0x05. Watched in every bit, a stick that comes to rest a few counts from where it
 * rested can flip bits that stayed still at rest, across a byte's boundary, as a Switch 2 Pro
 * Controller's left stick does, and the pad at rest reads as held; watched as an axis, it counts
 * only once it has moved a quarter of its travel.
 */
function declaredBits(
  info: Pick<DeviceInfo, 'vendor' | 'product'> & Partial<Pick<DeviceInfo, 'hid'>>
): Watched | undefined {
  const { vendor, product, hid } = info;
  if (vendor === undefined || product === undefined || !hid) return undefined;
  const model = genericModel(vendor, product, hid.collections);
  if (!model) return undefined;
  const watched = new Map<number, Spots>(model.formats.map(({ id, spots }) => [id, spots]));
  for (const { inputReports } of hid.collections) {
    for (const [id, bytes] of inputReports) {
      if (!watched.has(id)) watched.set(id, { bits: new Uint8Array(bytes).fill(0xff), axes: [] });
    }
  }
  return watched;
}

/** An axis's value in a report, or undefined where the report is too short to hold it. */
function axisValue(data: DataView, { bit, size, signed }: AxisSpot): number | undefined {
  return bit + size <= data.byteLength * 8 ? readBits(data, bit, size, signed) : undefined;
}

/**
 * From the pad's reports at rest, a test of whether a report shows something held: whether it
 * differs from rest in a bit that stayed still at rest, among the `watched` bits when there are
 * some, or has a watched axis a quarter of its travel or more from where it rested. It reads only
 * where controls sit, never what a decoder makes of them, so it works on any pad. A report id the
 * rest step never saw counts as held when it is watched, or when nothing is.
 */
export function restTest(
  rest: readonly RawReport[],
  watched?: Watched
): (report: RawReport) => boolean {
  const still = new Map<number, { first: Uint8Array; moving: Uint8Array }>();
  for (const report of rest) {
    const bytes = bytesOf(report);
    const known = still.get(report.id);
    if (!known) {
      still.set(report.id, { first: bytes, moving: new Uint8Array(bytes.length) });
      continue;
    }
    for (let i = 0; i < known.moving.length; i++) {
      known.moving[i] |= (bytes[i] ?? 0) ^ known.first[i];
    }
  }
  const restsAt = new Map<number, (number | undefined)[]>();
  for (const [id, spots] of watched ?? []) {
    const first = rest.find((report) => report.id === id);
    if (first)
      restsAt.set(
        id,
        spots.axes.map((axis) => axisValue(first.data, axis))
      );
  }
  return (report) => {
    const spots = watched?.get(report.id);
    if (watched && !spots) return false;
    const known = still.get(report.id);
    if (!known) return true;
    const bytes = bytesOf(report);
    for (let i = 0; i < Math.max(bytes.length, known.first.length); i++) {
      const [now, then] = [bytes[i] ?? 0, known.first[i] ?? 0];
      const moved = (now ^ then) & ~(known.moving[i] ?? 0);
      if ((spots ? moved & (spots.bits[i] ?? 0) : moved) !== 0) return true;
    }
    const rested = restsAt.get(report.id) ?? [];
    return (spots?.axes ?? []).some((axis, i) => {
      const [now, then] = [axisValue(report.data, axis), rested[i]];
      return now !== undefined && then !== undefined && Math.abs(now - then) >= axis.travel;
    });
  };
}

/** Whether any of `held` shows something held, by `restTest`. */
export function changedFromRest(
  rest: readonly RawReport[],
  held: readonly RawReport[],
  watched?: Watched
): boolean {
  return held.some(restTest(rest, watched));
}

function bytesOf(report: RawReport): Uint8Array {
  const { buffer, byteOffset, byteLength } = report.data;
  return new Uint8Array(buffer, byteOffset, byteLength);
}

/** How far an axis must move from rest, as a share of its range, to be the one a step moved. */
const MOVED = 0.25;

/**
 * The map a finished capture of a generic pad gives (../control-map.ts): which of its numbered
 * controls each step's control is, from what changed from rest while the person held it. A button's
 * step names the numbered button held, and a button held beside it, or beside a control the pad
 * names already, as its hat names the d-pad, repeats it. A stick's or a trigger's step names the
 * numbered axis that moved furthest, a quarter of its range or more, with `~` where it moved the
 * other way from SDL's; failing one, a trigger's names the button held, for a trigger that only
 * clicks, and a button held beside an axis that moved repeats it. Steps that disagree leave their
 * control unnamed. Undefined for a pad with a model decoder, or a capture that names nothing.
 */
export function controlsFrom(
  info: Pick<DeviceInfo, 'vendor' | 'product' | 'hid'>,
  recorded: readonly { step: CaptureStep; reports: readonly RawReport[] }[]
): ControlMap | undefined {
  if (info.vendor === undefined || info.product === undefined) return undefined;
  const model = decoderFor(info.vendor, info.product) ? undefined : decoderOf(info);
  const rest = recorded.find(({ step }) => step.key === 'rest');
  if (!model || !rest) return undefined;
  const { buttons, axes } = model.formats[0];
  // Each report read in turn over the last, as each of a pad's report ids carries its own.
  const held = new Uint8Array(buttons.length);
  const values = Int32Array.from(axes, (axis) => axis.center);
  const read = (reports: readonly RawReport[]) => {
    for (const report of reports) {
      formatOf(model, report.id, report.data.byteLength, 'unknown')?.read(
        report.data,
        held,
        values
      );
    }
    return { held: held.slice(), values: values.slice() };
  };
  const still = read(rest.reports);

  const map: Record<string, string> = {};
  const repeats = new Set<string>();
  const disagreed = new Set<string>();
  const name = (control: string, numbered: string) => {
    if (disagreed.has(control)) return;
    if (map[control] === undefined || map[control] === numbered) {
      map[control] = numbered;
      return;
    }
    delete map[control];
    disagreed.add(control);
  };
  for (const { step, reports } of recorded) {
    if (step === rest.step) continue;
    held.set(still.held);
    values.set(still.values);
    const now = read(reports);
    const pressed = buttons.filter((_, i) => now.held[i] && !still.held[i]).map(({ id }) => id);
    const numbered = pressed.filter((id) => NUMBERED_BUTTON.test(id));
    const [axis] = Object.keys(step.axes) as AxisId[];
    let moved: { id: string; by: number } | undefined;
    axes.forEach(({ id, min, max }, i) => {
      const by = (now.values[i] - still.values[i]) / (max - min);
      if (
        NUMBERED_AXIS.test(id) &&
        Math.abs(by) >= MOVED &&
        Math.abs(by) > Math.abs(moved?.by ?? 0)
      ) {
        moved = { id, by };
      }
    });
    if (axis && moved) {
      name(axis, moved.by > 0 === (step.axes[axis] === 'max') ? moved.id : `${moved.id}~`);
      numbered.forEach((id) => repeats.add(id));
    } else if ((axis ? TRIGGERS.includes(axis) : true) && numbered.length > 0) {
      const control: string = axis ?? step.buttons[0];
      // The pad names it already, as its hat names the d-pad: what it numbers repeats it.
      if ((pressed as string[]).includes(control)) numbered.forEach((id) => repeats.add(id));
      else {
        name(control, numbered[0]);
        numbered.slice(1).forEach((id) => repeats.add(id));
      }
    }
  }
  if (Object.keys(map).length === 0) return undefined;
  const used = new Set(Object.values(map).map((numbered) => numbered.replace(/~$/, '')));
  const left = [...repeats].filter((id) => !used.has(id)).sort(byNumber);
  return left.length > 0 ? { map, repeats: left } : { map };
}

/** Numbered controls in the order of their numbers, buttons first. */
function byNumber(a: string, b: string): number {
  const [kind, number] = [
    (id: string) => (id.startsWith('button') ? 0 : 1),
    (id: string) => Number(id.replace(/\D/g, ''))
  ];
  return kind(a) - kind(b) || number(a) - number(b);
}

/** The capture file's version, which a reader refuses when it does not know it. Version 2 keeps
 * the descriptor's items, from which a generic pad's decoder is made; a version 1 file, which has
 * none, reads as one whose source gave none. */
export const CAPTURE_VERSION = 2;
export const CAPTURE_VERSIONS = [1, CAPTURE_VERSION] as const;

/** A capture as it is saved: JSON, with ids as four hex digits and reports in hexadecimal. */
export interface CaptureFile {
  padbench_capture: (typeof CAPTURE_VERSIONS)[number];
  /** The day it was captured, `YYYY-MM-DD`. */
  date: string;
  device: {
    vendor: string;
    product: string;
    name?: string;
    bus: DeviceInfo['bus'];
    /** What the source reported of the descriptor: each top-level collection's usage, the input
     * reports it declares, by id and length in bytes after the id, and their items. */
    collections: NonNullable<DeviceInfo['hid']>['collections'];
  };
  /** The steps recorded, in order; a skipped step is left out. */
  steps: (CaptureStep & { reports: { id: number; data: string }[] })[];
}

const hex4 = (n: number | undefined) => (n ?? 0).toString(16).padStart(4, '0');

/** The file for a pad's recorded steps, captured on `date` over `bus`: the source's, or where
 * the source cannot say, as for a generic pad, whose descriptor never does, the one the pad's
 * record gives. */
export function captureFile(
  info: DeviceInfo,
  recorded: readonly { step: CaptureStep; reports: readonly RawReport[] }[],
  date: Date,
  bus = info.bus
): CaptureFile {
  return {
    padbench_capture: CAPTURE_VERSION,
    date: day(date),
    device: {
      vendor: hex4(info.vendor),
      product: hex4(info.product),
      ...(info.name === undefined ? {} : { name: info.name }),
      bus,
      collections: info.hid?.collections ?? []
    },
    steps: recorded.map(({ step, reports }) => ({
      ...step,
      reports: reports.map((report) => ({ id: report.id, data: toHex(report.data) }))
    }))
  };
}

/** The name to save a capture as: the folder it goes into, `vvvv-pppp-bus`, and its day. */
export function captureFileName(info: DeviceInfo, date: Date, bus = info.bus): string {
  return `${hex4(info.vendor)}-${hex4(info.product)}-${bus}-${day(date)}.json`;
}

function day(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
