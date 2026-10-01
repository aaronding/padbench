// The Gamepad API source, the default in every browser. The browser polls each pad in its own
// process and the page reads a snapshot, so this source reads once per animation frame and turns
// the difference between two snapshots into button changes and an axis row. A press and release
// between two frames is never seen, which the capabilities say.
//
// Gamepad.timestamp is not used yet: its unit and origin differ between browsers (Safari's is
// seconds on another clock), so every time here is the page time of the poll that saw it.

import { createContext } from 'svelte';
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
 * both of which SDL calls misc1. Any other maker's stays numbered, since nothing says what it is.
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

/** One animation frame at 60 Hz: the best this source can do, and often what it gets. The
 * Gamepad API gives no touch, motion or battery, whatever the pad has. */
const CAPABILITIES: Capabilities = {
  buttonChanges: { kind: 'sampled', intervalUs: 16667 },
  reportRate: 'none',
  touch: 'none',
  motion: 'none',
  battery: 'none'
};

/** What `Gamepad.id` says about the pad, with the browser's decoration removed. */
export interface GamepadIdentity {
  name?: string;
  vendor?: number;
  product?: number;
  /** The browser read the pad as an XInput pad, whose name says nothing of which pad it is. */
  xinput?: true;
}

/** The name Windows gives every XInput pad, whatever the pad, in either case. */
const XINPUT_NAME = /^xbox 360 controller for windows$/i;
/** Chrome's words for a pad that gives no name. */
const NO_NAME = /^unknown( gamepad)?$/i;

/**
 * Reads the name and USB ids out of `Gamepad.id`. Chrome writes `Name (STANDARD GAMEPAD Vendor:
 * 054c Product: 0ce6)`, without `STANDARD GAMEPAD` for other layouts; Firefox writes
 * `54c-ce6-Name`; Safari writes the name and the Apple profile it matched, `Name Extended
 * Gamepad`. Chrome and Edge on Windows read pads through Windows.Gaming.Input and write `Name
 * (STANDARD GAMEPAD)`, with no ids, for a pad Chrome's own list lacks, which for an XInput pad is
 * the name Windows gives every one, `Xbox 360 Controller for Windows`; an XInput pad on the list
 * gets `Xbox 360 Controller (XInput STANDARD GAMEPAD)`, the id every one got when Chrome read
 * them through XInput, with the pad's type in place of `GAMEPAD`. Firefox writes `xinput`. None of
 * these says which pad it is, so the pad gets no name, only the note that it is XInput; nor does
 * `Unknown Gamepad` or `Unknown`, Chrome's name for a pad that gives none.
 */
export function parseGamepadId(id: string): GamepadIdentity {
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
  } else {
    name = id.replace(/\s*\(STANDARD GAMEPAD\)$/i, '').replace(/\s+(Extended|Micro) Gamepad$/i, '');
  }
  name = name.trim();
  if (XINPUT_NAME.test(name)) identity.xinput = true;
  else if (name && !NO_NAME.test(name)) identity.name = name;
  return identity;
}

