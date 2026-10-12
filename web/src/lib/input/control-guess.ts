// A guess at which numbered control is which, for a pad no map names (docs/plan.md, Model
// matching): a generic HID pad, or one the Gamepad API numbers where the browser numbers a pad's
// buttons as padbench numbers a HID pad's. Most pads lay their axes out alike, so how the pad's
// descriptor describes them, or the order the browser gives them in, and where they rested, names
// its sticks and triggers before anything is pressed, and places those SDL_GameControllerDB's
// mapping for its ids names but cannot place on its axes. Their buttons pads number in a few ways,
// which four presses tell apart: SDL_GameControllerDB's mappings of other pads that agree with the
// buttons pressed name the rest. Tried on those mappings themselves, each hidden in turn from the
// others, the guess is right for most pads but not all (control-guess.test.ts), so the screen says
// it is a guess, and any map names the pad instead (ui/pad-names.svelte.ts, ui/guesses.svelte.ts).

import {
  NUMBERED_AXIS,
  NUMBERED_BUTTON,
  STANDARD_AXES,
  STANDARD_BUTTONS,
  type AxisInfo,
  type DeviceInfo
} from './contract';
import type { ControlMap, NamedControl } from './control-map';
import type { GenericLayout } from './hid/generic';
import { SDL_FIELD, SDL_NAMES } from './sdl-mapping';
import type { ModelsFile, Numbering } from '$lib/model/models';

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
const DPAD = ['dpad_up', 'dpad_down', 'dpad_left', 'dpad_right'];

/** Where an axis rested, `value`, from −1 at its minimum to 1 at its maximum, whatever its source
 * declared it resting at, as the Gamepad API source declares a trigger resting at its minimum
 * (gamepad-shape.ts). */
function restOf(axis: AxisInfo, value: number): number {
  return ((value - axis.min) / (axis.max - axis.min)) * 2 - 1;
}

/** What a trigger resting at `rested` is named from: its axis, `~` where it rested at its top. */
function triggerFrom(id: string, rested: number | undefined): string {
  return `${id}${(rested ?? -1) > 0 ? '~' : ''}`;
}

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
  /** Where an axis rested, from −1 to 1, where the source gave its value. */
  const rested = (usage: number): number | undefined => {
    const i = axes.findIndex((axis) => axis.id === ids.get(usage));
    return i < 0 || rest[i] === undefined ? undefined : restOf(axes[i], rest[i]);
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
    const [left, right] = triggers.map((usage) => triggerFrom(ids.get(usage)!, rested(usage)));
    map.left_trigger = left;
    map.right_trigger = right;
  }
  return map;
}

/**
 * Which axis each stick and trigger is where the browser numbers a pad's axes in turn, with no
 * usage to go by, as Firefox on the Mac numbers those from X to Rz (gamepad.ts, `numberingOf`), from
 * where they rested as the pad was declared, `rest`, by its `axes`: the first two are the left
 * stick, X and Y, which nearly every pad has first; of the others, the only two that rested in
 * their middle are the right stick, and the only two that rested at their ends the triggers, each
 * pair in turn, a trigger that rested at its top running the other way.
 */
export function guessAxesInTurn(
  axes: readonly AxisInfo[],
  rest: readonly (number | undefined)[]
): ControlMap['map'] {
  const numbered = axes.flatMap((axis, i) => {
    const rested = rest[i];
    return NUMBERED_AXIS.test(axis.id) && rested !== undefined
      ? [{ id: axis.id, rested: restOf(axis, rested) }]
      : [];
  });
  const map: ControlMap['map'] = {};
  if (numbered.length < 2) return map;
  [map.leftx, map.lefty] = [numbered[0].id, numbered[1].id];
  const others = numbered.slice(2);
  const sticks = others.filter(({ rested }) => Math.abs(rested) < AT_END);
  const pedals = others.filter(({ rested }) => Math.abs(rested) >= AT_END);
  if (sticks.length === 2) [map.rightx, map.righty] = [sticks[0].id, sticks[1].id];
  if (pedals.length === 2) {
    map.left_trigger = triggerFrom(pedals[0].id, pedals[0].rested);
    map.right_trigger = triggerFrom(pedals[1].id, pedals[1].rested);
  }
  return map;
}

/**
 * Which axis each stick and trigger is where the browser numbers a pad's axes by usage, and lists
 * one for every usage up to the pad's last, as Chrome does (gamepad.ts, `numberingOf`): one the pad
 * lacks reads exactly 0, and never moves. So of the axes after X and Y, axes 0 and 1, those that
 * have read anything else, `live`, as they rested or since, are the pad's own, and tell its right
 * stick and triggers apart by where they rested, `rest`, as in turn (guessAxesInTurn), Z before Rz
 * and Rx before Ry. One of its own that rests at exactly 0, as an axis whose range runs either side
 * of 0 can, is taken for its own once it moves.
 */
export function guessAxesByUsage(
  axes: readonly AxisInfo[],
  rest: readonly number[],
  live: ArrayLike<number>
): ControlMap['map'] {
  return guessAxesInTurn(
    axes,
    axes.map(({ id }, i) => (live[i] || /^axis[01]$/.test(id) ? rest[i] : undefined))
  );
}

