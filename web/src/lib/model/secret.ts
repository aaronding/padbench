// A button sequence that turns the page's debugging details on and off: A B X Y Y B A, pressed
// within a few seconds. A sequence rather than one button pressed several times, because testing
// a pad means pressing the same button over and over. On a pad with no standard layout the first
// four raw buttons stand in for A, B, X and Y, so the details can be reached on the very pads
// whose reports need them most.

import type { ButtonId } from '$lib/input/contract';

const SEQUENCE: readonly ButtonId[] = ['south', 'east', 'west', 'north', 'north', 'east', 'south'];

/** The whole sequence has to fit in this long, in page microseconds. */
const WITHIN_US = 4_000_000;

const STAND_INS: Readonly<Record<string, ButtonId>> = {
  button0: 'south',
  button1: 'east',
  button2: 'west',
  button3: 'north'
};

/** Watches one pad's presses for the sequence. */
export class SecretSequence {
  #matched = 0;
  #startedAt = 0;

  /** Takes one press, of the button with id `id` at page time `t`. True when it completes the
   * sequence. Releases are not passed in. */
  press(id: ButtonId, t: number): boolean {
    const button = STAND_INS[id] ?? id;
    if (this.#matched > 0 && t - this.#startedAt > WITHIN_US) this.#matched = 0;
    if (button !== SEQUENCE[this.#matched]) {
      // A wrong press may still start the sequence over.
      this.#matched = button === SEQUENCE[0] ? 1 : 0;
      this.#startedAt = t;
      return false;
    }
    if (this.#matched === 0) this.#startedAt = t;
    this.#matched++;
    if (this.#matched < SEQUENCE.length) return false;
    this.#matched = 0;
    return true;
  }
}
