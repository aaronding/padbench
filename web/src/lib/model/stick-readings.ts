// What a stick reports while one of the tests' games is played with it (docs/plan.md, The shoot 'em
// up test and The first-person shooter test): its dead zone, from the smallest push it reports past
// centre and its smallest step between readings, the angles it reaches, and how far it reaches.
// Fed every row of the pad a game watches, so it allocates nothing.

/** Smaller differences than this are the same reading, a float's rounding. */
export const SAME = 1e-6;

/** A dead zone within this many of the stick's smallest steps is none: the stick reports as fine a
 * push as it reads at all. */
export const NONE_WITHIN_STEPS = 2;

/** Angles are read with the stick past this, in sectors of five degrees. */
export const STICK_PAST = 0.1;
export const ANGLE_SECTORS = 72;

/** What a stick reports: its dead zone, from the smallest push it reports past centre and its
 * smallest step, the angles it reaches, and the furthest it reaches. */
export class StickReadings {
  /** The smallest push reported past centre. */
  smallest: number | undefined;
  /** The smallest change between two readings of an axis. */
  step: number | undefined;
  /** The furthest push reported, from centre. */
  reach: number | undefined;
  readonly sectors = new Uint8Array(ANGLE_SECTORS);
  #x: number | undefined;
  #y: number | undefined;

  /** The dead zone: the smallest push reported, or none where that is within a few steps. */
  get deadZone(): number | undefined {
    const smallest = this.smallest;
    if (smallest === undefined) return undefined;
    return smallest <= (this.step ?? 0) * NONE_WITHIN_STEPS + SAME ? 0 : smallest;
  }

  /** The angle sectors reached. */
  get angles(): number {
    let count = 0;
    for (const reached of this.sectors) count += reached;
    return count;
  }

  /** How many readings an axis takes from one end of its travel to the other, by its smallest
   * step, once it has one. */
  get levels(): number | undefined {
    return this.step === undefined ? undefined : Math.round(2 / this.step) + 1;
  }

  /** Whether the stick reaches its edge: the furthest push reported is within a few steps of full
   * travel, or past it, as a square gate's corners are. */
  get reachesEdge(): boolean {
    const reach = this.reach;
    return reach !== undefined && reach >= 1 - (this.step ?? 0) * NONE_WITHIN_STEPS - SAME;
  }

  /** Takes a reading, up negative, as the axes are normalised. */
  sample(x: number, y: number): void {
    this.#stepFrom(x, this.#x);
    this.#stepFrom(y, this.#y);
    this.#x = x;
    this.#y = y;
    // Not Math.hypot, which allocates in V8.
    const r = Math.sqrt(x * x + y * y);
    if (r > SAME && (this.smallest === undefined || r < this.smallest - SAME)) this.smallest = r;
    if (this.reach === undefined || r > this.reach) this.reach = r;
    if (Math.max(Math.abs(x), Math.abs(y)) < STICK_PAST) return;
    const angle = (Math.atan2(-y, x) + 2 * Math.PI) % (2 * Math.PI);
    this.sectors[Math.floor(angle / ((2 * Math.PI) / ANGLE_SECTORS)) % ANGLE_SECTORS] = 1;
  }

  #stepFrom(value: number, last: number | undefined): void {
    if (last === undefined) return;
    const change = Math.abs(value - last);
    if (change > SAME && (this.step === undefined || change < this.step - SAME)) this.step = change;
  }
}
