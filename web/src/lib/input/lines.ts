// The engine's JSON lines, checked one at a time against every rule in contract.ts. The parser
// knows nothing about Channels or the host, so a recording file can feed it as well as the engine
// source can. It keeps what the rules need to remember: the session, the last seq, and for each
// device its declaration, held buttons, change count and latest times.
//
// An invalid line changes nothing: the parser's state stays as it was before the line, so the
// caller decides what to do next (the engine source attaches again).

import {
  BATTERY_STATUSES,
  BUSES,
  BUTTON_CHANGE_KINDS,
  CAPSENSE,
  EXTRA_SUPPORT,
  WRITE_SUPPORT,
  WRITES,
  LOG_LEVELS,
  NUMBERED_AXIS,
  NUMBERED_BUTTON,
  PROTOCOL,
  PROTOCOL_PATTERN,
  RATE_KINDS,
  REASON_CODES,
  REPORT_RATES,
  STANDARD_AXES,
  STANDARD_BUTTONS,
  STREAMS,
  type AxisInfo,
  type BatteryInfo,
  type ButtonInfo,
  type CapSenseInfo,
  type DeviceMessage,
  type EngineMessage,
  type HidDescription,
  type MotionInfo,
  type PadColours,
  type PlayerLightsInfo,
  type TouchInfo,
  motionValues,
  touchValues
} from './contract';
import { HEX } from './hex';

/** Why a line was passed over. Neither is an error: see `LineParser.parse`. */
export type SkipReason = 'before_hello' | 'unknown_type';

/** Why a line was rejected. `detail` in the result says exactly what was wrong, in English, for
 * logs and tests only. */
export type InvalidReason =
  | 'not_json'
  | 'not_an_object'
  | 'bad_field'
  | 'unknown_major'
  | 'seq_back'
  | 'unknown_device'
  | 'removed_device'
  | 'redeclared'
  | 'out_of_order'
  | 'alternation'
  | 'change_count_behind'
  | 'change_count_ahead';

/**
 * What one line was. `missed` counts the lines lost just before it, from a jump in `seq`; `lost`
 * counts the button changes a `batch` or `device` line says the device made that never arrived,
 * from its `n` being ahead of the changes seen. A batch may only be ahead when lines were lost
 * since the device's last `batch` or `device` line, since button changes are never dropped.
 */
export type LineResult =
  | { kind: 'message'; message: EngineMessage; missed: number; lost: number }
  | { kind: 'skipped'; reason: SkipReason; missed: number }
  | { kind: 'invalid'; reason: InvalidReason; detail: string };

const MAX_REQ = 4294967295;
const MAX_ID16 = 65535;
const MAX_REPORT_ID = 255;
/** An extended usage: the usage page in the high 16 bits, the usage in the low 16. */
const MAX_USAGE = 0xffff_ffff;
/** A logical bound, a signed 32-bit integer. */
const MIN_LOGICAL = -(2 ** 31);
const MAX_LOGICAL = 2 ** 31 - 1;
const OUR_MAJOR = PROTOCOL.split('.')[0];

const BUTTON_IDS: readonly string[] = STANDARD_BUTTONS;
const AXIS_IDS: readonly string[] = STANDARD_AXES;

/** What the parser remembers about a declared device. */
interface Known {
  declaration: DeviceMessage;
  /** For each button by index: 0 released, 1 held, or UNKNOWN after changes were lost. */
  held: Uint8Array;
  /** How many button changes the device has made, as far as the lines have told. */
  count: number;
  /** The earliest time the next button change and the next axis row may carry: one past the
   * declaration's `t` (times are integers, so this is "later than `t`"), then the latest seen. */
  nextChange: number;
  nextRow: number;
  /** The same for raw reports, which may have the declaration's own time. */
  nextReport: number;
  /** The same for touch rows, motion rows, battery readings, player lights readings and touch
   * sensor rows, which are later than it. */
  nextTouch: number;
  nextMotion: number;
  nextBattery: number;
  nextLights: number;
  nextCapSense: number;
  /** How many lines had been missed in all, as of this device's latest batch or device line. */
  missedAt: number;
}

/** A button whose state is unknown: changes were lost, so its next change may be either. */
const UNKNOWN = 2;

/** A number as the protocol writes it: an integer, with no fraction and no exponent. */
const WHOLE = /^-?(0|[1-9][0-9]*)$/;
/** A fraction or an exponent needs a digit followed by a point or an e, so a line without one
 * (most lines) is parsed without the slower reviver that looks at each number's text. */
const MAYBE_NOT_WHOLE = /[0-9][.eE]/;

