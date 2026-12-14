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
// Controller does, has a link (switchpro-link.ts), which shakes hands with it as it opens: every
// report goes to the link, the pad is declared on its first report after the handshake, with the
// stick and motion calibration, the colours and the player lights it read, and one that sent
// nothing through it is declared with no controls. Every write after goes through the link too,
// which paces them. See docs/plan.md, Nintendo's handshake.
//
// A Switch 2 Pro Controller sends nothing at all until requests written through WebUSB set it up,
// which the reader makes through its own scope's WebUSB once the pad is approved there
// (switch2-usb.ts): it is declared as it opens, with no controls, and with its controls by its
// first report, its sticks with the calibration its setup read, where it read one; and the reader
// says how its setup stands to whoever started it, since a setup is no part of the source
// contract. Its player lights are set through WebUSB too, once its setup or its reads reached it
// there, and it is declared again with them. The setup's code loads as the first such pad opens,
// so no page waits on it otherwise. See docs/plan.md, The Switch 2 Pro Controller.

import {
  BATTERY_STATUSES,
  deviceKey,
  type AxisRow,
  type BatteryReading,
  type BatteryState,
  type Bus,
  type ButtonChange,
  type Capabilities,
  type CapSenseRow,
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
  type PlayerLightsReading,
  type PlayerLightsState,
  type RawReport,
  type TouchRow,
  type WriteSupport,
  motionValues,
  touchValues
} from '../contract';
import { calibrate, readCalibration, type Calibration } from './calibration';
import { decoderFor, decoderOf, isController } from './decoders';
import {
  TRIGGER_EFFECT_LENGTH,
  TRIGGER_OFF,
  formatOf,
  sameControls,
  type LinkPart,
  type LinkWrite,
  type LinkWrites,
  type OutputPart,
  type OutputState,
  type AxisRange,
  type OutputWrite,
  type PadLink,
  type PadModel,
  type ReportFormat,
  type ToneSide
} from './formats';
import type { SetupState } from './switch2-setup';
import type { SetupHooks, Switch2Usb } from './switch2-usb';
import { isSwitch2Pro } from './switch2pro';
import type {
  HID,
  HIDCollectionInfo,
  HIDConnectionEvent,
  HIDDevice,
  HIDInputReportEvent
} from './webhid-types';
import type { USB } from './webusb-types';

/** What the reader measures for a pad in `format`: every change and every report, the extras
 * the format carries, or will once the pad is switched out of a reduced report, the player lights
 * its link reads, and its touch sensors, where the format has them. */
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
    battery: support('battery'),
    playerLights: format && model?.link && model.playerLights ? 'read' : 'none',
    ...(format?.capsense ? { capsense: 'read' as const } : {})
  };
}

/** The lights a write asks for: the light bar's, the player lights lit and flashing, and the
 * Home ring's brightness, each where given (see `HidReader.setLights`). */
export type Lights = Pick<OutputState, 'light' | 'players'> & { flashing?: number; home?: number };

/** A pad's touch and motion values and its battery's level and status index, as `readExtras`
 * fills them, each sized for what its format declares. */
interface Extras {
  touch: Float64Array;
  motion: Float64Array;
  battery: Int32Array;
  /** The touch sensors touched, a bit each, where the format declares them. */
  capsense: Int32Array;
}

/** Extras sized for `format`, as they are until a report fills them: no finger down, and the
 * battery's status unknown, for a pad whose touch or battery comes in another report than the
 * one it is declared from, as the Steam Controller's battery does. */
function extrasFor(format: ReportFormat | undefined): Extras {
  const touch = new Float64Array(format?.touch ? touchValues(format.touch) : 0);
  for (let i = 0; i < touch.length; i += 3) touch[i] = -1;
  return {
    touch,
    motion: new Float64Array(format?.motion ? motionValues(format.motion) : 0),
    battery: format?.battery
      ? Int32Array.of(0, BATTERY_STATUSES.indexOf('unknown'))
      : Int32Array.of(),
    capsense: format?.capsense ? Int32Array.of(0) : Int32Array.of()
  };
}

