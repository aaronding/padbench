// The details panel's tabs as the panel and the phone's tabs show them: each one's name and icon.

import { m } from '$lib/paraglide/messages.js';
import type { IconName } from '../Icon.svelte';
import type { Tab } from './screen-state.svelte';

export const TAB_NAMES: Record<Tab, () => string> = {
  controller: m.tab_controller,
  raw: m.tab_raw
};

export const TAB_ICONS: Record<Tab, IconName> = {
  controller: 'device',
  raw: 'debug'
};
