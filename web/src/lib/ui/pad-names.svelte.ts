// What names the controls a pad's source could only number, such as a generic HID pad's (see
// input/control-map.ts and docs/plan.md, Model matching), in this order: for the device Windows
// makes for a pad on either of its Xbox drivers, whose report is Windows' own whatever its ids,
// the map of `045e:02ff` (input/hid/xinput-report.ts); the pad's record, for the
// mode recognising it finds, and failing that its ids', for ids whose report every pad presenting
// them sends, as a DualShock 4's, both of which the captures in shared/fixtures/hid/ check; and the
// person's own guided capture of it, or the map their check of every control made, kept in this
// browser by the pad's device key and the name it reports, so it names that pad here until its
// record or its ids do. A pad the Gamepad API numbers, as a browser does one it gives no standard
// layout, is numbered the browser's own way, so here only a map made in this browser names it, but
// for Chrome's numbering on Windows and macOS, which is padbench's own for a HID pad, so the map
// its record or its ids give names it there; and a standard pad's button 17, which the Gamepad API
// names by the pad's maker, is named by the maker of its model, or of every model it could be,
// where the browser gives no ids, as Chrome on a Mac gives none (gamepad.ts). A pad played back
// from a recording is named by the map the recording was saved with, made where it was recorded,
// after its record and its ids, and by no map of this browser's. A pad none of them names the
// screen then asks the tester's later parts about (guesses.svelte.ts): SDL_GameControllerDB's
// mapping for its ids, which nothing here checks, and failing it the guess.

import { createContext } from 'svelte';
import type { DeviceInfo, HidDescription } from '$lib/input/contract';
import { fits, wholeSticks, type ControlMap, type Resolved } from '$lib/input/control-map';
import { button17ByMaker, numberingOf } from '$lib/input/gamepad';
import { XBOX_ON_WINDOWS } from '$lib/input/controllers.svelte';
import { genericLayout } from '$lib/input/hid/generic';
import { isXInputReport } from '$lib/input/hid/xinput-report';
import { sharedMaps, vendorOf, type Recognition } from '$lib/model/models';
import type { Screen } from './screen/screen-state.svelte';

/** Where the maps people's captures gave are kept, in this browser or web view. */
export const NAMES_KEY = 'padbench.controls';

/** A capture's map, with the name the pad reported then: a board that borrows a pad's ids and
 * names itself is not named as the pad. */
export interface Taught {
  name?: string;
  map: ControlMap;
}

/** The stored maps, keeping only those that read as maps, and of each only its whole sticks
 * (control-map.ts, `wholeSticks`); what each names is checked as it is used, and what cannot apply
 * passed over. */
export function readTaught(text: string | null): Record<string, Taught> {
  const taught: Record<string, Taught> = {};
  let stored: unknown;
  try {
    stored = JSON.parse(text ?? '{}');
  } catch {
    return taught;
  }
  if (typeof stored !== 'object' || stored === null) return taught;
  const strings = (value: unknown) =>
    Array.isArray(value) && value.every((item) => typeof item === 'string');
  for (const [key, value] of Object.entries(stored)) {
    const { name, map } = (value ?? {}) as Record<string, unknown>;
    if (typeof map !== 'object' || map === null) continue;
    const { map: names, repeats } = map as Record<string, unknown>;
    if (typeof names !== 'object' || names === null || Array.isArray(names)) continue;
    if (!Object.values(names).every((numbered) => typeof numbered === 'string')) continue;
    if (repeats !== undefined && !strings(repeats)) continue;
    const whole = wholeSticks(map as ControlMap);
    if (whole) taught[key] = { ...(typeof name === 'string' && { name }), map: whole };
  }
  return taught;
}

/**
 * The map a pad read through its descriptor shares with the other units of its model, where its
 * record gives its own ids none (model/models.ts, `sharedMaps`): one its descriptor fits
 * (input/control-map.ts, `fits`), where every map that fits says the same. So a unit at ids its
 * record lists without a map, or does not list, which its name recognised, is named as the units
 * the map was made from. Through the Gamepad API nothing says what a pad declares, so no map is
 * shared there.
 */
export function sharedMap(
  recognition: Recognition,
  collections: HidDescription['collections']
): ControlMap | undefined {
  const maps = sharedMaps(recognition, 'hid');
  const layout = maps.length > 0 ? genericLayout(collections) : undefined;
  const [first, ...rest] = layout ? maps.filter((map) => fits(map, layout)) : [];
  return first && rest.every((map) => canonical(map) === canonical(first)) ? first : undefined;
}

/** A map as text, its keys in order, so two maps that say the same read the same. */
function canonical(map: ControlMap): string {
  return JSON.stringify(map, (_, value: unknown) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
      : value
  );
}

export class PadNames {
  #taught: Record<string, Taught> = $state({});

