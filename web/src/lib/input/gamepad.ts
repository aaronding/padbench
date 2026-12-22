// The Gamepad API source, the default in every browser. The browser polls each pad in its own
// process and the page reads a snapshot, so this source reads once per animation frame and turns
// the difference between two snapshots into button changes and an axis row. A press and release
// between two frames is never seen, which the capabilities say, with the frames' interval as
// measured: a 120 Hz screen reads twice as often as a 60 Hz one. A change is timed by
// `Gamepad.timestamp`, once its unit is told, which is when the browser had it, at best a frame
// before the page read it (gamepad-clock.ts). With no pad to read, once it has measured the frames,
// it looks for one ten times a second instead, and at once when the browser says one came, so a
// page waiting for a pad asks the browser for no frames.

import { createContext } from 'svelte';
import type { Numbering } from '$lib/model/models';
import type { ControlMap } from './control-map';
import { FrameIntervals, GamepadClock } from './gamepad-clock';
import type { PadShape } from './gamepad-shape';
import {
  deviceKey,
  type AxisInfo,
  type ButtonChange,
  type ButtonId,
  type ButtonInfo,
  type Capabilities,
  type DeviceId,
  type DeviceInfo,
  type InputSink,
  type InputSource,
  type Micros
} from './contract';

/** The W3C standard layout's buttons by index, as SDL names them. 6 and 7 are the triggers,
 * which are axes here, as in SDL. */
const STANDARD_LAYOUT: readonly (ButtonId | undefined)[] = [
  'south',
  'east',
  'west',
  'north',
  'left_shoulder',
  'right_shoulder',
  undefined,
  undefined,
  'back',
  'start',
  'left_stick',
  'right_stick',
  'dpad_up',
  'dpad_down',
  'dpad_left',
  'dpad_right',
  'guide'
];

/**
 * Button 17, one past the W3C layout, which Chrome fills with a different button by maker: the
 * touchpad's click on Sony's pads, Capture on Nintendo's and Share on Microsoft's Series pads,
 * both of which SDL calls misc1. Any other maker's stays numbered, since nothing says what it is,
 * and so does Microsoft's on a pad with more than 18 buttons, where 17 to 20 are an Elite pad's
 * paddles.
 */
const BUTTON_17 = 17;
const BUTTON_17_BY_VENDOR: ReadonlyMap<number, ButtonId> = new Map([
  [0x054c, 'touchpad'],
  [0x057e, 'misc1'],
  [0x045e, 'misc1']
]);
const STANDARD_STICKS = ['leftx', 'lefty', 'rightx', 'righty'] as const;
const LEFT_TRIGGER = 6;
const RIGHT_TRIGGER = 7;

/** What button 17 of a standard pad with `buttons` buttons is, by its maker's `vendor` id, where
 * Chrome's use of it is known. */
function button17Of(vendor: number | undefined, buttons: number): ButtonId | undefined {
  const elite = vendor === 0x045e && buttons > BUTTON_17 + 1;
  return vendor === undefined || elite ? undefined : BUTTON_17_BY_VENDOR.get(vendor);
}

/**
 * The map that names button 17 of a pad the Gamepad API gave the standard layout but no ids, by
 * `vendor`, the vendor id of its maker as the page recognises it, from its model or every model it
 * could be: Chrome on a Mac gives no ids for the pads it reads through Apple's Game Controller
 * framework, its PlayStation pads among them, and fills their button 17 by maker as everywhere
 * else. None for any other pad, nor for a maker whose use of it is not known.
 */
export function button17ByMaker(
  device: Pick<DeviceInfo, 'source' | 'vendor' | 'buttons' | 'reported'>,
  vendor: number | undefined
): ControlMap | undefined {
  const { reported } = device;
  const numbered = `button${BUTTON_17}`;
  if (device.source !== 'gamepad' || device.vendor !== undefined) return undefined;
  if (reported?.mapping !== 'standard' || !device.buttons.some(({ id }) => id === numbered)) {
    return undefined;
  }
  const named = button17Of(vendor, reported.buttons);
  return named ? { map: { [named]: numbered } } : undefined;
}

/**
 * How the Gamepad API numbers a pad it gives no standard layout, where padbench knows the order, so
 * that the map a record gives for that numbering names it here: as the browser's `agent`, its
 * `navigator.userAgent`, tells. Chrome and the browsers built on Chromium, on Windows and macOS,
 * read HID themselves, and Firefox on Windows does too, each numbering a pad as padbench numbers a
 * HID pad (hid/generic.ts): `hid`. Firefox on the Mac numbers its buttons in the descriptor's order
 * as well, but its axes from X to Rz in turn, the first it finds 0, whatever their usage, as its
 * CocoaGamepad.cpp does: `firefox-mac`. On Linux and ChromeOS, browsers read the system's own input
 * devices, which number a pad otherwise; Chromium on Android puts such a pad in the standard order
 * all the same, which names it (see `ordersAsStandard`); and Safari numbers a pad Apple's Game
 * Controller framework leaves to it in an order of its own.
 */
