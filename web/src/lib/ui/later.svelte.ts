// Loads the tester's later parts (later-parts.ts; docs/plan.md, Performance) after the page has
// painted, whatever pads connect, so the request is the same for every visitor and says nothing
// about a pad, and a pad that comes finds them there already. Until they have loaded, what needs
// them waits: the stage says it is getting ready, and a dialog opens once they are in.

import { OnDemand, never } from './on-demand.svelte';

const later = new OnDemand(() =>
  import.meta.env.SSR ? never<typeof import('./later-parts')>() : import('./later-parts')
);

/** The later parts, once they have loaded. */
export function laterParts() {
  return later.value;
}

/** Whether the later parts failed to load, until they are asked for again. */
export function laterFailed() {
  return later.failed;
}

/** Loads the later parts, once; see OnDemand.load. */
export function loadLater() {
  return later.load();
}

/** Loads the later parts once the page has painted: after the next frame, or at once in a hidden
 * tab, which draws none until it is shown. Then JetBrains Mono. */
export function loadLaterAfterPaint(): void {
  if (document.visibilityState === 'hidden') void loadLater();
  else requestAnimationFrame(() => setTimeout(() => void loadLater()));
  loadMonoWhenIdle();
}

/** JetBrains Mono, for figures, ids and small labels (docs/plan.md, Styling), whose figures are a
 * pad's: it comes once the browser is idle after the page has painted, whatever pads connect, so
 * it is never among what the landing's largest paint waits on, and the landing's few labels in it
 * take the system's monospace until then. Safari has no idle callback, so it waits a moment. */
function loadMonoWhenIdle(): void {
  const load = () => void import('@fontsource-variable/jetbrains-mono/wght.css');
  if ('requestIdleCallback' in window) requestIdleCallback(load, { timeout: 2000 });
  else setTimeout(load, 500);
}