/**
 * JSON.parse turns `4.0` and `1e3` into integers, which the contract forbids, so a number whose
 * text is not whole becomes NaN, and the check of whichever known field holds it rejects the
 * line. Unknown fields are never checked, so a number there still changes nothing. A JavaScript
 * engine that gives the reviver no source text (older than Chromium 114 or Node 21) cannot tell,
 * and the value is taken as parsed.
 */
function wholeNumbers(_key: string, value: unknown, context?: { source?: string }): unknown {
  return typeof value === 'number' && context?.source !== undefined && !WHOLE.test(context.source)
    ? NaN
    : value;
}

/** Thrown inside the parser only, and turned into an `invalid` result. */
class Rejected extends Error {
  constructor(
    readonly reason: InvalidReason,
    readonly detail: string
  ) {
    super(detail);
  }
}

type Obj = Record<string, unknown>;

function reject(reason: InvalidReason, detail: string): never {
  throw new Rejected(reason, detail);
}

function isObject(value: unknown): value is Obj {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function object(value: unknown, name: string): Obj {
  if (!isObject(value)) reject('bad_field', `${name} is not an object`);
  return value;
}

function array(value: unknown, name: string): unknown[] {
  if (!Array.isArray(value)) reject('bad_field', `${name} is not an array`);
  return value;
}

function integer(value: unknown, name: string, min: number, max = Number.MAX_SAFE_INTEGER): number {
  if (!Number.isSafeInteger(value) || (value as number) < min || (value as number) > max) {
    reject('bad_field', `${name} is not an integer from ${min} to ${max}`);
  }
  return value as number;
}

/** A seq, an id, a time or a change count: a safe integer from 0. */
const count = (value: unknown, name: string) => integer(value, name, 0);
/** A raw axis value, which may be negative. */
const raw = (value: unknown, name: string) => integer(value, name, Number.MIN_SAFE_INTEGER);
const req = (value: unknown, name: string) => integer(value, name, 0, MAX_REQ);

function string(value: unknown, name: string): string {
  if (typeof value !== 'string') reject('bad_field', `${name} is not a string`);
  return value;
}

function boolean(value: unknown, name: string): boolean {
  if (typeof value !== 'boolean') reject('bad_field', `${name} is not a boolean`);
  return value;
}

function oneOf(value: unknown, list: readonly string[], name: string): string {
  if (typeof value !== 'string' || !list.includes(value)) {
    reject('bad_field', `${name} is not one of ${list.join(', ')}`);
  }
  return value;
}

/** An optional field: absent is fine, but present must be valid, and null is not. */
function optional<T>(o: Obj, key: string, check: (value: unknown, name: string) => T): void {
  if (key in o) check(o[key], key);
}

export class LineParser {
  #hello = false;
  #session = '';
  #lastSeq = 0;
  #devices = new Map<number, Known>();
  #removed = new Set<number>();
  /** Every line missed so far, from jumps in `seq`. */
  #missedTotal = 0;
  /** The snapshot the latest hello began, until its ack: which devices it has declared. */
  #snapshot: { req: number; declared: Set<number> } | undefined;

  /**
   * Checks one line, without its LF. Lines before the first `hello` are skipped, since a page can
   * join a stream midway, and so are lines of a type this UI does not know, which a newer minor
   * version may add; their fields are not checked, but their `seq` counts. Unknown fields are
   * ignored everywhere. Each `hello` starts `seq` again: within one session it must still rise,
   * and a new session forgets every device of the old one.
   */
  parse(line: string): LineResult {
    let value: unknown;
    try {
      value = MAYBE_NOT_WHOLE.test(line) ? JSON.parse(line, wholeNumbers) : JSON.parse(line);
    } catch {
      return this.#hello
        ? { kind: 'invalid', reason: 'not_json', detail: 'the line is not JSON' }
        : { kind: 'skipped', reason: 'before_hello', missed: 0 };
    }
    try {
      return this.#parse(value);
    } catch (error) {
      if (error instanceof Rejected) {
        return { kind: 'invalid', reason: error.reason, detail: error.detail };
      }
      throw error;
    }
  }

  #parse(value: unknown): LineResult {
    const isHello = isObject(value) && value.type === 'hello';
    if (!this.#hello && !isHello) return { kind: 'skipped', reason: 'before_hello', missed: 0 };
    if (!isObject(value)) reject('not_an_object', 'the line is not a JSON object');
    if (isHello) return this.#helloLine(value);
    const type = string(value.type, 'type');
    const seq = count(value.seq, 'seq');

    if (seq <= this.#lastSeq) reject('seq_back', `seq ${seq} is not after ${this.#lastSeq}`);
    const missed = seq - this.#lastSeq - 1;
    let lost = 0;
    switch (type) {
      case 'device':
        lost = this.#deviceLine(value, missed);
        break;
      case 'batch':
        lost = this.#batchLine(value, missed);
        break;
      case 'rate':
        this.#known(value.id);
        count(value.t, 't');
        count(value.hz, 'hz');
        oneOf(value.kind, RATE_KINDS, 'kind');
        integer(value.windowUs, 'windowUs', 1);
        break;
      case 'removed': {
        const id = this.#known(value.id);
        count(value.t, 't');
        this.#devices.delete(id);
        this.#removed.add(id);
        break;
      }
      case 'gap': {
        this.#known(value.id);
        const from = count(value.from, 'from');
        const to = count(value.to, 'to');
        if (from > to) reject('out_of_order', `gap from ${from} is after its to ${to}`);
        break;
      }
      case 'log':
        oneOf(value.level, LOG_LEVELS, 'level');
        string(value.message, 'message');
        optional(value, 'code', (v, name) => oneOf(v, REASON_CODES, name));
        break;
      case 'ack':
        this.#ackLine(value);
        break;
      case 'clock':
        req(value.req, 'req');
        count(value.t, 't');
        break;
      case 'keyboard':
        boolean(value.on, 'on');
        break;
      default:
        this.#lastSeq = seq;
        this.#missedTotal += missed;
        return { kind: 'skipped', reason: 'unknown_type', missed };
    }
    this.#lastSeq = seq;
    this.#missedTotal += missed;
    return { kind: 'message', message: value as unknown as EngineMessage, missed, lost };
  }

  #helloLine(value: Obj): LineResult {
    // The protocol comes first, even before `seq`: a new major may change any other field.
    const protocol = string(value.protocol, 'protocol');
    const version = PROTOCOL_PATTERN.exec(protocol);
    if (!version) reject('bad_field', `protocol ${protocol} is not major.minor`);
    if (version[1] !== OUR_MAJOR) {
      reject('unknown_major', `protocol ${protocol} has a major this UI does not know`);
    }
    const seq = count(value.seq, 'seq');
    const helloReq = req(value.req, 'req');
    const session = string(value.session, 'session');
    string(value.engine, 'engine');
    count(value.t, 't');
    boolean(value.keyboard, 'keyboard');

    const sameSession = this.#hello && session === this.#session;
    if (sameSession && seq <= this.#lastSeq) {
      reject('seq_back', `seq ${seq} is not after ${this.#lastSeq} in the same session`);
    }
    if (!sameSession) {
      this.#devices.clear();
      this.#removed.clear();
    }
    this.#hello = true;
    this.#session = session;
    this.#lastSeq = seq;
    this.#snapshot = { req: helloReq, declared: new Set() };
    return { kind: 'message', message: value as unknown as EngineMessage, missed: 0, lost: 0 };
  }

  /** The id of a device that is declared and not removed. */
  #known(value: unknown): number {
    const id = count(value, 'id');
    if (this.#removed.has(id)) reject('removed_device', `device ${id} was removed`);
    if (!this.#devices.has(id)) reject('unknown_device', `device ${id} was never declared`);
    return id;
  }

  #deviceLine(value: Obj, missed: number): number {
    const id = count(value.id, 'id');
    if (this.#removed.has(id)) reject('removed_device', `device ${id} was removed`);
    const t = count(value.t, 't');
    optional(value, 'name', string);
    optional(value, 'vendor', (v, name) => integer(v, name, 0, MAX_ID16));
    optional(value, 'product', (v, name) => integer(v, name, 0, MAX_ID16));
    if ('vendor' in value !== 'product' in value) {
      reject('bad_field', 'vendor and product must both be present, or both absent');
    }
    oneOf(value.bus, BUSES, 'bus');

    const ids = new Set<string>();
    const buttons = array(value.buttons, 'buttons');
    buttons.forEach((b, i) => {
      const button = object(b, `buttons[${i}]`);
      const bid = string(button.id, `buttons[${i}].id`);
      if (!BUTTON_IDS.includes(bid) && !NUMBERED_BUTTON.test(bid)) {
        reject('bad_field', `buttons[${i}].id ${bid} is not a button id`);
      }
      optional(button, 'raw', string);
      if (ids.has(bid)) reject('bad_field', `control id ${bid} is declared twice`);
      ids.add(bid);
    });
    const axes = array(value.axes, 'axes');
    axes.forEach((a, i) => {
      const axis = object(a, `axes[${i}]`);
      const aid = string(axis.id, `axes[${i}].id`);
      if (!AXIS_IDS.includes(aid) && !NUMBERED_AXIS.test(aid)) {
        reject('bad_field', `axes[${i}].id ${aid} is not an axis id`);
      }
      string(axis.raw, `axes[${i}].raw`);
      const min = raw(axis.min, `axes[${i}].min`);
      const max = raw(axis.max, `axes[${i}].max`);
      const center = raw(axis.center, `axes[${i}].center`);
      const inverted = boolean(axis.inverted, `axes[${i}].inverted`);
      optional(axis, 'assumed', (v) => {
        if (v !== true) reject('bad_field', `axes[${i}].assumed is true when present`);
      });
      optional(axis, 'calibrated', (v) => {
        if (v !== true) reject('bad_field', `axes[${i}].calibrated is true when present`);
      });
      if ('assumed' in axis && 'calibrated' in axis) {
        reject('bad_field', `axes[${i}] is not both assumed and calibrated`);
      }
      if (min >= max) reject('bad_field', `axes[${i}] has min ${min} not below max ${max}`);
      if (center < min || center > max) {
        reject('bad_field', `axes[${i}].center ${center} is outside ${min}..${max}`);
      }
      // The centre can never sit at the end SDL calls +1, or the axis could not reach +1 at all.
      if (center === (inverted ? min : max)) {
        reject('bad_field', `axes[${i}].center ${center} is at the axis's +1 end`);
      }
      if (ids.has(aid)) reject('bad_field', `control id ${aid} is declared twice`);
      ids.add(aid);
    });

    optional(value, 'touch', touchInfo);
    optional(value, 'motion', motionInfo);
    optional(value, 'battery', batteryInfo);
    optional(value, 'playerLights', playerLightsInfo);
    optional(value, 'capsense', capSenseInfo);
    optional(value, 'colours', padColours);

    const caps = object(value.caps, 'caps');
    const changes = object(caps.buttonChanges, 'caps.buttonChanges');
    const kind = oneOf(changes.kind, BUTTON_CHANGE_KINDS, 'caps.buttonChanges.kind');
    if (kind === 'sampled') integer(changes.intervalUs, 'caps.buttonChanges.intervalUs', 1);
    oneOf(caps.reportRate, REPORT_RATES, 'caps.reportRate');
    // Each extra is declared exactly when the capabilities say the source reads it.
    for (const extra of EXTRAS) {
      optional(caps, extra, (v, name) => oneOf(v, EXTRA_SUPPORT, `caps.${name}`));
      if ((caps[extra] === 'read') !== extra in value) {
        reject('bad_field', `${extra} is declared only when caps.${extra} is read`);
      }
    }
    for (const write of WRITES)
      optional(caps, write, (v, name) => oneOf(v, WRITE_SUPPORT, `caps.${name}`));

    const state = object(value.state, 'state');
    const held = array(state.held, 'state.held');
    const heldSet = new Uint8Array(buttons.length);
    held.forEach((h, i) => {
      const index = integer(h, `state.held[${i}]`, 0, buttons.length - 1);
      if (heldSet[index]) reject('bad_field', `state.held lists button ${index} twice`);
      heldSet[index] = 1;
    });
    const values = array(state.axes, 'state.axes');
    if (values.length !== axes.length) {
      reject('bad_field', `state.axes has ${values.length} values for ${axes.length} axes`);
    }
    values.forEach((v, i) => raw(v, `state.axes[${i}]`));
    const device = value as unknown as DeviceMessage;
    if ('touch' in state !== 'touch' in value) {
      reject('bad_field', 'state.touch is there exactly when touch is declared');
    }
    if (device.touch) touchRow(state.touch, device.touch, 'state.touch', false);
    if ('motion' in state !== 'motion' in value) {
      reject('bad_field', 'state.motion is there exactly when motion is declared');
    }
    if (device.motion) motionRow(state.motion, device.motion, 'state.motion', false);
    if ('battery' in state !== 'battery' in value) {
      reject('bad_field', 'state.battery is there exactly when a battery is declared');
    }
    if (device.battery) batteryReading(state.battery, device.battery, 'state.battery', false);
    // What the player lights show is there only once the pad has said, so it may be absent.
    if ('playerLights' in state) {
      if (!device.playerLights) {
        reject('bad_field', 'state.playerLights is there only when player lights are declared');
      }
      playerLightsReading(state.playerLights, device.playerLights, 'state.playerLights', false);
    }
    if ('capsense' in state !== 'capsense' in value) {
      reject('bad_field', 'state.capsense is there exactly when touch sensors are declared');
    }
    if (device.capsense) capSenseTouched(state.capsense, device.capsense, 'state.capsense');
    const n = count(value.n, 'n');
    oneOf(value.stream, STREAMS, 'stream');
    optional(value, 'hid', hidDescription);
    optional(value, 'keyboard', (v, name) => {
      if (v !== true) reject('bad_field', `${name} is true when present`);
    });

    const known = this.#devices.get(id);
    if (known) {
      if (!sameDeclaration(known.declaration, device)) {
        reject('redeclared', `device ${id} changed more than its caps, stream, t, state or n`);
      }
      if (n < known.count) {
        reject('change_count_behind', `n ${n} is behind the ${known.count} changes already seen`);
      }
    }
    this.#devices.set(id, {
      declaration: device,
      held: heldSet,
      count: n,
      nextChange: t + 1,
      nextRow: t + 1,
      nextReport: t,
      nextTouch: t + 1,
      nextMotion: t + 1,
      nextBattery: t + 1,
      nextLights: t + 1,
      nextCapSense: t + 1,
      missedAt: this.#missedTotal + missed
    });
    this.#snapshot?.declared.add(id);
    return known ? n - known.count : 0;
  }

  #batchLine(value: Obj, missed: number): number {
    const id = this.#known(value.id);
    const known = this.#devices.get(id)!;
    const n = count(value.n, 'n');
    if (n < known.count) {
      reject('change_count_behind', `n ${n} is behind the ${known.count} changes already seen`);
    }
    const lost = n - known.count;
    const missedAt = this.#missedTotal + missed;
    if (lost > 0 && missedAt === known.missedAt) {
      reject('change_count_ahead', `n ${n} is ahead of the ${known.count} changes seen`);
    }
    const buttonCount = known.held.length;
    const axisCount = known.declaration.axes.length;

    // Checked against a copy, so a line rejected halfway leaves the held state as it was. With
    // changes lost, whether each button is held is unknown until its next change says so.
    const b = array(value.b, 'b');
    const held = b.length > 0 || lost > 0 ? known.held.slice() : known.held;
    if (lost > 0) held.fill(UNKNOWN);
    let nextChange = known.nextChange;
    b.forEach((c, i) => {
      const change = array(c, `b[${i}]`);
      if (change.length !== 3) reject('bad_field', `b[${i}] has ${change.length} items, not 3`);
      const t = count(change[0], `b[${i}][0]`);
      const index = integer(change[1], `b[${i}][1]`, 0, buttonCount - 1);
      const pressed = integer(change[2], `b[${i}][2]`, 0, 1);
      if (t < nextChange) reject('out_of_order', `b[${i}] at ${t} goes back in time`);
      nextChange = t;
      if (held[index] === pressed) {
        reject('alternation', `b[${i}] ${pressed ? 'presses' : 'releases'} button ${index} twice`);
      }
      held[index] = pressed;
    });

    const a = array(value.a, 'a');
    let nextRow = known.nextRow;
    a.forEach((r, i) => {
      const row = array(r, `a[${i}]`);
      if (row.length !== axisCount + 1) {
        reject('bad_field', `a[${i}] has ${row.length} items, not ${axisCount + 1}`);
      }
      const t = count(row[0], `a[${i}][0]`);
      for (let j = 1; j < row.length; j++) raw(row[j], `a[${i}][${j}]`);
      if (t < nextRow) reject('out_of_order', `a[${i}] at ${t} goes back in time`);
      nextRow = t;
    });

    let nextReport = known.nextReport;
    if ('r' in value) {
      const ids = new Set<number>();
      array(value.r, 'r').forEach((x, i) => {
        const report = object(x, `r[${i}]`);
        const t = count(report.t, `r[${i}].t`);
        const rid = integer(report.id, `r[${i}].id`, 0, MAX_REPORT_ID);
        const data = string(report.data, `r[${i}].data`);
        if (!HEX.test(data)) reject('bad_field', `r[${i}].data is not bytes in hexadecimal`);
        if (ids.has(rid)) reject('bad_field', `r[${i}] is report ${rid}'s second in one batch`);
        ids.add(rid);
        if (t < nextReport) reject('out_of_order', `r[${i}] at ${t} goes back in time`);
        nextReport = t;
      });
    }

    const { touch, motion, battery, playerLights, capsense } = known.declaration;
    let nextTouch = known.nextTouch;
    if ('c' in value) {
      if (!touch) reject('bad_field', `c on device ${id}, which declares no touch`);
      array(value.c, 'c').forEach((r, i) => {
        const t = touchRow(r, touch, `c[${i}]`, true);
        if (t < nextTouch) reject('out_of_order', `c[${i}] at ${t} goes back in time`);
        nextTouch = t;
      });
    }
    let nextMotion = known.nextMotion;
    if ('m' in value) {
      if (!motion) reject('bad_field', `m on device ${id}, which declares no motion`);
      array(value.m, 'm').forEach((r, i) => {
        const t = motionRow(r, motion, `m[${i}]`, true);
        if (t < nextMotion) reject('out_of_order', `m[${i}] at ${t} goes back in time`);
        nextMotion = t;
      });
    }
    let nextBattery = known.nextBattery;
    if ('p' in value) {
      if (!battery) reject('bad_field', `p on device ${id}, which declares no battery`);
      const t = batteryReading(value.p, battery, 'p', true);
      if (t < nextBattery) reject('out_of_order', `p at ${t} goes back in time`);
      nextBattery = t;
    }
    let nextLights = known.nextLights;
    if ('l' in value) {
      if (!playerLights) reject('bad_field', `l on device ${id}, which declares no player lights`);
      const t = playerLightsReading(value.l, playerLights, 'l', true);
      if (t < nextLights) reject('out_of_order', `l at ${t} goes back in time`);
      nextLights = t;
    }
    let nextCapSense = known.nextCapSense;
    if ('k' in value) {
      if (!capsense) reject('bad_field', `k on device ${id}, which declares no touch sensors`);
      array(value.k, 'k').forEach((r, i) => {
        const row = array(r, `k[${i}]`);
        if (row.length !== 2) reject('bad_field', `k[${i}] has ${row.length} items, not 2`);
        const t = count(row[0], `k[${i}][0]`);
        capSenseTouched(row[1], capsense, `k[${i}][1]`);
        if (t < nextCapSense) reject('out_of_order', `k[${i}] at ${t} goes back in time`);
        nextCapSense = t;
      });
    }

    known.held = held;
    known.count = n + b.length;
    known.nextChange = nextChange;
    known.nextRow = nextRow;
    known.nextReport = nextReport;
    known.nextTouch = nextTouch;
    known.nextMotion = nextMotion;
    known.nextBattery = nextBattery;
    known.nextLights = nextLights;
    known.nextCapSense = nextCapSense;
    known.missedAt = missedAt;
    return lost;
  }

  #ackLine(value: Obj): void {
    const ackReq = req(value.req, 'req');
    const ok = boolean(value.ok, 'ok');
    const code = oneOf(value.code, REASON_CODES, 'code');
    if (ok !== (code === 'ok')) reject('bad_field', `ok is ${ok} with code ${code}`);

    // The attach's ack ends its snapshot. A device the parser knew that the snapshot did not
    // declare went away while no page was attached, so the engine will never name it again.
    if (this.#snapshot && ackReq === this.#snapshot.req) {
      const { declared } = this.#snapshot;
      for (const id of [...this.#devices.keys()]) {
        if (!declared.has(id)) {
          this.#devices.delete(id);
          this.#removed.add(id);
        }
      }
      this.#snapshot = undefined;
    }
  }
}

