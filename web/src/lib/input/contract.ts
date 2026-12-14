// The source contract: what every input source gives the UI, and the engine's wire protocol,
// which feeds one of those sources. The UI reads what a source can measure from each device's
// capabilities, never which source it is, except for what belongs to one source alone, such as
// WebHID's picker. See docs/plan.md, The source contract and Engine messages.
//
// These types are the source of truth. The engine's C# records in engine/Engine.Core follow them,
// the host's command enum in desktop/src follows the commands, and shared/protocol/ holds sample
// lines that the TypeScript, C# and Rust tests must parse, or reject.

// ---- Named controls ---------------------------------------------------------------------------

/** SDL3's gamepad buttons, in SDL's order: its enum names, lowercased, without the prefix. */
export const STANDARD_BUTTONS = [
  'south',
  'east',
  'west',
  'north',
  'back',
  'guide',
  'start',
  'left_stick',
  'right_stick',
  'left_shoulder',
  'right_shoulder',
  'dpad_up',
  'dpad_down',
  'dpad_left',
  'dpad_right',
  'misc1',
  'right_paddle1',
  'left_paddle1',
  'right_paddle2',
  'left_paddle2',
  'touchpad',
  'misc2',
  'misc3',
  'misc4',
  'misc5',
  'misc6'
] as const;

/** SDL3's gamepad axes, in SDL's order. Triggers are axes, with a pressed threshold on top. */
export const STANDARD_AXES = [
  'leftx',
  'lefty',
  'rightx',
  'righty',
  'left_trigger',
  'right_trigger'
] as const;

export type StandardButtonId = (typeof STANDARD_BUTTONS)[number];
export type StandardAxisId = (typeof STANDARD_AXES)[number];

/**
 * A button's internal id. Buttons nothing can name, such as a pad with no standard layout, get
 * `button0`, `button1` and so on, in the device's own order. The runtime pattern is
 * `NUMBERED_BUTTON`, since the template type also admits `button-1` and `button1.5`.
 */
export type ButtonId = StandardButtonId | `button${number}`;

/** An axis's internal id; `axis0`, `axis1` and so on for axes nothing can name. */
export type AxisId = StandardAxisId | `axis${number}`;

export const NUMBERED_BUTTON = /^button(0|[1-9][0-9]*)$/;
export const NUMBERED_AXIS = /^axis(0|[1-9][0-9]*)$/;

/**
 * A button the device has. `raw` is what the device or API calls it, shown small beside the label
 * as a debug detail: `B4` from the Gamepad API, the bit (`0x1000`) from XInput, the usage from
 * HID. A keyboard device has no `raw`: key codes never leave the source that reads them.
 */
export interface ButtonInfo {
  id: ButtonId;
  raw?: string;
}

/**
 * An axis the device has, with its raw range: `min` < `max`, and `center`, the raw value at rest,
 * within the range but never at the end SDL calls +1 (`max`, or `min` when inverted). `inverted`
 * is true when the raw value grows toward SDL's negative end, as XInput's does for up on its
 * sticks. Values stay raw all the way to the UI, which converts them with `normalizeAxis`. A
 * value outside the range is not an error. `assumed`, true where present, says the range is
 * padbench's assumption, taken where the pad keeps a calibration of its own that was not read: a
 * decoder's default, as for a Switch 2 Pro Controller set up before it was opened, or the range a
 * map gives an axis the browser scales over its whole span (control-map.ts). What a stick so
 * declared measures is then an estimate (docs/plan.md, The cards). `calibrated`, true where
 * present and never beside `assumed`, says the range is the pad's own calibration, read from it, as
 * a Switch Pro Controller's handshake reads it. An axis with neither has a range its reports fix,
 * or one the source gives with no word of whose it is.
 */
export interface AxisInfo {
  id: AxisId;
  raw: string;
  min: number;
  max: number;
  center: number;
  inverted: boolean;
  assumed?: true;
  calibrated?: true;
}

/**
 * An axis value as SDL would give it. Inversion reflects the raw value and the centre within the
 * range first. Then an axis that rests at `min` (a trigger) is one-sided, from 0 at rest to 1 at
 * `max`; any other is two-sided, from −1 at `min` through 0 at `center` to 1 at `max`, each side
 * scaled on its own. Nothing is clamped.
 */
export function normalizeAxis(axis: AxisInfo, value: number): number {
  const { min, max } = axis;
  const v = axis.inverted ? min + max - value : value;
  const c = axis.inverted ? min + max - axis.center : axis.center;
  if (c === min) return (v - min) / (max - min);
  return v >= c ? (v - c) / (max - c) : (v - c) / (c - min);
}

/** A trigger counts as pressed from this fraction of its travel, and as released again below
 * `TRIGGER_RELEASE`. Two points rather than one, because a trigger resting near a single
 * threshold chatters across it. */
export const TRIGGER_PRESS = 0.18;
export const TRIGGER_RELEASE = 0.08;

// ---- Devices ----------------------------------------------------------------------------------

// Every closed list is a const array with its type drawn from it, so the parser and the tests
// use the very list the type names.

export const BUSES = ['usb', 'bluetooth', 'dongle', 'unknown'] as const;
export type Bus = (typeof BUSES)[number];

/**
 * How a report rate was counted, which decides what it is worth: every report the device sent
 * (HID reads, WebHID), state changes only (XInput's packet counter moves only when the state
 * does), or a count capped by a polling source (Chrome samples pads every 4 ms, so ~250 Hz).
 */
export const RATE_KINDS = ['reports', 'state_changes', 'capped'] as const;
export type RateKind = (typeof RATE_KINDS)[number];

/** What a device's `reportRate` capability can say: a kind, or that the source cannot count. */
export const REPORT_RATES = [...RATE_KINDS, 'none'] as const;

export const BUTTON_CHANGE_KINDS = ['complete', 'sampled'] as const;

/**
 * Whether a source reads a pad's touch surface, motion sensors or battery. `read`: it does, and
 * the device declares it. `after_switch`: the pad has it, but its current report does not carry
 * it until the pad is switched to its full report, as a Bluetooth Sony pad in its reduced mode.
 * `none`: the source cannot read it for this pad, whether or not the pad has it.
 */
