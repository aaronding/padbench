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

/** A name without the generic words at its end, where what is left still names the pad: at least
 * four characters, so "Pro Controller" and Sony's "Wireless Controller" stay whole. */
export function shortened(name: string): string {
  const short = name.replace(GENERIC, '');
  return short.length >= 4 ? short : name;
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

/** What a controller's tab can call it: its name, and its brand for where the name does not fit. */
export interface TabNames {
  name: string;
  brand?: string;
}

/** A controller's names for its tab, given the reading that names it (see Controllers.namedBy):
 * its model's once one is recognised, or else its own short name (see shortNameOf); and its
 * brand, the model's, or where its ids are its own, their maker's, when that is shorter than the
 * name. A copied id's maker made the pad it copies, not this one. */
export function tabNames(
  controller: Controller,
  known: Pick<Recognition, 'model' | 'maker' | 'listed'>
): TabNames {
  const name = known.model ? modelName(known.model) : shortNameOf(controller);
  const brand = known.model?.brand ?? (known.listed?.copied ? undefined : known.maker);
  return brand && brand.length < name.length ? { name, brand } : { name };
}

/** A control's label, by its id, as the device is labelled. */
export function controlLabel(info: DeviceInfo, id: string, labelling: Labelling): string {
  const control = info.buttons.find((b) => b.id === id) ?? info.axes.find((a) => a.id === id);
  return control ? deviceLabel(control, labelling) : id;
}
