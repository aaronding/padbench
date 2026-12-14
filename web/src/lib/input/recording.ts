// Recordings: what one source delivered about one pad, as a file, which the recorded source
// (recorded.svelte.ts) plays back as though the pad were read again. A recording is a header line,
// then lines of the engine's protocol (contract.ts), so the same line parser checks them, with a
// few fields of its own that the engine never sends. See docs/plan.md, Recordings.
//
// Plain TypeScript with no DOM access, so the serializer can move to a worker if a measurement
// ever shows the main thread needs it.

import {
  PROTOCOL,
  PROTOCOL_PATTERN,
  SOURCE_KINDS,
  type AxisInfo,
  type DeviceId,
  type DeviceInfo,
  type DeviceMessage,
  type DeviceState,
  type GapMessage,
  type InputBatch,
  type InputGap,
  type Micros,
  type RateMeasurement,
  type SourceKind
} from './contract';
import type { ControlMap } from './control-map';
import { toHex } from './hex';

/** The recording format this padbench writes, and the newest it reads. */
export const RECORDING_FORMAT = 1;

/** A recording's first line: its format, the protocol its lines follow, the source its pad was
 * read through, and when it began, on the recording's own clock. Lines before `t` play at once.
 * `details`, where it is, are the pad's details as Copy details gives them, written as the
 * recording was saved, for whoever it is sent to; and `map`, the map that named the pad's
 * numbered controls where it was recorded, which names them where it is played back (see
 * docs/plan.md, Sending a pad's details). */
export interface RecordingHeader extends Described {
  type: 'recording';
  format: number;
  protocol: string;
  source: SourceKind;
  t: number;
}

/** What a recording is saved with beside its lines: the pad's details, and the map that named
 * its numbered controls. */
export interface Described {
  details?: string;
  map?: ControlMap;
}

/** What the Gamepad API's pads say they reported, which a recording of them keeps. */
export type Reported = NonNullable<DeviceInfo['reported']>;

/** A device line as a recording may carry it: what the Gamepad API reported of the pad, and
 * `scale`, what every axis value, bound and centre in the device's lines was multiplied by. */
export interface RecordedDeviceMessage extends DeviceMessage {
  reported?: Reported;
  scale?: number;
}

/** A gap line as a recording may carry it: whether button changes may be lost too, and why. */
export interface RecordedGapMessage extends GapMessage {
  lost?: 'all';
  cause?: InputGap['cause'];
}

/** What a recording of the Gamepad API multiplies its axes by, since lines carry whole numbers
 * and the Gamepad API gives fractions: 2^24, within the last bit of the 32-bit floats browsers
 * give. */
export const GAMEPAD_SCALE = 2 ** 24;

/** A recording stops by itself once its lines reach this many characters, a few minutes of the
 * fastest pad. */
export const RECORDING_LIMIT = 32 * 1024 * 1024;

/** Why a file cannot be played: it is no recording, or one from a padbench that writes a newer
 * format, or speaks a protocol major this one does not know. */
export type Refusal = 'not_recording' | 'newer_format' | 'other_protocol';

const OUR_MAJOR = PROTOCOL.split('.')[0];
const SOURCES: readonly string[] = SOURCE_KINDS;

/** Reads a recording's first line, or says why it is not one this padbench can play. */
export function readHeader(line: string): RecordingHeader | Refusal {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return 'not_recording';
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return 'not_recording';
  const header = value as Record<string, unknown>;
  const { format, protocol, source, t } = header;
  if (header.type !== 'recording' || !Number.isSafeInteger(format) || (format as number) < 1) {
    return 'not_recording';
  }
  if ((format as number) > RECORDING_FORMAT) return 'newer_format';
  if (typeof protocol !== 'string' || typeof source !== 'string' || !SOURCES.includes(source)) {
    return 'not_recording';
  }
  if (!Number.isSafeInteger(t) || (t as number) < 0) return 'not_recording';
  const version = PROTOCOL_PATTERN.exec(protocol);
  if (!version) return 'not_recording';
  if (version[1] !== OUR_MAJOR) return 'other_protocol';
  const map = readMap(header.map);
  return {
    type: 'recording',
    format: format as number,
    protocol,
    source: source as SourceKind,
    t: t as number,
    ...(typeof header.details === 'string' && { details: header.details }),
    ...(map && { map })
  };
}

