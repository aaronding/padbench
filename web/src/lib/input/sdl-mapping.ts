// SDL_GameControllerDB's mappings as padbench's maps (docs/plan.md, Model matching): the SDL names
// for controls and padbench's for each, and a mapping, as models.json keeps it, converted for a
// pad whose controls a layout gives. Only the tester's later parts use them, to name a pad by its
// mapping and to guess from the mappings of others (ui/guesses.svelte.ts, control-guess.ts), so the
// first paint carries none of this.

import type { ControlMap, NamedControl } from './control-map';
import type { GenericLayout } from './hid/generic';

/** The SDL names SDL_GameControllerDB maps, and padbench's for each. */
export const SDL_NAMES: Readonly<Record<string, NamedControl>> = {
  a: 'south',
  b: 'east',
  x: 'west',
  y: 'north',
  back: 'back',
  guide: 'guide',
  start: 'start',
  leftstick: 'left_stick',
  rightstick: 'right_stick',
  leftshoulder: 'left_shoulder',
  rightshoulder: 'right_shoulder',
  dpup: 'dpad_up',
  dpdown: 'dpad_down',
  dpleft: 'dpad_left',
  dpright: 'dpad_right',
  misc1: 'misc1',
  paddle1: 'right_paddle1',
  paddle2: 'left_paddle1',
  paddle3: 'right_paddle2',
  paddle4: 'left_paddle2',
  touchpad: 'touchpad',
  leftx: 'leftx',
  lefty: 'lefty',
  rightx: 'rightx',
  righty: 'righty',
  lefttrigger: 'left_trigger',
  righttrigger: 'right_trigger'
};

/** The fields of an SDL mapping models.json keeps, in SDL's own syntax: `a:b1`, `lefty:a1~`. */
export const SDL_FIELD = /^([a-z0-9]+):([ab])(\d+)(~?)$/;

/**
 * A map from an SDL_GameControllerDB Windows mapping, as models.json keeps it, for a generic pad
 * whose controls are those of `layout`, or undefined where none of it can apply. SDL numbered
 * those mappings' controls through DirectInput: buttons in the order of their usages, which is
 * padbench's own numbering where the pad's buttons run from Button 1 with no gap and none is off
 * the Button page; and axes one after another in the order X, Y, Z, Rx, Ry, Rz and then the
 * sliders, leaving out those the pad lacks, which padbench's own numbering places by usage, so they
 * are matched by their order; where the pad has an axis that took a number left over, as an
 * accelerator does, how DirectInput placed it is not known, and no axis is matched. A hat is the
 * d-pad already, and half axes are passed over.
 */
export function fromSdl(mapping: string, layout: GenericLayout): ControlMap | undefined {
  const buttonsInOrder =
    layout.buttons.every(({ usage }) => usage >>> 16 === 0x09) &&
    layout.buttons.every(({ id }, i) => id === `button${i}`);
  const axes = layout.axes.some(({ free }) => free) ? [] : layout.axes.map(({ id }) => id);
  const map: ControlMap['map'] = {};
  for (const field of mapping.split(',')) {
    const match = SDL_FIELD.exec(field);
    const named = match && SDL_NAMES[match[1]];
    if (!match || !named) continue;
    const n = Number(match[3]);
    if (match[2] === 'b' && buttonsInOrder && n < layout.buttons.length && !match[4]) {
      map[named] = `button${n}`;
    } else if (match[2] === 'a' && n < axes.length) {
      map[named] = `${axes[n]}${match[4]}`;
    }
  }
  return Object.keys(map).length > 0 ? { map } : undefined;
}
