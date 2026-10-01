// When a change read through the Gamepad API happened, from `Gamepad.timestamp`, in page
// microseconds (docs/plan.md, Input contract: timestamps). Each engine stamps it differently:
//
//   - Chrome: milliseconds on `performance.now()`'s clock, from the page's time origin; by
//     platform, at the change itself, or at the pad's latest report or the browser's latest poll,
//     every 4 ms or so, before the page saw it, as on Windows;
//   - Firefox: the same unit and origin, at the moment the page's copy took the change;
//   - Safari: seconds on the same monotonic clock as `performance.now()`, but counted from the
//     system's start rather than the page's time origin, so it needs an offset as well as ×1000.
//     The offset stays the same for the page's life, and no timestamp can stand for a time after
//     the poll that read it, so the offset is at least how far, in milliseconds, any timestamp ran
//     ahead of its poll: it is learnt as the most any did.
//
// The unit is told by how fast the timestamps move against the polls' times: by about as much in
// milliseconds, by about a thousandth in seconds. Until it is told, and for a timestamp that is no
// time at all, the poll's own time stands. Either way the time is never after the poll that read
// it: a stamp is when the browser had the change, which is at best when the pad sent it.

import type { Micros } from './contract';

/** Polls this far apart, in milliseconds, tell the timestamps' unit. */
const TELLING_MS = 100;

export class GamepadClock {
  /** Milliseconds a timestamp's unit is: 1, 1000, or not known yet. */
  #scale: 1 | 1000 | undefined;
  /** The first timestamp read, and the poll's time, for telling the unit. */
  #first: { stamp: number; poll: number } | undefined;
  /** For timestamps in seconds: how far, in milliseconds, they run ahead of page time, as learnt. */
  #offset = -Infinity;

  /** The page time, in microseconds, that `stamp`, read at a poll at `poll` milliseconds of page
   * time, stands for: the poll's own time while the unit is unknown. */
  at(stamp: number, poll: number): Micros {
    const read = Math.round(poll * 1000);
    if (!Number.isFinite(stamp) || stamp <= 0) return read;
    const scale = this.#scale ?? this.#tell(stamp, poll);
    if (scale === undefined) return read;
    let ms = stamp * scale;
    if (scale === 1000) {
      this.#offset = Math.max(this.#offset, ms - poll);
      ms -= this.#offset;
    }
    return Math.min(read, Math.round(ms * 1000));
  }

  /** Tells the unit once two timestamps are far enough apart, or not yet. */
  #tell(stamp: number, poll: number): 1 | 1000 | undefined {
    const first = this.#first;
    if (!first) {
      this.#first = { stamp, poll };
      return undefined;
    }
    const elapsed = poll - first.poll;
    if (elapsed < TELLING_MS || stamp === first.stamp) return undefined;
    const rate = (stamp - first.stamp) / elapsed;
    if (rate > 0.5 && rate < 2) this.#scale = 1;
    else if (rate > 0.0005 && rate < 0.002) this.#scale = 1000;
    // Something else, such as a stamp from before the page could read: start again from here.
    else this.#first = { stamp, poll };
    return this.#scale;
  }
}

/** Frames measured at a time: about half a second at 60 Hz. */
const FRAMES = 32;
/** A gap between frames this long, in milliseconds, is a hidden page or a stall, not a frame. */
const LONGEST_FRAME_MS = 100;

/** How often the page reads the pads: the median interval between its frames, measured afresh
 * every `FRAMES` frames, since the screen's refresh rate is the page's to learn, not to assume. */
export class FrameIntervals {
  readonly #deltas = new Float64Array(FRAMES);
  readonly #sorted = new Float64Array(FRAMES);
  #count = 0;
  #last: number | undefined;

  /** Takes a frame's time in milliseconds, and gives the median interval in microseconds each
   * time a set of frames is complete. */
  frame(time: number): Micros | undefined {
    const last = this.#last;
    this.#last = time;
    if (last === undefined) return undefined;
    const delta = time - last;
    if (delta <= 0 || delta > LONGEST_FRAME_MS) return undefined;
    this.#deltas[this.#count++] = delta;
    if (this.#count < FRAMES) return undefined;
    this.#count = 0;
    this.#sorted.set(this.#deltas);
    this.#sorted.sort();
    return Math.round(this.#sorted[FRAMES >> 1] * 1000);
  }
}