/**
 * Checks the fields only a recording carries, on a line the line parser has accepted, and says
 * what is wrong with them, in English, for tests and logs only; undefined when nothing is.
 */
export function recordingFieldsProblem(
  message: { type: string } & Record<string, unknown>
): string | undefined {
  const whole = (value: unknown, min: number) =>
    Number.isSafeInteger(value) && (value as number) >= min;
  if (message.type === 'device') {
    if ('scale' in message && !whole(message.scale, 1)) return 'scale is not a whole number from 1';
    if (!('reported' in message)) return undefined;
    const reported = message.reported as Record<string, unknown> | null;
    if (
      typeof reported !== 'object' ||
      reported === null ||
      typeof reported.id !== 'string' ||
      typeof reported.mapping !== 'string' ||
      !whole(reported.buttons, 0) ||
      !whole(reported.axes, 0) ||
      typeof reported.xinput !== 'boolean'
    ) {
      return 'reported is not what the Gamepad API reports';
    }
  }
  if (message.type === 'gap') {
    if ('lost' in message && message.lost !== 'all') return 'lost is not all';
    if ('cause' in message && message.cause !== 'hidden' && message.cause !== 'unfocused') {
      return 'cause is not hidden or unfocused';
    }
  }
  return undefined;
}

/** What the serializer keeps of each device it has written. */
interface Written {
  /** Its id in the recording's lines. */
  id: number;
  /** Everything a device line declares that cannot change under one id, as JSON. */
  declaration: string;
  /** The device line's time: every later change, row and reading must come after it, and every
   * raw report at it or after. */
  t: number;
  scale: number | undefined;
}

/** A header's map, where it reads as one: every name a string, and its repeats, if any, a list
 * of them. What it names is checked as it is used, and what cannot apply passed over. */
function readMap(value: unknown): ControlMap | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const { map, repeats } = value as Record<string, unknown>;
  if (typeof map !== 'object' || map === null || Array.isArray(map)) return undefined;
  if (!Object.values(map).every((numbered) => typeof numbered === 'string')) return undefined;
  const strings = Array.isArray(repeats) && repeats.every((id) => typeof id === 'string');
  if (repeats !== undefined && !strings) return undefined;
  return value as ControlMap;
}

/**
 * Writes what a source delivers about one pad as a recording's lines: the browser sources' calls
 * as the engine would have sent them, and the engine's as they reached the page. Every time is
 * moved onto the recording's own clock, from `base`, and kept within what the line parser allows.
 */
export class RecordingWriter {
  readonly #source: SourceKind;
  readonly #base: Micros;
  readonly #header: RecordingHeader;
  readonly #lines: string[] = [];
  #size = 0;
  #seq = 0;
  #nextId = 1;
  readonly #written = new Map<DeviceId, Written>();

  /** A recording of a pad read through `source`, begun at page time `start`, whose times count
   * from page time `base`, at or before both `start` and the state the pad is first declared
   * with. */
  constructor(source: SourceKind, start: Micros, base: Micros) {
    this.#source = source;
    this.#base = base;
    const header: RecordingHeader = {
      type: 'recording',
      format: RECORDING_FORMAT,
      protocol: PROTOCOL,
      source,
      t: Math.max(0, Math.round(start - base))
    };
    this.#header = header;
    this.#size = JSON.stringify(header).length + 1;
  }

  /** How many characters the recording has, its header and every line with its LF. */
  get size(): number {
    return this.#size;
  }

