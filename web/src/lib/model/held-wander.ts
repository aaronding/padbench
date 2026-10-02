// How much a reading moved while it was held, for the tests' exercises that ask for a stick or a
// trigger to be held still (docs/plan.md, The racing test and The open-world test).

/** How much a reading moved while it was held: its standard deviation over each hold, by
 * Welford's method, and the median over the holds so far. */
export class HeldWander {
  readonly holds: number[] = [];
  #n = 0;
  #mean = 0;
  #m2 = 0;

  add(value: number): void {
    this.#n++;
    const delta = value - this.#mean;
    this.#mean += delta / this.#n;
    this.#m2 += delta * (value - this.#mean);
  }

  /** Forgets the hold going on, as when it was left before it was long enough. */
  drop(): void {
    this.#n = 0;
    this.#mean = 0;
    this.#m2 = 0;
  }

  /** Keeps the hold going on. */
  keep(): void {
    if (this.#n > 1) this.holds.push(Math.sqrt(this.#m2 / (this.#n - 1)));
    if (this.holds.length > 32) this.holds.shift();
    this.drop();
  }

  get median(): number | undefined {
    if (this.holds.length === 0) return undefined;
    const sorted = [...this.holds].sort((a, b) => a - b);
    const mid = sorted.length >> 1;
    return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }
}