const EXTRAS = ['touch', 'motion', 'battery', 'playerLights', 'capsense'] as const;

/** A number of something a device declares, such as a touch surface's contacts: from 1. */
const size = (value: unknown, name: string) => integer(value, name, 1);

/** A touch declaration, whose surfaces, where it gives them, share its contacts evenly. */
function touchInfo(value: unknown, name: string): TouchInfo {
  const touch = object(value, name);
  string(touch.raw, `${name}.raw`);
  const contacts = size(touch.contacts, `${name}.contacts`);
  size(touch.width, `${name}.width`);
  size(touch.height, `${name}.height`);
  optional(touch, 'surfaces', (v) =>
    size(contacts / size(v, `${name}.surfaces`), `${name}.contacts per surface`)
  );
  return touch as unknown as TouchInfo;
}

function motionInfo(value: unknown, name: string): MotionInfo {
  const motion = object(value, name);
  string(motion.raw, `${name}.raw`);
  size(motion.gyroRange, `${name}.gyroRange`);
  size(motion.accelRange, `${name}.accelRange`);
  optional(motion, 'clock', (v, at) => {
    const clock = object(v, `${name}.${at}`);
    size(clock.hz, `${name}.clock.hz`);
    integer(clock.bits, `${name}.clock.bits`, 1, 53);
  });
  return motion as unknown as MotionInfo;
}