export const EXTRA_SUPPORT = ['read', 'after_switch', 'none'] as const;
export type ExtraSupport = (typeof EXTRA_SUPPORT)[number];

/**
 * Whether a source can write to a device, such as to rumble it: `write`; `after_switch`, where
 * the write also switches the pad out of a reduced mode it started in, as it does a Bluetooth Sony
 * pad until it is turned off, so the page warns first (see the Bluetooth Sony warning in
 * docs/plan.md); or `none`.
 */
export const WRITE_SUPPORT = ['write', 'after_switch', 'none'] as const;
export type WriteSupport = (typeof WRITE_SUPPORT)[number];

/** What a source can measure for one device. The UI labels every number from this. */
export interface Capabilities {
  /**
   * `complete`: every press and release arrives. `sampled`: the source polls every `intervalUs`
   * at best, so a press and release inside one interval can be missed.
   */
  buttonChanges: { kind: 'complete' } | { kind: 'sampled'; intervalUs: number };
  /** How this device's report rate is counted, or `none` when the source cannot count it. */
  reportRate: (typeof REPORT_RATES)[number];
  /** Whether the source reads the pad's touch surface, motion sensors and battery. Absent means
   * `none`, as from an engine older than protocol 0.4; every source here says all three. */
  touch?: ExtraSupport;
  motion?: ExtraSupport;
  battery?: ExtraSupport;
  /** Whether the source can rumble the pad. Absent means `none`, as from an engine older than
   * protocol 0.6. The Gamepad API's pads say `none`: whether the browser can rumble one is asked
   * of its actuator, which can come after the pad does. */
  rumble?: WriteSupport;
  /** Whether the source can set the pad's light bar, its player lights and its adaptive triggers'
   * effects (see the Light test and the Trigger test in docs/plan.md). Absent means `none`, as
   * from an engine older than protocol 0.8, and the Gamepad API, which has no lights. */
  light?: WriteSupport;
  players?: WriteSupport;
  triggers?: WriteSupport;
  /** Whether the source can set a Switch Pro Controller's Home ring, and play tones on its
   * actuators for the motor test (see The stage in docs/plan.md). Absent means `none`, as from
   * an engine older than protocol 0.9. */
  home?: WriteSupport;
  tones?: WriteSupport;
  /** Whether the source reads what the pad's player lights show, as a Switch Pro Controller says
   * when asked. Absent means `none`, as from an engine older than protocol 0.9. */
  playerLights?: ExtraSupport;
  /** Whether the source can rumble the pad's trigger motors, as an Xbox One or Series pad has
   * beside its grips' (see Xbox's stage in docs/plan.md): `write` or `none`. Absent means `none`,
   * as from an engine older than protocol 0.10. */
  triggerRumble?: WriteSupport;
  /** Whether the source reads the pad's touch sensors, as the Steam Controller's in its sticks
   * and grips. Absent means `none`, as from an engine older than protocol 0.13. */
  capsense?: ExtraSupport;
}

/** What a source may say it can write to a device, each a `WriteSupport`: every write, so a
 * recording, which takes none, says `none` for each. */
export const WRITES = [
  'rumble',
  'light',
  'players',
  'triggers',
  'home',
  'tones',
  'triggerRumble'
] as const satisfies readonly (keyof Capabilities)[];

/**
 * A touch surface, such as the DualSense's touchpad. It tracks up to `contacts` fingers at once,
 * each at a raw `x` from 0 to `width` − 1 and `y` from 0 to `height` − 1, from the top left as
 * the player holds the pad. `raw` says where it sits in the report, for the raw report view.
 * `surfaces`, where there are several of that size, as the Steam Controller's two trackpads, says
 * how many: the contacts are shared between them in order, the same number on each. Absent means
 * one, as from an engine older than protocol 0.12.
 */
export interface TouchInfo {
  raw: string;
  contacts: number;
  width: number;
  height: number;
  surfaces?: number;
}

/**
 * A pad's motion sensors: a gyroscope and an accelerometer, three axes each, sent as the pad's
 * signed 16-bit values. `gyroRange` and `accelRange` are the sensors' nominal full scale: a raw
 * 32768 is that many degrees a second, or that many g. Raw, they give approximate units.
 * `calibrated` says the source applied the pad's own calibration (docs/plan.md, Engine messages):
 * the values keep the same units, 32768 still the full scale, rounded to whole ones. `clock`,
 * when the pad reports one, is the sensors' own clock, which each motion row carries last: its
 * ticks a second, and the bits it counts in before it wraps to 0.
 */
export interface MotionInfo {
  raw: string;
  gyroRange: number;
  accelRange: number;
  calibrated?: true;
  clock?: { hz: number; bits: number };
}

/** SDL3's capsense: the touch sensors a pad may have, each touched or not, in SDL's order: the
 * top of the left stick and of the right, and the left grip and the right. */
export const CAPSENSE = ['left_stick', 'right_stick', 'left_grip', 'right_grip'] as const;
export type CapSenseId = (typeof CAPSENSE)[number];

/** A pad's touch sensors, as the Steam Controller's: which it has, each once, in the order their
 * bits run in its state and rows. `raw` says where they sit in the report, for the raw report
 * view. */
export interface CapSenseInfo {
  raw: string;
  sensors: readonly CapSenseId[];
}

/** A battery, whose level reads from 0, empty, to `max`, full. */
export interface BatteryInfo {
  raw: string;
  max: number;
}

/** Whether a battery is charging, as the pad says. `error` covers every fault it reports, such as
 * a temperature out of range; `unknown`, a status padbench cannot read. */
export const BATTERY_STATUSES = ['discharging', 'charging', 'full', 'error', 'unknown'] as const;
export type BatteryStatus = (typeof BATTERY_STATUSES)[number];

/** A battery's level, from 0 to its declared `max`, and its status. */
export interface BatteryState {
  level: number;
  status: BatteryStatus;
}

/** A colour, its red, green and blue each from 0 to 255. */
export type Rgb = [red: number, green: number, blue: number];

/** The colours a pad stores of itself, as a Switch Pro Controller does: its body's and its
 * buttons', and its grips', the left's then the right's, where it stores those too. */
