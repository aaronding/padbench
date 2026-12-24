// How a controller is named on the screen: its name as its source reports it, or where it reports
// none, the name of the reading it is linked to through the other source (see
// Controllers.namedBy); a pad with neither is at least called XInput when the browser says it read
// it that way, and the keyboard, which has none, is called the keyboard. A number follows when
// another pad shown shares the name, counting the pads of the name shown before it (see
// Controllers.numberOf). Its tab calls it by its model once one is recognised, or by its brand
// where there is less room. The families a pad can present as are named here too.

import type { DeviceInfo } from '$lib/input/contract';
import type { Controller, Controllers } from '$lib/input/controllers.svelte';
import { deviceLabel, type Labelling } from '$lib/model/labels';
import { modelName, type Family, type Recognition } from '$lib/model/models';
import { m } from '$lib/paraglide/messages.js';

/** Each family's name, as the Controller tab shows what a pad or its mode presents as. */
export const familyName: Record<Family, () => string> = {
  xinput: m.family_xinput,
  'xbox-one': m.family_xbox_one,
  ps3: m.family_ps3,
  ps4: m.family_ps4,
  ps5: m.family_ps5,
  switch: m.family_switch,
  'switch-pro': m.family_switch_pro,
  'switch-2': m.family_switch_2,
  'joy-con': m.family_joy_con,
  steam: m.family_steam,
  hid: m.family_hid,
  keyboard: m.family_keyboard,
  sinput: m.family_sinput
};

/** A name as the screen gives it, with `number` after it where `numbered`: the controller's, or
 * the one an announcement kept from when it was made. */
export function title(
  name: string | undefined,
  xinput: boolean,
  number: number,
  numbered: boolean,
  keyboard = false
): string {
  if (keyboard) return m.keyboard_name();
  const shown = name ?? (xinput ? m.xinput_controller() : m.unnamed_controller());
  return numbered ? m.controller_numbered({ name: shown, number: String(number) }) : shown;
}

/** A controller's name, with its number when another one shown shares the name: its own, or its
 * link's (see Controllers.namedBy). */
export function nameOf(controller: Controller, controllers: Controllers): string {
  const named = controllers.namedBy(controller);
  const { info } = named;
  return title(
    info.name,
    info.reported?.xinput === true,
    controllers.numberOf(named),
    controllers.numbered(named),
    info.keyboard
  );
}

/** Words that end most pads' names and tell one from another by nothing: "DualSense Wireless
 * Controller" is the DualSense. */
const GENERIC = /(?:(?:^|\s+)(?:wireless|wired|controller|gamepad))+$/i;

/** Household platform or firmware brands whose curated model names stand on their own in a tab
 * ("DualSense", "Switch Pro", "Xbox Elite Series 2", "Steam Controller", "GP2040-CE"). */
const PLATFORM_BRANDS = new Set(['Sony', 'Microsoft', 'Nintendo', 'Valve', 'Open Stick Community']);

/** Trailing platform compatibility clauses in curated model names ("... for Xbox Series X|S"). */
const FOR_PLATFORM =
  /\s+(?:designed\s+)?for\s+(?:xbox|ps[345]|playstation|nintendo|switch|pc|windows)\b.*$/i;

/** A name without the generic words at its end, where what is left still names the pad: at least
 * four characters, so "Pro Controller" and Sony's "Wireless Controller" stay whole. */
export function shortened(name: string): string {
  const short = name.replace(GENERIC, '');
  return short.length >= 4 ? short : name;
}

/** A curated model's concise name for controller tabs: keeps the distinctive model name
 * ("DualSense", "Beitong A1N2", "Switch Pro", "Xbox Elite Series 2") without trailing platform
 * clauses or redundant household platform brands. */
export function compactModelName(model: { brand: string; name: string }): string {
  let s = model.name.trim().replace(FOR_PLATFORM, '');
  if (/^Xbox Wireless Controller$/i.test(s)) return 'Xbox Wireless';
  if (/^Steam Controller$/i.test(s)) return 'Steam Controller';
  s = s
    .replace(/\s+Wireless Controller(?=\s+Series\b)/i, '')
    .replace(/^PlayStation VR2 Sense controller\b/i, 'PS VR2 Sense')
    .replace(/^Nintendo\s+(?=Switch\b|GameCube\b)/i, '')
    .replace(/^Gamepad\s+(?=\S)/i, '');
  const trimmed = s.replace(GENERIC, '');
  if (trimmed.length >= 3) s = trimmed;
  if (
    !model.brand ||
    PLATFORM_BRANDS.has(model.brand) ||
    s.toLowerCase().startsWith(model.brand.toLowerCase()) ||
    model.brand.length + 1 + s.length > 22
  ) {
    return s;
  }
  return `${model.brand} ${s}`;
}

/** A controller's name for its tab, which shows its place instead of its number and has room for
 * little: without the generic words at its end (see shortened). Its full name is in its details
 * and its tab's tooltip. */
export function shortNameOf(controller: Controller): string {
  const { info } = controller;
  if (info.keyboard || info.name === undefined) {
    return title(
      info.name,
      info.reported?.xinput === true,
      controller.number,
      false,
      info.keyboard
    );
  }
  return shortened(info.name);
}

/** What a controller's tab can call it: its full spoken name, its concise model/short tab label,
 * and its brand for narrower bars where the concise label does not fit. */
export interface TabNames {
  name: string;
  short: string;
  brand?: string;
}

/** A controller's names for its tab, given the reading that names it (see Controllers.namedBy):
 * its full model name for screen readers once recognised (with `compactModelName` as its visible
 * tab label), or else its own short name (see shortNameOf); and its brand, the model's, or where
 * its ids are its own, their maker's, when that is shorter than `short`. A copied id's maker made
 * the pad it copies, not this one. */
export function tabNames(
  controller: Controller,
  known: Pick<Recognition, 'model' | 'maker' | 'listed'>
): TabNames {
  const name = known.model ? modelName(known.model) : shortNameOf(controller);
  const short = known.model ? compactModelName(known.model) : name;
  const brand = known.model?.brand ?? (known.listed?.copied ? undefined : known.maker);
  return brand && brand.length < short.length ? { name, short, brand } : { name, short };
}

/** A control's label, by its id, as the device is labelled. */
export function controlLabel(info: DeviceInfo, id: string, labelling: Labelling): string {
  const control = info.buttons.find((b) => b.id === id) ?? info.axes.find((a) => a.id === id);
  return control ? deviceLabel(control, labelling) : id;
}
