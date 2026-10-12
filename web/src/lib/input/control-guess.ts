// A guess at which numbered control is which, for a generic HID pad no map names (docs/plan.md,
// Model matching). Most pads lay their axes out alike, so how the pad's descriptor describes them,
// and where they rested, names its sticks and triggers before anything is pressed. Their buttons
// pads number in a few ways, which four presses tell apart: SDL_GameControllerDB's mappings of
// other pads that agree with the buttons pressed name the rest. Tried on those mappings themselves,
// each hidden in turn from the others, the guess is right for most pads but not all
// (control-guess.test.ts), so the screen says it is a guess, and any map names the pad instead
// (ui/pad-names.svelte.ts).

import {
  NUMBERED_BUTTON,
  STANDARD_AXES,
  STANDARD_BUTTONS,
  normalizeAxis,
  type AxisInfo
} from './contract';
import { SDL_FIELD, SDL_NAMES, type ControlMap, type NamedControl } from './control-map';
import type { GenericLayout } from './hid/generic';
import type { ModelsFile } from '$lib/model/models';

/** The buttons a guess asks its player to press, in the screen's order: the bottom and left face
 * buttons, the right shoulder button and Start, the four that best tell apart the ways
 * SDL_GameControllerDB's mappings number buttons. */
export const ASKED = ['south', 'west', 'right_shoulder', 'start'] as const;

/** Generic Desktop's axes, and the Simulation page's pedals some pads give their triggers, by
 * usage, its page in the high 16 bits. */
const X = 0x1_0030;
const Y = 0x1_0031;
const Z = 0x1_0032;
const RX = 0x1_0033;
const RY = 0x1_0034;
const RZ = 0x1_0035;
const ACCELERATOR = 0x2_00c4;
const BRAKE = 0x2_00c5;

/** How far from its middle an axis rested, as a fraction of its travel either side, for it to
 * have rested at an end, as the check of every control takes it (model/pad-check.ts). */
const AT_END = 0.5;

/**
 * Which axis each stick and trigger is, as most pads lay them out, from the usages the pad's
 * descriptor gives its axes, `layout`, and where they rested as it was declared, `rest`, by the
 * source's `axes`: X and Y are the left stick; Brake and Accelerator, where it has both, the left
 * and right triggers; Z and Rz are the right stick where it has no Rx and Ry, and Rx and Ry where
 * it has no Z and Rz; and where it has all four, the one pair that rested in its middle is the
 * right stick, and the one pair that rested at its ends the triggers. The first of each pair is
 * the stick's x or the left trigger, and a trigger that rested at its top runs the other way.
 */
export function guessAxes(
  layout: GenericLayout,
  axes: readonly AxisInfo[],
  rest: readonly number[]
): ControlMap['map'] {
  const ids = new Map(layout.axes.map(({ id, usage }) => [usage, id]));
  const has = (usages: readonly number[]) => usages.every((usage) => ids.has(usage));
  /** Where an axis rested, from −1 to 1 about its middle, where the source gave its value. */
  const rested = (usage: number): number | undefined => {
    const i = axes.findIndex((axis) => axis.id === ids.get(usage));
    return i < 0 || rest[i] === undefined ? undefined : normalizeAxis(axes[i], rest[i]);
  };
  const centred = (pair: readonly number[]) =>
    pair.every((usage) => Math.abs(rested(usage) ?? 1) < AT_END);
  const atEnds = (pair: readonly number[]) =>
    pair.every((usage) => Math.abs(rested(usage) ?? 0) >= AT_END);

  const map: ControlMap['map'] = {};
  if (has([X, Y])) {
    map.leftx = ids.get(X);
    map.lefty = ids.get(Y);
  }
  const pairs = [
    [Z, RZ],
    [RX, RY]
  ].filter(has);
  let stick: number[] | undefined;
  let triggers: number[] | undefined;
  if (pairs.length === 1) {
    stick = pairs[0];
  } else if (pairs.length === 2) {
    const sticks = pairs.filter(centred);
    const pedals = pairs.filter(atEnds);
    if (sticks.length === 1) stick = sticks[0];
    if (pedals.length === 1) triggers = pedals[0];
  }
  if (has([BRAKE, ACCELERATOR])) triggers = [BRAKE, ACCELERATOR];
  if (stick) {
    map.rightx = ids.get(stick[0]);
    map.righty = ids.get(stick[1]);
  }
  if (triggers) {
    const [left, right] = triggers.map(
      (usage) => `${ids.get(usage)}${(rested(usage) ?? -1) > 0 ? '~' : ''}`
    );
    map.left_trigger = left;
    map.right_trigger = right;
  }
  return map;
}

/** Every control a button can name, in an order that settles a tie. */
const ORDER: readonly string[] = [...STANDARD_BUTTONS, ...STANDARD_AXES];