  /** The recording as a file: its header, with the pad's details and map where they are given,
   * then a line each, each ended by an LF. */
  text({ details, map }: Described = {}): string {
    const header = JSON.stringify({
      ...this.#header,
      ...(details !== undefined && { details }),
      ...(map && { map })
    });
    return [header, ...this.#lines, ''].join('\n');
  }

  /** Declares a device, with its state: as the recording begins, or as it connects. */
  connected(info: DeviceInfo, state: DeviceState): void {
    this.#declare(info, state, this.#nextId++);
  }

  /**
   * A device declared again. Only its capabilities and stream may change under one id, so one
   * whose controls, extras or details changed, as WebHID's Bluetooth Sony pads do when switched
   * to their full report, is removed and declared again under a new id, as the engine does.
   */
  changed(info: DeviceInfo, state: DeviceState): void {
    const written = this.#written.get(info.id);
    if (!written) return this.connected(info, state);
    if (declarationOf(info, scaleOf(this.#source)) === written.declaration) {
      this.#declare(info, state, written.id);
    } else {
      this.disconnected(info.id, state.t);
      this.#declare(info, state, this.#nextId++);
    }
  }

  input(batch: InputBatch): void {
    const written = this.#written.get(batch.device);
    if (!written) return;
    for (const part of splitByReport(batch)) this.#batch(written, part);
  }

  rate(measurement: RateMeasurement): void {
    const written = this.#written.get(measurement.device);
    if (!written) return;
    this.#write({
      type: 'rate',
      id: written.id,
      t: this.#time(measurement.t, 0),
      hz: Math.max(0, Math.round(measurement.hz)),
      kind: measurement.kind,
      windowUs: Math.max(1, Math.round(measurement.windowUs))
    });
  }

  gap(gap: InputGap): void {
    const written = this.#written.get(gap.device);
    if (!written) return;
    const from = this.#time(gap.from, 0);
    const line: Record<string, unknown> = {
      type: 'gap',
      id: written.id,
      from,
      to: Math.max(from, this.#time(gap.to, 0))
    };
    if (gap.lost === 'all') line.lost = 'all';
    if (gap.cause) line.cause = gap.cause;
    this.#write(line);
  }

  disconnected(device: DeviceId, t: Micros): void {
    const written = this.#written.get(device);
    if (!written) return;
    this.#written.delete(device);
    this.#write({ type: 'removed', id: written.id, t: this.#time(t, 0) });
  }

  /** A page time on the recording's clock, a whole number no earlier than `floor`. */
  #time(t: Micros, floor: number): number {
    return Math.max(floor, Math.round(t - this.#base));
  }

  #write(line: Record<string, unknown>): void {
    const text = JSON.stringify({ type: line.type, seq: ++this.#seq, ...line });
    this.#lines.push(text);
    this.#size += text.length + 1;
  }

  #declare(info: DeviceInfo, state: DeviceState, id: number): void {
    const scale = scaleOf(this.#source);
    const t = this.#time(state.t, 0);
    const scaled = (value: number) => (scale ? Math.round(value * scale) : value);
    const line: Record<string, unknown> = { type: 'device', id, t };
    if (info.name !== undefined) line.name = info.name;
    if (info.vendor !== undefined && info.product !== undefined) {
      line.vendor = info.vendor;
      line.product = info.product;
    }
    line.bus = info.bus;
    line.buttons = info.buttons;
    line.axes = scale ? info.axes.map((axis) => scaleAxis(axis, scale)) : info.axes;
    if (info.touch) line.touch = info.touch;
    if (info.motion) line.motion = info.motion;
    if (info.battery) line.battery = info.battery;
    if (info.playerLights) line.playerLights = info.playerLights;
    if (info.capsense) line.capsense = info.capsense;
    if (info.colours) line.colours = info.colours;
    line.caps = info.capabilities;
    const recorded: Record<string, unknown> = {
      held: [...state.held],
      axes: state.axes.map(scaled)
    };
    if (info.touch && state.touch) recorded.touch = [...state.touch];
    if (info.motion && state.motion) recorded.motion = [...state.motion];
    if (info.battery && state.battery) recorded.battery = { ...state.battery };
    if (info.playerLights && state.playerLights) recorded.playerLights = { ...state.playerLights };
    if (info.capsense) recorded.capsense = state.capsense ?? 0;
    line.state = recorded;
    line.n = state.changeCount;
    // A browser source thins nothing: every row it read is in its stream.
    line.stream = info.stream ?? 'full';
    if (info.hid) line.hid = info.hid;
    if (info.keyboard) line.keyboard = true;
    if (info.reported) line.reported = info.reported;
    if (scale) line.scale = scale;
    this.#write(line);
    this.#written.set(info.id, { id, declaration: declarationOf(info, scale), t, scale });
  }

  #batch(written: Written, batch: InputBatch): void {
    const after = written.t + 1;
    const { scale } = written;
    const line: Record<string, unknown> = {
      type: 'batch',
      id: written.id,
      n: batch.firstChange,
      b: batch.buttons.map(([t, index, value]) => [this.#time(t, after), index, value]),
      a: batch.axes.map((row) => {
        const out = row.map((value) => (scale ? Math.round(value * scale) : value));
        out[0] = this.#time(row[0], after);
        return out;
      })
    };
    if (batch.reports && batch.reports.length > 0) {
      line.r = batch.reports.map(({ t, id, data }) => ({
        t: this.#time(t, written.t),
        id,
        data: toHex(data)
      }));
    }
    const timed = (rows: number[][]) =>
      rows.map(([t, ...values]) => [this.#time(t, after), ...values]);
    if (batch.touch && batch.touch.length > 0) line.c = timed(batch.touch);
    if (batch.motion && batch.motion.length > 0) line.m = timed(batch.motion);
    if (batch.capsense && batch.capsense.length > 0) line.k = timed(batch.capsense);
    if (batch.battery) {
      const { t, level, status } = batch.battery;
      line.p = { t: this.#time(t, after), level, status };
    }
    if (batch.playerLights) {
      const { t, lit, flashing } = batch.playerLights;
      line.l = { t: this.#time(t, after), lit, flashing };
    }
    this.#write(line);
  }
}

function scaleOf(source: SourceKind): number | undefined {
  return source === 'gamepad' ? GAMEPAD_SCALE : undefined;
}

function scaleAxis(axis: AxisInfo, scale: number): AxisInfo {
  return {
    ...axis,
    min: Math.round(axis.min * scale),
    max: Math.round(axis.max * scale),
    center: Math.round(axis.center * scale)
  };
}

/** What a device line declares that may not change under one id, as one string. */
function declarationOf(info: DeviceInfo, scale: number | undefined): string {
  const {
    name,
    vendor,
    product,
    bus,
    buttons,
    axes,
    touch,
    motion,
    battery,
    playerLights,
    capsense,
    colours,
    hid,
    keyboard,
    reported
  } = info;
  return JSON.stringify([
    name,
    vendor,
    product,
    bus,
    buttons,
    axes,
    touch,
    motion,
    battery,
    playerLights,
    capsense,
    colours,
    hid,
    keyboard,
    reported,
    scale
  ]);
}

/**
 * A batch as one or more, so that none carries two reports of one id, which a batch line may not:
 * WebHID passes on every report a batch spans. Each part takes the changes, rows and readings up
 * to its last report's time, so every report keeps its own time, and the next part numbers its
 * changes on from the part before.
 */
export function splitByReport(batch: InputBatch): InputBatch[] {
  const reports = batch.reports;
  if (!reports || reports.length < 2) return [batch];
  const cuts: number[] = [];
  let ids = new Set<number>();
  reports.forEach((report, i) => {
    if (ids.has(report.id)) {
      cuts.push(i);
      ids = new Set();
    }
    ids.add(report.id);
  });
  if (cuts.length === 0) return [batch];

  const parts: InputBatch[] = [];
  let firstChange = batch.firstChange;
  const next = { buttons: 0, axes: 0, touch: 0, motion: 0, capsense: 0 };
  /** The items of a list up to `until`, from where the part before stopped. */
  const upTo = <T>(
    list: T[] | undefined,
    key: keyof typeof next,
    at: (item: T) => number,
    until: number
  ): T[] => {
    if (!list) return [];
    const start = next[key];
    let end = start;
    while (end < list.length && at(list[end]) <= until) end++;
    next[key] = end;
    return list.slice(start, end);
  };
  const starts = [0, ...cuts];
  starts.forEach((start, k) => {
    const end = k + 1 < starts.length ? starts[k + 1] : reports.length;
    const last = k + 1 < starts.length;
    const until = last ? reports[end - 1].t : Infinity;
    const part: InputBatch = {
      device: batch.device,
      firstChange,
      buttons: upTo(batch.buttons, 'buttons', (c) => c[0], until),
      axes: upTo(batch.axes, 'axes', (row) => row[0], until),
      reports: reports.slice(start, end)
    };
    const touch = upTo(batch.touch, 'touch', (row) => row[0], until);
    const motion = upTo(batch.motion, 'motion', (row) => row[0], until);
    const capsense = upTo(batch.capsense, 'capsense', (row) => row[0], until);
    if (touch.length > 0) part.touch = touch;
    if (motion.length > 0) part.motion = motion;
    if (capsense.length > 0) part.capsense = capsense;
    if (batch.battery && batch.battery.t <= until && !parts.some((p) => p.battery)) {
      part.battery = batch.battery;
    }
    const lights = batch.playerLights;
    if (lights && lights.t <= until && !parts.some((p) => p.playerLights)) {
      part.playerLights = lights;
    }
    firstChange += part.buttons.length;
    parts.push(part);
  });
  return parts;
}
