// The details panel's tabs as the panel and the phone's tabs show them: each one's name and icon,
// with Debug only while the debugging details are shown.

import { m } from '$lib/paraglide/messages.js';
import type { IconName } from '../Icon.svelte';
import { TABS, type Tab } from './screen-state.svelte';

export const TAB_NAMES: Record<Tab, () => string> = {
  buttons: m.tab_buttons,
  timing: m.tab_timing,
  sticks: m.tab_sticks,
  motion: m.tab_motion,
  device: m.tab_device,
  debug: m.tab_debug
};

export const TAB_ICONS: Record<Tab, IconName> = {
  buttons: 'details',
  timing: 'timing',
  sticks: 'sticks',
  motion: 'motion',
  device: 'device',
  debug: 'debug'
};

/** The tabs shown: Debug only once A B X Y Y B A has shown the debugging details. */
export function shownTabs(details: boolean): readonly Tab[] {
  return details ? TABS : TABS.filter((tab) => tab !== 'debug');
}