export interface PadColours {
  body: Rgb;
  buttons: Rgb;
  grips?: [left: Rgb, right: Rgb];
}

/** Player lights the source reads, as a Switch Pro Controller's: how many the pad has. */
export interface PlayerLightsInfo {
  count: number;
}

/** What a pad's player lights show: those lit and those flashing, a bit each from player 1's, the
 * first from the left, each below 2 to the power of the declared count, and never both for one,
 * since a light both lit and flashing shows lit. */
export interface PlayerLightsState {
  lit: number;
  flashing: number;
}

/** The sources, in the order the page lists them: the Gamepad API, WebHID beside it in Chromium
 * browsers, the keyboard read as a controller in a browser, and the engine in the
 * app, which reads the keyboard itself there. */
export const SOURCE_KINDS = ['gamepad', 'webhid', 'keyboard', 'engine'] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

/**
 * One connection's id: unique in the page's session and never reused, even when the same pad
 * reconnects. Each source prefixes its own: `gamepad:3`, `webhid:0`, `engine:<session>:<id>`.
 * Never the Gamepad API's index, which Chrome reuses for a different pad. What remembers a pad's
 * settings across connections is `DeviceInfo.key`.
 */
export type DeviceId = string;

/** A connected device, as every source describes it. */
export interface DeviceInfo {
  id: DeviceId;
  source: SourceKind;
  /** What remembers this pad's settings: see `deviceKey`. */
  key: string;
  /** The product name the device reports, with any browser decoration removed. Never
   * translated, and never made up: absent when the device gives none. */
  name?: string;
  /** USB vendor and product ids: both present, or both absent. */
  vendor?: number;
  product?: number;
  bus: Bus;
  /** The buttons it has. Button changes name a button by its index in this list. */
  buttons: readonly ButtonInfo[];
  /** The axes it has. Axis rows carry values in this order. */
  axes: readonly AxisInfo[];
  /** Its touch surface, motion sensors and battery, each only when the source reads it, as
   * `capabilities` says with `read`. */
  touch?: TouchInfo;
  motion?: MotionInfo;
  battery?: BatteryInfo;
  /** Its player lights, when the source reads them, as `capabilities` says with `read`. */
  playerLights?: PlayerLightsInfo;
  /** Its touch sensors, when the source reads them, as `capabilities` says with `read`. */
  capsense?: CapSenseInfo;
  /** The colours it stores of itself, where it does and the source read them. */
  colours?: PadColours;
  capabilities: Capabilities;
  /** What the source itself reported about the device, verbatim, for a details line people can
   * copy into a report: the Gamepad API's `id` and `mapping`, and how many buttons and axes it
   * lists. `xinput` says the browser read the pad as an XInput pad, whose name says nothing of
   * which pad it is, which could be the device Windows makes for every Xbox pad (see
   * Controllers.linkOf). Never translated, and never used to recognize the pad. */
  reported?: { id: string; mapping: string; buttons: number; axes: number; xinput: boolean };
  /** What a HID source reported of the device's report descriptor (see `HidDescription`). */
  hid?: HidDescription;
  /** Where the names of controls its source could only number came from, once the page named
   * them (control-map.ts): its record, its ids, as for a DualShock 4's, which every pad presenting
   * them copies, the person's own guided capture of it or check of every control, the recording
   * it plays back from, SDL_GameControllerDB, or a guess, for a generic pad none of them names,
   * from how it describes its axes and the buttons its player pressed for it (control-guess.ts).
   * Never from a source itself. */
  named?: 'record' | 'ids' | 'capture' | 'sdl' | 'recording' | 'guess';
  /** From a source that thins its axis rows, the engine: whether it sends them `thinned` or, as
   * the Raw tab can ask, in `full`. Absent from a source that thins nothing. */
  stream?: (typeof STREAMS)[number];
  /** The keyboard read as a controller (see Keyboard below), from the browser's keyboard source
   * or the engine's. It has no name, ids or raw control names, and its key is `keyboard`. */
  keyboard?: true;
  /** Played back by the recorded source from this recording, named by its file, rather than read
   * now: `source` is the one it was recorded through. It takes no writes, is never linked to a pad
   * read now, and has nothing of its source's own to set, such as the keyboard's map. */
  recording?: string;
}

/**
 * What a HID device reports of itself, verbatim, from WebHID or the engine's HID reader: its
 * product name, and each top-level collection's usage page and usage, with the input reports it
 * declares, by id (0 to 255, 0 when the device uses none) and length in bytes after the id, and
 * the items those reports are made of. For the details line people copy into a report, for the
 * bus a decoder reads from the declared reports, for the decoder a generic pad's items make, and
 * for the guided capture's file. Never translated.
 */
export interface HidDescription {
  productName: string;
  collections: {
    usagePage: number;
    usage: number;
    inputReports: [id: number, bytes: number][];
    /** Every item of the collection's input reports, its child collections' included, in the
     * order the descriptor declares them within each report. Absent from an engine older than
     * protocol 0.7. */
    items?: HidItem[];
  }[];
}

/**
 * One main item of an input report, as WebHID's `HIDReportItem` gives it, in its names: what
 * decides where its fields are and how they read. It has `reportCount` fields of `reportSize`
 * bits each, which follow the item before it in the same report, the first from the first bit
 * after the report id. Its usages are extended ones, the usage page in the high 16 bits: one per
 * field in `usages`, the last standing for any fields after it, or a range from `usageMinimum` to
 * `usageMaximum`; a constant item, padding, has none. The logical range is signed, as WebHID
 * gives it, extended from the descriptor's own byte count, so a maximum written as the byte 0xFF
 * reads −1 there; a decoder reads it in the field's own width (see hid/generic.ts).
 */
export interface HidItem {
  /** The report it is in, 0 for a device that numbers none. */
  reportId: number;
  reportSize: number;
  reportCount: number;
  usages?: number[];
  usageMinimum?: number;
  usageMaximum?: number;
  logicalMinimum: number;
  logicalMaximum: number;
  isConstant: boolean;
  /** An array's fields each hold the index of a usage in effect, rather than one usage's value. */
  isArray: boolean;
  isAbsolute: boolean;
  hasNull: boolean;
}

