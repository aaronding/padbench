// The keyboard source: a keyboard read as a controller in a browser, through `keydown` and
// `keyup`, with its keys mapped to controls (keymap.ts). It reads only inside a focused test area,
// so it never fights keyboard navigation: a mapped key is the controller's there, and every other
// key does what it always does. Escape takes focus off the area. In the app the engine reads the
// keyboard instead, and this source is not started. See docs/plan.md, Keyboard source.

import { createContext } from 'svelte';
import {
  KEYBOARD_CAPABILITIES,
  KEYBOARD_EXIT,
  KEYBOARD_KEY,
  keyboardControls,
  type DeviceId,
  type DeviceInfo,
  type InputSink,
  type InputSource,
  type KeyMap,
  type Micros
} from './contract';

/** The device while keyboard mode is on. */
interface Keyboard {
  id: DeviceId;
  info: DeviceInfo;
  /** For each mapped key, the control's index: a button's, or for a trigger, its axis's plus
   * the number of buttons. */
  slots: Map<string, number>;
  held: Uint8Array;
  /** The triggers' values, in the device's axes order. */
  axes: number[];
  changeCount: number;
  /** The latest time sent: every later change must be after it. */
  t: Micros;
  /** Since when the test area has not had focus, so keys may have moved unseen. */
  unfocusedSince: Micros | undefined;
}

export class KeyboardSource implements InputSource {
  readonly kind = 'keyboard';

  #sink: InputSink | undefined;
  #stopped = false;
  #counter = 0;
  #keyboard: Keyboard | undefined;
  /** The test area the source listens on, while one is there. */
  #area: HTMLElement | undefined;
  #unlisten: (() => void) | undefined;

  start(sink: InputSink): void {
    this.#sink = sink;
    sink.status('keyboard', 'live');
  }