/** Sends a write to a device: a feature report where it is one, otherwise an output report. */
function sendTo(device: HIDDevice, { id, data, feature }: OutputWrite): Promise<void> {
  return feature ? device.sendFeatureReport(id, data) : device.sendReport(id, data);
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
/** How long a pad whose reports come all the time, by their format's `continuous`, may send
 * nothing before it is taken as gone. Checked with the rates, so it goes within two seconds of its
 * last report. */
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
  /** WebUSB in the reader's own scope, where it has it, through which it sets up a Switch 2 Pro
   * Controller; and what it tells how each one's setup stands, or that the pad went. */
  usb?: USB;
  onSetup?: (device: DeviceId, state: SetupState | undefined) => void;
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
  playerLights: PlayerLightsReading | undefined;
  capsense: CapSenseRow[];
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
  /** Its touch, motion, battery and touch sensors as last delivered, and where a report's are
   * read into. */
  extras: Extras;
  reading: Extras;
  changeCount: number;
  batch: Pending | undefined;
  timer: ReturnType<typeof setTimeout> | undefined;
  /** Reports since `since`, for the report rate. */
  reports: number;
  since: Micros;
  /** The time of its latest report, to notice a pad whose reports come all the time going
   * silent. */
  lastReport: Micros;
  /** What it has been written: whether its firmware takes the newer way of rumbling, once
   * asked; the output reports written, which a Bluetooth report counts; each write after the one
   * before; what padbench has set on it, and whether its light bar has been handed over; whether
   * its motors may be running, from when a rumble is queued until a stop is; the timer that stops
   * them; and whether a DualSense's actuators were last handed back to its audio, which every
   * report that sets the motors gives back to the rumble. */
  newerRumble: boolean | undefined;
  written: number;
  writing: Promise<unknown>;
  output: OutputState;
  lightReady: boolean;
  rumbling: boolean;
  rumbleStop: ReturnType<typeof setTimeout> | undefined;
  handedBack: boolean;
  /** Its motion sensors' calibration, once read and found sound; whether it has been asked for,
   * so it is read once; and whether its next report declares it again, with its motion now
   * calibrated. */
  calibration: Calibration | undefined;
  calibrationAsked: boolean;
  redeclare: boolean;
  /** What waits for it to send its full report: a switch under way. */
  waiting: Set<(full: boolean) => void>;
  /** Its link, where its model has one; the timer that takes it on, and when it is due; whether
   * the pad sent anything while its handshake ran; what waits for the link's writes, by what they
   * carry; and whether it is declared with player lights, and what they showed as last delivered.
   */
  link: PadLink | undefined;
  linking: ReturnType<typeof setTimeout> | undefined;
  wake: number | undefined;
  heard: boolean;
  carrying: Map<LinkPart, ((ok: boolean) => void)[]>;
  readsLights: boolean;
  lights: PlayerLightsState | undefined;
  /** Whether it is a pad that sends nothing until it is set up, as a Switch 2 Pro Controller. */
  setUp: boolean;
  /** The length its one report is declared with, where a report may come without its first byte
   * (see `opensWithPadding`). */
  padded: number | undefined;
}

/**
 * The length, in bytes, of the one input report a device declares, where it numbers none and the
 * report opens with at least a byte of padding; undefined otherwise. Such a report can come
 * without its first byte, a byte short: a Mac presents a pad that speaks the Xbox 360 protocol
 * at Microsoft's ids, as a Beitong A1N2 does in its XInput mode, with the report the pad sends
 * over USB, declared whole in 20 bytes, and passes it on in 19, the 0 it opens with taken for a
 * report id on the way, so every control would be read a byte early.
 */
export function opensWithPadding(hid: HidDescription): number | undefined {
  const [collection, ...others] = hid.collections;
  const [report, ...more] = collection?.inputReports ?? [];
  const first = collection?.items?.[0];
  const whole =
    others.length === 0 && more.length === 0 && report?.[0] === 0 && first?.isConstant === true;
  return whole && first.reportSize * first.reportCount >= 8 ? report[1] : undefined;
}

/** A report that came a byte short of `length`, with a 0 put back before it, as its descriptor
 * declares it; any other as it came. */