/** The device key of a pad that reports no ids and no name, which every such pad shares. */
export const UNKNOWN_KEY = 'unknown';

/**
 * The key a pad's settings are remembered by: `vvvv:pppp` in lowercase hex when both ids are
 * known, otherwise `name:` and the trimmed name, otherwise UNKNOWN_KEY. Never a serial number or
 * a MAC address.
 */
export function deviceKey(vendor?: number, product?: number, name?: string): string {
  if (vendor !== undefined && product !== undefined) {
    const hex = (n: number) => n.toString(16).padStart(4, '0');
    return `${hex(vendor)}:${hex(product)}`;
  }
  const trimmed = name?.trim();
  return trimmed ? `name:${trimmed}` : UNKNOWN_KEY;
}

/** Whether a device key is made of the pad's ids, rather than of its name or of nothing (see
 * deviceKey). */
export function keyOfIds(key: string): boolean {
  return key !== UNKNOWN_KEY && !key.startsWith('name:');
}

/**
 * A device's state at time `t`, which includes every change up to and including `t`: the
 * indices of the buttons held, every axis's raw value in `DeviceInfo.axes` order, and how many
 * button changes the device has made so far. A device that declares touch, motion or a battery
 * has its latest values here too: a touch row's and a motion row's without their time, and the
 * battery's reading; one that declares player lights, what they show, once the pad has said; and
 * one that declares touch sensors, those touched, a bit each in their declared order.
 */
export interface DeviceState {
  t: Micros;
  held: readonly number[];
  axes: readonly number[];
  changeCount: number;
  touch?: readonly number[];
  motion?: readonly number[];
  battery?: BatteryState;
  playerLights?: PlayerLightsState;
  capsense?: number;
}

// ---- Keyboard ---------------------------------------------------------------------------------
//
// A keyboard read as a controller: every keyboard as one device, whose keys are mapped to
// controls. Keys are named by `KeyboardEvent.code`, the physical key, in the browser and the
// engine alike, and never leave the source that reads them: the device declares, and its input
// carries, control ids only. See docs/plan.md, Keyboard source.

/**
 * The keys a keyboard map may use. Escape is the browser's exit key, and the keys the OS acts on
 * or that lock rather than press (the Windows and Command keys, Caps Lock, Num Lock, Scroll Lock,
 * Pause, Print Screen) are left out. The engine turns Raw Input's scan codes into these names.
 */
export const KEY_CODES = [
  ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((letter) => `Key${letter}`),
  ...'0123456789'.split('').map((digit) => `Digit${digit}`),
  'Minus',
  'Equal',
  'BracketLeft',
  'BracketRight',
  'Backslash',
  'Semicolon',
  'Quote',
  'Backquote',
  'Comma',
  'Period',
  'Slash',
  'IntlBackslash',
  'IntlRo',
  'IntlYen',
  'Space',
  'Enter',
  'Tab',
  'Backspace',
  'ShiftLeft',
  'ShiftRight',
  'ControlLeft',
  'ControlRight',
  'AltLeft',
  'AltRight',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Insert',
  'Delete',
  'Home',
  'End',
  'PageUp',
  'PageDown',
  ...Array.from({ length: 12 }, (_, i) => `F${i + 1}`),
  ...'0123456789'.split('').map((digit) => `Numpad${digit}`),
  'NumpadDecimal',
  'NumpadAdd',
  'NumpadSubtract',
  'NumpadMultiply',
  'NumpadDivide',
  'NumpadEnter'
] as const;

/** The key that takes focus off the browser's keyboard test area. Never mapped. */
export const KEYBOARD_EXIT = 'Escape';

/**
 * The controls a key can stand for, in the order the mapping lists them: the ones GP2040-CE's
 * keyboard mode maps. Triggers are declared as axes from 0 to 1, as SDL's are.
 */
export const KEYBOARD_CONTROLS = [
  'dpad_up',
  'dpad_down',
  'dpad_left',
  'dpad_right',
  'south',
  'east',
  'west',
  'north',
  'left_shoulder',
  'right_shoulder',
  'left_trigger',
  'right_trigger',
  'back',
  'start',
  'left_stick',
  'right_stick',
  'guide',
  'misc1'
] as const satisfies readonly (StandardButtonId | StandardAxisId)[];
export type KeyboardControl = (typeof KEYBOARD_CONTROLS)[number];

/** Which key each mapped control is on; a control left out is unmapped. No key is on two. */
export type KeyMap = Partial<Record<KeyboardControl, string>>;

/** The keyboard device's controls for a map: its mapped buttons in SDL's order, then its mapped
 * triggers, left first, as axes from 0 to 1 with no raw name. */
export function keyboardControls(map: KeyMap): { buttons: ButtonInfo[]; axes: AxisInfo[] } {
  const buttons: ButtonInfo[] = STANDARD_BUTTONS.filter(
    (id) => (map as Record<string, string | undefined>)[id] !== undefined
  ).map((id) => ({ id }));
  const axes: AxisInfo[] = (['left_trigger', 'right_trigger'] as const)
    .filter((id) => map[id] !== undefined)
    .map((id) => ({ id, raw: '', min: 0, max: 1, center: 0, inverted: false }));
  return { buttons, axes };
}

/** What a keyboard can measure: every key change, as it happens; no rate, since a keyboard sends
 * only when a key changes; and no touch, motion or battery. */
export const KEYBOARD_CAPABILITIES: Capabilities = {
  buttonChanges: { kind: 'complete' },
  reportRate: 'none',
  touch: 'none',
  motion: 'none',
  battery: 'none'
};

/** The device key the keyboard's settings are remembered by. */
export const KEYBOARD_KEY = 'keyboard';

// ---- Input ------------------------------------------------------------------------------------

/**
 * Page time: whole microseconds on the page's own clock, `Math.round(performance.now() * 1000)`,
 * whichever source the input came from. Each source converts its own timestamps before anything
 * else sees them. May be negative for something from before the page loaded.
 */
export type Micros = number;

/** One press (1) or release (0): `[time, button index, value]`. Never dropped. */
export type ButtonChange = [t: Micros, index: number, value: 0 | 1];