function batteryInfo(value: unknown, name: string): BatteryInfo {
  const battery = object(value, name);
  string(battery.raw, `${name}.raw`);
  size(battery.max, `${name}.max`);
  return battery as unknown as BatteryInfo;
}

/** Player lights, of which a pad has from one to eight. */
function playerLightsInfo(value: unknown, name: string): PlayerLightsInfo {
  const lights = object(value, name);
  integer(lights.count, `${name}.count`, 1, 8);
  return lights as unknown as PlayerLightsInfo;
}

/** Touch sensors: at least one of SDL's, each once. */
function capSenseInfo(value: unknown, name: string): CapSenseInfo {
  const capsense = object(value, name);
  string(capsense.raw, `${name}.raw`);
  const sensors = array(capsense.sensors, `${name}.sensors`);
  if (sensors.length === 0) reject('bad_field', `${name}.sensors is empty`);
  sensors.forEach((sensor, i) => {
    const id = oneOf(sensor, CAPSENSE, `${name}.sensors[${i}]`);
    if (sensors.indexOf(id) !== i) reject('bad_field', `${name}.sensors lists ${id} twice`);
  });
  return capsense as unknown as CapSenseInfo;
}

/** The touch sensors touched: a bit for each declared sensor. */
function capSenseTouched(value: unknown, capsense: CapSenseInfo, name: string): void {
  integer(value, name, 0, 2 ** capsense.sensors.length - 1);
}

