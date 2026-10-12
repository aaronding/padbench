// Which "?" is open (docs/plan.md, Help center, From the tester): one at a time, for the whole
// page, since its explanation is a dialog over everything (Explanation.svelte). Each "?" asks here
// to open or close its own (Explain.svelte), and hands over how to read what it says, so what it
// says follows the pad while it is open, as a source's values can change.

import type { Explanation } from '$lib/help/explain';

class Explaining {
  /** The "?" whose explanation is open. */
  from: HTMLButtonElement | undefined = $state.raw();
  /** What it says, read as it shows. */
  what: (() => Explanation) | undefined = $state.raw();

  /** Opens a "?"'s explanation, or closes it where it is open already. */
  toggle(from: HTMLButtonElement, what: () => Explanation): void {
    if (this.from === from) {
      this.close();
      return;
    }
    this.from = from;
    this.what = what;
  }

  /** Closes the explanation, if one is open. */
  close(): void {
    this.from = undefined;
    this.what = undefined;
  }
}

export const explaining = new Explaining();
