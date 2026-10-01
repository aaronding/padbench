// The global error handler (docs/plan.md, Feedback): every error nothing else caught goes to the
// notice that says something went wrong, with Copy details. Nothing is sent.
import type { ClientInit, HandleClientError } from '@sveltejs/kit';
import { caughtErrors } from '$lib/ui/errors.svelte';

export const init: ClientInit = () => {
  // An error event with no error is no script of PadBench's throwing: the browser's own note that
  // a ResizeObserver could not deliver everything in one frame, or another origin's script.
  addEventListener('error', (event) => {
    if (event.error !== undefined && event.error !== null) caughtErrors.report(event.error);
  });
  addEventListener('unhandledrejection', (event) => caughtErrors.report(event.reason));
};

// What a page threw as SvelteKit loaded or drew it, which it shows its error page for. An address
// with no page is no error of PadBench's.
export const handleError: HandleClientError = ({ error, status }) => {
  if (status !== 404) caughtErrors.report(error);
};
