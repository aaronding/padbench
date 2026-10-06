import { describe, expect, it } from 'vitest';
import { MOST_PIXEL_RATIO, MOST_PIXELS, pixelRatio } from './pixels';

describe('the pixel ratio a view draws at', () => {
  it("is the screen's, up to two device pixels to each of the page's", () => {
    expect(pixelRatio(1, 960, 540)).toBe(1);
    expect(pixelRatio(1.5, 960, 540)).toBe(1.5);
    expect(pixelRatio(3, 960, 540)).toBe(MOST_PIXEL_RATIO);
  });

  it('keeps a large view to about four million pixels in all', () => {
    // Fullscreen on a 4K screen at 150%: 2560 by 1440 of the page's pixels.
    const ratio = pixelRatio(1.5, 2560, 1440);
    expect(ratio).toBeLessThan(1.5);
    expect(2560 * 1440 * ratio * ratio).toBeCloseTo(MOST_PIXELS);
    // A small view on that screen keeps its full sharpness.
    expect(pixelRatio(1.5, 1280, 720)).toBe(1.5);
  });
});
