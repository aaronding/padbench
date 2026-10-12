// What names a pad no curated map names (docs/plan.md, Model matching): a generic HID pad, or one
// the Gamepad API numbers where the browser numbers its buttons as padbench numbers a HID pad's.
// SDL_GameControllerDB's mapping for its ids names it where it has one, and the guess at the pad's
// sticks and triggers places those the mapping names but cannot place on its axes; failing a
// mapping, the guess names it (input/control-guess.ts). With it, what it keeps: the buttons people
// pressed for a guess, in this browser, by each pad's device key with the name it reports, as a
// capture's map is kept (pad-names.svelte.ts); and the pads whose guess the check of every control
// sets aside while it maps them, so it asks for every control rather than trust a guess. Only a pad
// needs any of it, so it comes with the tester's later parts, and the first paint carries none of
// it, nor SDL_GameControllerDB's mappings: once they are in, the screen asks it about a pad no
// other map names (screen/Screen.svelte).

import type { DeviceInfo } from '$lib/input/contract';
import {
  guessMap,
  guessSticks,
  numberedLayout,
  sdlMappings,
  withGuessedSticks
} from '$lib/input/control-guess';
import type { ControlMap, Resolved } from '$lib/input/control-map';
import { numberingOf } from '$lib/input/gamepad';
import { genericLayout, type GenericLayout } from '$lib/input/hid/generic';
import { fromSdl } from '$lib/input/sdl-mapping';
import type { ModelList } from '$lib/model/models';
import { readTaught, type Taught } from './pad-names.svelte';
import type { Screen } from './screen/screen-state.svelte';

/** Where the buttons people pressed for a guess are kept, as a map of those alone. */
export const PRESSES_KEY = 'padbench.presses';

export class Guesses {
  #pressed: Record<string, Taught> = $state({});
  /** The device keys of the pads whose guess is set aside while the check of every control maps
   * them. */
  #aside: string[] = $state([]);
  /** SDL_GameControllerDB's mappings in the models last read, found once for them. */
  #mappings: { models: ModelList; list: readonly string[] } | undefined;

  /** Reads the buttons pressed for guesses that this browser keeps. */
  restore(storage: Pick<Storage, 'getItem'>): void {
    try {
      this.#pressed = readTaught(storage.getItem(PRESSES_KEY));
    } catch {
      // Storage refused, as in some private windows: nothing is kept.
    }
  }

  /** Keeps the buttons pressed for a guess at a pad's buttons, `pressed`, a map of those alone,
   * from which the guess names them in this browser. */
  press(
    info: Pick<DeviceInfo, 'key' | 'name'>,
    pressed: ControlMap,
    storage: Pick<Storage, 'setItem'> = localStorage
  ): void {
    this.#pressed = {
      ...this.#pressed,
      [info.key]: { ...(info.name && { name: info.name }), map: pressed }
    };
    try {
      storage.setItem(PRESSES_KEY, JSON.stringify(this.#pressed));
    } catch {
      // Kept for this visit only.
    }
  }

  /** The buttons pressed for a guess at a pad's buttons, while it reports the name it had then. */
  pressed(info: Pick<DeviceInfo, 'key' | 'name'>): ControlMap | undefined {
    const pressed = this.#pressed[info.key];
    return pressed && pressed.name === info.name ? pressed.map : undefined;
  }

  /** Sets a pad's guess aside, or brings it back: the check of every control maps a pad named by a
   * guess as one nothing names. */
  setAside(info: Pick<DeviceInfo, 'key'>, aside: boolean): void {
    const was = this.#aside.includes(info.key);
    if (aside && !was) this.#aside = [...this.#aside, info.key];
    else if (!aside && was) this.#aside = this.#aside.filter((key) => key !== info.key);
  }

  /** Whether a pad's buttons can be guessed: a HID pad's, read through its descriptor, or one's the
   * Gamepad API numbers where the browser numbers them as padbench does a HID pad's. */
  guessable(info: DeviceInfo): boolean {
    return info.hid !== undefined || numberingOf(info, navigator.userAgent) !== undefined;
  }

  /** Whether buttons were pressed for a guess at a pad's buttons, where they can be guessed. */
  asked(info: DeviceInfo): boolean {
    return this.guessable(info) && this.pressed(info) !== undefined;
  }

  /** What names a pad no map names (ui/pad-names.svelte.ts), once the models are read, or failed
   * to be, so a pad they name is never guessed at first: SDL_GameControllerDB's mapping for its ids,
   * and failing it the guess, on its layout as its descriptor gives it, or as the browser numbers a
   * pad the Gamepad API reads (numberingOf, numberedLayout), where its buttons are numbered as a HID
   * pad's; and nothing for a pad played back, which only its recording's map names. Its sticks and
   * triggers are guessed, for the mapping to be completed with or the guess to name, from where its
   * axes rested as it was declared, `rest`, as the Gamepad API source declares a pad at rest, a
   * trigger at -1 (gamepad-shape.ts); and from which of them have read anything but 0, `live`, as
   * an axis Chrome lists for a usage the pad lacks never does. */
  name(
    screen: Screen,
    info: DeviceInfo,
    rest: readonly number[],
    live: Uint8Array
  ): Resolved | undefined {
    if (info.recording !== undefined || (screen.models === undefined && !screen.modelsFailed)) {
      return undefined;
    }
    const numbering = info.hid ? undefined : numberingOf(info, navigator.userAgent);
    const layout = info.hid
      ? genericLayout(info.hid.collections)
      : numbering && numberedLayout(info, numbering);
    if (!layout) return undefined;
    const sticks = guessSticks(layout, info.axes, rest, numbering, live);
    const sdl = screen.recognise(info).listed?.sdl;
    const map = sdl ? fromSdl(sdl, layout) : undefined;
    if (map) return { map: withGuessedSticks(map, sticks), from: 'sdl' };
    return this.#guess(screen, info, layout, sticks);
  }

  /** The guess at a pad's controls, its sticks and triggers as guessed, `sticks`, with its buttons
   * from those pressed for it, on its `layout`, and SDL_GameControllerDB's mappings; none while the
   * check of every control sets it aside. */
  #guess(
    screen: Screen,
    info: DeviceInfo,
    layout: GenericLayout,
    sticks: ControlMap['map']
  ): Resolved | undefined {
    if (this.#aside.includes(info.key)) return undefined;
    const map = guessMap(layout, sticks, this.pressed(info)?.map, this.#mappingsOf(screen.models));
    return map ? { map, from: 'guess' } : undefined;
  }

  /** SDL_GameControllerDB's mappings in `models`, none where they are not read. */
  #mappingsOf(models: ModelList | undefined): readonly string[] {
    if (!models) return [];
    if (this.#mappings?.models !== models) {
      this.#mappings = { models, list: sdlMappings(models.file) };
    }
    return this.#mappings.list;
  }
}

/** The guesses, with what this browser keeps of them, read as the later parts load in the page. */
export const guesses = new Guesses();
try {
  guesses.restore(localStorage);
} catch {
  // No storage to read, as outside a browser, or in a private window that refuses it.
}
