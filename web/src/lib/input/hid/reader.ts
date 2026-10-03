// The WebHID reader: opens every approved controller, turns its input reports into the contract's
// devices, button changes, axis rows and report rates, and feeds them to a sink. It runs in a
// dedicated worker where the browser gives workers WebHID, and on the page where it does not; it
// is the same code in both, and knows nothing about which. See docs/plan.md, WebHID: opt-in, pad
// by pad.
//
// A decoded pad is declared on its first report, whose format sets its controls and bus: its
// model decoder's, or the one its own report descriptor makes (generic.ts). A device neither
// decodes is declared when it opens, with no controls, so its report rate and raw reports still
// show. Only controllers are opened: what the pickers could have listed, though Chrome's approval
// may cover a device's other interfaces too. Every report is counted and passed on as it came;
// nothing is thinned, touch and motion rows included.
//
// A Sony pad's motion is calibrated by its own calibration report (calibration.ts): read as the
// pad opens over USB, where reading it switches nothing, and over Bluetooth only with the switch
// to the full report the player asks for (`enhance`), or once something else has switched the pad.
//
// A model that sends its full report only once a host has shaken hands with it, as the Switch Pro
// Controller does, is shaken hands with as it opens (switchpro-handshake.ts): every report goes to
// the handshake until it ends, the pad is declared on its first report after, with the stick and
// motion calibration the handshake read, and one that sent nothing through it is declared with no
// controls. See docs/plan.md, Nintendo's handshake.

import {
  BATTERY_STATUSES,
  deviceKey,
  type AxisRow,
  type BatteryReading,
  type BatteryState,
  type Bus,
  type ButtonChange,
  type Capabilities,
  type DeviceId,
  type DeviceInfo,
  type DeviceState,
  type ExtraSupport,
  type HidDescription,
  type HidItem,
  type InputBatch,
  type InputSink,
  type Micros,
  type MotionRow,
  type RawReport,
  type TouchRow,
  type WriteSupport,
  motionValues,
  touchValues
} from '../contract';
import { calibrate, readCalibration, type Calibration } from './calibration';
import { decoderOf, isController } from './decoders';
import {
  TRIGGER_EFFECT_LENGTH,
  TRIGGER_OFF,
  formatOf,
  sameControls,
  type Handshake,
  type OutputPart,
  type OutputState,
  type OutputWrite,
  type PadModel,
  type ReportFormat
} from './formats';
import type {
  HID,
  HIDCollectionInfo,
  HIDConnectionEvent,
  HIDDevice,
  HIDInputReportEvent
} from './webhid-types';

/** What the reader measures for a pad in `format`: every change and every report, and the
 * extras the format carries, or will once the pad is switched out of a reduced report. */
function capabilities(model: PadModel | undefined, format: ReportFormat | undefined): Capabilities {
  const support = (extra: 'touch' | 'motion' | 'battery'): ExtraSupport => {
    if (format?.[extra]) return 'read';
    if (format?.reduced && model?.formats.some((other) => other[extra])) return 'after_switch';
    return 'none';
  };
  return {
    buttonChanges: { kind: 'complete' },
    reportRate: 'reports',
    touch: support('touch'),
    motion: support('motion'),
    battery: support('battery')
  };
}

/** A pad's touch and motion values and its battery's level and status index, as `readExtras`
 * fills them, each sized for what its format declares. */
interface Extras {
  touch: Float64Array;
  motion: Float64Array;
  battery: Int32Array;
}

function extrasFor(format: ReportFormat | undefined): Extras {
  return {
    touch: new Float64Array(format?.touch ? touchValues(format.touch) : 0),
    motion: new Float64Array(format?.motion ? motionValues(format.motion) : 0),
    battery: new Int32Array(format?.battery ? 2 : 0)
  };
}

function batteryState(battery: Int32Array): BatteryState {
  return { level: battery[0], status: BATTERY_STATUSES[battery[1]] };
}

function differs(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return true;
  return false;
}

/** A batch goes once it spans this long, unless a button change sent it sooner. */
const BATCH_US = 16_000;
/** How long a batch waits for the next report before it goes anyway, in milliseconds. */
const BATCH_WAIT_MS = 16;
/** How often each device's report rate is sent, in milliseconds. A pad declared since the last
 * one waits for the next unless its window is half of this, so no rate covers a sliver. */
const RATE_MS = 1000;
const SHORTEST_RATE_US = (RATE_MS * 1000) / 2;
/** How long a pad that reports continuously may send nothing before it is taken as gone. Checked
 * with the rates, so it goes within two seconds of its last report. */
const SILENT_US = 1_000_000;

