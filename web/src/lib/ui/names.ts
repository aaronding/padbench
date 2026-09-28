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

/** A controller's name without its number, for its tab, which shows its place instead. */
export function shortNameOf(controller: Controller): string {
  const { info } = controller;
  return title(info.name, info.reported?.xinput === true, controller.number, false, info.keyboard);
}

/** A control's label, by its id, in the label set the device is drawn with. */
export function controlLabel(info: DeviceInfo, id: string, labels: LabelSet): string {
  const control = info.buttons.find((b) => b.id === id) ?? info.axes.find((a) => a.id === id);
  return control ? deviceLabel(control, info, labels) : id;
}