/** A colour: its red, green and blue, each from 0 to 255. */
function rgb(value: unknown, name: string): void {
  const colour = array(value, name);
  if (colour.length !== 3) reject('bad_field', `${name} has ${colour.length} items, not 3`);
  colour.forEach((c, i) => integer(c, `${name}[${i}]`, 0, 255));
}

/** The colours a pad stores: its body's and its buttons', and its two grips' where given. */
function padColours(value: unknown, name: string): PadColours {
  const colours = object(value, name);
  rgb(colours.body, `${name}.body`);
  rgb(colours.buttons, `${name}.buttons`);
  optional(colours, 'grips', (v, at) => {
    const grips = array(v, `${name}.${at}`);
    if (grips.length !== 2) reject('bad_field', `${name}.grips has ${grips.length} items, not 2`);
    grips.forEach((grip, i) => rgb(grip, `${name}.grips[${i}]`));
  });
  return colours as unknown as PadColours;
}

/** What the player lights show, with its time when `timed`: a bit for each declared light, and
 * none both lit and flashing. */
function playerLightsReading(
  value: unknown,
  lights: PlayerLightsInfo,
  name: string,
  timed: boolean
): number {
  const reading = object(value, name);
  const t = timed ? count(reading.t, `${name}.t`) : 0;
  const most = 2 ** lights.count - 1;
  const lit = integer(reading.lit, `${name}.lit`, 0, most);
  const flashing = integer(reading.flashing, `${name}.flashing`, 0, most);
  if (lit & flashing) reject('bad_field', `${name} has a light both lit and flashing`);
  return t;
}