export function numberingOf(
  device: Pick<DeviceInfo, 'source' | 'reported'>,
  agent: string
): Numbering | undefined {
  if (device.source !== 'gamepad' || device.reported?.mapping === 'standard') return undefined;
  const windows = /Windows/.test(agent);
  const mac = /Macintosh/.test(agent);
  if (/Firefox\//.test(agent)) return windows ? 'hid' : mac ? 'firefox-mac' : undefined;
  if (!/Chrome\/|Chromium\//.test(agent)) return undefined;
  return windows || mac ? 'hid' : undefined;
}

/**
 * Whether the browser, as its `agent` tells, puts a pad it gives no standard layout in the standard
 * order all the same: Chrome and the browsers built on Chromium on Android, Samsung Internet and
 * Edge among them. For a pad Chromium does not know, they turn Android's gamepad key codes into the
 * standard layout's buttons, A at 0 to the d-pad at 12 to 15 and Home at 16 where the pad has one,
 * its triggers into buttons 6 and 7, and its sticks into axes 0 to 3, any other axis after them,
 * yet say the layout is not standard (Chromium's GamepadMappings.java, whose mappings for an
 * unknown pad are the only ones not called standard). A button Android gives no gamepad key code,
 * such as a back paddle, never reaches the page.
 */
export function ordersAsStandard(agent: string): boolean {
  return /Android/.test(agent) && /Chrome\/|Chromium\//.test(agent);
}

/** What the Gamepad API reads, read every `intervalUs`. It gives no touch, motion or battery,
 * whatever the pad has, and counts no reports. */
export function gamepadCapabilities(intervalUs: Micros): Capabilities {
  return {
    buttonChanges: { kind: 'sampled', intervalUs },
    reportRate: 'none',
    touch: 'none',
    motion: 'none',
    battery: 'none'
  };
}

/** One animation frame at 60 Hz, the most common refresh rate, until the frames are measured. */
const FIRST_INTERVAL_US = 16667;

/**
 * How often, at best, the browser hands the page a pad's state, however fast the screen: Chrome
 * and Firefox poll pads every 4 ms; Safari sends them at most 120 times a second; and WebKitGTK,
 * and Firefox on macOS up to 158, gather them into one burst every 50 ms.
 */
function browserReadsUs(webkit?: 'apple' | 'gtk'): Micros {
  if (webkit === 'apple') return 8334;
  if (webkit === 'gtk') return 50_000;
  const agent = navigator.userAgent ?? '';
  const firefox = /Firefox\/(\d+)/.exec(agent);
  if (firefox && Number(firefox[1]) <= 158 && /Macintosh/.test(agent)) return 50_000;
  return 4000;
}
/** A measured interval this far from the one declared, as a share, is declared anew. */
const INTERVAL_CHANGE = 0.2;

/** How often, in milliseconds, the source looks for a pad while it reads none. A pad comes with
 * `gamepadconnected`, which wakes the source at once, so this bounds only the wait for a pad the
 * browser shows before its event, as Chrome does. */
const LOOK_MS = 100;

/** What `Gamepad.id` says about the pad, with the browser's decoration removed. */
export interface GamepadIdentity {
  name?: string;
  vendor?: number;
  product?: number;
  /** The browser read the pad as an XInput pad, whose name says nothing of which pad it is. */
  xinput?: true;
}

/** The name Windows gives every XInput pad, whatever the pad: its own driver's description, `Xbox
 * 360 Controller for Windows`, in the system's language, as `支持 Windows 的 XBOX 360 手柄` on a
 * Chinese one. Every language keeps `Xbox 360` and `Windows` as they are, so a name with both is
 * this one; a pad's own name says one or the other. */
const XINPUT_NAME = /^(?=.*\bxbox 360\b)(?=.*\bwindows\b)/i;
/** Chrome's and Firefox's words for a pad that gives no name. */
const NO_NAME = /^unknown( gamepad| device)?$/i;
/** The length Chrome cuts `Gamepad.id` to, which can leave its ids half written. */
const CHROME_ID_LENGTH = 127;

/**
 * Reads the name and USB ids out of `Gamepad.id`. Chrome writes `Name (STANDARD GAMEPAD Vendor:
 * 054c Product: 0ce6)`, without `STANDARD GAMEPAD` for other layouts, cut to 127 characters, which
 * a long name leaves with its ids half written or gone: only whole ones count. Firefox writes
 * `054c-0ce6-Name`, and `54c-ce6-Name` on macOS before 140; `0000-0000` is no ids, and `Unknown
 * Device` no name. Safari (`webkit`) writes the name and the Apple profile it matched, `Name
 * Extended Gamepad`, or `Name Gamepad` for a simpler pad, with no ids. Chrome and Edge on Windows
 * read pads through Windows.Gaming.Input and write `Name (STANDARD GAMEPAD)`, with no ids, for a
 * pad Chrome's own list lacks, which for an XInput pad is the name Windows gives every one, `Xbox
 * 360 Controller for Windows` in the system's language; an XInput pad on the list gets `Xbox 360
 * Controller (XInput STANDARD GAMEPAD)`, the id every one got when Chrome read them through XInput,
 * with the pad's type in place of `GAMEPAD`. Firefox writes `xinput`. None of these says which pad
 * it is, so the pad gets no name, only the note that it is XInput; nor does `Unknown Gamepad` or
 * `Unknown`, Chrome's name for a pad that gives none. Chrome on a Mac writes `Name (STANDARD
 * GAMEPAD)` too, with no ids, for the PlayStation pads it reads through Apple's Game Controller
 * framework.
 */
export function parseGamepadId(id: string, { webkit = false } = {}): GamepadIdentity {
  const identity: GamepadIdentity = {};
  const chrome =
    /^(.*?)\s*\((?:STANDARD GAMEPAD )?Vendor: ([0-9a-f]{4}) Product: ([0-9a-f]{4})\)$/i;
  const firefox = /^([0-9a-f]{1,4})-([0-9a-f]{1,4})-(.*)$/i;
  let name: string;
  let match: RegExpExecArray | null;
  if ((match = chrome.exec(id))) {
    identity.vendor = parseInt(match[2], 16);
    identity.product = parseInt(match[3], 16);
    name = match[1];
  } else if ((match = firefox.exec(id))) {
    identity.vendor = parseInt(match[1], 16);
    identity.product = parseInt(match[2], 16);
    name = match[3];
  } else if (/\(XInput STANDARD [^)]+\)$/i.test(id) || /^xinput$/i.test(id.trim())) {
    identity.xinput = true;
    return identity;
  } else if (id.length === CHROME_ID_LENGTH && id.lastIndexOf(' (') >= 0) {
    // Cut short in its ids: the name before them, and whichever of them is whole.
    const cut = id.lastIndexOf(' (');
    const vendor = /Vendor: ([0-9a-f]{4})(?![0-9a-f])/i.exec(id.slice(cut));
    const product = /Product: ([0-9a-f]{4})(?![0-9a-f])/i.exec(id.slice(cut));
    if (vendor) identity.vendor = parseInt(vendor[1], 16);
    if (vendor && product) identity.product = parseInt(product[1], 16);
    name = id.slice(0, cut);
  } else {
    name = id.replace(/\s*\(STANDARD GAMEPAD\)$/i, '').replace(/\s+Extended Gamepad$/i, '');
    if (webkit) name = name.replace(/\s*Gamepad$/i, '');
  }
  // Ids of 0 are none.
  if (identity.vendor === 0 && identity.product === 0) {
    delete identity.vendor;
    delete identity.product;
  }
  name = name.trim();
  if (XINPUT_NAME.test(name)) identity.xinput = true;
  else if (name && !NO_NAME.test(name)) identity.name = name;
  return identity;
}

/**
 * Which WebKit reads a pad, if one does, told by its buttons, the only ones without `touched`:
 * Apple's, in Safari and every browser on iPhone and iPad, or WebKitGTK, in GNOME's browser and
 * Linux's web views, which writes the device's own name.
 */
function webKitOf(gamepad: Pick<Gamepad, 'buttons'>): 'apple' | 'gtk' | undefined {
  const button = gamepad.buttons[0];
  if (button === undefined || 'touched' in button) return undefined;
  return /Macintosh|iPhone|iPad/.test(navigator.userAgent ?? '') ? 'apple' : 'gtk';
}

/** What Apple's Game Controller framework, which Safari and every browser on iPhone and iPad read
 * pads through, names a Switch Pro Controller and every pad presenting as one: a pad whose face
 * buttons it hands on by their labels, A first, rather than by where they sit, as the standard
 * layout has them, so a page reading them by place takes A for B and X for Y. */
const NAMED_BY_LABEL = /^Pro Controller$/i;

/** The standard layout's first four buttons for such a pad: A, which sits east, then B, south, X,
 * north, and Y, west. */
const FACE_BY_LABEL: readonly ButtonId[] = ['east', 'south', 'north', 'west'];

/** Whether Apple's WebKit hands on a pad's face buttons by their labels, by the name it gives it. */
export function faceByLabel(
  webkit: 'apple' | 'gtk' | undefined,
  name: string | undefined
): boolean {
  return webkit === 'apple' && name !== undefined && NAMED_BY_LABEL.test(name);
}

/** Where each of a device's controls comes from in the Gamepad object. */
export interface Layout {
  buttons: ButtonInfo[];
  axes: AxisInfo[];
  /** For each device button, its index in `Gamepad.buttons`. */
  buttonSources: number[];
  /** For each device axis, its index in `Gamepad.axes`, or −1 − its index in `Gamepad.buttons`
   * for a trigger read from a button's value. */
  axisSources: number[];
}

function twoSided(id: AxisInfo['id'], raw: string): AxisInfo {
  return { id, raw, min: -1, max: 1, center: 0, inverted: false };
}

/**
 * The controls of a pad. A standard layout gets SDL's names: sticks from axes 0 to 3 (the W3C's
 * up is negative, as SDL's is, so nothing is inverted) and triggers from buttons 6 and 7, whose
 * values run from 0 to 1; and so does a pad with none where `ordered` says the browser puts it in
 * the standard order all the same (see `ordersAsStandard`). Where `byLabel` says the browser hands
 * on the face buttons by their labels (see `faceByLabel`), the first four are named by where those
 * labels sit. Button 17 is named by the pad's `vendor` where Chrome's use of it is known, and on a
 * pad with no ids by the page (see `button17ByMaker`). Anything else past the standard layout, and
 * every control of a pad without it, is numbered by its index. The raw names are the API's own:
 * `B4`, `A0`.
 */
export function gamepadLayout(
  pad: Pick<Gamepad, 'mapping' | 'buttons' | 'axes'>,
  vendor?: number,
  byLabel = false,
  ordered = false
): Layout {
  const layout: Layout = { buttons: [], axes: [], buttonSources: [], axisSources: [] };
  const standard = pad.mapping === 'standard' || (ordered && pad.mapping === '');
  const button17 = button17Of(vendor, pad.buttons.length);
  for (let i = 0; i < pad.buttons.length; i++) {
    if (standard && (i === LEFT_TRIGGER || i === RIGHT_TRIGGER)) continue;
    const named =
      i === BUTTON_17
        ? button17
        : byLabel && i < FACE_BY_LABEL.length
          ? FACE_BY_LABEL[i]
          : STANDARD_LAYOUT[i];
    const id = (standard && named) || (`button${i}` as const);
    layout.buttons.push({ id, raw: `B${i}` });
    layout.buttonSources.push(i);
  }
  const sticks = standard ? Math.min(pad.axes.length, STANDARD_STICKS.length) : 0;
  for (let i = 0; i < sticks; i++) {
    layout.axes.push(twoSided(STANDARD_STICKS[i], `A${i}`));
    layout.axisSources.push(i);
  }
  if (standard) {
    for (const [i, id] of [
      [LEFT_TRIGGER, 'left_trigger'],
      [RIGHT_TRIGGER, 'right_trigger']
    ] as const) {
      if (i >= pad.buttons.length) continue;
      layout.axes.push({ id, raw: `B${i}`, min: 0, max: 1, center: 0, inverted: false });
      layout.axisSources.push(-1 - i);
    }
  }
  for (let i = sticks; i < pad.axes.length; i++) {
    layout.axes.push(twoSided(`axis${i}`, `A${i}`));
    layout.axisSources.push(i);
  }
  return layout;
}

/** The buttons a device with no axes lists when it is set aside as no controller. */
const KEYS_ALONE = 7;

/** Whether what the Gamepad API lists is a controller. Chrome and Edge on Windows list a headset,
 * a microphone or their dongle as a gamepad, for its volume and mute keys: no standard layout, no
 * axes and seven buttons, as every one padbench.com saw was. Such a device is no controller, and
 * is set aside: a board, a button box or a pedal with no axes lists another count of buttons, and
 * anything a browser gives the standard layout is a pad whatever it lists. A notice names what was
 * set aside (ui/others.svelte.ts). */
export function isController({
  mapping,
  buttons,
  axes
}: {
  mapping: string;
  buttons: { length: number };
  axes: { length: number };
}): boolean {
  return mapping === 'standard' || axes.length > 0 || buttons.length !== KEYS_ALONE;
}

/** A pad this source is reading. */
export interface Pad {
  id: DeviceId;
  /** Its slot in `navigator.getGamepads()`, which Chrome gives to another pad once it is gone. */
  index: number;
  gamepadId: string;
  /** Whether its `gamepadconnected` event has come; a poll may find a pad before it does. */
  announced: boolean;
  layout: Layout;
  /** As declared, capabilities and all. */
  info: DeviceInfo;
  /** The last snapshot's pressed buttons and axis values, in device order. */
  pressed: Uint8Array;
  values: Float64Array;
  changeCount: number;
  /** The time of its latest change, which the next is never before. */
  t: Micros;
  /** The time of the state it was last declared with, which every change after is later than. */
  stateT: Micros;
  /** Whether it is read with no standard layout, its controls numbered. */
  numbered: boolean;
  /** What it gives beside its numbered controls, on a pad with no standard layout, once
   * gamepad-shape.ts has come. */
  shape?: PadShape;
}

/** An axis's value, from `axes` or, for a trigger, from a button's value. Safari makes a new
 * array each time `Gamepad.axes` or `Gamepad.buttons` is read, so a snapshot's are read once and
 * passed in. A value that is no number, which Safari passes on unchecked, reads as `NaN`. */
function readAxis(
  buttons: readonly GamepadButton[],
  axes: readonly number[],
  source: number
): number {
  const value = source >= 0 ? axes[source] : buttons[-1 - source]?.value;
  return value ?? 0;
}

/** A dual rumble, as `playEffect` takes it: how long, in milliseconds, after how long, and the
 * strong motor's and the weak one's magnitudes, each from 0 to 1. */
export interface DualRumble {
  duration: number;
  startDelay: number;
  strongMagnitude: number;
  weakMagnitude: number;
}

/** The dual rumble with an Xbox pad's trigger motors beside the grips', as `playEffect` takes
 * `trigger-rumble`: each trigger's magnitude from 0 to 1. */
export interface TriggerRumble extends DualRumble {
  leftTrigger: number;
  rightTrigger: number;
}

/** A pad's actuator as browsers give it, beyond TypeScript's types: the effects it can play, which
 * Chrome lists from version 126 as the spec does, `trigger-rumble` among them for an Xbox pad's
 * trigger motors; Safari's check for one; and the type older Chrome gives instead. A browser that
 * cannot rumble a pad at all, as Chrome on Windows cannot a DualSense, gives it no actuator. */
export interface Actuator {
  readonly effects?: readonly string[];
  readonly type?: string;
  canPlayEffectType?(type: string): boolean;
  playEffect?(
    type: 'dual-rumble' | 'trigger-rumble',
    params: DualRumble | TriggerRumble
  ): Promise<string>;
  reset?(): Promise<string>;
}

/** Whether an actuator can play the dual rumble: by the effects it lists, where it lists them; by
 * asking, where it can be asked; and otherwise by its type, where it has one. */
export function canRumble(
  actuator: Actuator | null | undefined
): actuator is Actuator & Required<Pick<Actuator, 'playEffect'>> {
  if (typeof actuator?.playEffect !== 'function') return false;
  if (Array.isArray(actuator.effects)) return actuator.effects.includes('dual-rumble');
  if (typeof actuator.canPlayEffectType === 'function') {
    return actuator.canPlayEffectType('dual-rumble');
  }
  return actuator.type === undefined || actuator.type === 'dual-rumble';
}

/** Whether an actuator can play an Xbox pad's trigger motors, `trigger-rumble`: by the effects it
 * lists, or by asking, where it can be asked; never by an older type alone. */
export function canRumbleTriggers(
  actuator: Actuator | null | undefined
): actuator is Actuator & Required<Pick<Actuator, 'playEffect'>> {
  if (typeof actuator?.playEffect !== 'function') return false;
  if (Array.isArray(actuator.effects)) return actuator.effects.includes('trigger-rumble');
  if (typeof actuator.canPlayEffectType === 'function') {
    return actuator.canPlayEffectType('trigger-rumble');
  }
  return false;
}

/** The Gamepad API source, for what the page asks of a pad, such as Vibrate. */
export const [getGamepad, setGamepad] = createContext<GamepadSource>();

export class GamepadSource implements InputSource {
  readonly kind = 'gamepad';

  #sink: InputSink | undefined;
  #stopped = false;
  /** gamepad-shape.ts, once it has come. */
  #shapes: typeof import('./gamepad-shape') | undefined;
  #pads = new Map<number, Pad>();
  #counter = 0;
  #frame = 0;
  /** The next look for a pad, by a timer, while the source reads none. */
  #look: ReturnType<typeof setTimeout> | undefined;
  /** Whether the frames' interval is still to be measured: until it is, the source reads every
   * frame, pad or none, so the first pad is declared with it. */
  #learning = true;
  /** The pads the browser refused to rumble, those whose trigger motors it refused to, and those
   * it rumbled. */
  readonly #refused = new Set<DeviceId>();
  readonly #triggersRefused = new Set<DeviceId>();
  readonly #rumbled = new Set<DeviceId>();
  /** Each pad's latest rumble, numbered, so one cut short by a newer is told from one refused. */
  readonly #rumbles = new Map<DeviceId, number>();
  /** The latest poll's snapshots, for what the page asks between polls: Chrome can fire
   * `gamepadconnected` inside `getGamepads()`, which must not run inside a reactive read. */
  #latest: readonly (Gamepad | null)[] = [];
  /** When the page was hidden: the browser stops animation frames, so input is not read. */
  #hiddenAt: Micros | undefined;
  /** Whether pads are read through WebKit, which hands input only to the page in the window in
   * front, Safari's and WebKitGTK's alike. */
  #webkit = false;
  /** In WebKit, since when input has not reached the page, hidden or out of front, and why. */
  #away: { from: Micros; cause: 'hidden' | 'unfocused' } | undefined;
  readonly #clock = new GamepadClock();
  readonly #frames = new FrameIntervals();
  /** How often, at best, the browser hands over a pad's state. */
  #browserUs = 0;
  /** How often pads are read, as declared to the sink. */
  #intervalUs = FIRST_INTERVAL_US;

  start(sink: InputSink): void {
    this.#sink = sink;
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      sink.status('gamepad', 'unavailable');
      return;
    }
    try {
      navigator.getGamepads();
    } catch {
      // A permissions policy can forbid the Gamepad API in a frame.
      sink.status('gamepad', 'unavailable');
      return;
    }
    this.#browserUs = browserReadsUs();
    this.#intervalUs = Math.max(FIRST_INTERVAL_US, this.#browserUs);
    window.addEventListener('gamepadconnected', this.#onConnected);
    window.addEventListener('gamepaddisconnected', this.#onDisconnected);
    document.addEventListener('visibilitychange', this.#onVisibility);
    window.addEventListener('blur', this.#onFocus);
    window.addEventListener('focus', this.#onFocus);
    sink.status('gamepad', 'live');
    this.#poll();
    // What a pad with no standard layout gives beside its controls, which only such a pad needs,
    // comes once the source has started, so the first paint never waits on it: a pad read before
    // it takes its shape as it comes.
    void import('./gamepad-shape').then((shapes) => {
      if (this.#stopped) return;
      this.#shapes = shapes;
      for (const pad of this.#pads.values()) {
        const axes = this.#gamepadOf(pad.id, true)?.axes;
        if (axes && shapes.adopt(pad, axes, true)) this.#declare(pad);
      }
    });
  }

  stop(): void {
    if (this.#stopped || !this.#sink) return;
    this.#stopped = true;
    cancelAnimationFrame(this.#frame);
    clearTimeout(this.#look);
    window.removeEventListener('gamepadconnected', this.#onConnected);
    window.removeEventListener('gamepaddisconnected', this.#onDisconnected);
    document.removeEventListener('visibilitychange', this.#onVisibility);
    window.removeEventListener('blur', this.#onFocus);
    window.removeEventListener('focus', this.#onFocus);
    const t = now();
    for (const pad of this.#pads.values()) this.#disconnect(pad, t);
  }

  #onConnected = (event: Event): void => {
    const index = (event as GamepadEvent).gamepad?.index;
    if (index === undefined) return;
    // Read afresh: Safari's event carries a pad whose values are filled in only by this call.
    const gamepads = navigator.getGamepads();
    const gamepad = gamepads[index] ?? (event as GamepadEvent).gamepad;
    const t = now();
    const known = this.#pads.get(index);
    // A poll that found the pad first already connected it: this is the same connection.
    if (known && !known.announced && known.gamepadId === gamepad.id) {
      known.announced = true;
      return;
    }
    // Safari tells every window again when another one first sees a pad, with the very object
    // this page already reads: the same connection too.
    if (known && known.gamepadId === gamepad.id && this.#latest[index] === gamepad) return;
    // The event comes between frames, and what the page asks of the pad before the next one,
    // such as whether it can rumble, is answered from the latest read.
    this.#latest = gamepads;
    if (known) this.#disconnect(known, t);
    this.#connect(gamepad, t, true);
  };

  #onDisconnected = (event: Event): void => {
    const index = (event as GamepadEvent).gamepad?.index;
    const known = index === undefined ? undefined : this.#pads.get(index);
    if (known) this.#disconnect(known, now());
  };

  #onVisibility = (): void => {
    const t = now();
    if (this.#webkit) {
      this.#awayOrBack(t, 'hidden');
      return;
    }
    if (document.visibilityState === 'hidden') {
      this.#hiddenAt ??= t;
      return;
    }
    const from = this.#hiddenAt;
    if (from === undefined) return;
    this.#hiddenAt = undefined;
    for (const pad of this.#pads.values()) {
      this.#sink!.gap({ device: pad.id, from, to: t, lost: 'all', cause: 'hidden' });
    }
  };

  /** WebKit hands input only to the page in the window in front; other browsers keep reading. */
  #onFocus = (): void => {
    if (this.#webkit) this.#awayOrBack(now(), 'unfocused');
  };

  /**
   * In WebKit: notes when input stopped reaching the page, hidden or out of front, and once it is
   * back, counts the time away as a gap. WebKit resends nothing on the page's return, so its pads
   * read as they were until their next input, which a gap keeps from being timed against what
   * came before.
   */
  #awayOrBack(t: Micros, cause: 'hidden' | 'unfocused'): void {
    const back = document.visibilityState !== 'hidden' && (document.hasFocus?.() ?? true);
    if (!back) {
      if (!this.#away) this.#away = { from: t, cause };
      else if (cause === 'hidden') this.#away.cause = 'hidden';
      return;
    }
    const away = this.#away;
    if (!away) return;
    this.#away = undefined;
    for (const pad of this.#pads.values()) {
      this.#sink!.gap({ device: pad.id, from: away.from, to: t, lost: 'all', cause: away.cause });
    }
  }

  #poll = (time?: number): void => {
    if (this.#stopped) return;
    this.#look = undefined;
    if (this.#pads.size > 0 || this.#learning) {
      this.#frame = requestAnimationFrame(this.#poll);
    } else {
      // With no pad, the next look is by a timer, and a pad that connects before it is read every
      // frame from then on (see #wake). A hidden page reads nothing, as frames stop while it is.
      this.#look = setTimeout(this.#poll, LOOK_MS);
      if (document.visibilityState === 'hidden') return;
    }
    const gamepads = navigator.getGamepads();
    this.#latest = gamepads;
    const ms = performance.now();
    const t = Math.round(ms * 1000);
    const measured = time === undefined ? undefined : this.#frames.frame(time);
    if (measured !== undefined) this.#measured(measured);
    for (const pad of this.#pads.values()) {
      const gamepad = gamepads[pad.index];
      if (!gamepad || !gamepad.connected || gamepad.id !== pad.gamepadId) {
        this.#disconnect(pad, t);
      } else if (!this.#read(pad, gamepad, t, ms)) {
        // Another pad of the same name in its slot, with no event, as Chrome can give.
        this.#disconnect(pad, t);
        this.#connect(gamepad, t, true);
      }
    }
    // A pad the page never heard about, such as one connected before the source started.
    for (let i = 0; i < gamepads.length; i++) {
      const gamepad = gamepads[i];
      if (gamepad && gamepad.connected && !this.#pads.has(i)) this.#connect(gamepad, t, false);
    }
  };

  /** Declares every pad anew when the frames' measured interval, or the browser's own, if
   * longer, moved far from the one declared. */
  #measured(frameUs: Micros): void {
    this.#learning = false;
    const intervalUs = Math.max(frameUs, this.#browserUs);
    if (Math.abs(intervalUs - this.#intervalUs) <= this.#intervalUs * INTERVAL_CHANGE) return;
    this.#intervalUs = intervalUs;
    for (const pad of this.#pads.values()) {
      pad.info = { ...pad.info, capabilities: gamepadCapabilities(intervalUs) };
      this.#declare(pad);
    }
  }

  /** Declares a pad anew as it is, as of its latest change, so a change of this poll, stamped
   * before it, still comes after. */
  #declare(pad: Pad): void {
    const held: number[] = [];
    pad.pressed.forEach((pressed, i) => pressed && held.push(i));
    pad.stateT = pad.t;
    const state = { t: pad.t, held, axes: Array.from(pad.values) };
    this.#sink!.changed(pad.info, { ...state, changeCount: pad.changeCount });
  }

  /** Reads every frame from the next on, where the source was looking for a pad by a timer. */
  #wake(): void {
    if (this.#look === undefined) return;
    clearTimeout(this.#look);
    this.#look = undefined;
    this.#frame = requestAnimationFrame(this.#poll);
  }

  /** The browser's own object for a pad this source reads, from the latest poll, or `fresh`
   * from the browser, while it is connected. */
  #gamepadOf(id: DeviceId, fresh = false): Gamepad | undefined {
    for (const pad of this.#pads.values()) {
      if (pad.id !== id) continue;
      const gamepad = (fresh ? navigator.getGamepads() : this.#latest)[pad.index];
      return gamepad && gamepad.id === pad.gamepadId ? gamepad : undefined;
    }
    return undefined;
  }

  #actuatorOf(id: DeviceId, fresh = false): Actuator | null | undefined {
    return this.#gamepadOf(id, fresh)?.vibrationActuator as Actuator | null | undefined;
  }

  /** Whether the browser can rumble a pad, as far as its actuator says, and it has not refused
   * to since it connected. */
  canVibrate(id: DeviceId): boolean {
    return !this.#refused.has(id) && canRumble(this.#actuatorOf(id));
  }

  /** Whether a pad's actuator lists the trigger motors' effect, which tells an Xbox pad with them
   * from one without where the browser gives no ids (see xbox.ts). */
  listsTriggerRumble(id: DeviceId): boolean {
    return canRumbleTriggers(this.#actuatorOf(id));
  }

  /** Whether the browser can rumble a pad's trigger motors, as far as its actuator says, and it has
   * not refused to since it connected. */
  canRumbleTriggers(id: DeviceId): boolean {
    return !this.#triggersRefused.has(id) && canRumbleTriggers(this.#actuatorOf(id));
  }

  /** Whether rumbling a pad through the browser may switch it to its full report, until it has
   * rumbled once: a DualShock 4, which Chrome on Windows rumbles over Bluetooth by the output
   * report that switches it, and which the page cannot tell from one on USB. */
  mayHaveToSwitch(id: DeviceId): boolean {
    if (this.#rumbled.has(id)) return false;
    const { vendor, product } = this.#padOf(id)?.info ?? {};
    return (
      vendor === 0x054c &&
      (product === 0x05c4 || product === 0x09cc) &&
      /Windows/.test(navigator.userAgent ?? '')
    );
  }

  /** Rumbles a pad, if the browser can: the strong motor and the weak one each from 0 to 1, for
   * `durationMs`, and with `triggers`, an Xbox pad's trigger motors beside them, by
   * `trigger-rumble`. Resolves as the effect ends, to whether it played. A pad the browser
   * refuses, with `not-supported` or `invalid-parameter` or by rejecting, counts as one it cannot
   * rumble from then on, or whose trigger motors it cannot. A rumble cut short, `preempted`,
   * played if a newer one of padbench's own cut it, and did not otherwise: Safari says so when the
   * pad's haptics fail to start, and when another page plays on the pad, so the pad may still
   * rumble later. */
  async vibrate(
    id: DeviceId,
    strong: number,
    weak: number,
    durationMs: number,
    triggers?: { left: number; right: number }
  ): Promise<boolean> {
    const actuator = this.#actuatorOf(id, true);
    const plays = triggers
      ? this.canRumbleTriggers(id) && canRumbleTriggers(actuator)
      : this.canVibrate(id) && canRumble(actuator);
    if (!plays || typeof actuator?.playEffect !== 'function') return false;
    const turn = (this.#rumbles.get(id) ?? 0) + 1;
    this.#rumbles.set(id, turn);
    const magnitude = (value: number) => Math.min(1, Math.max(0, value));
    const rumble: DualRumble = {
      duration: durationMs,
      startDelay: 0,
      strongMagnitude: magnitude(strong),
      weakMagnitude: magnitude(weak)
    };
    try {
      const result = await (triggers
        ? actuator.playEffect('trigger-rumble', {
            ...rumble,
            leftTrigger: magnitude(triggers.left),
            rightTrigger: magnitude(triggers.right)
          })
        : actuator.playEffect('dual-rumble', rumble));
      if (result === 'complete' || (result === 'preempted' && this.#rumbles.get(id) !== turn)) {
        this.#rumbled.add(id);
        return true;
      }
      if (result === 'preempted') return false;
    } catch {
      // Refused, as below.
    }
    (triggers ? this.#triggersRefused : this.#refused).add(id);
    return false;
  }

  /** Stops the rumble padbench started on a pad, as the motor test's Play does when pressed again:
   * the effect playing is cut short by padbench's own, so it counts as played. Where the actuator
   * cannot reset, a rumble of nothing takes its place. */
  stopVibrating(id: DeviceId): void {
    const actuator = this.#actuatorOf(id, true);
    if (!canRumble(actuator)) return;
    this.#rumbles.set(id, (this.#rumbles.get(id) ?? 0) + 1);
    const stopped =
      typeof actuator.reset === 'function'
        ? actuator.reset()
        : actuator.playEffect('dual-rumble', {
            duration: 0,
            startDelay: 0,
            strongMagnitude: 0,
            weakMagnitude: 0
          });
    void Promise.resolve(stopped).catch(() => {});
  }

  /** The browser's `navigator.getGamepads()` slot for a connected pad, while it is connected. */
  indexOf(id: DeviceId): number | undefined {
    return this.#padOf(id)?.index;
  }

  #padOf(id: DeviceId): Pad | undefined {
    for (const pad of this.#pads.values()) if (pad.id === id) return pad;
    return undefined;
  }

  #connect(gamepad: Gamepad, t: Micros, announced: boolean): void {
    const { mapping, buttons, axes } = gamepad;
    // A headset's keys, which the browser lists as a gamepad, are no controller's: nothing is
    // told of it, so it gets no tab and is not read, and a notice names it (ui/others.svelte.ts).
    if (!isController(gamepad)) return;
    const webkit = webKitOf({ buttons });
    const identity = parseGamepadId(gamepad.id, { webkit: webkit === 'apple' });
    // WebKit is told apart only by its pads.
    if (webkit) {
      this.#webkit = true;
      this.#browserUs = browserReadsUs(webkit);
      this.#intervalUs = Math.max(this.#intervalUs, this.#browserUs);
    }
    const ordered = ordersAsStandard(navigator.userAgent ?? '');
    const layout = gamepadLayout(
      { mapping, buttons, axes },
      identity.vendor,
      faceByLabel(webkit, identity.name),
      ordered
    );
    const id: DeviceId = `gamepad:${this.#counter++}`;
    const info: DeviceInfo = {
      id,
      source: 'gamepad',
      key: deviceKey(identity.vendor, identity.product, identity.name),
      bus: 'unknown',
      buttons: layout.buttons,
      axes: layout.axes,
      capabilities: gamepadCapabilities(this.#intervalUs),
      reported: {
        id: gamepad.id,
        mapping,
        buttons: buttons.length,
        axes: axes.length,
        xinput: identity.xinput === true
      }
    };
    if (identity.name !== undefined) info.name = identity.name;
    if (identity.vendor !== undefined && identity.product !== undefined) {
      info.vendor = identity.vendor;
      info.product = identity.product;
    }
    const pad: Pad = {
      id,
      index: gamepad.index,
      gamepadId: gamepad.id,
      announced,
      layout,
      info,
      pressed: new Uint8Array(layout.buttons.length),
      values: new Float64Array(layout.axes.length),
      changeCount: 0,
      // Declared at rest a microsecond before what revealed it, which comes at `t`.
      t: t - 1,
      stateT: t - 1,
      numbered: mapping !== 'standard' && !(ordered && mapping === '')
    };
    // What it gives beside its controls, where it has no standard layout, as it rests.
    this.#shapes?.adopt(pad, axes, false);
    // Every browser shows a pad only once the page has seen input from it, so what its first
    // snapshot holds is what revealed it: the pad is declared at rest, and that comes as its first
    // changes, so the press that revealed it counts like any other.
    this.#pads.set(gamepad.index, pad);
    const state = { t: t - 1, held: [], axes: Array.from(pad.values), changeCount: 0 };
    this.#sink!.connected(pad.info, state);
    this.#read(pad, gamepad, t, t / 1000);
    this.#wake();
  }

  #disconnect(pad: Pad, t: Micros): void {
    this.#pads.delete(pad.index);
    this.#sink!.disconnected(pad.id, t);
  }

  /**
   * Compares a snapshot, read at the poll at `ms`, with the last one, and says whether it is of
   * the pad as it was declared, with the same layout and as many controls; one that is not is not
   * read. Its changes are timed by the pad's timestamp, never before the pad's latest, and always
   * after the state it was last declared with, which its shape declares anew first where the
   * snapshot changes it. Its buttons and axes are read once, and nothing is allocated unless
   * something changed.
   */
  #read(pad: Pad, gamepad: Gamepad, poll: Micros, ms: number): boolean {
    const { buttons, axes } = gamepad;
    const { reported } = pad.info;
    if (
      reported?.mapping !== gamepad.mapping ||
      reported.buttons !== buttons.length ||
      reported.axes !== axes.length
    ) {
      return false;
    }
    const { shape } = pad;
    if (shape?.see(axes)) {
      shape.declare(pad);
      this.#declare(pad);
    }
    const { buttonSources, axisSources } = pad.layout;
    let changes: ButtonChange[] | undefined;
    for (let i = 0; i < buttonSources.length; i++) {
      const pressed = buttons[buttonSources[i]]?.pressed ? 1 : 0;
      if (pressed === pad.pressed[i]) continue;
      pad.pressed[i] = pressed;
      (changes ??= []).push([poll, i, pressed]);
    }
    if (shape) changes = shape.read(pad, axes, poll, changes);
    let axisChanged = false;
    for (let i = 0; i < axisSources.length; i++) {
      const value = readAxis(buttons, axes, axisSources[i]);
      // A value that is no number keeps the last one.
      if (value === pad.values[i] || !Number.isFinite(value)) continue;
      pad.values[i] = value;
      axisChanged = true;
    }
    shape?.settle(axes);
    if (!changes && !axisChanged) return true;

    const t = Math.max(pad.t, pad.stateT + 1, this.#clock.at(gamepad.timestamp, ms));
    pad.t = t;
    if (changes) for (const change of changes) change[0] = t;

    const firstChange = pad.changeCount;
    pad.changeCount += changes?.length ?? 0;
    const rows = axisChanged ? [[t, ...pad.values]] : [];
    this.#sink!.input({ device: pad.id, firstChange, buttons: changes ?? [], axes: rows });
    return true;
  }
}

function now(): Micros {
  return Math.round(performance.now() * 1000);
}
