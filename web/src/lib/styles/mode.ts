// The mode and the skin, two independent choices (docs/plan.md, Mode and skins), each kept in
// local storage and put on <html>, where static/mode.js puts them again before the next visit's
// first paint, and on padbench's other pages open at the time as soon as they change.

/** Light, dark, or Auto, which follows the system. */
export type Mode = 'auto' | 'light' | 'dark';

export const MODES: readonly Mode[] = ['auto', 'light', 'dark'];

/** Where the choice is kept. static/mode.js reads the same key before the first paint. */
export const MODE_KEY = 'padbench.mode';

/** The saved mode, or Auto when there is none or storage is blocked. */
export function savedMode(storage: Pick<Storage, 'getItem'> = localStorage): Mode {
  try {
    const mode = storage.getItem(MODE_KEY);
    return mode === 'light' || mode === 'dark' ? mode : 'auto';
  } catch {
    return 'auto';
  }
}

/** Shows the page in a mode and keeps the choice. The tokens only read data-mode, which sets
 * color-scheme; Auto removes it, and the page follows the system. */
export function setMode(
  mode: Mode,
  root: HTMLElement = document.documentElement,
  storage: Pick<Storage, 'setItem' | 'removeItem'> = localStorage
): void {
  if (mode === 'auto') delete root.dataset.mode;
  else root.dataset.mode = mode;
  try {
    if (mode === 'auto') storage.removeItem(MODE_KEY);
    else storage.setItem(MODE_KEY, mode);
  } catch {
    // Storage can be blocked; the mode then lasts until the page is closed.
  }
}

/** The Default skin, or High contrast. */
export type Skin = 'default' | 'contrast';

/** Where the skin is kept. static/mode.js reads the same key before the first paint. */
export const SKIN_KEY = 'padbench.skin';

/** The saved skin, or Default when there is none or storage is blocked. */
export function savedSkin(storage: Pick<Storage, 'getItem'> = localStorage): Skin {
  try {
    return storage.getItem(SKIN_KEY) === 'contrast' ? 'contrast' : 'default';
  } catch {
    return 'default';
  }
}

/** Shows the page in a skin and keeps the choice; Default removes data-skin and the key. */
export function setSkin(
  skin: Skin,
  root: HTMLElement = document.documentElement,
  storage: Pick<Storage, 'setItem' | 'removeItem'> = localStorage
): void {
  if (skin === 'default') delete root.dataset.skin;
  else root.dataset.skin = skin;
  try {
    if (skin === 'default') storage.removeItem(SKIN_KEY);
    else storage.setItem(SKIN_KEY, skin);
  } catch {
    // Storage can be blocked; the skin then lasts until the page is closed.
  }
}