/** One sample of every axis: `[time, ...values]`, in `DeviceInfo.axes` order. */
export type AxisRow = number[];

/**
 * The touch surface at one time: `[time, id, x, y, ...]`, three values for each of the declared
 * contacts in turn. `id` is the pad's own number for the finger on that contact, which changes
 * when a new finger lands, or −1 while none is, when `x` and `y` hold whatever the pad last sent.
 * A row comes only when something in it changed.
 */
export type TouchRow = number[];

/** One motion reading: `[time, gyro x, y, z, accelerometer x, y, z]`, raw or as `calibrated`
 * says, then the sensors' clock when the device declares one. */
export type MotionRow = number[];

/** A battery's reading at `t`, in a batch only when it changed since the batch before. */
export interface BatteryReading extends BatteryState {
  t: Micros;
}

/** What the player lights show from `t`, in a batch only when it changed since the batch before
 * or the device's state. */
export interface PlayerLightsReading extends PlayerLightsState {
  t: Micros;
}

/** The touch sensors touched from `t`: a bit each, in the order the device declares them. */
export type CapSenseRow = [t: Micros, touched: number];

/** The values in a touch row after its time: three for each contact. */
export function touchValues(touch: TouchInfo): number {
  return touch.contacts * 3;
}

/** The values in a motion row after its time: six, and the clock when there is one. */
export function motionValues(motion: MotionInfo): number {
  return motion.clock ? 7 : 6;
}

/**
 * One report exactly as the device sent it, for the raw report view: its report id, 0 for a
 * device that numbers none, and its bytes after the id.
 */
export interface RawReport {
  t: Micros;
  id: number;
  data: DataView;
}

/**
 * Input from one device since its last batch. Times never go backwards within a device. Button
 * changes, rows and battery readings are later than the state of its last `connected` or
 * `changed`; a raw
 * report can have that state's time, since the report that gave the state is passed on raw too.
 * Each button's changes alternate between press and release. A batch and its arrays belong to the sink once passed: the source
 * never touches them again, so the sink may keep them without copying.
 */
export interface InputBatch {
  device: DeviceId;
  /** The number of this device's first change in `buttons`: its `changeCount` before them. */
  firstChange: number;
  buttons: ButtonChange[];
  axes: AxisRow[];
  /** Every report the device sent in the batch, from a source that sees them (WebHID). */
  reports?: RawReport[];
  /** Touch and motion rows, from a device that declares them; absent when there are none. */
  touch?: TouchRow[];
  motion?: MotionRow[];
  /** The battery's latest reading, when it changed since the batch before. */
  battery?: BatteryReading;
  /** What the player lights show, when the pad said something new since the batch before. */
  playerLights?: PlayerLightsReading;
  /** Every change of the touch sensors touched, from a device that declares them; absent when
   * there is none. */
  capsense?: CapSenseRow[];
}

/** A report rate, counted over the `windowUs` ending at `t`. */
export interface RateMeasurement {
  device: DeviceId;
  t: Micros;
  hz: number;
  kind: RateKind;
  windowUs: number;
}

/** Input from `from` to `to` is missing: only axis rows, or everything, button changes too; and
 * why, where the source knows: the browser stopped reporting while the page was `hidden`, or, as
 * WebKit does, while its window was not in front (`unfocused`). */
export interface InputGap {
  device: DeviceId;
  from: Micros;
  to: Micros;
  lost: 'axes' | 'all';
  cause?: 'hidden' | 'unfocused';
}

// ---- Sources ----------------------------------------------------------------------------------

/**
 * Where a source is. `unavailable`: it cannot run here (no Gamepad API, no engine). `restarting`:
 * its backend went away and is coming back. `failed`: it stopped with an error. `incompatible`:
 * the engine speaks a protocol major this UI does not know.
 */
export type SourceStatus =
  'starting' | 'live' | 'restarting' | 'failed' | 'incompatible' | 'unavailable';

/**
 * What a source feeds. `connected` comes once per id, before anything else about it; `changed`
 * delivers a new description and an authoritative state for a known id, which replaces whatever
 * the UI built up; nothing about an id comes after its `disconnected`, at which its held buttons
 * count as released. Where the source keeps listening for the pad, as WebHID does for one gone
 * silent, `disconnected` names the id its next report will declare it under, `next`, so the UI can
 * take that reading for the same pad.
 */
export interface InputSink {
  connected(device: DeviceInfo, state: DeviceState): void;
  changed(device: DeviceInfo, state: DeviceState): void;
  input(batch: InputBatch): void;
  rate(measurement: RateMeasurement): void;
  gap(gap: InputGap): void;
  disconnected(device: DeviceId, t: Micros, next?: DeviceId): void;
  status(kind: SourceKind, status: SourceStatus): void;
}

/**
 * Every way of reading controllers implements this. Sources start in the root layout, after the
 * page mounts, never at a module's top level: pages are prerendered in Node. `stop` disconnects
 * every device the source still has; a stopped source is not started again. The recorded source
 * reads no controller, but plays back what one of the others read, as that source.
 */
export interface InputSource {
  readonly kind: SourceKind | 'recorded';
  start(sink: InputSink): void;
  stop(): void;
}

// ---- The engine's wire protocol ---------------------------------------------------------------
//
// JSON lines between the engine and the UI. Both directions are UTF-8 without a byte-order mark,
// one JSON object per line, each ended by a single LF; the engine never writes CR. The host
// relays the engine's lines to the page unchanged, without their LF.
//
// Numbers are JSON integers, written without a fraction or an exponent: `seq`, `id`, every time
// and every raw axis value are safe integers (a C# long), times and `seq` from 0, `windowUs` and
// `intervalUs` from 1; `req` is from 0 to 4294967295; `vendor` and `product` from 0 to 65535.
// An optional field is omitted when absent, never null, in both directions.
//
// Within a major version, lines only gain new message types and new optional fields, which an
// older UI skips. Anything else is a new major, including a new value in any closed list (a
// bus, a reason code, a control id), and the UI refuses a major it does not know. The UI and the
// engine ship together in the app, so this costs nothing there.

/** The protocol this UI speaks, as `major.minor`. */
export const PROTOCOL = '0.13';
export const PROTOCOL_PATTERN = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/;