  stop(): void {
    if (this.#stopped) return;
    this.#stopped = true;
    this.off();
  }

  /** Whether keyboard mode is on. */
  get on(): boolean {
    return this.#keyboard !== undefined;
  }

  /**
   * Turns keyboard mode on with `map`, or, when it is on, takes a new map: the keyboard's controls
   * change with it, so its device goes and comes back under a new id.
   */
  use(map: KeyMap): void {
    if (!this.#sink || this.#stopped) return;
    const t = now();
    this.off(t);
    const { buttons, axes } = keyboardControls(map);
    const slots = new Map<string, number>();
    buttons.forEach(({ id }, i) => slots.set(map[id as keyof KeyMap]!, i));
    axes.forEach(({ id }, i) => slots.set(map[id as keyof KeyMap]!, buttons.length + i));
    const id = `keyboard:${this.#counter++}`;
    const info: DeviceInfo = {
      id,
      source: 'keyboard',
      key: KEYBOARD_KEY,
      bus: 'unknown',
      buttons,
      axes,
      capabilities: KEYBOARD_CAPABILITIES,
      keyboard: true
    };
    const focused = this.#area !== undefined && document.activeElement === this.#area;
    this.#keyboard = {
      id,
      info,
      slots,
      held: new Uint8Array(buttons.length),
      axes: axes.map(() => 0),
      changeCount: 0,
      t,
      unfocusedSince: focused ? undefined : t
    };
    this.#sink.connected(info, { t, held: [], axes: axes.map(() => 0), changeCount: 0 });
  }

  /** Turns keyboard mode off. */
  off(t: Micros = now()): void {
    const keyboard = this.#keyboard;
    if (!keyboard) return;
    this.#keyboard = undefined;
    this.#sink?.disconnected(keyboard.id, Math.max(t, keyboard.t));
  }

  /**
   * Reads keys inside `area` while it has focus, until the returned function is called. One area
   * at a time: a new one replaces the old.
   */
  listen(area: HTMLElement): () => void {
    this.#unlisten?.();
    this.#area = area;
    area.addEventListener('keydown', this.#onKeyDown);
    area.addEventListener('keyup', this.#onKeyUp);
    area.addEventListener('focus', this.#onFocus);
    area.addEventListener('blur', this.#onBlur);
    const unlisten = () => {
      area.removeEventListener('keydown', this.#onKeyDown);
      area.removeEventListener('keyup', this.#onKeyUp);
      area.removeEventListener('focus', this.#onFocus);
      area.removeEventListener('blur', this.#onBlur);
      if (this.#unlisten !== unlisten) return;
      this.#unlisten = undefined;
      this.#area = undefined;
      this.#releaseAll(now());
    };
    this.#unlisten = unlisten;
    return unlisten;
  }

  #onKeyDown = (event: KeyboardEvent): void => {
    if (event.code === KEYBOARD_EXIT) {
      (event.currentTarget as HTMLElement).blur();
      return;
    }
    const slot = this.#reading() ? this.#keyboard?.slots.get(event.code) : undefined;
    if (slot === undefined) return;
    event.preventDefault();
    if (!event.repeat) this.#set(slot, 1, eventTime(event));
  };

  #onKeyUp = (event: KeyboardEvent): void => {
    const slot = this.#reading() ? this.#keyboard?.slots.get(event.code) : undefined;
    if (slot === undefined) return;
    event.preventDefault();
    this.#set(slot, 0, eventTime(event));
  };

  /** Keys count only while the area has focus: an event bubbling up from anything inside it
   * never does. */
  #reading(): boolean {
    return this.#area !== undefined && document.activeElement === this.#area;
  }

  #onFocus = (): void => {
    const keyboard = this.#keyboard;
    if (!keyboard || keyboard.unfocusedSince === undefined) return;
    const to = Math.max(now(), keyboard.unfocusedSince);
    this.#sink!.gap({ device: keyboard.id, from: keyboard.unfocusedSince, to, lost: 'all' });
    keyboard.unfocusedSince = undefined;
  };

  /** Focus left the area, so the keys held there will not send their `keyup` to it. */
  #onBlur = (): void => {
    this.#releaseAll(now());
  };

  /** Lets go of every key held, which the area will not see let go of: input is lost from here,
   * said first, so none of them is timed as a press. */
  #releaseAll(t: Micros): void {
    const keyboard = this.#keyboard;
    if (!keyboard) return;
    if (keyboard.held.includes(1) || keyboard.axes.includes(1)) {
      this.#sink!.gap({ device: keyboard.id, from: t, to: t, lost: 'all' });
    }
    for (let i = 0; i < keyboard.held.length; i++) if (keyboard.held[i]) this.#set(i, 0, t);
    for (let i = 0; i < keyboard.axes.length; i++) {
      if (keyboard.axes[i]) this.#set(keyboard.held.length + i, 0, t);
    }
    keyboard.unfocusedSince ??= t;
  }

  /** Presses (1) or releases (0) the control in `slot`, unless it already is. */
  #set(slot: number, value: 0 | 1, t: Micros): void {
    const keyboard = this.#keyboard!;
    t = Math.max(t, keyboard.t + 1);
    const buttons = keyboard.held.length;
    if (slot < buttons) {
      if (keyboard.held[slot] === value) return;
      keyboard.held[slot] = value;
      keyboard.t = t;
      const firstChange = keyboard.changeCount++;
      this.#sink!.input({
        device: keyboard.id,
        firstChange,
        buttons: [[t, slot, value]],
        axes: []
      });
      return;
    }
    const axis = slot - buttons;
    if (keyboard.axes[axis] === value) return;
    keyboard.axes[axis] = value;
    keyboard.t = t;
    this.#sink!.input({
      device: keyboard.id,
      firstChange: keyboard.changeCount,
      buttons: [],
      axes: [[t, ...keyboard.axes]]
    });
  }
}

/** An event's time on the page's clock: `timeStamp` is milliseconds since the time origin, as
 * `performance.now()` is. */
function eventTime(event: Event): Micros {
  return Math.round(event.timeStamp * 1000);
}

function now(): Micros {
  return Math.round(performance.now() * 1000);
}

/** The root layout makes the keyboard source, and the keyboard's panel reaches it from here. */
export const [getKeyboard, setKeyboard] = createContext<KeyboardSource>();
