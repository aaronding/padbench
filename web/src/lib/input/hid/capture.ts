// The guided capture: a pad's input reports recorded while the person holding it holds one
// control at a time, each labelled with what they were asked to hold. The labels come from that
// person, never from a decoder, so the files test the decoders rather than repeat them. They go
// into shared/fixtures/hid/ (see its README.md), where the decoders are checked against them
// (fixtures.ts), and later the engine's HID reader too (docs/plan.md, WebHID: opt-in advanced
// mode).
//
// Nothing here is sent anywhere: the capture is a file saved on the device.

import type { AxisId, ButtonId, DeviceInfo, RawReport } from '../contract';
import { toHex } from '../hex';
import { decoderFor } from './decoders';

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
 * buttons its model has beyond those, such as a DualSense's touchpad and Mute, from every report
 * format its decoder knows, so a control one connection's report leaves out is captured there too.
 */
export function captureSteps(info: Pick<DeviceInfo, 'vendor' | 'product'>): CaptureStep[] {
  const extras: ButtonId[] = [];
  const model =
    info.vendor === undefined || info.product === undefined
      ? undefined
      : decoderFor(info.vendor, info.product);
  for (const format of model?.formats ?? []) {
    for (const { id } of format.buttons) {
      if (!COMMON.has(id) && !extras.includes(id)) extras.push(id);
    }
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
 * What to watch in each report id for a held control: the bits buttons sit in, a mask per byte,
 * and the bytes axes sit in, which count as held only once they move `AXIS_TRAVEL` from rest.
 */
export type Watched = ReadonlyMap<number, { bits: Uint8Array; axes: ReadonlySet<number> }>;

/** How far an axis byte must move from rest to count as held: a quarter of its travel, which no
 * drifting stick reaches, and every step's full push or pull passes. */
export const AXIS_TRAVEL = 64;

/**
 * Where a pad's controls sit, by report id, from the raw names its decoder's formats give (`[4]`
 * an axis's byte, `[7].5` a button's bit, `[7].0-3` a hat's four), so the capture notices a held
 * control but not the motion sensors, counters and clocks around it, which move whenever the pad
 * is handled, nor a stick drifting at rest. Which control moved is never asked, only that one did. On an unknown bus, every
 * format's bits; for a pad with no decoder, undefined, and every bit is watched.
 */
export function controlBits(
  info: Pick<DeviceInfo, 'vendor' | 'product' | 'bus'>
): Watched | undefined {
  if (info.vendor === undefined || info.product === undefined) return undefined;
  const model = decoderFor(info.vendor, info.product);
  if (!model) return undefined;
  const watched = new Map<number, { bits: Uint8Array; axes: Set<number> }>();
  for (const format of model.formats) {
    if (info.bus !== 'unknown' && format.bus !== info.bus) continue;
    let spots = watched.get(format.id);
    if (!spots) {
      spots = { bits: new Uint8Array(format.length), axes: new Set() };
      watched.set(format.id, spots);
    }
    for (const { raw } of format.axes) {
      const match = raw?.match(/^\[(\d+)\]$/);
      if (match) spots.axes.add(Number(match[1]));
    }
    for (const { raw } of format.buttons) {
      const match = raw?.match(/^\[(\d+)\]\.(\d+)(?:-(\d+))?$/);
      if (!match) continue;
      const [byte, low] = [Number(match[1]), Number(match[2])];
      const high = Number(match[3] ?? match[2]);
      for (let bit = low; bit <= high; bit++) spots.bits[byte] |= 1 << bit;
    }
  }
  return watched;
}

/**
 * From the pad's reports at rest, a test of whether a report shows something held: whether it
 * differs from rest in a bit that stayed still at rest, among the `watched` bits when there are
 * some, or has a watched axis `AXIS_TRAVEL` or more from where it rested. It reads only the bytes, never a decoder,
 * so it works on any pad. A report id the rest step never saw counts as held when it is watched,
 * or when nothing is.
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
  return (report) => {
    const spots = watched?.get(report.id);
    if (watched && !spots) return false;
    const known = still.get(report.id);
    if (!known) return true;
    const bytes = bytesOf(report);
    for (let i = 0; i < Math.max(bytes.length, known.first.length); i++) {
      const [now, then] = [bytes[i] ?? 0, known.first[i] ?? 0];
      if (spots?.axes.has(i)) {
        if (Math.abs(now - then) >= AXIS_TRAVEL) return true;
        continue;
      }
      const moved = (now ^ then) & ~(known.moving[i] ?? 0);
      if ((spots ? moved & (spots.bits[i] ?? 0) : moved) !== 0) return true;
    }
    return false;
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

/** The capture file's version, which a reader refuses when it does not know it. */
export const CAPTURE_VERSION = 1;

/** A capture as it is saved: JSON, with ids as four hex digits and reports in hexadecimal. */
export interface CaptureFile {
  padbench_capture: typeof CAPTURE_VERSION;
  /** The day it was captured, `YYYY-MM-DD`. */
  date: string;
  device: {
    vendor: string;
    product: string;
    name?: string;
    bus: DeviceInfo['bus'];
    /** What WebHID reported of the descriptor: each top-level collection's usage, and the input
     * reports it declares, by id and length in bytes after the id. */
    collections: NonNullable<DeviceInfo['hid']>['collections'];
  };
  /** The steps recorded, in order; a skipped step is left out. */
  steps: (CaptureStep & { reports: { id: number; data: string }[] })[];
}

const hex4 = (n: number | undefined) => (n ?? 0).toString(16).padStart(4, '0');

/** The file for a pad's recorded steps, captured on `date`. */
export function captureFile(
  info: DeviceInfo,
  recorded: readonly { step: CaptureStep; reports: readonly RawReport[] }[],
  date: Date
): CaptureFile {
  return {
    padbench_capture: CAPTURE_VERSION,
    date: day(date),
    device: {
      vendor: hex4(info.vendor),
      product: hex4(info.product),
      ...(info.name === undefined ? {} : { name: info.name }),
      bus: info.bus,
      collections: info.hid?.collections ?? []
    },
    steps: recorded.map(({ step, reports }) => ({
      ...step,
      reports: reports.map((report) => ({ id: report.id, data: toHex(report.data) }))
    }))
  };
}

/** The name to save a capture as: the folder it goes into, `vvvv-pppp-bus`, and its day. */
export function captureFileName(info: DeviceInfo, date: Date): string {
  return `${hex4(info.vendor)}-${hex4(info.product)}-${info.bus}-${day(date)}.json`;
}

function day(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