/**
 * Why a command was rejected, or something failed; `ok` when nothing did. One list, which the
 * engine's C# follows, and exactly the codes used across shared/protocol/messages/.
 * `unknown_command`: `type` is a string that names no command. `line_too_long`: over
 * `MAX_COMMAND_BYTES`. `invalid_command`: any other rejected command. `xinput_unavailable`:
 * neither XInput DLL could be loaded, so the engine reads no XInput pads.
 */
export const REASON_CODES = [
  'ok',
  'unknown_command',
  'invalid_command',
  'line_too_long',
  'xinput_unavailable'
] as const;
export type ReasonCode = (typeof REASON_CODES)[number];

/** The longest command line the engine reads, in bytes, before its LF; a CR counts. A longer
 * line is skipped through its LF and answered with a `line_too_long` log line. */
export const MAX_COMMAND_BYTES = 4096;

/** Engine time: whole microseconds on the engine's own clock. The engine source converts every
 * one to page time (`Micros`) before anything else sees it. */
export type EngineMicros = number;

/** A device's stream: `thinned` unless a panel asked for every sample with `stream`. */
export const STREAMS = ['thinned', 'full'] as const;

export const LOG_LEVELS = ['info', 'warn', 'error'] as const;

/**
 * Every line carries `seq`, one more than the line before, so the UI can spot a lost line. A
 * `hello` starts the count again for the UI: within one engine session it keeps rising, and a new
 * session may start anywhere.
 */
interface WireLine {
  seq: number;
}

/**
 * The first answer to `attach`: who the engine is. `req` is the attach's, so a page knows its own
 * hello from one answering an earlier page. `t` is the engine's time as it read the attach line,
 * which makes the attach its first clock round trip. A new `session` means the engine restarted,
 * and the UI drops everything it had from the old one. `keyboard` says whether keyboard capture
 * is on, as the latest `keyboard` line did.
 */
export interface HelloMessage extends WireLine {
  type: 'hello';
  req: number;
  session: string;
  protocol: string;
  engine: string;
  t: EngineMicros;
  keyboard: boolean;
}

/**
 * A device, with its current state. Sent when a device appears, when its `caps` or `stream`
 * change, and for every connected device in each attach's snapshot. Later lines name it by `id`,
 * and its buttons and axes by index. For an id already declared, only `caps`, `stream`, `t`,
 * `state` and `n` may differ: a device whose name, ids, bus, buttons, axes, touch, motion or
 * battery change is `removed` and comes back under a new id, as does a pad that is unplugged and
 * plugged in again.
 *
 * `state` is the device's state at `t` and includes every change up to it. Every button change,
 * row and battery reading sent later for this id is later than `t`. `n` is how many button
 * changes the device has made so far.
 *
 * `touch`, `motion`, `battery`, `playerLights` and `capsense` are declared exactly when `caps`
 * says `read` for them, and `state` then carries their latest values: a touch row's and a motion
 * row's without the time, the battery's reading, whose level is at most the declared `max`, what
 * the player lights show, once the pad has said, and the touch sensors touched, a bit each in
 * their declared order. `colours` is part of the declaration.
 */
export interface DeviceMessage extends WireLine {
  type: 'device';
  /** The connection's id: a counter, unique in this engine session, never reused in it. */
  id: number;
  t: EngineMicros;
  name?: string;
  vendor?: number;
  product?: number;
  bus: Bus;
  buttons: ButtonInfo[];
  axes: AxisInfo[];
  touch?: TouchInfo;
  motion?: MotionInfo;
  battery?: BatteryInfo;
  playerLights?: PlayerLightsInfo;
  capsense?: CapSenseInfo;
  colours?: PadColours;
  caps: Capabilities;
  state: {
    held: number[];
    axes: number[];
    touch?: number[];
    motion?: number[];
    battery?: BatteryState;
    playerLights?: PlayerLightsState;
    capsense?: number;
  };
  n: number;
  /** `thinned` unless a panel asked this device for its full stream (see `StreamCommand`). */
  stream: (typeof STREAMS)[number];
  /** A HID device's report descriptor, as a HID reader sees it. Part of the declaration. */
  hid?: HidDescription;
  /** The keyboard, read as a controller while capture is on (see `KeyboardCommand`): only ever
   * `true`, and part of the declaration. Its controls are `keyboardControls` of the map. */
  keyboard?: true;
}

/**
 * One device's input since its last batch: about 60 a second, and at once on a button change.
 * `n` is the number of the first change in `b`: how many changes the device had made before it.
 * Within each list, times never go backwards; each button's changes alternate between press and
 * release, starting from its state in the device's latest `device` line.
 */
export interface BatchMessage extends WireLine {
  type: 'batch';
  id: number;
  n: number;
  /** Every button change: `[t, index, value]`. */
  b: [t: EngineMicros, index: number, value: 0 | 1][];
  /** Axis samples: `[t, ...values]`, one value per declared axis. */
  a: number[][];
  /**
   * Raw input reports, from a source that reads them (HID): the latest of each report id the
   * device sent since its last batch, each once, at the time it arrived, with `data` the bytes
   * after the id in lowercase hexadecimal. The latest, not every one, so a pad reporting at 8 kHz
   * sends no more of them than a batch does; enough for the raw report view and the guided
   * capture. Times never go back, and a report may have its device line's time, since the report
   * that gave the state can be passed on raw too.
   */
  r?: WireReport[];
  /** Touch rows, `TouchRow`s in engine time, from a device that declares touch: thinned to the
   * last of each 4 ms window and every row where a contact's id changes, unless the stream is
   * full. Absent when there are none. */
  c?: number[][];
  /** Motion rows, `MotionRow`s in engine time, from a device that declares motion: thinned to
   * the last of each 4 ms window, unless the stream is full. Absent when there are none. */
  m?: number[][];
  /** The battery's latest reading, when it changed since the device's last batch or device
   * line. */
  p?: { t: EngineMicros; level: number; status: BatteryStatus };
  /** What the player lights show, when the pad said something new since the device's last batch
   * or device line. Never thinned. */
  l?: { t: EngineMicros; lit: number; flashing: number };
  /** Every change of the touch sensors touched, `CapSenseRow`s in engine time, from a device that
   * declares them. Never thinned. Absent when there is none. */
  k?: number[][];
}