export function withFirstByte(data: DataView, length: number | undefined): DataView {
  if (data.byteLength + 1 !== length) return data;
  const whole = new Uint8Array(length);
  whole.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), 1);
  return new DataView(whole.buffer);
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
  /** What sets up the pads that send nothing until they are, once it is loaded; its load, which
   * the first such pad starts; and what it is made with. */
  #setups: Switch2Usb | undefined;
  #setupsLoad: Promise<Switch2Usb> | undefined;
  readonly #usb: USB | undefined;
  readonly #setupHooks: SetupHooks;
  #counter = 0;
  #stopped = false;
  #rateTimer: ReturnType<typeof setInterval> | undefined;

  constructor(hid: HID, sink: InputSink, options: ReaderOptions = {}) {
    this.#hid = hid;
    this.#sink = sink;
    this.#offsetMs = options.offsetMs ?? 0;
    this.#counter = options.firstId ?? 0;
    this.#usb = options.usb;
    this.#setupHooks = {
      now: () => this.#now(),
      tell: options.onSetup ?? (() => {}),
      calibrate: (id, sticks) => this.#calibrateSticks(id, sticks),
      reach: (id) => this.#reached(id)
    };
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

  /** Sets up again the pads that wait for a setup, through every pad WebUSB has approved for it,
   * as the page asks once WebUSB's picker approves one, or the player asks to try again. */
  setUp(): void {
    if (!this.#stopped) this.#setups?.retry();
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
    // The top byte of the strength's 16-bit magnitude, as Linux takes a rumble's magnitude and the
    // engine takes the page's, so both write the same bytes at every strength.
    const level = (value: number) => Math.round(Math.min(1, Math.max(0, value)) * 65535) >> 8;
    if (pad.link) {
      const link = pad.link;
      return this.#play(pad, durationMs, strong > 0 || weak > 0, () =>
        link.rumble(level(strong), level(weak))
      );
    }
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
   * Plays a tone on a pad's actuators, `side` at `hz` and `amplitude` thousandths of the most, the
   * other at rest, for `durationMs`, and stops it after; a later tone or rumble replaces the one
   * going on, and an amplitude of 0 stops it at once. Resolves with whether the pad took it.
   */
  tone(
    id: DeviceId,
    side: ToneSide,
    hz: number,
    amplitude: number,
    durationMs: number
  ): Promise<boolean> {
    const pad = this.#byId(id);
    const link = pad?.link;
    if (!pad || !link || this.#writes(pad, pad.format, 'tones') === 'none') {
      return Promise.resolve(false);
    }
    return this.#play(pad, durationMs, amplitude > 0, () => link.tone(side, hz, amplitude));
  }

  /**
   * Hands a DualSense's actuators back from its rumble to its audio, over USB, which then plays
   * the motor test's tones on them (docs/plan.md, The DualSense's haptics), by the report that sets
   * nothing, where they were not handed back since the last report that set the motors, padbench's
   * or another program's before it. A rumble going on stops with it, and its stop is not written,
   * which would give them to the rumble again. Resolves with whether the pad took the report, or
   * true where none was needed.
   */
  handBack(id: DeviceId): Promise<boolean> {
    const pad = this.#byId(id);
    if (!pad || pad.link || this.#writes(pad, pad.format, 'motors') !== 'write') {
      return Promise.resolve(false);
    }
    if (pad.handedBack) return Promise.resolve(true);
    clearTimeout(pad.rumbleStop);
    pad.rumbleStop = undefined;
    pad.rumbling = false;
    return this.#write(pad, ['audio']);
  }

  /** Asks a pad's link for what its actuators play, and stops them after `durationMs` where they
   * play; resolves with whether the pad took the report that carries it. */
  #play(pad: Pad, durationMs: number, plays: boolean, ask: () => void): Promise<boolean> {
    clearTimeout(pad.rumbleStop);
    pad.rumbleStop = undefined;
    ask();
    const taken = this.#carried(pad, 'actuators');
    this.#drive(pad);
    if (plays) {
      pad.rumbling = true;
      pad.rumbleStop = setTimeout(() => this.#stopRumble(pad), durationMs);
    } else pad.rumbling = false;
    return taken;
  }

  /** Resolves with whether the pad took the link's next write that carries `part`. */
  #carried(pad: Pad, part: LinkPart): Promise<boolean> {
    return new Promise((resolve) => {
      const waiting = pad.carrying.get(part) ?? [];
      waiting.push(resolve);
      pad.carrying.set(part, waiting);
    });
  }

  /**
   * Sets a pad's light bar, red, green and blue from 0 to 255, its player lights, a bit each from
   * the left, with those that flash on a pad that flashes them, and its Home ring, a brightness
   * from 0 to 15, each where given and the pad has it, and resolves with whether the pad took
   * them. They stay as set until set again, the reader letting the pad go included. A Switch 2 Pro
   * Controller's player lights go through WebUSB (switch2-usb.ts), none flashing.
   */
  setLights(id: DeviceId, lights: Lights): Promise<boolean> {
    const pad = this.#byId(id);
    if (!pad) return Promise.resolve(false);
    if (pad.link) return this.#linkLights(pad, pad.link, lights);
    const parts: OutputPart[] = [];
    if (lights.light && this.#writes(pad, pad.format, 'light') !== 'none') parts.push('light');
    if (lights.players !== undefined && this.#writes(pad, pad.format, 'players') !== 'none') {
      parts.push('players');
    }
    if (parts.length === 0) return Promise.resolve(false);
    // The light bar is handed over before the first colour alone, which lights it again; player
    // lights set alone go with nothing before them, leaving the light bar as it is.
    if (parts.includes('light') && pad.model?.output?.sets.setup && !pad.lightReady) {
      pad.lightReady = true;
      void this.#write(pad, ['setup']);
    }
    if (parts.includes('light')) pad.output.light = lights.light;
    if (parts.includes('players')) pad.output.players = lights.players;
    return this.#write(pad, parts);
  }

  /** Asks a pad's link for its player lights and its Home ring, each where given and it can, or a
   * pad set up through WebUSB for its player lights through it, and resolves with whether the pad
   * took every report that carries them. */
  #linkLights(pad: Pad, link: PadLink, lights: Lights): Promise<boolean> {
    const taken: Promise<boolean>[] = [];
    if (lights.players !== undefined && this.#writes(pad, pad.format, 'players') !== 'none') {
      if (pad.setUp) {
        taken.push(this.#setups!.lights(pad.id, lights.players));
      } else {
        link.setPlayerLights(lights.players, lights.flashing ?? 0);
        taken.push(this.#carried(pad, 'players'));
      }
    }
    if (lights.home !== undefined && this.#writes(pad, pad.format, 'home') !== 'none') {
      link.setHome(lights.home);
      taken.push(this.#carried(pad, 'home'));
    }
    if (taken.length === 0) return Promise.resolve(false);
    this.#drive(pad);
    return Promise.all(taken).then((answers) => answers.every(Boolean));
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

  /** Whether the reader can write a part of a pad's output report, or what its link sets, or a
   * Switch 2 Pro Controller's player lights through WebUSB, as its capabilities say. */
  #writes(
    pad: Pad,
    format: ReportFormat | undefined,
    part: LinkWrites | 'light' | 'triggers'
  ): WriteSupport {
    if (pad.setUp && part === 'players') {
      return format && this.#setups?.reaches(pad.id) ? 'write' : 'none';
    }
    if (pad.link) {
      if (part === 'light' || part === 'triggers') return 'none';
      return format && pad.link.can(part) ? 'write' : 'none';
    }
    if (part === 'home' || part === 'tones') return 'none';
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
    if (parts.includes('motors')) pad.handedBack = false;
    if (parts.includes('audio')) pad.handedBack = true;
    return this.#send(pad, { id: id!, data });
  }

  /** Writes an output report to a pad, or a feature report, after any write before it, and
   * resolves with whether the pad took it. */
  #send(pad: Pad, write: OutputWrite): Promise<boolean> {
    const sent = pad.writing
      .then(() => sendTo(pad.device, write))
      .then(
        () => true,
        () => false
      );
    pad.writing = sent;
    return sent;
  }

  /**
   * Takes a pad's link as far as it goes now: writes each report it asks for, and asks again when
   * it says. As its handshake ends, the pad's sticks are declared with the calibration it read,
   * its motion calibrated, and a pad that sent nothing through it is declared with no controls.
   */
  #drive(pad: Pad): void {
    const link = pad.link;
    if (!link || this.#pads.get(pad.device) !== pad) return;
    const t = this.#now();
    const shaking = !link.done;
    let step = link.advance(t);
    while (step.write) {
      this.#sendLinked(pad, step.write);
      step = link.advance(t);
    }
    if (shaking && link.done) {
      if (link.sticks && pad.model?.calibrate) pad.model = pad.model.calibrate(link.sticks);
      pad.calibration = link.motion;
      pad.calibrationAsked = true;
      if (!pad.heard) this.#declare(pad, undefined, t);
    }
    // A timer already set for that time still stands, so reports do not set one each.
    if (step.wake === pad.wake) return;
    clearTimeout(pad.linking);
    pad.wake = step.wake;
    pad.linking =
      step.wake === undefined
        ? undefined
        : setTimeout(
            () => {
              pad.wake = pad.linking = undefined;
              this.#drive(pad);
            },
            Math.max(0, (step.wake - t) / 1000)
          );
  }

  /** Writes a report a pad's link asks for, and answers what waited for what it carries. */
  #sendLinked(pad: Pad, write: LinkWrite): void {
    const sent = this.#send(pad, write);
    const waiting = write.carries && pad.carrying.get(write.carries);
    if (!waiting) return;
    pad.carrying.delete(write.carries!);
    void sent.then((ok) => waiting.forEach((resolve) => resolve(ok)));
  }

  /**
   * Puts back what a pad's link set, and queues every write it still owes, each when it is due,
   * the stop of a rumble twice among them, behind the pad's other writes, so the pad closes only
   * after them. What waits for a write gets no answer from a pad let go.
   */
  #drain(pad: Pad): void {
    const link = pad.link;
    clearTimeout(pad.linking);
    pad.linking = pad.wake = undefined;
    for (const waiting of pad.carrying.values()) waiting.forEach((resolve) => resolve(false));
    pad.carrying.clear();
    if (!link?.done) return;
    link.putBack();
    let t = this.#now();
    let chain = pad.writing;
    // A link owes a handful of writes at most; the bound only guards against one that never ends.
    for (let steps = 0; steps < 16; steps++) {
      const { write, wake } = link.advance(t);
      if (write) {
        chain = chain.then(() => sendTo(pad.device, write)).catch(() => {});
      } else if (wake !== undefined) {
        const wait = (wake - t) / 1000;
        chain = chain.then(() => new Promise((resolve) => setTimeout(resolve, wait)));
        t = wake;
      } else break;
    }
    pad.writing = chain;
  }

  /** Stops a pad's motors, if a rumble is going on. */
  #stopRumble(pad: Pad): void {
    if (!pad.rumbling) return;
    clearTimeout(pad.rumbleStop);
    pad.rumbleStop = undefined;
    pad.rumbling = false;
    if (pad.link) {
      pad.link.rumble(0, 0);
      this.#drive(pad);
      return;
    }
    pad.output.motors = [0, 0];
    void this.#write(pad, ['motors']);
  }

  /** Stops a pad's motors and sets its triggers off, where padbench set them, as the reader lets
   * it go; a pad with a link has its link put back what it set. Lights stay as padbench left them,
   * since no Sony pad says what they showed before (docs/plan.md, Light test). */
  #putBack(pad: Pad): void {
    if (pad.link) {
      clearTimeout(pad.rumbleStop);
      pad.rumbleStop = undefined;
      pad.rumbling = false;
      this.#drain(pad);
      return;
    }
    this.#stopRumble(pad);
    const parts: OutputPart[] = [];
    const { output } = pad;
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
   * what padbench set among them, and a pad a setup had open through WebUSB. */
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
    const setups = this.#setupsLoad?.then(
      (setups) => setups.stop(),
      () => {}
    );
    return Promise.all([...closed, setups]).then(() => {});
  }

  /** Has `call` made with what sets up the pads that send nothing until they are: at once where it
   * is loaded, and otherwise once it is, after the calls made before it, unless the reader has
   * stopped by then. The first call loads it. A load that fails is tried again at the next call,
   * its error never handled here, so it goes where uncaught errors go. */
  #setUpWith(call: (setups: Switch2Usb) => void): void {
    if (this.#setups) {
      call(this.#setups);
      return;
    }
    this.#setupsLoad ??= import('./switch2-usb').then(
      ({ Switch2Usb }) => {
        this.#setups = new Switch2Usb(this.#usb, this.#setupHooks);
        if (!this.#stopped) this.#setups.start();
        return this.#setups;
      },
      (error: unknown) => {
        this.#setupsLoad = undefined;
        throw error;
      }
    );
    void this.#setupsLoad.then((setups) => {
      if (!this.#stopped) call(setups);
    });
  }

  #now(): Micros {
    return Math.round((performance.now() + this.#offsetMs) * 1000);
  }

  #byId(id: DeviceId): Pad | undefined {
    for (const pad of this.#pads.values()) if (pad.id === id) return pad;
    return undefined;
  }

  /** Declares a pad's sticks with the calibration its setup read: its first report is declared
   * with it, or, where one was declared already, its next. */
  #calibrateSticks(id: DeviceId, sticks: readonly AxisRange[]): void {
    const pad = this.#byId(id);
    if (!pad?.model?.calibrate) return;
    pad.model = pad.model.calibrate(sticks);
    if (pad.format) pad.redeclare = true;
  }

  /** Declares a pad again by its next report, now its player lights can be set through WebUSB;
   * one not yet declared with its controls is declared with them by its first. */
  #reached(id: DeviceId): void {
    const pad = this.#byId(id);
    if (pad?.format) pad.redeclare = true;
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
      handedBack: false,
      rumbleStop: undefined,
      calibration: undefined,
      calibrationAsked: false,
      redeclare: false,
      waiting: new Set(),
      link: undefined,
      linking: undefined,
      wake: undefined,
      heard: false,
      carrying: new Map(),
      readsLights: false,
      lights: undefined,
      setUp: isSwitch2Pro(device.vendorId, device.productId),
      padded:
        model && !decoderFor(device.vendorId, device.productId) ? opensWithPadding(hid) : undefined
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
    if (model?.link) {
      pad.link = model.link(pad.bus ?? 'unknown', declaredReports(device.collections, true));
      this.#drive(pad);
    }
    if (!model || pad.setUp) {
      // One that sends nothing until it is set up, decoded or not, so its stage can offer the
      // setup; its first report declares its controls. Its link, where it has one, has no
      // handshake to wait for: the setup stands in for one.
      this.#declare(pad, undefined, this.#now());
    }
    // Set up once it has stayed silent a moment.
    if (pad.setUp) this.#setUpWith((setups) => setups.opened(pad.id));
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
        triggers: this.#writes(pad, format, 'triggers'),
        home: this.#writes(pad, format, 'home'),
        tones: this.#writes(pad, format, 'tones')
      },
      hid: pad.hid
    };
    if (name) info.name = name;
    if (format?.touch) info.touch = format.touch;
    if (format?.motion) {
      info.motion = pad.calibration ? { ...format.motion, calibrated: true } : format.motion;
    }
    if (format?.battery) info.battery = format.battery;
    if (format?.capsense) info.capsense = format.capsense;
    const lights = info.capabilities.playerLights === 'read' ? pad.model?.playerLights : undefined;
    if (lights) info.playerLights = lights;
    if (format && pad.link?.colours) info.colours = pad.link.colours;
    pad.format = format;
    pad.redeclare = false;
    pad.held = pad.buttons.slice();
    pad.values = pad.axes.slice();
    const { touch, motion, battery, capsense } = pad.reading;
    pad.extras = {
      touch: touch.slice(),
      motion: motion.slice(),
      battery: battery.slice(),
      capsense: capsense.slice()
    };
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
    if (format?.capsense) state.capsense = capsense[0];
    pad.readsLights = lights !== undefined;
    pad.lights = lights ? pad.link?.playerLights : undefined;
    if (pad.lights) state.playerLights = pad.lights;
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
    const { device, reportId, data: sent } = event as HIDInputReportEvent;
    const pad = this.#pads.get(device);
    if (!pad) return;
    // A report that came without the byte of padding it opens with is read, and passed on raw,
    // with it.
    const data = withFirstByte(sent, pad.padded);
    // Chrome rounds event times, to 100 µs unless the page is cross-origin isolated, so a report
    // can share the time of the state the one before it declared; input after a state is later.
    let t = Math.round((event.timeStamp + this.#offsetMs) * 1000);
    if (t <= pad.stateT) t = pad.stateT + 1;
    // A pad's first report says it needs no setup, or that the one under way took.
    if (pad.setUp) this.#setUpWith((setups) => setups.heard(pad.id, t));
    // While its handshake runs, every report is its link's alone; after, a report may still ask
    // it to write, as motion turned off again does.
    const link = pad.link;
    if (link) {
      const shaking = !link.done;
      link.take(t, reportId, data);
      if (shaking) pad.heard = true;
      this.#drive(pad);
      if (shaking) return;
    }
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
      battery: undefined,
      playerLights: undefined,
      capsense: []
    });
    batch.reports.push({ t, id: reportId, data });
    // What the player lights show, where the pad said something new; the state a report declared
    // carries it already.
    const lights = link?.playerLights;
    if (!declared && pad.readsLights && lights && lights !== pad.lights) {
      pad.lights = lights;
      batch.playerLights = { t, ...lights };
    }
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
      if (format.readExtras || format.readCapSense) this.#readExtras(pad, format, data, t, batch);
    }
    if (pressed || t - batch.start >= BATCH_US) this.#flush(pad);
    else pad.timer ??= setTimeout(() => this.#flush(pad), BATCH_WAIT_MS);
  };

  /** Reads a report's touch, motion, battery and touch sensors into `reading`, its motion
   * calibrated where the pad's calibration was read. */
  #extrasInto(pad: Pad, format: ReportFormat, data: DataView, reading: Extras): void {
    format.readExtras?.(data, reading.touch, reading.motion, reading.battery);
    if (format.readCapSense && reading.capsense.length > 0) {
      reading.capsense[0] = format.readCapSense(data);
    }
    if (pad.calibration && format.motion) calibrate(reading.motion, pad.calibration);
  }

  /** Reads a report's touch, motion, battery and touch sensors, and adds a row for each of touch,
   * motion and the touch sensors that changed, and the battery's reading when it did. */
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
    if (differs(reading.capsense, extras.capsense)) {
      extras.capsense.set(reading.capsense);
      batch.capsense.push([t, extras.capsense[0]]);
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
    if (batch.playerLights) input.playerLights = batch.playerLights;
    if (batch.capsense.length > 0) input.capsense = batch.capsense;
    this.#sink.input(input);
  }

  #sendRates = (): void => {
    const t = this.#now();
    for (const pad of this.#pads.values()) {
      if (pad.connected && pad.format?.continuous && t - pad.lastReport >= SILENT_US) {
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
   * under a new id, as one plugged in again is, which the disconnect names, so the page can take
   * it for the same pad where it comes back at once (see Controllers.disconnected).
   */
  #silenced(pad: Pad, t: Micros): void {
    // Put back in case it still listens: the page sets again what it set should the pad come
    // back at once, and forgets it otherwise; a pad turned off has let it all go already.
    this.#putBack(pad);
    pad.output = {};
    pad.lightReady = false;
    for (const done of [...pad.waiting]) done(false);
    this.#flush(pad);
    const next = `webhid:${this.#counter++}`;
    this.#sink.disconnected(pad.id, t, next);
    pad.id = next;
    pad.connected = false;
    pad.format = undefined;
    pad.stateT = -Infinity;
    pad.changeCount = 0;
    pad.reports = 0;
  }

  /** Sends what the pad has pending, then disconnects it. */
  #remove(pad: Pad, t: Micros): void {
    this.#putBack(pad);
    this.#pads.delete(pad.device);
    for (const done of [...pad.waiting]) done(false);
    pad.device.removeEventListener('inputreport', this.#onReport);
    // After its opening, should that still wait for the setup's code.
    if (pad.setUp && this.#setupsLoad) this.#setUpWith((setups) => setups.closed(pad.id));
    if (!pad.connected) return;
    this.#flush(pad);
    this.#sink.disconnected(pad.id, t);
  }
}
