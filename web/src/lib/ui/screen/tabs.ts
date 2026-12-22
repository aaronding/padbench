// The details panel's tab (Raw), as the phone's menu shows it: name and icon.

import { m } from '$lib/paraglide/messages.js';
import type { IconName } from '../Icon.svelte';
import type { Tab } from './screen-state.svelte';

export const TAB_NAMES: Record<Tab, () => string> = {
  raw: m.tab_raw
};

export const TAB_ICONS: Record<Tab, IconName> = {
  raw: 'debug'
};
