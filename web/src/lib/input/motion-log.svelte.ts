// What the motion check has found, across every pad (docs/plan.md, Hidden things): each motion's
// count, and its last and best frame counts, which the status bar's "Motions n/12" and the
// Motions list show; the latest find, which the note on the drawing names; which way the player
// faces; and whether the note shows. Remembered in this browser, as everything padbench keeps is.

import type { DeviceId } from './contract';
import { MOTIONS, type Motion, type MotionFind } from '$lib/model/motions';

/** Where the page remembers the motions found, the facing and the note's switch. */
export const MOTIONS_KEY = 'padbench.motions';

/** One motion's finds so far. */
export interface MotionRecord {
  count: number;
  last: number;
  best: number;
}

/** The latest find, with the pad it came from; `id` tells two finds of one motion apart. */
export interface LatestFind extends MotionFind {
  device: DeviceId;
  id: number;
}

export class MotionLog {
  found: Partial<Record<Motion, MotionRecord>> = $state({});
  latest: LatestFind | undefined = $state.raw();
  /** Read for a player facing left: left and right swap. */
  facingLeft = $state(false);
  /** Whether a find shows as a note on the drawing. The check runs either way. */
  show = $state(true);
  #finds = 0;

  /** How many of the motions have been found. */
  get count(): number {
    return MOTIONS.filter((motion) => this.found[motion]).length;
  }

  record(device: DeviceId, find: MotionFind): void {
    const record = this.found[find.motion];
    if (record) {
      record.count++;
      record.last = find.frames;
      record.best = Math.min(record.best, find.frames);
    } else {
      this.found[find.motion] = { count: 1, last: find.frames, best: find.frames };
    }
    this.latest = { ...find, device, id: this.#finds++ };
    this.#save();
  }

  face(left: boolean): void {
    this.facingLeft = left;
    this.#save();
  }

  showNotes(show: boolean): void {
    this.show = show;
    this.#save();
  }

  clear(): void {
    this.found = {};
    this.latest = undefined;
    this.#save();
  }

  /** Takes what this browser remembered. Called after the page mounts, since pages are
   * prerendered in Node, which has no storage. */
  restore(): void {
    try {
      const stored = JSON.parse(localStorage.getItem(MOTIONS_KEY) ?? 'null') as {
        found?: Partial<Record<Motion, MotionRecord>>;
        facingLeft?: boolean;
        show?: boolean;
      } | null;
      if (!stored) return;
      const found: Partial<Record<Motion, MotionRecord>> = {};
      for (const motion of MOTIONS) {
        const record = stored.found?.[motion];
        if (record && [record.count, record.last, record.best].every(Number.isFinite)) {
          found[motion] = { count: record.count, last: record.last, best: record.best };
        }
      }
      this.found = found;
      this.facingLeft = stored.facingLeft === true;
      this.show = stored.show !== false;
    } catch {
      // Blocked or garbled storage: start afresh.
    }
  }

  #save(): void {
    try {
      localStorage.setItem(
        MOTIONS_KEY,
        JSON.stringify({ found: this.found, facingLeft: this.facingLeft, show: this.show })
      );
    } catch {
      // Not remembered, then; the check still works for this visit.
    }
  }
}