/** Where each of a device's controls comes from in the Gamepad object. */
interface Layout {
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
 * values run from 0 to 1. Button 17 is named by the pad's `vendor` where Chrome's use of it is
 * known. Anything else past the standard layout, and every control of a pad without it, is
 * numbered by its index. The raw names are the API's own: `B4`, `A0`.
 */
export function gamepadLayout(
  pad: Pick<Gamepad, 'mapping' | 'buttons' | 'axes'>,
  vendor?: number
): Layout {
  const layout: Layout = { buttons: [], axes: [], buttonSources: [], axisSources: [] };
  const standard = pad.mapping === 'standard';
  const button17 = vendor === undefined ? undefined : BUTTON_17_BY_VENDOR.get(vendor);
  for (let i = 0; i < pad.buttons.length; i++) {
    if (standard && (i === LEFT_TRIGGER || i === RIGHT_TRIGGER)) continue;
    const named = i === BUTTON_17 ? button17 : STANDARD_LAYOUT[i];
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

/** A pad this source is reading. */
interface Pad {
  id: DeviceId;
  /** Its slot in `navigator.getGamepads()`, which Chrome gives to another pad once it is gone. */
  index: number;
  gamepadId: string;
  /** Whether its `gamepadconnected` event has come; a poll may find a pad before it does. */
  announced: boolean;
  layout: Layout;
  /** The last snapshot's pressed buttons and axis values, in device order. */
  pressed: Uint8Array;
  values: Float64Array;
  changeCount: number;
}

function readAxis(pad: Gamepad, source: number): number {
  return source >= 0 ? (pad.axes[source] ?? 0) : (pad.buttons[-1 - source]?.value ?? 0);
}

/** Vibrate's rumble through the Gamepad API: both motors, half a second. */
const RUMBLE = { duration: 500, startDelay: 0, strongMagnitude: 0.8, weakMagnitude: 0.8 };

/** A pad's actuator as browsers give it, beyond TypeScript's types: the effects it can play, which
 * Chrome lists from version 126 as the spec does; Safari's check for one; and the type older
 * Chrome gives instead. A browser that cannot rumble a pad at all, as Chrome on Windows cannot a
 * DualSense, gives it no actuator. */
export interface Actuator {
  readonly effects?: readonly string[];
  readonly type?: string;
  canPlayEffectType?(type: string): boolean;
  playEffect?(type: 'dual-rumble', params: typeof RUMBLE): Promise<string>;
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

/** The Gamepad API source, for what the page asks of a pad, such as Vibrate. */
export const [getGamepad, setGamepad] = createContext<GamepadSource>();

export class GamepadSource implements InputSource {
  readonly kind = 'gamepad';

  #sink: InputSink | undefined;
  #stopped = false;
  #pads = new Map<number, Pad>();
  #counter = 0;
  #frame = 0;
  /** The pads the browser refused to rumble. */
  readonly #refused = new Set<DeviceId>();
  /** When the page was hidden: the browser stops animation frames, so input is not read. */
  #hiddenAt: Micros | undefined;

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
    window.addEventListener('gamepadconnected', this.#onConnected);
    window.addEventListener('gamepaddisconnected', this.#onDisconnected);
    document.addEventListener('visibilitychange', this.#onVisibility);
    sink.status('gamepad', 'live');
    this.#poll();
  }

  stop(): void {
    if (this.#stopped || !this.#sink) return;
    this.#stopped = true;
    cancelAnimationFrame(this.#frame);
    window.removeEventListener('gamepadconnected', this.#onConnected);
    window.removeEventListener('gamepaddisconnected', this.#onDisconnected);
    document.removeEventListener('visibilitychange', this.#onVisibility);
    const t = now();
    for (const pad of this.#pads.values()) this.#disconnect(pad, t);
  }

  #onConnected = (event: Event): void => {
    const index = (event as GamepadEvent).gamepad?.index;
    if (index === undefined) return;
    const gamepad = navigator.getGamepads()[index] ?? (event as GamepadEvent).gamepad;
    const t = now();
    const known = this.#pads.get(index);
    // A poll that found the pad first already connected it: this is the same connection.
    if (known && !known.announced && known.gamepadId === gamepad.id) {
      known.announced = true;
      return;
    }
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

  #poll = (): void => {
    if (this.#stopped) return;
    this.#frame = requestAnimationFrame(this.#poll);
    const gamepads = navigator.getGamepads();
    const t = now();
    for (const pad of this.#pads.values()) {
      const gamepad = gamepads[pad.index];
      if (!gamepad || !gamepad.connected || gamepad.id !== pad.gamepadId) {
        this.#disconnect(pad, t);
      } else {
        this.#read(pad, gamepad, t);
      }
    }
    // A pad the page never heard about, such as one connected before the source started.
    for (let i = 0; i < gamepads.length; i++) {
      const gamepad = gamepads[i];
      if (gamepad && gamepad.connected && !this.#pads.has(i)) this.#connect(gamepad, t, false);
    }
  };

  /** The browser's own object for a pad this source reads, while it is connected. */
  #gamepadOf(id: DeviceId): Gamepad | undefined {
    for (const pad of this.#pads.values()) {
      if (pad.id !== id) continue;
      const gamepad = navigator.getGamepads()[pad.index];
      return gamepad && gamepad.id === pad.gamepadId ? gamepad : undefined;
    }
    return undefined;
  }

  #actuatorOf(id: DeviceId): Actuator | null | undefined {
    return this.#gamepadOf(id)?.vibrationActuator as Actuator | null | undefined;
  }

  /** Whether the browser can rumble a pad, as far as its actuator says, and it has not refused
   * to since it connected. */
  canVibrate(id: DeviceId): boolean {
    return !this.#refused.has(id) && canRumble(this.#actuatorOf(id));
  }

  /** Rumbles a pad, if the browser can. Resolves to whether it did. A pad the browser refuses,
   * with `not-supported` or `invalid-parameter` or by rejecting, counts as one it cannot rumble
   * from then on; one whose rumble another effect cut short, `preempted`, still can. */
  async vibrate(id: DeviceId): Promise<boolean> {
    const actuator = this.#actuatorOf(id);
    if (!this.canVibrate(id) || !canRumble(actuator)) return false;
    try {
      const result = await actuator.playEffect('dual-rumble', RUMBLE);
      if (result === 'complete' || result === 'preempted') return true;
    } catch {
      // Refused, as below.
    }
    this.#refused.add(id);
    return false;
  }

  #connect(gamepad: Gamepad, t: Micros, announced: boolean): void {
    const identity = parseGamepadId(gamepad.id);
    const layout = gamepadLayout(gamepad, identity.vendor);
    const pad: Pad = {
      id: `gamepad:${this.#counter++}`,
      index: gamepad.index,
      gamepadId: gamepad.id,
      announced,
      layout,
      pressed: new Uint8Array(layout.buttons.length),
      values: new Float64Array(layout.axes.length),
      changeCount: 0
    };
    const held: number[] = [];
    layout.buttonSources.forEach((source, i) => {
      if (gamepad.buttons[source]?.pressed) {
        pad.pressed[i] = 1;
        held.push(i);
      }
    });
    layout.axisSources.forEach((source, i) => (pad.values[i] = readAxis(gamepad, source)));

    const info: DeviceInfo = {
      id: pad.id,
      source: 'gamepad',
      key: deviceKey(identity.vendor, identity.product, identity.name),
      bus: 'unknown',
      buttons: layout.buttons,
      axes: layout.axes,
      capabilities: CAPABILITIES,
      reported: {
        id: gamepad.id,
        mapping: gamepad.mapping,
        buttons: gamepad.buttons.length,
        axes: gamepad.axes.length,
        xinput: identity.xinput === true
      }
    };
    if (identity.name !== undefined) info.name = identity.name;
    if (identity.vendor !== undefined && identity.product !== undefined) {
      info.vendor = identity.vendor;
      info.product = identity.product;
    }
    this.#pads.set(gamepad.index, pad);
    this.#sink!.connected(info, { t, held, axes: Array.from(pad.values), changeCount: 0 });
  }

  #disconnect(pad: Pad, t: Micros): void {
    this.#pads.delete(pad.index);
    this.#sink!.disconnected(pad.id, t);
  }

  /** Compares a snapshot with the last one. Nothing is allocated unless something changed. */
  #read(pad: Pad, gamepad: Gamepad, t: Micros): void {
    const { buttonSources, axisSources } = pad.layout;
    let changes: ButtonChange[] | undefined;
    for (let i = 0; i < buttonSources.length; i++) {
      const pressed = gamepad.buttons[buttonSources[i]]?.pressed ? 1 : 0;
      if (pressed === pad.pressed[i]) continue;
      pad.pressed[i] = pressed;
      (changes ??= []).push([t, i, pressed]);
    }
    let axisChanged = false;
    for (let i = 0; i < axisSources.length; i++) {
      const value = readAxis(gamepad, axisSources[i]);
      if (value === pad.values[i]) continue;
      pad.values[i] = value;
      axisChanged = true;
    }
    if (!changes && !axisChanged) return;

    const firstChange = pad.changeCount;
    pad.changeCount += changes?.length ?? 0;
    const axes = axisChanged ? [[t, ...pad.values]] : [];
    this.#sink!.input({ device: pad.id, firstChange, buttons: changes ?? [], axes });
  }
}

function now(): Micros {
  return Math.round(performance.now() * 1000);
}
