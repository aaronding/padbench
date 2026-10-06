// How many device pixels a game's view draws at (docs/plan.md, The first-person shooter test): the
// screen's own, at most two to each of the page's, and about four million in all, so a large screen
// does not draw more than it shows. The 3D games' renderer and the fighting-game test's canvas both
// size themselves by it.

/** At most this many device pixels to each of the page's, and this many in all. */
export const MOST_PIXEL_RATIO = 2;
export const MOST_PIXELS = 4_000_000;

/** The pixel ratio a view `width` by `height` of the page's pixels draws at, on a screen of
 * `device` pixels to each of them. */
export function pixelRatio(device: number, width: number, height: number): number {
  const ratio = Math.min(device, MOST_PIXEL_RATIO);
  const area = width * height;
  return area * ratio * ratio > MOST_PIXELS ? Math.sqrt(MOST_PIXELS / area) : ratio;
}