/** Checks a row of raw values after its time, or with it when `timed`, and returns the time (or
 * 0 without one). */
function rawRow(value: unknown, length: number, name: string, timed: boolean): number[] {
  const row = array(value, name);
  const expected = length + (timed ? 1 : 0);
  if (row.length !== expected)
    reject('bad_field', `${name} has ${row.length} items, not ${expected}`);
  if (timed) count(row[0], `${name}[0]`);
  for (let j = timed ? 1 : 0; j < row.length; j++) raw(row[j], `${name}[${j}]`);
  return row as number[];
}

/** A touch row, whose every contact's id is −1 or a number from 0. */
function touchRow(value: unknown, touch: TouchInfo, name: string, timed: boolean): number {
  const row = rawRow(value, touchValues(touch), name, timed);
  const first = timed ? 1 : 0;
  for (let j = first; j < row.length; j += 3) integer(row[j], `${name}[${j}]`, -1);
  return timed ? row[0] : 0;
}

function motionRow(value: unknown, motion: MotionInfo, name: string, timed: boolean): number {
  const row = rawRow(value, motionValues(motion), name, timed);
  return timed ? row[0] : 0;
}

/** A battery's reading, with its time when `timed`, whose level is within the declared range. */
function batteryReading(
  value: unknown,
  battery: BatteryInfo,
  name: string,
  timed: boolean
): number {
  const reading = object(value, name);
  const t = timed ? count(reading.t, `${name}.t`) : 0;
  integer(reading.level, `${name}.level`, 0, battery.max);
  oneOf(reading.status, BATTERY_STATUSES, `${name}.status`);
  return t;
}

