// Code the page loads when it is needed rather than with itself (docs/plan.md, Performance): the
// tester's later parts, and each game with its dialog. The import is written where each is made,
// as `import.meta.env.SSR ? never() : import('./x')`, so the build gives it a chunk of its own and
// leaves it out of the server's build: SvelteKit links the styles of whatever the server's build
// can import into every prerendered page, ahead of its first paint.

/** What a load gives on the server, which never loads anything: a promise that never settles. */
export function never<T>(): Promise<T> {
  return new Promise<T>(() => {});
}

export class OnDemand<T> {
  /** What was loaded, once it is in. */
  value: T | undefined = $state.raw();
  readonly #import: () => Promise<T>;
  #loading: Promise<T> | undefined;

  constructor(load: () => Promise<T>) {
    this.#import = load;
  }

  /** Loads it, once. A load that failed is tried again at the next call, and its error goes,
   * never handled here, to the notice that says something went wrong. */
  load(): Promise<T> {
    this.#loading ??= this.#import().then(
      (loaded) => (this.value = loaded),
      (error: unknown) => {
        this.#loading = undefined;
        throw error;
      }
    );
    return this.#loading;
  }
}