/** SDL_GameControllerDB's Windows mapping for every id in the models file that has one, each id's
 * once, which the guess at a pad's buttons is made from. */
export function sdlMappings(file: Pick<ModelsFile, 'ids'>): string[] {
  return Object.values(file.ids).flatMap((listed) => (listed.sdl ? [listed.sdl] : []));
}

/** Whether SDL_GameControllerDB numbers a pad's buttons as padbench does: where they are all on
 * the Button page and run from Button 1 with no gap, since DirectInput, which SDL numbered them
 * through, numbers them in the order of their usages, as `fromSdl` takes them (control-map.ts). */
function buttonsAsSdl(layout: GenericLayout): boolean {
  return layout.buttons.every(({ id, usage }, i) => usage >>> 16 === 0x09 && id === `button${i}`);
}
const DPAD = ['dpad_up', 'dpad_down', 'dpad_left', 'dpad_right'];

/** Each of SDL_GameControllerDB's mappings as the buttons it names, each control's number, read
 * once: many ids share one mapping. */
const parsed = new Map<string, readonly (readonly [NamedControl, number])[]>();

function buttonsOf(mapping: string): readonly (readonly [NamedControl, number])[] {
  let buttons = parsed.get(mapping);
  if (!buttons) {
    buttons = mapping.split(',').flatMap((field) => {
      const match = SDL_FIELD.exec(field);
      const named = match && SDL_NAMES[match[1]];
      return named && match[2] === 'b' && !match[4] ? [[named, Number(match[3])] as const] : [];
    });
    parsed.set(mapping, buttons);
  }
  return buttons;
}

/**
 * Which button each control is, from the buttons the player pressed, `pressed`, as a map names
 * them, and SDL_GameControllerDB's Windows `mappings`, every id's once. Of the mappings that agree
 * with every press, their buttons numbered as the pad's are and those it lacks left out, each other
 * control is the button most of them give it, the control most of them agree on first, and a
 * button once taken is taken by nothing else. The presses name their buttons whatever the mappings
 * say, and only they name any where no mapping agrees, or where SDL numbers the pad's buttons
 * otherwise (`buttonsAsSdl`). A control in `named` already, as a trigger its
 * descriptor placed on an axis, or the d-pad of the pad's hat, takes no button.
 */
export function guessButtons(
  layout: GenericLayout,
  pressed: ControlMap['map'],
  mappings: readonly string[],
  named: ReadonlySet<string> = new Set()
): ControlMap['map'] {
  const map: ControlMap['map'] = { ...pressed };
  if (!buttonsAsSdl(layout)) return map;
  const count = layout.buttons.length;
  const answers = Object.entries(pressed).flatMap(([control, numbered]) =>
    numbered && NUMBERED_BUTTON.test(numbered)
      ? [[control, Number(numbered.slice('button'.length))] as const]
      : []
  );
  const skipped = new Set([...named, ...Object.keys(pressed), ...(layout.hat ? DPAD : [])]);
  /** For each control, how many of the mappings that agree give it each button. */
  const votes = new Map<NamedControl, Map<number, number>>();
  for (const mapping of mappings) {
    const given = new Map(buttonsOf(mapping).filter(([, n]) => n < count));
    if (!answers.every(([control, n]) => given.get(control as NamedControl) === n)) continue;
    for (const [control, n] of given) {
      if (skipped.has(control)) continue;
      let tally = votes.get(control);
      if (!tally) votes.set(control, (tally = new Map()));
      tally.set(n, (tally.get(n) ?? 0) + 1);
    }
  }
  const likeliest = [...votes].map(([control, tally]) => {
    let [button, most] = [-1, 0];
    for (const [n, given] of tally) {
      if (given > most || (given === most && n < button)) [button, most] = [n, given];
    }
    return { control, button, most };
  });
  likeliest.sort((a, b) => b.most - a.most || ORDER.indexOf(a.control) - ORDER.indexOf(b.control));
  const taken = new Set(Object.values(map));
  for (const { control, button } of likeliest) {
    const numbered = `button${button}`;
    if (taken.has(numbered)) continue;
    map[control] = numbered;
    taken.add(numbered);
  }
  return map;
}

/**
 * The guess at a generic pad's controls, or undefined where it names none: its sticks and
 * triggers from its descriptor (guessAxes), and once its player pressed the buttons ASKED names,
 * `pressed`, its buttons from those presses and SDL_GameControllerDB's `mappings` (guessButtons).
 */
export function guessMap(
  layout: GenericLayout,
  axes: readonly AxisInfo[],
  rest: readonly number[],
  pressed?: ControlMap['map'],
  mappings: readonly string[] = []
): ControlMap | undefined {
  const map = guessAxes(layout, axes, rest);
  if (pressed)
    Object.assign(map, guessButtons(layout, pressed, mappings, new Set(Object.keys(map))));
  return Object.keys(map).length > 0 ? { map } : undefined;
}
