// The errors nothing in PadBench caught (docs/plan.md, Feedback), kept on the device for the
// notice that says something went wrong and copies the details, since PadBench reports nothing
// itself. src/hooks.client.ts hands them over: what a page threw as SvelteKit loaded or drew it,
// and what reached the window, thrown or rejected and never handled.

import { version } from '../../../package.json';
import { m } from '$lib/paraglide/messages.js';
import { inApp } from './screen/window';

/** The most errors kept, each with how often it came; the rest are only counted. */
const KEPT = 5;
/** The most lines of an error's stack kept. */
const STACK_LINES = 12;

/** An error as text: its name and message, then where it was thrown. */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const head = String(error);
  // Chromium's stack begins with the name and message again; Firefox's and WebKit's do not.
  const stack = (error.stack ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && line !== head);
  return [head, ...stack.slice(0, STACK_LINES).map((line) => `  ${line}`)].join('\n');
}

export class CaughtErrors {
  /** Plain rather than reactive, so an error thrown on every frame costs only its count. */
  readonly #kept: { text: string; count: number }[] = [];
  #more = 0;
  /** Whether the notice shows: from the first error, and again at a new one once dismissed. */
  shown = $state(false);

  report(error: unknown): void {
    const text = describeError(error);
    const kept = this.#kept.find((caught) => caught.text === text);
    if (kept) {
      kept.count++;
      return;
    }
    if (this.#kept.length < KEPT) this.#kept.push({ text, count: 1 });
    else this.#more++;
    this.shown = true;
  }

  dismiss(): void {
    this.shown = false;
  }

  /** What Copy details copies: the version, the browser, the page and each error, as text. */
  details(): string {
    const lines: string[] = [
      inApp() ? m.details_text_in_app({ version }) : m.details_text_version({ version }),
      m.details_text_browser({ agent: navigator.userAgent }),
      m.error_text_page({ page: location.pathname })
    ];
    for (const { text, count } of this.#kept) {
      const [head, ...stack] = text.split('\n');
      lines.push(count > 1 ? m.error_text_repeated({ error: head, count: String(count) }) : head);
      lines.push(...stack);
    }
    if (this.#more > 0) lines.push(m.error_text_more({ count: String(this.#more) }));
    return lines.join('\n');
  }
}

export const caughtErrors = new CaughtErrors();
