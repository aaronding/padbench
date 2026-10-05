// The first-person shooter test's state (docs/plan.md, The first-person shooter test): the pad it
// watches while its dialog is open, what its right stick and triggers report, the game, and the
// look settings. The readings and the game stay while the page is open, for the pad they were
// taken on, and start over for another; nothing of them is kept on the device, and only the look
// settings are remembered in this browser, once changed. The game comes with the test's dialog,
// a chunk of its own loaded as it first opens (docs/plan.md, Performance), so only its types are
// imported here.

import type { DeviceId, DeviceInfo } from './contract';
import type { ShooterGame } from '$lib/model/shooter/game';
import type { LookSettings } from '$lib/model/shooter/player';
import type { ShooterReadings } from '$lib/model/shooter/readings';
import { hasLeftStick, hasRightStick } from './dodge-test.svelte';

/** Where the page remembers the look settings. */
export const SHOOTER_KEY = 'padbench.shooter';

/** The look settings until changed: as model/shooter/player.ts's DEFAULT_LOOK, which comes with
 * the game. */
const DEFAULTS: LookSettings = { sensitivity: 5, curve: 'linear', gyro: 'off' };

/** Whether a device can take the test: it has both sticks, the left to move and the right to
 * look. */
export function takesShooterTest(info: DeviceInfo): boolean {
  return hasLeftStick(info) && hasRightStick(info);
}

export class ShooterTest {
  /** The pad the test watches, while its dialog is open. */
  device: DeviceId | undefined = $state();
  /** The look settings, as this browser remembers them. */
  look: LookSettings = $state({ ...DEFAULTS });
  /** Not reactive: the dialog reads them each frame. Made by the classes `use` takes. */
  readings: ShooterReadings | undefined;
  game: ShooterGame | undefined;
  #make: { Readings: typeof ShooterReadings; Game: typeof ShooterGame } | undefined;
  #for: DeviceId | undefined;

  /** Whether the look settings are the defaults. */
  get defaults(): boolean {
    const { look } = this;
    return (
      look.sensitivity === DEFAULTS.sensitivity &&
      look.curve === DEFAULTS.curve &&
      look.gyro === DEFAULTS.gyro
    );
  }

  /** Takes the classes the readings and the game are made by, making the first of each, and the
   * look settings this browser remembers. Called as the dialog first opens, in the browser. */
  use(Readings: typeof ShooterReadings, Game: typeof ShooterGame): void {
    if (this.#make) return;
    this.#make = { Readings, Game };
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

  /** Changes the look settings, remembering them unless they are the defaults. */
  set(look: Partial<LookSettings>): void {
    this.look = { ...this.look, ...look };
    this.#save();
  }

  /** Back to the defaults, forgetting what was remembered. */
  reset(): void {
    this.look = { ...DEFAULTS };
    this.#save();
  }

  /** Takes what this browser remembered, each setting checked, and keeps it in the form this
   * version writes. */
  #restore(): void {
    try {
      const stored = JSON.parse(localStorage.getItem(SHOOTER_KEY) ?? 'null') as Partial<
        Record<keyof LookSettings, unknown>
      > | null;
      const look = { ...DEFAULTS };
      const sensitivity = stored?.sensitivity;
      if (typeof sensitivity === 'number' && Number.isInteger(sensitivity)) {
        look.sensitivity = Math.min(10, Math.max(1, sensitivity));
      }
      if (stored?.curve === 'exponential' || stored?.curve === 'dynamic') look.curve = stored.curve;
      if (stored?.gyro === 'aiming' || stored?.gyro === 'always') look.gyro = stored.gyro;
      this.look = look;
      this.#save();
    } catch {
      // Blocked or garbled storage: the defaults.
    }
  }

  /** Remembers the settings; the defaults are remembered by keeping nothing. */
  #save(): void {
    try {
      if (this.defaults) localStorage.removeItem(SHOOTER_KEY);
      else localStorage.setItem(SHOOTER_KEY, JSON.stringify(this.look));
    } catch {
      // Not remembered, then; the settings still hold for this visit.
    }
  }
}
