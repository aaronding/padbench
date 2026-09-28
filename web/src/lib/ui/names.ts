// How a controller is named on the screen: its name as its source reports it; a pad with none is
// at least called XInput when the browser says it read it that way, and the keyboard, which has
// none, is called the keyboard. A number follows when another connected pad shares the name.

import type { DeviceInfo } from '$lib/input/contract';
import type { Controller, Controllers } from '$lib/input/controllers.svelte';
import type { LabelSet } from '$lib/model/controls';
import { deviceLabel } from '$lib/model/labels';
import { m } from '$lib/paraglide/messages.js';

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

/** A controller's name, with its number when another connected one shares the name. */
export function nameOf(controller: Controller, controllers: Controllers): string {
  const { info } = controller;
  return title(
    info.name,
    info.reported?.xinput === true,
    controller.number,
    controllers.numbered(controller),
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

/** A control's label, by its id, in the label set the device is drawn with. */
export function controlLabel(info: DeviceInfo, id: string, labels: LabelSet): string {
  const control = info.buttons.find((b) => b.id === id) ?? info.axes.find((a) => a.id === id);
  return control ? deviceLabel(control, info, labels) : id;
}
