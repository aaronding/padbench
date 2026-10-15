// Keyboard mode: a keyboard read as a controller (docs/plan.md, Keyboard source). Its state is
// shared by its three places on the screen: the toggle that ends the controller tabs, the notice
// on the stage while the app's engine captures keys, and the test area and key mapping in the
// keyboard's details. It is off on every load.

import { createContext } from 'svelte';
import type { KeyMap } from '$lib/input/contract';
import type { Controller, Controllers } from '$lib/input/controllers.svelte';
import type { EngineSource } from '$lib/input/engine';
import type { KeyboardSource } from '$lib/input/keyboard';
import { GP2040_KEYS, loadMap, saveMap } from '$lib/input/keymap';

export class KeyboardMode {
  /** The map shown and used: GP2040-CE's until the stored one is read, after the page mounts. */
  map: KeyMap = $state({ ...GP2040_KEYS });
  /** Whether the engine refused to capture keys when last asked. */
  failed = $state(false);

  readonly #controllers: Controllers;
  readonly #keyboard: KeyboardSource;
  readonly #engine: EngineSource;

  constructor(controllers: Controllers, keyboard: KeyboardSource, engine: EngineSource) {
    this.#controllers = controllers;
    this.#keyboard = keyboard;
    this.#engine = engine;
  }

  /** In the app, where the engine reads the keyboard, rather than a browser. */
  get inApp(): boolean {
    return this.#controllers.sources.engine !== undefined;
  }

  /** Where keyboard mode is available: in a browser, where the keyboard source runs, and in the
   * app while its engine does. */
  get available(): boolean {
    const { sources } = this.#controllers;
    return sources.keyboard === 'live' || sources.engine === 'live';
  }

  /** On while the keyboard's device is there, which in the app is while the engine captures; a
   * keyboard played from a recording is no keyboard read now. */
  get on(): boolean {
    return this.#controllers.devices.some((c) => c.info.keyboard && !c.info.recording);
  }

  /** Reads the stored map. Called after the page mounts, since pages are prerendered in Node,
   * which has no storage. */
  restore(): void {
    this.map = loadMap();
  }

  /** Asks the engine to capture these keys, or none; says so if it cannot. */
  capture(keys: KeyMap): void {
    const turningOn = Object.keys(keys).length > 0;
    this.#engine.keyboard(keys).then((ok) => (this.failed = turningOn && !ok));
  }

  toggle(): void {
    if (this.inApp) this.capture(this.on ? {} : this.map);
    else if (this.on) this.#keyboard.off();
    else this.#keyboard.use(this.map);
  }

  /** Keeps a new map, and reads with it at once while keyboard mode is on. */
  setMap(next: KeyMap): void {
    this.map = next;
    saveMap(next);
    if (!this.on) return;
    if (this.inApp) this.capture(next);
    else this.#keyboard.use(next);
  }
}

/** The screen makes one KeyboardMode, which its parts read from here. */
export const [getKeyboardMode, setKeyboardMode] = createContext<KeyboardMode>();

/** Whether a dialog has the keyboard's test area rather than its details: the SOCD check's or
 * the check of every control's guide, beside their steps, while either runs, and the fighting-game
 * or shoot 'em up test's while it watches the keyboard, so each is played where it is read. */
export function areaInDialog(keyboard: Controller, controllers: Controllers): boolean {
  void keyboard.version;
  return (
    keyboard.socd.step !== undefined ||
    (keyboard.check !== undefined && !keyboard.check.over) ||
    controllers.fightingTest.device === keyboard.info.id ||
    controllers.dodgeTest.device === keyboard.info.id
  );
}
