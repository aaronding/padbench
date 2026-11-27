// Which dialog is open, and how one opens and closes (docs/plan.md, Dialogs). About and Privacy
// have addresses of their own, /about and /privacy, prerendered for search engines and the
// Microsoft Store listing, which open the tester with the dialog over it. The others open by
// shallow routing: a history entry with no address of its own, so Back closes them, as it does
// About and Privacy once they were opened from the tester.

import type { Pathname } from '$app/types';
import { goto, pushState } from '$app/navigation';
import { resolve } from '$app/paths';
import type { Page } from '@sveltejs/kit';
import type { DeviceId } from '$lib/input/contract';
import { localizeHref } from '$lib/paraglide/runtime';

/** The dialogs with an address of their own. */
export const ROUTED = ['about', 'privacy'] as const;
export type RoutedDialog = (typeof ROUTED)[number];

/** The dialogs opened by shallow routing. */
export type ShallowDialog =
  | 'feedback'
  | 'source'
  | 'fighting-test'
  | 'dodge-test'
  | 'shooter-test'
  | 'racing-test'
  | 'app'
  | 'webhid'
  | 'switch'
  | 'check'
  | 'guess'
  | 'socd';

export type DialogName = RoutedDialog | ShallowDialog;

/** The dialog the page shows: a routed one by its route, a shallow one by its history entry. */
export function openDialogOf(page: Page): DialogName | undefined {
  const routed = ROUTED.find((name) => page.route.id?.endsWith(`/${name}`));
  // A shallow one opened from a routed one's page, as Feedback is from About, is over it.
  return page.state.dialog ?? routed;
}

/** Opens a dialog. A routed one is a navigation to its address, marked as opened from the tester
 * so closing it goes back rather than forward. A shallow one can be about a `device`, as the
 * Bluetooth Sony warning and the games are. */
export function openDialog(name: DialogName, device?: DeviceId): void {
  if ((ROUTED as readonly string[]).includes(name)) {
    void goto(resolve(localizeHref(`/${name}`) as Pathname), {
      state: { fromTester: true },
      noScroll: true
    });
  } else {
    pushState(
      '',
      device === undefined
        ? { dialog: name as ShallowDialog }
        : { dialog: name as ShallowDialog, device }
    );
  }
}

/** Closes the open dialog: back to the entry before it, or where someone arrived at /about or
 * /privacy directly, on to the tester, in place of the dialog's address. */
export function closeDialog(page: Page): void {
  const routed = ROUTED.some((name) => page.route.id?.endsWith(`/${name}`));
  if (routed && !page.state.fromTester && !page.state.dialog) {
    void goto(resolve(localizeHref('/') as Pathname), { replaceState: true, noScroll: true });
  } else {
    history.back();
  }
}
