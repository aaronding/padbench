// The app's window, which has no system title bar: the page's top bar is its title bar, and asks
// the host for what the system's would do, through the app's own two window commands
// (desktop/src/window.rs). Tauri's code is imported only when one is used, so the website never
// loads it.

type Core = typeof import('@tauri-apps/api/core');

let core: Promise<Core> | undefined;

/** What the top bar may ask of the window: exactly the host's closed set. */
export type WindowAction = 'minimize' | 'toggle_maximize' | 'close' | 'start_dragging';

export const WINDOW_CONTROL = 'window_control';
export const WINDOW_MAXIMIZED = 'window_maximized';

/** Whether the page runs inside the app, which draws its own title bar. */
export function inApp(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/** Asks the window to do something. A refusal changes nothing, so it is not reported. */
export async function windowControl(action: WindowAction): Promise<void> {
  try {
    const { invoke } = await (core ??= import('@tauri-apps/api/core'));
    await invoke(WINDOW_CONTROL, { action });
  } catch {
    // The window stays as it was.
  }
}

/** Whether the window is maximised, or false when the host cannot say. */
export async function isMaximized(): Promise<boolean> {
  try {
    const { invoke } = await (core ??= import('@tauri-apps/api/core'));
    return (await invoke<boolean>(WINDOW_MAXIMIZED)) === true;
  } catch {
    return false;
  }
}

/** What a press on the title bar starts: dragging the window, or on a double click maximising
 * or restoring it, as a system title bar does. A press on anything the bar holds that does
 * something itself, a button or a tab, is left to it, and so is one on an open menu, marked
 * data-no-drag. */
export function pressOnTitleBar(event: MouseEvent): WindowAction | undefined {
  if (event.button !== 0) return undefined;
  const target = event.target;
  if (!(target instanceof Element)) return undefined;
  if (target.closest('button, a, input, select, textarea, label, summary, [data-no-drag]')) {
    return undefined;
  }
  return event.detail === 2 ? 'toggle_maximize' : 'start_dragging';
}