/** One raw input report on the wire: see `BatchMessage.r`. */
export interface WireReport {
  t: EngineMicros;
  id: number;
  data: string;
}

/** Once a second per device while attached, counted by the engine before any thinning, over the
 * `windowUs` ending at `t`. */
export interface RateMessage extends WireLine {
  type: 'rate';
  id: number;
  t: EngineMicros;
  hz: number;
  kind: RateKind;
  windowUs: number;
}

/** The device is gone. Written after its last batch, which carries every change up to `t`; its
 * held buttons count as released at `t`. The id is never declared again in this session. */
export interface RemovedMessage extends WireLine {
  type: 'removed';
  id: number;
  t: EngineMicros;
}

/** The engine dropped this device's axis rows from `from` to `to` (`from` ≤ `to`), because a
 * bounded queue was full. Button changes are never dropped. */
export interface GapMessage extends WireLine {
  type: 'gap';
  id: number;
  from: EngineMicros;
  to: EngineMicros;
}

/**
 * Something for the log. `message` is an English diagnostic for the log file and "Copy details"
 * only, never shown as UI text; `code` says what happened in a form the UI can translate. Never
 * carries key codes or typed text.
 */
export interface LogMessage extends WireLine {
  type: 'log';
  level: (typeof LOG_LEVELS)[number];
  message: string;
  code?: ReasonCode;
}

/**
 * Whether the engine is capturing keys, sent in answer to every `keyboard` command it carries
 * out, attached or not, before the keyboard's `device` line and the command's `ack`. The host
 * follows it for the tray, since it relays every line (see docs/plan.md, Keyboard source).
 */
export interface KeyboardMessage extends WireLine {
  type: 'keyboard';
  on: boolean;
}

/** The answer to a command that carried `req`, except an accepted `clock`. `ok` is true exactly
 * when `code` is `ok`. */
export interface AckMessage extends WireLine {
  type: 'ack';
  req: number;
  ok: boolean;
  code: ReasonCode;
}

/** The answer to an accepted `clock`: the engine's time as it read the command's line. */
export interface ClockMessage extends WireLine {
  type: 'clock';
  req: number;
  t: EngineMicros;
}

export type EngineMessage =
  | HelloMessage
  | DeviceMessage
  | BatchMessage
  | RateMessage
  | RemovedMessage
  | GapMessage
  | LogMessage
  | KeyboardMessage
  | AckMessage
  | ClockMessage;

// ---- Commands, from the UI and the host to the engine -----------------------------------------
//
// A command with a readable `req` gets exactly one answer carrying it: `hello` then the snapshot
// then `ack` for an accepted attach, `clock` for an accepted clock, and `ack` for anything else,
// accepted or rejected. `req` is readable when the line is at most MAX_COMMAND_BYTES, is exactly
// one JSON object with no member named twice, and its top-level `req` is an integer from 0 to
// 4294967295. A rejected command without a readable `req` gets a `log` line with the code
// instead. The engine rejects unknown commands, unknown fields, and fields of the wrong type.

/**
 * Start sending to a new page. The engine writes `hello`, then a `device` line for every
 * connected device, then the `ack`, back to back with nothing between them; the ack marks the end
 * of the snapshot. Changes during the snapshot arrive in the first batch after it. Rows the
 * engine held from before an attach are never sent after it: the snapshot's state has them.
 * An attach resets every device's stream to thinned. Only the host sends it (see ENGINE_ATTACH).
 */
export interface AttachCommand {
  type: 'attach';
  req: number;
}

/**
 * Stop sending, because the page is gone or navigating. Until the next attach, the engine writes
 * no `device`, `batch`, `rate`, `removed` or `gap` lines, though it still answers commands and
 * may log; it drops each device's unsent rows. It keeps capturing, and keeps its session, `seq`,
 * id counter and each device's declaration, state and change count, so the next snapshot is
 * exact. Only the host sends it.
 */
export interface DetachCommand {
  type: 'detach';
  req?: number;
}

/** Ask for the engine's time, for the clock offset. */
export interface ClockCommand {
  type: 'clock';
  req: number;
}

/**
 * Ask for one device's full stream, every axis row as read, or its thinned one again (see Engine
 * messages in docs/plan.md). The engine sends the device's pending batch, then a `device` line
 * with the new `stream`, then the `ack`; while detached it only acks, and every attach resets
 * each device to thinned. A device the engine does not have is rejected with `invalid_command`.
 */
export interface StreamCommand {
  type: 'stream';
  req: number;
  /** The engine's own id for the device, as its `device` line gives it. */
  id: number;
  stream: (typeof STREAMS)[number];
}

/**
 * Turns keyboard capture on with a map, a new map, or off, with no keys. `keys` maps each control
 * to its key, from `KEYBOARD_CONTROLS` and `KEY_CODES`, with no key twice; anything else is
 * rejected with `invalid_command`. The engine reads only these keys, and sends control ids only.
 *
 * Carried out, it is answered by the old keyboard device's `removed`, when there was one; a
 * `keyboard` line; the new keyboard's `device` line, when capture is on; and the `ack`. While
 * detached, by the `keyboard` line and the `ack`. An engine that cannot capture keys here turns
 * capture off, and acks `invalid_command` after a `log` line saying why.
 */
export interface KeyboardCommand {
  type: 'keyboard';
  req: number;
  keys: KeyMap;
}

/** The longest a rumble may last, in microseconds, as the Gamepad API's spec advises. */
export const RUMBLE_MAX_US = 5_000_000;

/**
 * Rumbles a device: `strong` is the low-frequency motor and `weak` the high-frequency one, as the
 * Gamepad API names them (XInput's left and right), each an integer from 0 to 65535, for
 * `durationUs`, from 1 to RUMBLE_MAX_US; and on a pad with trigger motors, an Xbox One or Series
 * pad's, those too, `leftTrigger` and `rightTrigger` the same way, each absent as 0. A later rumble
 * replaces the one going on, and all at 0 stop it at once; the engine stops the motors itself when
 * the time is up, and before it exits. Acked `ok` once the motors are set. A device the engine
 * does not have is rejected with `invalid_command`, and so, after a `log` line saying why, is one
 * whose `caps.rumble` is not `write` or `after_switch`, one whose `caps.triggerRumble` is not
 * `write` asked for its trigger motors, even at 0, or one the engine could not write to. A pad
 * whose `caps.rumble` is `after_switch` is switched to its full report by the rumble, and declared
 * again.
 */
