// A canvas's size on the page, for a frame loop that draws into it (docs/plan.md, Performance),
// kept by a ResizeObserver as it changes. Reading it from the page each frame instead would make
// the browser lay the page out again, in the middle of the frame, whenever anything had changed
// it since, as the cards' figures and the Raw tab's values do many times a second.

/** A canvas's content box in CSS pixels, as last laid out: 0 by 0 until it first is. */
export interface CanvasBox {
  width: number;
  height: number;
  /** Stops keeping it. */
  stop(): void;
}

/** Keeps `canvas`'s size, until stopped. */
export function canvasBox(canvas: Element): CanvasBox {
  const box: CanvasBox = { width: 0, height: 0, stop: () => {} };
  const observer = new ResizeObserver((entries) => {
    const { width, height } = entries[entries.length - 1].contentRect;
    box.width = width;
    box.height = height;
  });
  observer.observe(canvas);
  box.stop = () => observer.disconnect();
  return box;
}