/** A HID device's report descriptor, as `HidDescription` gives it. */
function hidDescription(value: unknown, name: string): HidDescription {
  const hid = object(value, name);
  string(hid.productName, `${name}.productName`);
  array(hid.collections, `${name}.collections`).forEach((c, i) => {
    const at = `${name}.collections[${i}]`;
    const collection = object(c, at);
    integer(collection.usagePage, `${at}.usagePage`, 0, MAX_ID16);
    integer(collection.usage, `${at}.usage`, 0, MAX_ID16);
    array(collection.inputReports, `${at}.inputReports`).forEach((r, j) => {
      const report = array(r, `${at}.inputReports[${j}]`);
      if (report.length !== 2) {
        reject('bad_field', `${at}.inputReports[${j}] has ${report.length} items, not 2`);
      }
      integer(report[0], `${at}.inputReports[${j}][0]`, 0, MAX_REPORT_ID);
      count(report[1], `${at}.inputReports[${j}][1]`);
    });
    optional(collection, 'items', (v, name) =>
      array(v, `${at}.${name}`).forEach((item, j) => hidItem(item, `${at}.items[${j}]`))
    );
  });
  return hid as unknown as HidDescription;
}

/** One item of a HID device's input reports, as `HidItem` gives it: its usages listed, or a
 * range, never both. */