/**
 * The guess at a pad's sticks and triggers, from where its axes rested, `rest`: by its descriptor's
 * usages, on its `layout` (guessAxes), or for a pad the Gamepad API numbers, by how the browser
 * numbers its axes, `numbering`: by usage, as Chrome does, where those that have read anything but
 * 0, `live`, are its own (guessAxesByUsage), or in turn, as Firefox on the Mac does
 * (guessAxesInTurn).
 */
export function guessSticks(
  layout: GenericLayout,
  axes: readonly AxisInfo[],
  rest: readonly number[],
  numbering?: Numbering,
  live: ArrayLike<number> = []
): ControlMap['map'] {
  if (numbering === 'hid') return guessAxesByUsage(axes, rest, live);
  if (numbering === 'firefox-mac') return guessAxesInTurn(axes, rest);
  return guessAxes(layout, axes, rest);
}

/** Each stick's two axes, and each trigger, as a map names them. */
const STICKS = [
  ['leftx', 'lefty'],
  ['rightx', 'righty']
] as const;
const TRIGGERS = ['left_trigger', 'right_trigger'] as const;

/** The control a map's value is on, without what says which way it runs or which half it is. */
const controlOf = (value: string | undefined) => value?.replace(/[~+-]$/, '');

/**
 * SDL_GameControllerDB's map for a pad, `sdl`, with the sticks and triggers it does not place taken
 * from the guess at them, `sticks` (guessSticks): a stick it places nowhere, or one axis of, which
 * is no stick, as where the pad has fewer axes than SDL counted, or the browser numbers them so
 * that SDL's count cannot place them, as Chrome does; and a trigger it places nowhere. A guessed
 * one on a control the map already uses is left out.
 */
export function withGuessedSticks(sdl: ControlMap, sticks: ControlMap['map']): ControlMap {
  const map = { ...sdl.map };
  for (const [x, y] of STICKS) {
    if (!map[x] !== !map[y]) {
      delete map[x];
      delete map[y];
    }
  }
  const used = new Set(Object.values(map).map(controlOf));
  const free = (...values: (string | undefined)[]) =>
    values.every((value) => value !== undefined && !used.has(controlOf(value)));
  for (const [x, y] of STICKS) {
    if (!map[x] && free(sticks[x], sticks[y])) [map[x], map[y]] = [sticks[x], sticks[y]];
  }
  for (const trigger of TRIGGERS) {
    if (!map[trigger] && free(sticks[trigger])) map[trigger] = sticks[trigger];
  }
  return { ...sdl, map };
}

/** The Button page's Button 1, by its page and usage. */
const BUTTON_1 = 0x9_0001;

/**
 * A pad the Gamepad API numbers, laid out as the generic HID decoder lays out a pad (hid/generic.ts),
 * as far as the browser's `numbering` tells: its numbered buttons, as Button 1 on, which both
 * numberings number as padbench does a HID pad's, though nothing here can tell whether a pad's
 * buttons skip one; and its axes, in `hid`, which numbers them by usage and lists those between
 * that the pad lacks too, only X and Y, axes 0 and 1, which every pad has; or in `firefox-mac`,
 * which numbers those the pad has from X to Rz in turn, as SDL_GameControllerDB counts them, every
 * one, in turn, each with the usage of the axis it would be were the pad to have each from X on.
 */
export function numberedLayout(
  device: Pick<DeviceInfo, 'buttons' | 'axes'>,
  numbering: Numbering
): GenericLayout {
  const buttons = device.buttons.flatMap(({ id }) =>
    NUMBERED_BUTTON.test(id) ? [{ id, usage: BUTTON_1 + Number(id.slice('button'.length)) }] : []
  );
  const numbered = device.axes.filter(({ id }) => NUMBERED_AXIS.test(id));
  const axes =
    numbering === 'hid' ? numbered.filter(({ id }) => id === 'axis0' || id === 'axis1') : numbered;
  return {
    buttons,
    axes: axes.map(({ id }, i) => ({
      id,
      usage: X + (numbering === 'hid' ? Number(id.slice('axis'.length)) : i),
      free: false
    })),
    hat: device.buttons.some(({ id }) => DPAD.includes(id))
  };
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
 * through, numbers them in the order of their usages, as `fromSdl` takes them (sdl-mapping.ts). */
function buttonsAsSdl(layout: GenericLayout): boolean {
  return layout.buttons.every(({ id, usage }, i) => usage >>> 16 === 0x09 && id === `button${i}`);
}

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
 * The guess at a pad's controls, or undefined where it names none: its sticks and triggers as
 * guessed from its axes, `sticks` (guessSticks); and once its player pressed the buttons ASKED
 * names, `pressed`, its buttons on its `layout`, from those presses and SDL_GameControllerDB's
 * `mappings` (guessButtons).
 */
export function guessMap(
  layout: GenericLayout,
  sticks: ControlMap['map'],
  pressed?: ControlMap['map'],
  mappings: readonly string[] = []
): ControlMap | undefined {
  const map = { ...sticks };
  if (pressed)
    Object.assign(map, guessButtons(layout, pressed, mappings, new Set(Object.keys(map))));
  return Object.keys(map).length > 0 ? { map } : undefined;
}