  /** Reads the maps kept in this browser. Called after the page mounts, since pages are
   * prerendered in Node, which has no storage. */
  restore(storage: Pick<Storage, 'getItem'> = localStorage): void {
    try {
      this.#taught = readTaught(storage.getItem(NAMES_KEY));
    } catch {
      // Storage refused, as in some private windows: nothing is kept.
    }
  }

  /** Names a pad's controls in this browser by the map its guided capture, or its check of every
   * control, gave, of which a stick named by one axis is left out, and a map naming nothing else is
   * not kept (control-map.ts, `wholeSticks`). */
  teach(
    info: Pick<DeviceInfo, 'key' | 'name'>,
    map: ControlMap,
    storage: Pick<Storage, 'setItem'> = localStorage
  ): void {
    const whole = wholeSticks(map);
    if (!whole) return;
    this.#taught = {
      ...this.#taught,
      [info.key]: { ...(info.name && { name: info.name }), map: whole }
    };
    try {
      storage.setItem(NAMES_KEY, JSON.stringify(this.#taught));
    } catch {
      // Kept for this visit only.
    }
  }

  /** The map a pad's own capture gave, while it reports the name it was captured with. */
  taught(info: Pick<DeviceInfo, 'key' | 'name'>): ControlMap | undefined {
    const taught = this.#taught[info.key];
    return taught && taught.name === info.name ? taught.map : undefined;
  }

  /** What names a device's numbered controls, and where it came from: for a HID source, whose
   * numbering is padbench's own; for the Gamepad API, button 17 by its maker, its record's or its
   * ids' map for the browser's numbering where padbench knows it, or a map made in this browser;
   * and for a pad played back, the map its recording was saved with, `recorded`. */
  resolve(screen: Screen, info: DeviceInfo, recorded?: ControlMap): Resolved | undefined {
    const played = info.recording !== undefined;
    const own: Resolved | undefined =
      played && recorded ? { map: recorded, from: 'recording' } : undefined;
    if (!info.hid) {
      // The maker of the model recognised, or failing one, the maker every model it could be
      // shares, as for a DualShock 4 that names itself only "Wireless Controller".
      const recognised = info.source === 'gamepad' ? screen.recognise(info) : undefined;
      const models = recognised?.model ? [recognised.model] : (recognised?.candidates ?? []);
      const byMaker = button17ByMaker(info, vendorOf(models));
      if (byMaker) return { map: byMaker, from: 'record' };
      const numbered = this.#numbered(screen, info);
      if (numbered) return numbered;
      if (played) return own;
      const taught = info.source === 'gamepad' ? this.taught(info) : undefined;
      return taught ? { map: taught, from: 'capture' } : undefined;
    }
    // The device Windows makes for a pad on either of its Xbox drivers carries Windows' own
    // report, whatever its ids, which one map names: that of `045e:02ff`, the Xbox One driver's.
    const windows = isXInputReport(info.hid)
      ? screen.models?.recognise(XBOX_ON_WINDOWS).listed?.controls?.hid
      : undefined;
    if (windows) return { map: windows, from: 'ids' };
    const recognised = screen.recognise(info);
    const record = recognised.identity?.controls?.hid;
    if (record) return { map: record, from: 'record' };
    // Failing one for its own ids, a map its record gives under others, in its mode where the record
    // lists its ids, that its descriptor fits (`sharedMap`, above).
    const shared = sharedMap(recognised, info.hid.collections);
    if (shared) return { map: shared, from: 'record' };
    const ids = recognised.listed?.controls?.hid;
    if (ids) return { map: ids, from: 'ids' };
    if (played) return own;
    const taught = this.taught(info);
    return taught ? { map: taught, from: 'capture' } : undefined;
  }

  /** The map a recording of a pad is saved with, which names it where it plays back: its record's
   * or its ids' for this browser's numbering of it, which another browser's may not share;
   * otherwise the one its guided capture or check gave here. */
  carried(screen: Screen, info: DeviceInfo): ControlMap | undefined {
    return this.#numbered(screen, info)?.map ?? this.taught(info);
  }

  /** The map its record, or failing one its ids, give a pad for the numbering the Gamepad API
   * gives it in this browser (input/gamepad.ts, `numberingOf`). */
  #numbered(screen: Screen, info: DeviceInfo): Resolved | undefined {
    const numbering = numberingOf(info, navigator.userAgent);
    if (!numbering) return undefined;
    const recognised = screen.recognise(info);
    const record = recognised.identity?.controls?.[numbering];
    if (record) return { map: record, from: 'record' };
    const ids = recognised.listed?.controls?.[numbering];
    return ids ? { map: ids, from: 'ids' } : undefined;
  }
}

/** Screen.svelte makes it, and the guided capture teaches it. */
export const [getPadNames, setPadNames] = createContext<PadNames>();
