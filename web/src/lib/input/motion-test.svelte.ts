// The motion test's state (docs/plan.md, The motion test): the pad it watches while its dialog is
// open, the motions performed on it, its input history, and which way the player faces. What was
// performed stays while the page is open, for the pad it was performed on, and starts over for
// another; only facing left is remembered in this browser. The matcher comes with the test's
// dialog, a chunk of its own loaded as it first opens (docs/plan.md, Performance), so only its
// type is imported here.

import type { DeviceId, DeviceInfo } from './contract';
import { MOTIONS, type Motion } from '$lib/model/fighting';
import type { Find, HistoryEntry, MotionInput } from '$lib/model/motions';

/** Where the page remembers that the player faces left. */
export const MOTIONS_KEY = 'padbench.motions';

/** One motion as performed so far: how often, the latest time, and its fewest frames. */
export interface MotionRecord {
  count: number;
  last: Find;
  best: number;
}

/** The latest motion performed; `id` tells two that read alike apart. */
export interface LatestFind extends Find {
  id: number;
}

/** Whether a device can take the test: it has a d-pad or a left stick to make motions with. */
export function takesMotionTest(info: DeviceInfo): boolean {
  const has = (id: string) => info.axes.some((axis) => axis.id === id);
  return (
    info.buttons.some((button) => button.id.startsWith('dpad_')) || (has('leftx') && has('lefty'))
  );
}

/** What the pad's matcher gives the test: its history, and the version that moves on with it. */
interface Matcher {
  readonly history: readonly HistoryEntry[];
  readonly version: number;
}

export class MotionTest {
  /** The pad the test watches, while its dialog is open. */
  device: DeviceId | undefined = $state();
  found: Partial<Record<Motion, MotionRecord>> = $state({});
  /** The pad's latest inputs, oldest first. */
  history: readonly HistoryEntry[] = $state.raw([]);
  latest: LatestFind | undefined = $state.raw();
  /** Read for a player facing left: left and right swap. */
  facingLeft = $state(false);
  /** The class each pad's matcher is made by, from when the dialog first opens; until then no pad
   * has one (see Controller.followMotions). Not reactive. */
  Matcher: (new () => MotionInput) | undefined;
  /** The pad the motions were performed on. */
  #for: DeviceId | undefined;
  #finds = 0;
  /** The matcher's version the history was last copied at. */
  #version = -1;

  /** How many of the motions have been performed. */
  get count(): number {
    return MOTIONS.filter((motion) => this.found[motion]).length;
  }

  /** Takes the class the pads' matchers are made by. */
  use(Matcher: new () => MotionInput): void {
    this.Matcher ??= Matcher;
  }

  /** Watches `device`, keeping what was performed on it, or starting over for another pad. */
  start(device: DeviceId): void {
    if (this.#for !== device) {
      this.#for = device;
      this.found = {};
      this.latest = undefined;
    }
    this.device = device;
    this.history = [];
    this.#version = -1;
  }

  stop(): void {
    this.device = undefined;
  }

  /** Keeps a motion performed. */
  record(find: Find): void {
    const record = this.found[find.motion];
    if (record) {
      record.count++;
      record.last = find;
      record.best = Math.min(record.best, find.frames);
    } else {
      this.found[find.motion] = { count: 1, last: find, best: find.frames };
    }
    this.latest = { ...find, id: this.#finds++ };
  }

  /** Copies the matcher's history where it changed, which is far less often than batches come. */
  follow(matcher: Matcher): void {
    if (matcher.version === this.#version) return;
    this.#version = matcher.version;
    this.history = [...matcher.history];
  }

  face(left: boolean): void {
    this.facingLeft = left;
    this.#save();
  }

  /** Takes what this browser remembered, and keeps it in the form this version writes. Called
   * after the page mounts, since pages are prerendered in Node, which has no storage. */
  restore(): void {
    try {
      const stored = JSON.parse(localStorage.getItem(MOTIONS_KEY) ?? 'null') as {
        facingLeft?: boolean;
      } | null;
      this.facingLeft = stored?.facingLeft === true;
      this.#save();
    } catch {
      // Blocked or garbled storage: face right.
    }
  }

  /** Remembers facing left; facing right, the default, is remembered by keeping nothing. */
  #save(): void {
    try {
      if (this.facingLeft) localStorage.setItem(MOTIONS_KEY, JSON.stringify({ facingLeft: true }));
      else localStorage.removeItem(MOTIONS_KEY);
    } catch {
      // Not remembered, then; the test still reads this way for this visit.
    }
  }
}
