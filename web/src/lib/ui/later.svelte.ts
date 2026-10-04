// Loads the tester's later parts (later-parts.ts; docs/plan.md, Performance) after the page has
// painted, whatever pads connect, so the request is the same for every visitor and says nothing
// about a pad, and a pad that comes finds them there already. Until they have loaded, what needs
// them waits: the stage says it is getting ready, and a dialog opens once they are in.

type Parts = typeof import('./later-parts');

let parts: Parts | undefined = $state.raw();
let loading: Promise<Parts> | undefined;

/** The later parts, once they have loaded. */
export function laterParts(): Parts | undefined {
  return parts;
}

/** Loads the later parts, once. A load that failed is tried again at the next call, and its error
 * goes, never handled here, to the notice that says something went wrong. Only the browser has
 * the import: SvelteKit links the styles of whatever the server's build can import into every
 * prerendered page, ahead of its first paint, so with it there the parts' styles would hold the
 * first paint back as their scripts no longer do. */
export function loadLater(): Promise<Parts> {
  loading ??= (import.meta.env.SSR ? new Promise<Parts>(() => {}) : import('./later-parts')).then(
    (loaded) => (parts = loaded),
    (error: unknown) => {
      loading = undefined;
      throw error;
    }
  );
  return loading;
}

/** Loads the later parts once the page has painted: after the next frame, or at once in a hidden
 * tab, which draws none until it is shown. */
export function loadLaterAfterPaint(): void {
  if (document.visibilityState === 'hidden') void loadLater();
  else requestAnimationFrame(() => setTimeout(() => void loadLater()));
}
