// The racing test's state (docs/plan.md, The racing test): the pad it watches while its dialog is
// open, what the pad reports, the game, and the settings: the steering's, and the speed's unit.
// The readings and the game stay while the page is open, for the pad they were taken on, and start
// over for another; nothing of them is kept on the device, and only the settings are remembered in
// this browser, once changed. The game comes with the test's dialog, a chunk of its own loaded as it first opens
// (docs/plan.md, Performance), so only its types are imported here.

import type { DeviceId, DeviceInfo } from './contract';
import type { Curve } from '$lib/model/response';
import type { RacingGame } from '$lib/model/racing/game';
import type { RacingReadings } from '$lib/model/racing/readings';
import type { SpeedUnit } from '$lib/model/racing/speed';
import type { SteeringSettings } from '$lib/model/racing/steering';
import { hasLeftStick } from './dodge-test.svelte';

/** Where the page remembers the settings. */
export const RACING_KEY = 'padbench.racing';

/** The racing test's settings: the steering's, and the unit the speed is shown in. */
export interface RacingSettings extends SteeringSettings {
  speed: SpeedUnit;
}

/** The settings until changed: the steering's as model/racing/steering.ts's DEFAULT_STEERING,
 * which comes with the game, and the speed in km/h, or in mph where the browser speaks US or UK
 * English (see `use`); and what each setting can be. */
const DEFAULTS: RacingSettings = { lock: 90, curve: 'linear', speed: 'kmh' };
const LOCK_RANGE = { least: 30, most: 180, step: 10 };
const CURVES: readonly Curve[] = ['linear', 'exponential', 'dynamic'];
const SPEED_UNITS: readonly SpeedUnit[] = ['kmh', 'mph'];

/** Whether a device can take the test: it has a left stick, which steers where its turn is not
 * read, and triggers or shoulders, which drive and brake. */
export function takesRacingTest(info: DeviceInfo): boolean {
  const has = (id: string) =>
    info.axes.some((axis) => axis.id === id) || info.buttons.some((button) => button.id === id);
  return (
    hasLeftStick(info) &&
    ((has('left_trigger') && has('right_trigger')) ||
      (has('left_shoulder') && has('right_shoulder')))
  );
}

export class RacingTest {
  /** The pad the test watches, while its dialog is open. */
  device: DeviceId | undefined = $state();
  /** The settings, as this browser remembers them. */
  settings: RacingSettings = $state({ ...DEFAULTS });
  /** Not reactive: the dialog reads them each frame. Made by the classes `use` takes. */
  readings: RacingReadings | undefined;
  game: RacingGame | undefined;
  #make: { Readings: typeof RacingReadings; Game: typeof RacingGame } | undefined;
  #for: DeviceId | undefined;
  /** The settings until changed, here. */
  #defaults: RacingSettings = DEFAULTS;

  /** Whether the settings are the defaults. */
  get defaults(): boolean {
    const { lock, curve, speed } = this.settings;
    const defaults = this.#defaults;
    return lock === defaults.lock && curve === defaults.curve && speed === defaults.speed;
  }

  /** Takes the classes the readings and the game are made by, making the first of each, the unit
   * the speed starts in, which the game works out from the browser's language, and the settings
   * this browser remembers. Called as the dialog first opens, in the browser. */
  use(Readings: typeof RacingReadings, Game: typeof RacingGame, speed: SpeedUnit = 'kmh'): void {
    if (this.#make) return;
    this.#make = { Readings, Game };
    this.#defaults = { ...DEFAULTS, speed };
    this.readings = new Readings();
    this.game = new Game();
    this.#restore();
  }

  /** Watches `device`, going on with its readings and game, or starting over for another pad. */
  start(device: DeviceId): void {
    const make = this.#make;
    if (!make) return;
    if (this.#for !== device) {
      this.#for = device;
      this.readings = new make.Readings();
      this.game = new make.Game();
    }
    this.device = device;
  }

  stop(): void {
    this.device = undefined;
  }

  /** Changes the settings, remembering them unless they are the defaults. */
  set(settings: Partial<RacingSettings>): void {
    this.settings = { ...this.settings, ...settings };
    this.#save();
  }

  /** Back to the defaults, forgetting what was remembered. */
  reset(): void {
    this.settings = { ...this.#defaults };
    this.#save();
  }

  /** Takes what this browser remembered, each setting checked, and keeps it in the form this
   * version writes. */
  #restore(): void {
    try {
      const stored = JSON.parse(localStorage.getItem(RACING_KEY) ?? 'null') as Partial<
        Record<keyof RacingSettings, unknown>
      > | null;
      const settings = { ...this.#defaults };
      const lock = stored?.lock;
      if (typeof lock === 'number' && Number.isFinite(lock)) {
        const { least, most, step } = LOCK_RANGE;
        settings.lock = Math.min(most, Math.max(least, Math.round(lock / step) * step));
      }
      const curve = stored?.curve;
      if (typeof curve === 'string' && (CURVES as readonly string[]).includes(curve)) {
        settings.curve = curve as Curve;
      }
      const speed = stored?.speed;
      if (typeof speed === 'string' && (SPEED_UNITS as readonly string[]).includes(speed)) {
        settings.speed = speed as SpeedUnit;
      }
      this.settings = settings;
      this.#save();
    } catch {
      // Blocked or garbled storage: the defaults.
    }
  }

  /** Remembers the settings; the defaults are remembered by keeping nothing. */
  #save(): void {
    try {
      if (this.defaults) localStorage.removeItem(RACING_KEY);
      else localStorage.setItem(RACING_KEY, JSON.stringify(this.settings));
    } catch {
      // Not remembered, then; the settings still hold for this visit.
    }
  }
}