export interface RumbleCommand {
  type: 'rumble';
  req: number;
  /** The engine's own id for the device, as its `device` line gives it. */
  id: number;
  strong: number;
  weak: number;
  leftTrigger?: number;
  rightTrigger?: number;
  durationUs: number;
}

/**
 * Sets a device's light bar, `light` its red, green and blue, each an integer from 0 to 255; its
 * player lights, `players` with a bit for each from the left, from 0 to 31, and to 15 on a pad with
 * four, with `flashing` the same way for those that flash, on a Switch Pro Controller; its Home
 * ring, `home`, a brightness from 0 to 15; or several, at least one. `flashing` goes only with
 * `players`, and shares no bit with it. They stay until set again, the engine exiting included,
 * which puts back only player lights the pad reported before the engine first set them. Acked `ok`
 * once the report that sets them is handed to the pad's writer. A device the engine does not have
 * is rejected with `invalid_command`, and so, after a `log` line saying why, is one whose
 * `caps.light`, `caps.players` or `caps.home`, for what the command sets, is not `write` or
 * `after_switch`, or one the engine could not write to. A pad whose caps say `after_switch` is
 * switched to its full report by the write, and declared again.
 */
export interface LightCommand {
  type: 'light';
  req: number;
  /** The engine's own id for the device, as its `device` line gives it. */
  id: number;
  light?: [red: number, green: number, blue: number];
  players?: number;
  flashing?: number;
  home?: number;
}

/** Which adaptive trigger a trigger command sets. */
export const TRIGGER_SIDES = ['left', 'right', 'both'] as const;

/**
 * Sets the effect on a device's left trigger, its right, or both: `effect` is the eleven bytes the
 * pad takes, which the UI builds (model/trigger-effects.ts), as 22 lowercase hexadecimal digits.
 * It stays until set again, and the engine sets each trigger it set back to off before it exits.
 * Acked, and refused for `caps.triggers`, as a light command is.
 */
export interface TriggerCommand {
  type: 'trigger';
  req: number;
  /** The engine's own id for the device, as its `device` line gives it. */
  id: number;
  side: (typeof TRIGGER_SIDES)[number];
  effect: string;
}

/** Which actuators a tone command plays on. */
export const TONE_SIDES = ['left', 'right', 'both'] as const;

/** The frequencies a tone may have, in hertz, and the most its amplitude may be: thousandths of the
 * most the actuators play safely. */
export const TONE_LOWEST_HZ = 41;
export const TONE_HIGHEST_HZ = 1253;
export const TONE_MOST_AMPLITUDE = 1000;

/**
 * Plays one frequency on a device's actuators, for the motor test (see The stage in
 * docs/plan.md): on `side`, the other at rest, at `hz`, an integer from TONE_LOWEST_HZ to
 * TONE_HIGHEST_HZ, and `amplitude`, from 0 to TONE_MOST_AMPLITUDE, for `durationUs`, from 1 to
 * RUMBLE_MAX_US. A later tone or rumble replaces the one going on, and an amplitude of 0 stops it
 * at once; the engine stops it itself when the time is up, and before it exits. Acked, and refused
 * for `caps.tones`, as a rumble is.
 */
export interface ToneCommand {
  type: 'tone';
  req: number;
  /** The engine's own id for the device, as its `device` line gives it. */
  id: number;
  side: (typeof TONE_SIDES)[number];
  hz: number;
  amplitude: number;
  durationUs: number;
}

/** What a page may send, through ENGINE_SEND. */
export type PageCommand =
  | ClockCommand
  | StreamCommand
  | KeyboardCommand
  | RumbleCommand
  | LightCommand
  | TriggerCommand
  | ToneCommand;

/** What only the host writes. */
export type HostCommand = AttachCommand | DetachCommand;

/** Everything the engine reads on stdin. */
export type EngineCommand = PageCommand | HostCommand;

// ---- The host's commands, which the page invokes ----------------------------------------------
//
// Each page's engine source starts its `req` counter at a random 32-bit value and counts up,
// wrapping at 2^32, and ignores answers to a req it is not waiting for. It ignores every line
// until the hello carrying its own attach's req. After that, a gap in `seq` or a line it cannot
// parse makes it attach again, and the new snapshot replaces what it had; an unknown protocol
// major makes it stop, as `incompatible`.
//
// Clock offset: after the attach's ack, the engine source sends CLOCK_ROUND_TRIPS clocks, one at
// a time, timing each from just before the invoke to the Channel delivering the answer. The
// offset comes from the fastest: its engine time minus the page time halfway through it, with
// half its round trip as the uncertainty. Until the offset exists, the source holds every line
// after the hello, then converts and delivers them in order; the offset then stays fixed until
// the next attach, so page times never jump. An answer that has not come within a second is
// lost.

/**
 * `invoke(ENGINE_ATTACH, { channel, events, req })`: the host makes `channel` (a
 * `Channel<string>`) the page's, taking it from any earlier page, writes `attach` with `req`,
 * and resolves. Engine lines then arrive on `channel`, and host events on `events` (a
 * `Channel<HostEvent>`). It rejects with a `HostError` when it cannot.
 */
export const ENGINE_ATTACH = 'engine_attach';

/** `invoke(ENGINE_SEND, { command })`: writes one `PageCommand`, and rejects with a `HostError`
 * for anything else. The host never forwards a string it has not parsed. */
export const ENGINE_SEND = 'engine_send';

export const CLOCK_ROUND_TRIPS = 5;

/** Why the host refused an invoke. */
export type HostError = 'engine_unavailable' | 'invalid_command';

/** What the host itself tells the page: the engine's process ended, with its exit code when it
 * had one. The page's engine devices are gone with it. */
export type HostEvent = { type: 'engine_exited'; code?: number };
