// The app's windows, which have no system title bar: the page's top bar is its window's title bar,
// and asks the host for what the system's would do, its window menu among it, through the app's
// own two window commands (desktop/src/window.rs). As in a native app, a right click opens no
// browser menu there. Help has a window of its own beside the tester's (desktop/src/help.rs): the
// tester opens it through the host, and Help brings the tester's forward. Tauri's code is imported
// only when one is used, so the website never loads it.

type Core = typeof import('@tauri-apps/api/core');

let core: Promise<Core> | undefined;

/** What the top bar may ask of the window: exactly the host's closed set. */
export type WindowAction =
  'minimize' | 'toggle_maximize' | 'close' | 'start_dragging' | 'show_menu';

export const WINDOW_CONTROL = 'window_control';
export const WINDOW_MAXIMIZED = 'window_maximized';
export const HELP_OPEN = 'help_open';
export const TESTER_SHOW = 'tester_show';

/** What the host puts on every page of Help's window before any of the page's scripts runs. */
export const HELP_MARK = '__PADBENCH_HELP__';

/** Whether the page runs inside the app, which draws its own title bar. */
export function inApp(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/** Whether the page is in Help's own window in the app, rather than the tester's or a browser's. */
export function inHelpWindow(): boolean {
  return typeof window !== 'undefined' && HELP_MARK in window;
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

/** Opens Help at one of its pages, in the page's language, as /ja/help/sticks#drift: in the app,
 * in Help's own window, which the host opens, or takes to the page and brings to the front; on
 * the website, in a new tab beside the tester. A refusal goes to the error notice, since Help
 * then does not open. */
export async function openHelp(path: string): Promise<void> {
  if (!inApp()) {
    window.open(path, '_blank', 'noopener');
    return;
  }
  const { invoke } = await (core ??= import('@tauri-apps/api/core'));
  await invoke(HELP_OPEN, { path });
}

/** A press on a link from the tester into Help: in the app it opens Help's window at the link's
 * page, and the link goes nowhere itself; on the website the link opens its page in a new tab,
 * as its target says. */
export function intoHelp(event: MouseEvent): void {
  if (!inApp() || inHelpWindow()) return;
  event.preventDefault();
  const link = event.currentTarget as HTMLAnchorElement;
  void openHelp(link.pathname + link.hash);
}

/** Brings the tester's window to the front, from Help's: its way back to the tester, which keeps
 * a window of its own. */
export async function showTester(): Promise<void> {
  const { invoke } = await (core ??= import('@tauri-apps/api/core'));
  await invoke(TESTER_SHOW);
}

/** Whether a press on the title bar is on its empty space, rather than on anything it holds that
 * does something itself, a button or a tab, or on an open menu, marked data-no-drag. */
function onEmptySpace(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    !target.closest('button, a, input, select, textarea, label, summary, [data-no-drag]')
  );
}

/** What a press on the title bar starts: dragging the window, or on a double click maximising
 * or restoring it, as a system title bar does. A press on anything the bar holds is left to it. */
export function pressOnTitleBar(event: MouseEvent): WindowAction | undefined {
  if (event.button !== 0 || !onEmptySpace(event.target)) return undefined;
  return event.detail === 2 ? 'toggle_maximize' : 'start_dragging';
}

/** A right click on the title bar's empty space, in the app, opens the window's own menu at the
 * pointer, as a system title bar's does. */
export function menuOnTitleBar(event: MouseEvent): void {
  if (!inApp() || !onEmptySpace(event.target)) return;
  event.preventDefault();
  void windowControl('show_menu');
}

/** Whether a right click is in a text field, where the browser's menu cuts, copies and pastes. */
function inTextField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target instanceof HTMLTextAreaElement) return true;
  return (
    target instanceof HTMLInputElement &&
    ['text', 'search', 'email', 'url', 'tel', 'number', 'password'].includes(target.type)
  );
}

/** A right click anywhere in the app opens no browser menu, as a native app's opens none, but in
 * a text field; the title bar's opens the window's menu instead. On the website the browser's
 * menu stays. */
export function noBrowserMenu(event: MouseEvent): void {
  if (inApp() && !inTextField(event.target)) event.preventDefault();
}
