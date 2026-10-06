// The fighting-game test's state (docs/plan.md, The fighting-game test): the pad it watches while its
// dialog is open, the commands performed on it, its input history, the game, what the pad did that
// the game has yet to play, the side the fighter is on, and the dummy's settings. What was
// performed and the game stay while the page is open, for the pad they were played on, and start
// over for another; the dummy's settings hold for the visit, and nothing of any of it is kept on
// the device. The matcher and the game come with the test's dialog, a chunk of its own loaded as
// it first opens (docs/plan.md, Performance), so only their types are imported here.

import type { DeviceId, DeviceInfo } from './contract';
import { MOTIONS, type Motion } from '$lib/model/fighting';
import type { DummySettings } from '$lib/model/fight/dummy';
import type { FightGame } from '$lib/model/fight/game';
import type { Find, HistoryEntry, MotionInput, Press } from '$lib/model/motions';

/** Where an older version kept which way the player faced, which the game now sets; removed, so
 * nothing is kept that /privacy does not list. */
const OLD_FACING_KEY = 'padbench.motions';

/** The most presses kept for the game between two of its steps. */
const MOST_PRESSES = 32;

/** The dummy's settings until changed: as model/fight/dummy.ts's DEFAULT_DUMMY, which comes with
 * the game. */
const DEFAULT_DUMMY: DummySettings = { stance: 'stand', block: 'none' };

/** One command as performed so far: how often, the latest time, and its fewest frames. */
export interface MotionRecord {
  count: number;
  last: Find;
  best: number;
}

/** The latest command performed; `id` tells two that read alike apart. */
export interface LatestFind extends Find {
  id: number;
}

/** Whether a device can take the test: it has a d-pad or a left stick to move and make motions
 * with. */
export function takesFightingTest(info: DeviceInfo): boolean {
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

export class FightingTest {
  /** The pad the test watches, while its dialog is open. */
  device: DeviceId | undefined = $state();
  found: Partial<Record<Motion, MotionRecord>> = $state({});
  /** The pad's latest inputs, oldest first. */
  history: readonly HistoryEntry[] = $state.raw([]);
  latest: LatestFind | undefined = $state.raw();
  /** How the dummy stands and blocks. */
  dummy: DummySettings = $state({ ...DEFAULT_DUMMY });
  /** Whether the fighter is on the 2P side, the dummy's right, where forward is to the left, which
   * the game sets each step, and the pad's matcher reads each direction for as it comes. Not
   * reactive. */
  facingLeft = false;
  /** The class each pad's matcher is made by, from when the dialog first opens; until then no pad
   * has one (see Controller.followMotions). Not reactive. */
  Matcher: (new () => MotionInput) | undefined;
  /** The game, made by the class `use` takes. Not reactive: the dialog reads it each frame. */
  game: FightGame | undefined;
  #Game: (new () => FightGame) | undefined;
  /** What the pad did since the game's last step. */
  #presses: Press[] = [];
  /** The pad the commands were performed on. */
  #for: DeviceId | undefined;
  #finds = 0;
  /** The matcher's version the history was last copied at. */
  #version = -1;

  /** How many of the commands have been performed. */
  get count(): number {
    return MOTIONS.filter((motion) => this.found[motion]).length;
  }

  /** Takes the classes the pads' matchers and the game are made by, making the game. */
  use(Matcher: new () => MotionInput, Game: new () => FightGame): void {
    this.Matcher ??= Matcher;
    if (this.#Game) return;
    this.#Game = Game;
    this.game = new Game();
  }

  /** Watches `device`, going on with what was performed on it and its game, or starting over for
   * another pad. */
  start(device: DeviceId): void {
    if (this.#for !== device) {
      this.#for = device;
      this.found = {};
      this.latest = undefined;
      if (this.#Game) this.game = new this.#Game();
    }
    this.device = device;
    this.history = [];
    this.#version = -1;
    this.#presses.length = 0;
  }

  stop(): void {
    this.device = undefined;
    this.#presses.length = 0;
  }

  /** Takes what the pad did: an attack pressed or a dash, keeping the command it performed, and
   * holding it for the game's next step. */
  take(press: Press): void {
    if (press.found) this.record(press.found);
    if (this.device !== undefined && this.#presses.length < MOST_PRESSES) this.#presses.push(press);
  }

  /** Moves what the pad did since the last call into `into`, oldest first. */
  drain(into: Press[]): void {
    for (const press of this.#presses) into.push(press);
    this.#presses.length = 0;
  }

  /** Keeps a command performed. */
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

  /** Changes how the dummy stands or blocks, for the visit. */
  set(dummy: Partial<DummySettings>): void {
    this.dummy = { ...this.dummy, ...dummy };
  }

  /** Removes what an older version kept in this browser. Called after the page mounts, since
   * pages are prerendered in Node, which has no storage. */
  restore(): void {
    try {
      localStorage.removeItem(OLD_FACING_KEY);
    } catch {
      // Blocked storage keeps nothing to remove.
    }
  }
}