/** How long a feature report may take to come before the reader goes on without it, and how long
 * each step of a switch to the full report waits for that report, in milliseconds. */
const FEATURE_WAIT_MS = 1000;
const SWITCH_WAIT_MS = 1000;

/** How a switch to a pad's full report went: whether the pad sends it now, and, where padbench
 * saw it come, what it came after: a feature report read, or the output report that sets nothing,
 * each by its id. */
export interface SwitchResult {
  full: boolean;
  after?: { kind: 'feature' | 'output'; id: number };
}

export interface ReaderOptions {
  /** Added to this thread's clock to give page time, in milliseconds: the worker's time origin
   * minus the page's, and 0 on the page itself. */
  offsetMs?: number;
  /** The number of the first device id, `webhid:<n>`, so that a reader started after another,
   * in a new worker or on the page, never reuses an id. */
  firstId?: number;
}

interface Pending {
  firstChange: number;
  start: Micros;
  buttons: ButtonChange[];
  axes: AxisRow[];
  reports: RawReport[];
  touch: TouchRow[];
  motion: MotionRow[];
  battery: BatteryReading | undefined;
}

interface Pad {
  id: DeviceId;
  device: HIDDevice;
  /** What WebHID reported of its descriptor, for its details. */
  hid: HidDescription;
  model: PadModel | undefined;
  /** The bus its descriptor gives, when it gives one. */
  bus: Bus | undefined;
  /** The format its reports are in, once one has come. */
  format: ReportFormat | undefined;
  /** Whether the sink has it: from its first decoded report, or from opening without a decoder. */
  connected: boolean;
  /** The time of its latest declared state: every button change and axis row after it is later. */
  stateT: Micros;
  /** What was last delivered: each button, 1 held, and each axis's raw value. */
  held: Uint8Array;
  values: Int32Array;
  /** Where a report is read into before it is compared with what was delivered. */
  buttons: Uint8Array;
  axes: Int32Array;
  /** Its touch, motion and battery as last delivered, and where a report's are read into. */
  extras: Extras;
  reading: Extras;
  changeCount: number;
  batch: Pending | undefined;
  timer: ReturnType<typeof setTimeout> | undefined;
  /** Reports since `since`, for the report rate. */
  reports: number;
  since: Micros;
  /** The time of its latest report, to notice a pad that reports continuously going silent. */
  lastReport: Micros;
  /** What it has been written: whether its firmware takes the newer way of rumbling, once
   * asked; the output reports written, which a Bluetooth report counts; each write after the one
   * before; what padbench has set on it, and whether its light bar has been handed over; whether
   * its motors may be running, from when a rumble is queued until a stop is; and the timer that
   * stops them. */
  newerRumble: boolean | undefined;
  written: number;
  writing: Promise<unknown>;
  output: OutputState;
  lightReady: boolean;
  rumbling: boolean;
  rumbleStop: ReturnType<typeof setTimeout> | undefined;
  /** Its motion sensors' calibration, once read and found sound; whether it has been asked for,
   * so it is read once; and whether its next report declares it again, with its motion now
   * calibrated. */
  calibration: Calibration | undefined;
  calibrationAsked: boolean;
  redeclare: boolean;
  /** What waits for it to send its full report: a switch under way. */
  waiting: Set<(full: boolean) => void>;
  /** Its handshake, where its model has one; the timer that takes it on; and whether the pad sent
   * anything while it ran. */
  handshake: Handshake | undefined;
  shaking: ReturnType<typeof setTimeout> | undefined;
  heard: boolean;
}

/** Each input report a descriptor declares, by id (0 for a device that numbers none), with its
 * length in bytes after the id, summed over the top-level collections, whose reports Chromium
 * gives every item of their child collections too; or each output report, with `output`. */
export function declaredReports(
  collections: readonly HIDCollectionInfo[],
  output = false
): Map<number, number> {
  const bits = new Map<number, number>();
  for (const collection of collections) {
    for (const report of (output ? collection.outputReports : collection.inputReports) ?? []) {
      const id = report.reportId ?? 0;
      let size = bits.get(id) ?? 0;
      for (const item of report.items ?? [])
        size += (item.reportSize ?? 0) * (item.reportCount ?? 0);
      bits.set(id, size);
    }
  }
  return new Map([...bits].map(([id, size]) => [id, Math.ceil(size / 8)]));
}

/** Every item of a top-level collection's input reports, report by report, as the contract
 * keeps them. */
