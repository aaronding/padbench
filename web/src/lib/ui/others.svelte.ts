// The devices the Gamepad API lists that are no controllers (docs/plan.md, Reading the Gamepad
// API), as a headset, a microphone or their dongle, which Chrome and Edge on Windows list for
// their volume and mute keys. The source sets each aside, telling nothing of it (`isController` in
// input/gamepad.ts), so it has no tab; this names them, so a notice can say why
// (screen/OtherNotice.svelte), and, for now and on padbench.com alone, tells padbench.com of each
// kind, marked a headset, through what the root layout tells it of each controller with
// (input/seen.ts), which sends each once a page load, so the developer learns which devices these
// are. A later part, since the first
// paint needs none of it: it looks at what the browser lists by itself, twice a second, and only
// while something reads it.

import { createSubscriber } from 'svelte/reactivity';
import { deviceKey } from '$lib/input/contract';
import { isController, parseGamepadId } from '$lib/input/gamepad';
import type { Seen } from '$lib/input/seen';

/** The longest name, and the longest mapping, the Worker takes (worker/src/seen.ts), as
 * input/seen.ts cuts a controller's to. */
const NAME_LIMIT = 128;
const MAPPING_LIMIT = 16;

/** How often the devices set aside are looked for, in milliseconds. */
export const LOOK_MS = 500;

/** What the Gamepad API lists of a device, as far as setting it aside needs. */
type Listed = Pick<Gamepad, 'id' | 'connected'> & {
  mapping: string;
  buttons: { length: number };
  axes: { length: number };
};

/** The devices among those listed that are set aside as no controllers, in the browser's order. */
export function setAside<T extends Listed>(gamepads: readonly (T | null)[]): T[] {
  return gamepads.filter(
    (gamepad): gamepad is T => gamepad !== null && gamepad.connected && !isController(gamepad)
  );
}

/** The name a device set aside gives, empty where it gives none. */
export function nameOf(gamepad: Listed): string {
  return parseGamepadId(gamepad.id).name ?? '';
}

/** What is sent of a device set aside, as of a controller (`seenOf` in input/seen.ts): its ids and
 * its name, where the browser gives them, the layout and the counts it lists, and its mark. */
export function seenOf(gamepad: Listed): Seen {
  const { name, vendor, product, xinput } = parseGamepadId(gamepad.id);
  return {
    source: 'gamepad',
    ids: vendor !== undefined && product !== undefined ? deviceKey(vendor, product) : null,
    name: name?.slice(0, NAME_LIMIT) ?? null,
    xinput: xinput === true,
    mapping: gamepad.mapping.slice(0, MAPPING_LIMIT),
    buttons: gamepad.buttons.length,
    axes: gamepad.axes.length,
    named: 'headset'
  };
}

class Others {
  #names: readonly string[] = [];
  /** What tells padbench.com of each, where the page has one, as it does on padbench.com alone:
   * the app, `just dev`, a preview and the tests send nothing. */
  #report: ((seen: Seen) => void) | undefined;
  /** Looks while anything reads `last`, never inside the read itself: Chrome can fire
   * `gamepadconnected` inside `getGamepads()`, which must not run inside a reactive read. */
  readonly #subscribe = createSubscriber((update) => {
    const timer = setInterval(() => {
      let listed: Gamepad[] = [];
      try {
        listed = setAside(navigator.getGamepads());
      } catch {
        // A permissions policy can forbid the Gamepad API in a frame.
      }
      // Each look tells of them all: what it tells through sends each kind once.
      for (const gamepad of listed) this.#report?.(seenOf(gamepad));
      const names = listed.map(nameOf);
      if (names.join('\n') === this.#names.join('\n')) return;
      this.#names = names;
      update();
    }, LOOK_MS);
    return () => clearInterval(timer);
  });

  /** The name of the last device the browser lists that is set aside, empty where it gives none,
   * or undefined while there is no such device. Reading it keeps the looking on, and has
   * padbench.com told of each through `report`, where the page has one. */
  last(report?: (seen: Seen) => void): string | undefined {
    this.#report = report ?? this.#report;
    this.#subscribe();
    return this.#names.at(-1);
  }
}

/** One for the page: what the browser lists is the same wherever it is asked. */
export const others = new Others();
