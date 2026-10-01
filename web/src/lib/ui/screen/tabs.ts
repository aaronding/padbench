// The details panel's tabs as the panel and the phone's tabs show them: each one's name and icon,
// with Debug only while the debugging details are shown.

import { m } from '$lib/paraglide/messages.js';
import type { IconName } from '../Icon.svelte';
import { TABS, type Tab } from './screen-state.svelte';

export const TAB_NAMES: Record<Tab, () => string> = {
  controller: m.tab_controller,
  timing: m.tab_timing,
  sticks: m.tab_sticks,
  motion: m.tab_motion,
  debug: m.tab_debug
};

export const TAB_ICONS: Record<Tab, IconName> = {
  controller: 'device',
  timing: 'timing',
  sticks: 'sticks',
  motion: 'motion',
  debug: 'debug'
};

/** The tabs shown: Debug only once A B X Y Y B A has shown the debugging details. */
export function shownTabs(details: boolean): readonly Tab[] {
  return details ? TABS : TABS.filter((tab) => tab !== 'debug');
}