function itemsOf(collection: HIDCollectionInfo): HidItem[] {
  return (collection.inputReports ?? []).flatMap((report) =>
    (report.items ?? []).map((item): HidItem => ({
      reportId: report.reportId ?? 0,
      reportSize: item.reportSize ?? 0,
      reportCount: item.reportCount ?? 0,
      ...(item.usages && item.usages.length > 0 && { usages: [...item.usages] }),
      ...(item.usageMinimum !== undefined &&
        item.usageMaximum !== undefined && {
          usageMinimum: item.usageMinimum,
          usageMaximum: item.usageMaximum
        }),
      logicalMinimum: item.logicalMinimum ?? 0,
      logicalMaximum: item.logicalMaximum ?? 0,
      isConstant: item.isConstant ?? false,
      isArray: item.isArray ?? false,
      isAbsolute: item.isAbsolute ?? true,
      hasNull: item.hasNull ?? false
    }))
  );
}

/** What WebHID reported about a device, for its details line and the decoder its descriptor
 * makes. */
function reported(device: HIDDevice): HidDescription {
  return {
    productName: device.productName,
    collections: device.collections.map((collection) => ({
      usagePage: collection.usagePage ?? 0,
      usage: collection.usage ?? 0,
      inputReports: [...declaredReports([collection])],
      items: itemsOf(collection)
    }))
  };
}

export class HidReader {
  readonly #hid: HID;
  readonly #sink: InputSink;
  readonly #offsetMs: number;
  readonly #pads = new Map<HIDDevice, Pad>();
  #counter = 0;
  #stopped = false;
  #rateTimer: ReturnType<typeof setInterval> | undefined;

  constructor(hid: HID, sink: InputSink, options: ReaderOptions = {}) {
    this.#hid = hid;
    this.#sink = sink;
    this.#offsetMs = options.offsetMs ?? 0;
    this.#counter = options.firstId ?? 0;
  }

  start(): void {
    this.#sink.status('webhid', 'starting');
    this.#hid.addEventListener('connect', this.#onConnect);
    this.#hid.addEventListener('disconnect', this.#onDisconnect);
    this.#rateTimer = setInterval(this.#sendRates, RATE_MS);
    this.#hid.getDevices().then(
      (devices) => {
        if (this.#stopped) return;
        this.#sink.status('webhid', 'live');
        for (const device of devices) void this.#open(device);
      },
      // A permissions policy can forbid WebHID in a frame.
      () => this.#sink.status('webhid', 'unavailable')
    );
  }

