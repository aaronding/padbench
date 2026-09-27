// The keyboard's map from controls to keys: its default, how it is changed, and where it is
// kept. The browser's keyboard source reads keys through it, and in the app the engine is sent it
// with the `keyboard` command. See docs/plan.md, Keyboard source.

import { KEY_CODES, KEYBOARD_CONTROLS, type KeyMap, type KeyboardControl } from './contract';

/**
 * GP2040-CE's own keyboard mapping, from its board configs (KEY_DPAD_UP and the rest), so a board
 * in keyboard mode works untouched: B1 to B4 are south, east, west and north, S1 and S2 are back
 * and start, A1 is guide and A2 misc1.
 */
export const GP2040_KEYS: Readonly<Record<KeyboardControl, string>> = {
  dpad_up: 'ArrowUp',
  dpad_down: 'ArrowDown',
  dpad_left: 'ArrowLeft',
  dpad_right: 'ArrowRight',
  south: 'ShiftLeft',
  east: 'KeyZ',
  west: 'ControlLeft',
  north: 'AltLeft',
  left_shoulder: 'KeyC',
  right_shoulder: 'Space',
  left_trigger: 'KeyV',
  right_trigger: 'KeyX',
  back: 'Digit5',
  start: 'Digit1',
  left_stick: 'Equal',
  right_stick: 'Minus',
  guide: 'Digit9',
  misc1: 'F2'
};

/** Where the map is kept, in this browser or the app's web view only. */
export const KEYMAP_KEY = 'padbench.keyboard';

const CODES: ReadonlySet<string> = new Set(KEY_CODES);
const CONTROLS: ReadonlySet<string> = new Set(KEYBOARD_CONTROLS);

/** Whether a key can be mapped. */
export function mappable(code: string): boolean {
  return CODES.has(code);
}

/** The map with `control` on `code`, taken from any control that had it; or unmapped, for no
 * code. */
export function assign(map: KeyMap, control: KeyboardControl, code: string | undefined): KeyMap {
  const next: KeyMap = {};
  for (const other of KEYBOARD_CONTROLS) {
    const key = map[other];
    if (other !== control && key !== undefined && key !== code) next[other] = key;
  }
  if (code !== undefined) next[control] = code;
  return next;
}

/** A map as it can be trusted: known controls and keys only, and no key twice, the first control
 * in the mapping's order keeping it. Anything else is dropped. */
export function cleanMap(value: unknown): KeyMap {
  const map: KeyMap = {};
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return map;
  const used = new Set<string>();
  const entries = value as Record<string, unknown>;
  for (const control of KEYBOARD_CONTROLS) {
    if (!Object.hasOwn(entries, control)) continue;
    const code = entries[control];
    if (typeof code !== 'string' || !mappable(code) || used.has(code)) continue;
    used.add(code);
    map[control] = code;
  }
  return map;
}

/** The stored map, or GP2040-CE's when none is stored or storage is blocked. A stored control or
 * key this version does not know is dropped. */
export function loadMap(): KeyMap {
  try {
    const stored = localStorage.getItem(KEYMAP_KEY);
    if (stored !== null) return cleanMap(JSON.parse(stored));
  } catch {
    // Blocked storage or a broken entry: the default, then.
  }
  return { ...GP2040_KEYS };
}

/** Keeps the map for the next visit. Not kept, when storage is blocked; the map still works for
 * this one. */
export function saveMap(map: KeyMap): void {
  try {
    localStorage.setItem(KEYMAP_KEY, JSON.stringify(map));
  } catch {
    // Not remembered, then.
  }
}

/** The control a key is mapped to, if any. */
export function controlOf(map: KeyMap, code: string): KeyboardControl | undefined {
  return KEYBOARD_CONTROLS.find((control) => map[control] === code);
}

/** Whether a value is one of the controls a key can stand for. */
export function isKeyboardControl(id: string): id is KeyboardControl {
  return CONTROLS.has(id);
}

const ARROWS: Readonly<Record<string, string>> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→'
};

/**
 * How a key is shown: the label the keyboard's layout gives it, where the browser says
 * (`layout`, from `navigator.keyboard.getLayoutMap()`), otherwise the letter or digit its code
 * names, an arrow, or the code itself, such as `ShiftLeft`, a name that is never translated.
 */
export function keyLabel(code: string, layout?: ReadonlyMap<string, string>): string {
  const printed = layout?.get(code);
  if (printed && printed.trim()) return printed.toUpperCase();
  const named = /^(?:Key|Digit)(.)$/.exec(code);
  if (named) return named[1];
  return ARROWS[code] ?? code;
}