function hidItem(value: unknown, name: string): void {
  const item = object(value, name);
  integer(item.reportId, `${name}.reportId`, 0, MAX_REPORT_ID);
  count(item.reportSize, `${name}.reportSize`);
  count(item.reportCount, `${name}.reportCount`);
  const usage = (v: unknown, at: string) => integer(v, at, 0, MAX_USAGE);
  optional(item, 'usages', (v, at) =>
    array(v, `${name}.${at}`).forEach((u, i) => usage(u, `${name}.${at}[${i}]`))
  );
  optional(item, 'usageMinimum', (v, at) => usage(v, `${name}.${at}`));
  optional(item, 'usageMaximum', (v, at) => usage(v, `${name}.${at}`));
  const range = 'usageMinimum' in item;
  if (range !== 'usageMaximum' in item || (range && 'usages' in item)) {
    reject('bad_field', `${name} gives its usages as a list or a range, not both or half of one`);
  }
  integer(item.logicalMinimum, `${name}.logicalMinimum`, MIN_LOGICAL, MAX_LOGICAL);
  integer(item.logicalMaximum, `${name}.logicalMaximum`, MIN_LOGICAL, MAX_LOGICAL);
  for (const flag of ['isConstant', 'isArray', 'isAbsolute', 'hasNull']) {
    boolean(item[flag], `${name}.${flag}`);
  }
}

/** Whether two declarations of one id agree on everything but caps, stream, t, state and n. */
function sameDeclaration(a: DeviceMessage, b: DeviceMessage): boolean {
  return (
    a.name === b.name &&
    a.vendor === b.vendor &&
    a.product === b.product &&
    a.bus === b.bus &&
    a.buttons.length === b.buttons.length &&
    a.buttons.every((button, i) => sameButton(button, b.buttons[i])) &&
    a.axes.length === b.axes.length &&
    a.axes.every((axis, i) => sameAxis(axis, b.axes[i])) &&
    sameHid(a.hid, b.hid) &&
    a.keyboard === b.keyboard &&
    sameJson(a.touch, b.touch) &&
    sameJson(a.motion, b.motion) &&
    sameJson(a.battery, b.battery) &&
    sameJson(a.playerLights, b.playerLights) &&
    sameJson(a.capsense, b.capsense) &&
    sameJson(a.colours, b.colours)
  );
}

/** Whether two small declarations of plain values are the same, key order aside, and absent
 * only when both are. Lists, such as a pad's colours and a HID device's items, are compared item
 * by item, in order, since two lines parsed apart never share one. */
function sameJson(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, i) => sameJson(item, b[i]));
  }
  if (!isObject(a) || !isObject(b)) return a === b;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => sameJson(a[key], b[key]));
}

function sameButton(a: ButtonInfo, b: ButtonInfo): boolean {
  return a.id === b.id && a.raw === b.raw;
}

function sameAxis(a: AxisInfo, b: AxisInfo): boolean {
  return (
    a.id === b.id &&
    a.raw === b.raw &&
    a.min === b.min &&
    a.max === b.max &&
    a.center === b.center &&
    a.inverted === b.inverted &&
    a.assumed === b.assumed &&
    a.calibrated === b.calibrated
  );
}

function sameHid(a: HidDescription | undefined, b: HidDescription | undefined): boolean {
  if (!a || !b) return a === b;
  return (
    a.productName === b.productName &&
    a.collections.length === b.collections.length &&
    a.collections.every((c, i) => {
      const d = b.collections[i];
      return (
        c.usagePage === d.usagePage &&
        c.usage === d.usage &&
        c.inputReports.length === d.inputReports.length &&
        c.inputReports.every(([id, bytes], j) => {
          const [otherId, otherBytes] = d.inputReports[j];
          return id === otherId && bytes === otherBytes;
        }) &&
        sameJson(c.items, d.items)
      );
    })
  );
}
