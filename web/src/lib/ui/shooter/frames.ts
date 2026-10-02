// The shooter test's games step once a frame (docs/plan.md, The shooter test). A frame after the
// page was hidden, or a long stall, steps by a tenth of a second at most, so nothing jumps across
// the field when the page comes back.

import type { Micros } from '$lib/input/contract';

/** The most one frame steps a game by. */
const LONGEST_STEP_US = 100_000;

/** Calls `step` every animation frame with the time since the last, in microseconds, and the
 * frame's time in page milliseconds, until the returned function is called. */
export function eachFrame(step: (dt: Micros, ms: number) => void): () => void {
  let last: number | undefined;
  let frame = requestAnimationFrame(function tick(ms) {
    const dt = last === undefined ? 0 : Math.min(LONGEST_STEP_US, (ms - last) * 1000);
    last = ms;
    step(dt, ms);
    frame = requestAnimationFrame(tick);
  });
  return () => cancelAnimationFrame(frame);
}

/** Whether the system asks for less motion. */
export function reducedMotion(): boolean {
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}