  /** Opens any device approved since, such as the ones the page's picker just returned. */
  rescan(): void {
    if (this.#stopped) return;
    this.#hid.getDevices().then(
      (devices) => devices.forEach((device) => void this.#open(device)),
      () => {}
    );
  }

  /**
   * Forgets a device's approval, so it is not opened again, and disconnects it. Chrome may hold
   * one approval for several of a device's interfaces, and closes them all without a
   * `disconnect`, so any other pad the approvals no longer cover is disconnected too.
   */
  async forget(id: DeviceId): Promise<void> {
    const pad = this.#byId(id);
    if (!pad) return;
    this.#remove(pad, this.#now());
    // Forgotten after any write, the stop of a rumble among them.
    await pad.writing;
    await pad.device.forget().catch(() => {});
    let approved: Set<HIDDevice>;
    try {
      approved = new Set(await this.#hid.getDevices());
    } catch {
      return;
    }
    for (const other of [...this.#pads.values()]) {
      if (!approved.has(other.device)) this.#remove(other, this.#now());
    }
  }

  /**
   * Rumbles a pad, both motors from 0 to 1, for `durationMs`, and stops it after; a later rumble
   * replaces the one going on, and 0 and 0 stop it at once. Resolves with whether the pad took the
   * first report. On a Bluetooth Sony pad in its reduced mode the report also switches it to its
   * full one until it is turned off, so the page asks only after the warning, as it does before
   * every write below.
   */
  async rumble(id: DeviceId, strong: number, weak: number, durationMs: number): Promise<boolean> {
    const pad = this.#byId(id);
    if (!pad || this.#writes(pad, pad.format, 'motors') === 'none') return false;
    const firmware = pad.model?.output?.firmware;
    if (pad.newerRumble === undefined) {
      // Asked once, before the first rumble, over USB where reading it changes nothing, and over
      // Bluetooth where the write that follows switches the pad anyway.
      const report =
        firmware && (await pad.device.receiveFeatureReport(firmware.id).catch(() => {}));
      pad.newerRumble = (report && firmware.newer(report)) ?? true;
    }
    // Gone while its firmware was asked.
    if (this.#pads.get(pad.device) !== pad) return false;
    clearTimeout(pad.rumbleStop);
    pad.rumbleStop = undefined;
    const level = (value: number) => Math.round(Math.min(1, Math.max(0, value)) * 255);
    pad.output.motors = [level(strong), level(weak)];
    const write = this.#write(pad, ['motors']);
    // The stop is due from when the rumble is queued, whether or not it takes, so a rumble going
    // on still stops when one replacing it fails, and a pad removed while the write is under way
    // is stopped after it.
    if (strong > 0 || weak > 0) {
      pad.rumbling = true;
      pad.rumbleStop = setTimeout(() => this.#stopRumble(pad), durationMs);
    } else pad.rumbling = false;
    return write;
  }

  /**
   * Sets a pad's light bar, red, green and blue from 0 to 255, and its player lights, a bit each
   * from the left, each where given and the pad has it, and resolves with whether the pad took
   * them. They stay as set until set again, and the reader puts them out when it lets the pad go.
   */
  setLights(id: DeviceId, lights: Pick<OutputState, 'light' | 'players'>): Promise<boolean> {
    const pad = this.#byId(id);
    if (!pad) return Promise.resolve(false);
    const parts: OutputPart[] = [];
    if (lights.light && this.#writes(pad, pad.format, 'light') !== 'none') parts.push('light');
    if (lights.players !== undefined && this.#writes(pad, pad.format, 'players') !== 'none') {
      parts.push('players');
    }
    if (parts.length === 0) return Promise.resolve(false);
    if (pad.model?.output?.sets.setup && !pad.lightReady) {
      pad.lightReady = true;
      void this.#write(pad, ['setup']);
    }
    if (parts.includes('light')) pad.output.light = lights.light;
    if (parts.includes('players')) pad.output.players = lights.players;
    return this.#write(pad, parts);
  }

  /**
   * Sets the effect on a pad's left trigger, its right, or both, each as its eleven bytes
   * (model/trigger-effects.ts), and resolves with whether the pad took them. They stay until set
   * again, and the reader sets them off when it lets the pad go.
   */
  setTriggers(id: DeviceId, effects: Pick<OutputState, 'left' | 'right'>): Promise<boolean> {
    const pad = this.#byId(id);
    if (!pad || this.#writes(pad, pad.format, 'triggers') === 'none') {
      return Promise.resolve(false);
    }
    const parts: OutputPart[] = [];
    for (const side of ['left', 'right'] as const) {
      const effect = effects[side];
      if (effect?.length !== TRIGGER_EFFECT_LENGTH) continue;
      pad.output[side] = effect;
      parts.push(side);
    }
    return parts.length > 0 ? this.#write(pad, parts) : Promise.resolve(false);
  }

  /** Whether the reader can write a part of a pad's output report, as its capabilities say. */
  #writes(
    pad: Pad,
    format: ReportFormat | undefined,
    part: 'motors' | 'light' | 'players' | 'triggers'
  ): WriteSupport {
    const output = pad.model?.output;
    const bus = format?.bus ?? pad.bus;
    const id = output && bus ? output.reportId(bus) : undefined;
    if (id === undefined || !declaredReports(pad.device.collections, true).has(id)) return 'none';
    if (part !== 'motors' && !output!.sets[part]) return 'none';
    return format?.reduced ? 'after_switch' : 'write';
  }

  /** Writes the output report that sets `parts` of what padbench has set on a pad, after any
   * write before it. */
  #write(pad: Pad, parts: readonly OutputPart[]): Promise<boolean> {
    const output = pad.model?.output;
    const bus = pad.format?.bus ?? pad.bus;
    const id = output && bus ? output.reportId(bus) : undefined;
    const length =
      id === undefined ? undefined : declaredReports(pad.device.collections, true).get(id);
    const data =
      output && bus && id !== undefined && length !== undefined
        ? output.report(bus, pad.output, parts, pad.newerRumble ?? true, pad.written, length)
        : undefined;
    if (!data) return Promise.resolve(false);
    pad.written++;
    return this.#send(pad, { id: id!, data });
  }

  /** Writes an output report to a pad, after any write before it, and resolves with whether the
   * pad took it. */
  #send(pad: Pad, { id, data }: OutputWrite): Promise<boolean> {
    const write = pad.writing
      .then(() => pad.device.sendReport(id, data))
      .then(
        () => true,
        () => false
      );
    pad.writing = write;
    return write;
  }

  /**
   * Takes a pad's handshake as far as it goes now: writes each report it asks for, and asks again
   * when it says. Once it is done, the pad's sticks are declared with the calibration it read, its
   * motion calibrated, and a pad that sent nothing through it is declared with no controls.
   */
  #shake(pad: Pad): void {
    const handshake = pad.handshake;
    if (!handshake || handshake.done || this.#pads.get(pad.device) !== pad) return;
    clearTimeout(pad.shaking);
    pad.shaking = undefined;
    const t = this.#now();
    while (!handshake.done) {
      const { write, wake } = handshake.advance(t);
      if (write) void this.#send(pad, write);
      else if (wake !== undefined) {
        pad.shaking = setTimeout(() => this.#shake(pad), (wake - t) / 1000);
        return;
      } else break;
    }
    if (handshake.sticks && pad.model?.calibrate) pad.model = pad.model.calibrate(handshake.sticks);
    pad.calibration = handshake.motion;
    pad.calibrationAsked = true;
    if (!pad.heard) this.#declare(pad, undefined, t);
  }

  /** Stops a pad's motors, if a rumble is going on. */
  #stopRumble(pad: Pad): void {
    if (!pad.rumbling) return;
    clearTimeout(pad.rumbleStop);
    pad.rumbleStop = undefined;
    pad.rumbling = false;
    pad.output.motors = [0, 0];
    void this.#write(pad, ['motors']);
  }

  /** Stops a pad's motors, sets its triggers off and puts its lights out, where padbench set
   * them, as the reader lets it go. */
  #putBack(pad: Pad): void {
    this.#stopRumble(pad);
    const parts: OutputPart[] = [];
    const { output } = pad;
    if (output.light) {
      output.light = [0, 0, 0];
      parts.push('light');
    }
    if (output.players) {
      output.players = 0;
      parts.push('players');
    }
    for (const side of ['left', 'right'] as const) {
      if (!output[side] || output[side][0] === TRIGGER_OFF[0]) continue;
      output[side] = TRIGGER_OFF;
      parts.push(side);
    }
    if (parts.length > 0) void this.#write(pad, parts);
  }

  /**
   * Switches a Bluetooth Sony pad in its reduced mode to its full report, which lasts until it is
   * powered off; only ever when the user asked, after the warning. It reads the pad's calibration,
   * which motion needs anyway and which WebHID tools switch a DualSense with, and gives the full
   * report a second to come. Should it not, it goes on as SDL does, a second for each: the feature
   * reports SDL notes switch the pad, then an output report that sets nothing. Never the pairing
   * report, which holds the pad's Bluetooth address. Resolves with whether the full report came,
   * and after which step.
   */
  async enhance(id: DeviceId): Promise<SwitchResult> {
    const pad = this.#byId(id);
    const model = pad?.model;
    if (!pad || !model || !pad.format) return { full: false };
    if (!pad.format.reduced) return { full: true };
    const bus = pad.format.bus;
    const steps: { after: NonNullable<SwitchResult['after']>; run: () => Promise<unknown> }[] = [];
    const calibration = model.calibration?.(bus);
    if (calibration) {
      steps.push({
        after: { kind: 'feature', id: calibration.id },
        run: () => this.#calibrate(pad)
      });
    }
    for (const report of model.switchReads ?? []) {
      steps.push({
        after: { kind: 'feature', id: report },
        run: () => this.#switchRead(pad, report)
      });
    }
    const output = model.output?.reportId(bus);
    if (output !== undefined) {
      steps.push({ after: { kind: 'output', id: output }, run: () => this.#write(pad, []) });
    }
    for (const { after, run } of steps) {
      await run();
      if (await this.#fullWithin(pad, SWITCH_WAIT_MS)) return { full: true, after };
      if (this.#pads.get(pad.device) !== pad || !pad.connected) break;
    }
    return { full: false };
  }

  /** Reads a feature report as a step of the switch. The firmware's, the DualSense's, also says
   * which way of rumbling it takes, which the first rumble would otherwise ask. */
  async #switchRead(pad: Pad, id: number): Promise<void> {
    const report = await this.#readFeature(pad, id);
    const firmware = pad.model?.output?.firmware;
    if (report && firmware?.id === id && pad.newerRumble === undefined) {
      pad.newerRumble = firmware.newer(report) ?? true;
    }
  }

  /** Resolves with whether a pad sends its full report within `ms`, or already does. */
  #fullWithin(pad: Pad, ms: number): Promise<boolean> {
    if (pad.format && !pad.format.reduced) return Promise.resolve(true);
    if (this.#pads.get(pad.device) !== pad || !pad.connected) return Promise.resolve(false);
    return new Promise((resolve) => {
      const done = (full: boolean) => {
        clearTimeout(timer);
        pad.waiting.delete(done);
        resolve(full);
      };
      const timer = setTimeout(() => done(false), ms);
      pad.waiting.add(done);
    });
  }

  /** Reads a feature report, or gives undefined where the pad refuses it or takes longer than
   * FEATURE_WAIT_MS. */
  #readFeature(pad: Pad, id: number): Promise<DataView | undefined> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(undefined), FEATURE_WAIT_MS);
      pad.device.receiveFeatureReport(id).then(
        (report) => {
          clearTimeout(timer);
          resolve(report);
        },
        () => {
          clearTimeout(timer);
          resolve(undefined);
        }
      );
    });
  }

  /**
   * Reads a pad's calibration on the bus it is on, where its model keeps one, and keeps it if it
   * is sound. Over Bluetooth that may switch the pad, so only with the switch, or once the pad is
   * switched already. A pad declared with motion is declared again on its next report.
   */
  async #calibrate(pad: Pad): Promise<void> {
    pad.calibrationAsked = true;
    const bus = pad.format?.bus ?? pad.bus;
    const where = bus && pad.model?.calibration?.(bus);
    const motion = pad.model?.formats.find((f) => f.bus === bus && f.motion)?.motion;
    if (!where || !motion) return;
    const report = await this.#readFeature(pad, where.id);
    if (!report || pad.calibration) return;
    pad.calibration = readCalibration(report, where.id, where.order, motion, bus === 'bluetooth');
    if (pad.calibration && pad.connected && pad.format?.motion) pad.redeclare = true;
  }

  /** Stops reading, and resolves once every pad is closed, after any write, those that put back
   * what padbench set among them. */
  stop(): Promise<void> {
    if (this.#stopped) return Promise.resolve();
    this.#stopped = true;
    clearInterval(this.#rateTimer);
    this.#hid.removeEventListener('connect', this.#onConnect);
    this.#hid.removeEventListener('disconnect', this.#onDisconnect);
    const t = this.#now();
    const closed = [...this.#pads.values()].map((pad) => {
      this.#remove(pad, t);
      return pad.writing.then(() => pad.device.close()).catch(() => {});
    });
    return Promise.all(closed).then(() => {});
  }

  #now(): Micros {
    return Math.round((performance.now() + this.#offsetMs) * 1000);
  }

  #byId(id: DeviceId): Pad | undefined {
    for (const pad of this.#pads.values()) if (pad.id === id) return pad;
    return undefined;
  }

  #onConnect = (event: Event): void => {
    void this.#open((event as HIDConnectionEvent).device);
  };

  #onDisconnect = (event: Event): void => {
    const pad = this.#pads.get((event as HIDConnectionEvent).device);
    if (pad) this.#remove(pad, this.#now());
  };

  async #open(device: HIDDevice): Promise<void> {
    if (this.#stopped || this.#pads.has(device) || !isController(device)) return;
    const hid = reported(device);
    const model = decoderOf({ vendor: device.vendorId, product: device.productId, hid });
    const pad: Pad = {
      id: `webhid:${this.#counter++}`,
      device,
      hid,
      model,
      bus: model?.busOf(declaredReports(device.collections)),
      format: undefined,
      connected: false,
      stateT: -Infinity,
      held: new Uint8Array(0),
      values: new Int32Array(0),
      buttons: new Uint8Array(0),
      axes: new Int32Array(0),
      extras: extrasFor(undefined),
      reading: extrasFor(undefined),
      changeCount: 0,
      batch: undefined,
      timer: undefined,
      reports: 0,
      since: 0,
      lastReport: 0,
      newerRumble: undefined,
      written: 0,
      writing: Promise.resolve(),
      output: {},
      lightReady: false,
      rumbling: false,
      rumbleStop: undefined,
      calibration: undefined,
      calibrationAsked: false,
      redeclare: false,
      waiting: new Set(),
      handshake: undefined,
      shaking: undefined,
      heard: false
    };
    // Taken before the open, so a second call for the same device, from a connect event and a
    // rescan at once, finds it.
    this.#pads.set(device, pad);
    try {
      if (!device.opened) await device.open();
    } catch {
      // Another program may hold it, or the browser refused; it is not read.
      if (this.#pads.get(device) === pad) this.#pads.delete(device);
      return;
    }
    // Over USB its calibration is read before its first report, so it is declared calibrated.
    if (pad.bus === 'usb' && this.#pads.get(device) === pad) await this.#calibrate(pad);
    if (this.#pads.get(device) !== pad) {
      // Stopped while it opened; a device that was forgotten or unplugged is closed already.
      if (this.#stopped) device.close().catch(() => {});
      return;
    }
    device.addEventListener('inputreport', this.#onReport);
    if (model?.handshake) {
      pad.handshake = model.handshake(
        pad.bus ?? 'unknown',
        declaredReports(device.collections, true)
      );
      this.#shake(pad);
    } else if (!model) this.#declare(pad, undefined, this.#now());
  }

  /** Declares a pad to the sink in `format`, or with no controls, as its state at `t`: what was
   * just read into `pad.buttons` and `pad.axes`. A pad already declared is `changed`. */
  #declare(pad: Pad, format: ReportFormat | undefined, t: Micros): void {
    const { device } = pad;
    const name = device.productName.trim();
    const info: DeviceInfo = {
      id: pad.id,
      source: 'webhid',
      key: deviceKey(device.vendorId, device.productId, name),
      vendor: device.vendorId,
      product: device.productId,
      bus: format?.bus ?? pad.bus ?? 'unknown',
      buttons: format?.buttons ?? [],
      axes: format?.axes ?? [],
      capabilities: {
        ...capabilities(pad.model, format),
        rumble: this.#writes(pad, format, 'motors'),
        light: this.#writes(pad, format, 'light'),
        players: this.#writes(pad, format, 'players'),
        triggers: this.#writes(pad, format, 'triggers')
      },
      hid: pad.hid
    };
    if (name) info.name = name;
    if (format?.touch) info.touch = format.touch;
    if (format?.motion) {
      info.motion = pad.calibration ? { ...format.motion, calibrated: true } : format.motion;
    }
    if (format?.battery) info.battery = format.battery;
    pad.format = format;
    pad.redeclare = false;
    pad.held = pad.buttons.slice();
    pad.values = pad.axes.slice();
    const { touch, motion, battery } = pad.reading;
    pad.extras = { touch: touch.slice(), motion: motion.slice(), battery: battery.slice() };
    const held: number[] = [];
    pad.held.forEach((value, i) => value && held.push(i));
    const state: DeviceState = {
      t,
      held,
      axes: Array.from(pad.values),
      changeCount: pad.changeCount
    };
    if (format?.touch) state.touch = Array.from(touch);
    if (format?.motion) state.motion = Array.from(motion);
    if (format?.battery) state.battery = batteryState(battery);
    pad.stateT = t;
    if (pad.connected) {
      this.#sink.changed(info, state);
    } else {
      pad.connected = true;
      pad.since = t;
      this.#sink.connected(info, state);
    }
    if (format && !format.reduced) {
      for (const done of [...pad.waiting]) done(true);
      // Switched already, by whatever switched it, so reading its calibration switches nothing.
      if (format.motion && !pad.calibrationAsked) void this.#calibrate(pad);
    }
  }

  #onReport = (event: Event): void => {
    const { device, reportId, data } = event as HIDInputReportEvent;
    const pad = this.#pads.get(device);
    if (!pad) return;
    // Chrome rounds event times, to 100 µs unless the page is cross-origin isolated, so a report
    // can share the time of the state the one before it declared; input after a state is later.
    let t = Math.round((event.timeStamp + this.#offsetMs) * 1000);
    if (t <= pad.stateT) t = pad.stateT + 1;
    // While its handshake runs, every report is its; after, a report may ask it to write again.
    const handshake = pad.handshake;
    if (handshake && !handshake.done) {
      pad.heard = true;
      handshake.take(t, reportId, data);
      this.#shake(pad);
      return;
    }
    const again = handshake?.watch(t, reportId, data);
    if (again) void this.#send(pad, again);
    let format = pad.format;
    let declared = false;
    const same = format?.id === reportId && format.length <= data.byteLength;
    if (pad.model && (!same || pad.redeclare)) {
      // Another report than the pad's format: a first one, a switch to a full report, another
      // report of the controls the pad was declared with, as a generic pad's report ids are, or a
      // report no decoder reads, or whose checksum fails, which is passed on only raw. Or the
      // pad's own, to declare it again now its motion is calibrated.
      const other = formatOf(pad.model, reportId, data.byteLength, pad.bus);
      if (!same && format && other && sameControls(format, other)) {
        format = pad.format = other;
      } else {
        format = undefined;
        const buttons = new Uint8Array(other?.buttons.length ?? 0);
        // An axis another of the pad's reports carries rests at its centre until that one comes.
        const axes = Int32Array.from(other?.axes ?? [], (axis) => axis.center);
        if (other?.read(data, buttons, axes)) {
          const reading = extrasFor(other);
          this.#extrasInto(pad, other, data, reading);
          this.#flush(pad);
          pad.buttons = buttons;
          pad.axes = axes;
          pad.reading = reading;
          // The report's controls are the state it declares; it still counts, and shows raw.
          this.#declare(pad, other, t);
          declared = true;
        }
      }
    }
    if (!pad.connected) return;
    pad.reports++;
    pad.lastReport = t;
    const batch = (pad.batch ??= {
      firstChange: pad.changeCount,
      start: t,
      buttons: [],
      axes: [],
      reports: [],
      touch: [],
      motion: [],
      battery: undefined
    });
    batch.reports.push({ t, id: reportId, data });
    let pressed = false;
    if (!declared && format && format.read(data, pad.buttons, pad.axes)) {
      const { buttons, axes, held, values } = pad;
      for (let i = 0; i < buttons.length; i++) {
        if (buttons[i] === held[i]) continue;
        held[i] = buttons[i];
        batch.buttons.push([t, i, buttons[i] as 0 | 1]);
        pad.changeCount++;
        pressed = true;
      }
      let moved = false;
      for (let i = 0; i < axes.length; i++) {
        if (axes[i] === values[i]) continue;
        values[i] = axes[i];
        moved = true;
      }
      if (moved) batch.axes.push([t, ...values]);
      if (format.readExtras) this.#readExtras(pad, format, data, t, batch);
    }
    if (pressed || t - batch.start >= BATCH_US) this.#flush(pad);
    else pad.timer ??= setTimeout(() => this.#flush(pad), BATCH_WAIT_MS);
  };

  /** Reads a report's touch, motion and battery into `reading`, its motion calibrated where the
   * pad's calibration was read. */
  #extrasInto(pad: Pad, format: ReportFormat, data: DataView, reading: Extras): void {
    format.readExtras?.(data, reading.touch, reading.motion, reading.battery);
    if (pad.calibration && format.motion) calibrate(reading.motion, pad.calibration);
  }

  /** Reads a report's touch, motion and battery, and adds a row for each of touch and motion
   * that changed, and the battery's reading when it did. */
  #readExtras(pad: Pad, format: ReportFormat, data: DataView, t: Micros, batch: Pending): void {
    const { reading, extras } = pad;
    this.#extrasInto(pad, format, data, reading);
    if (differs(reading.touch, extras.touch)) {
      extras.touch.set(reading.touch);
      batch.touch.push([t, ...extras.touch]);
    }
    if (differs(reading.motion, extras.motion)) {
      extras.motion.set(reading.motion);
      batch.motion.push([t, ...extras.motion]);
    }
    if (differs(reading.battery, extras.battery)) {
      extras.battery.set(reading.battery);
      batch.battery = { t, ...batteryState(extras.battery) };
    }
  }

  #flush(pad: Pad): void {
    clearTimeout(pad.timer);
    pad.timer = undefined;
    const batch = pad.batch;
    if (!batch) return;
    pad.batch = undefined;
    const input: InputBatch = {
      device: pad.id,
      firstChange: batch.firstChange,
      buttons: batch.buttons,
      axes: batch.axes,
      reports: batch.reports
    };
    if (batch.touch.length > 0) input.touch = batch.touch;
    if (batch.motion.length > 0) input.motion = batch.motion;
    if (batch.battery) input.battery = batch.battery;
    this.#sink.input(input);
  }

  #sendRates = (): void => {
    const t = this.#now();
    for (const pad of this.#pads.values()) {
      if (pad.connected && pad.model?.continuous && t - pad.lastReport >= SILENT_US) {
        this.#silenced(pad, t);
        continue;
      }
      if (!pad.connected || t - pad.since < SHORTEST_RATE_US) continue;
      const windowUs = t - pad.since;
      this.#sink.rate({
        device: pad.id,
        t,
        hz: (pad.reports * 1_000_000) / windowUs,
        kind: 'reports',
        windowUs
      });
      pad.reports = 0;
      pad.since = t;
    }
  };

  /**
   * Disconnects a pad that stopped reporting, which releases whatever it held, such as the PS
   * button held to turn it off, and keeps listening: a report after this is a pad declared anew,
   * under a new id, as one plugged in again is.
   */
  #silenced(pad: Pad, t: Micros): void {
    // Put back in case it still listens, as the page forgets what it set; a pad turned off has
    // let it all go already.
    this.#putBack(pad);
    pad.output = {};
    pad.lightReady = false;
    for (const done of [...pad.waiting]) done(false);
    this.#flush(pad);
    this.#sink.disconnected(pad.id, t);
    pad.id = `webhid:${this.#counter++}`;
    pad.connected = false;
    pad.format = undefined;
    pad.stateT = -Infinity;
    pad.changeCount = 0;
    pad.reports = 0;
  }

  /** Sends what the pad has pending, then disconnects it. */
  #remove(pad: Pad, t: Micros): void {
    clearTimeout(pad.shaking);
    this.#putBack(pad);
    this.#pads.delete(pad.device);
    for (const done of [...pad.waiting]) done(false);
    pad.device.removeEventListener('inputreport', this.#onReport);
    if (!pad.connected) return;
    this.#flush(pad);
    this.#sink.disconnected(pad.id, t);
  }
}
