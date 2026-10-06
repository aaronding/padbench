// The games' loop (docs/plan.md, The first-person shooter test): a game drawn on a canvas is stepped
// a fixed time at a time whatever the screen's refresh, so it plays the same at 60 Hz and at 240,
// and drawn once a frame between its last two steps: STEP_US, 120 times a second, for the 3D
// games, and a frame at 60 a second for the fighting-game test, which counts frames as fighting
// games do. Nothing steps while the page is hidden, and coming back steps nothing for the time
// away; a frame after a long stall steps a tenth of a second at most, so nothing jumps.

import type { Micros } from '$lib/input/contract';

/** A step of a 3D game. */
export const STEP_US = 1_000_000 / 120;
/** The most one frame steps the game by. */
export const LONGEST_FRAME_US = 100_000;

/** Counts the whole steps each frame's time makes, carrying what is left over to the next. */
export class FixedStep {
  readonly step: Micros;
  #left: Micros = 0;

  constructor(step: Micros = STEP_US) {
    this.step = step;
  }

  /** Takes a frame `dt` long; gives how many steps to take. */
  advance(dt: Micros): number {
    this.#left += Math.min(Math.max(0, dt), LONGEST_FRAME_US);
    // A hair under a whole step, a float's rounding, is a whole step.
    const steps = Math.floor(this.#left / this.step + 1e-9);
    this.#left = Math.max(0, this.#left - steps * this.step);
    return steps;
  }

  /** How far the frame is from the last step to the next, from 0 to 1, which the drawing is
   * placed at. */
  get between(): number {
    return this.#left / this.step;
  }
}

/** What a loop runs each frame: what comes before its steps, such as reading the pad, given the
 * frame's time in page milliseconds; the game's steps; and its drawing, given how far between
 * steps it is. */
export interface Looped {
  begin?(ms: number): void;
  step(dt: Micros): void;
  draw(between: number, ms: number): void;
}

/** Runs `looped` until the returned function is called: its steps, each `step` long, and its
 * drawing once a frame, while the page shows. */
export function runLoop(looped: Looped, step: Micros = STEP_US): () => void {
  const fixed = new FixedStep(step);
  let last: number | undefined;
  let frame: number | undefined;

  const tick = (ms: number) => {
    frame = requestAnimationFrame(tick);
    const steps = fixed.advance(last === undefined ? 0 : (ms - last) * 1000);
    last = ms;
    looped.begin?.(ms);
    for (let k = 0; k < steps; k++) looped.step(fixed.step);
    looped.draw(fixed.between, ms);
  };
  const go = () => {
    if (frame !== undefined || document.visibilityState === 'hidden') return;
    last = undefined;
    frame = requestAnimationFrame(tick);
  };
  const halt = () => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
  };
  const shown = () => (document.visibilityState === 'hidden' ? halt() : go());

  document.addEventListener('visibilitychange', shown);
  go();
  return () => {
    halt();
    document.removeEventListener('visibilitychange', shown);
  };
}
