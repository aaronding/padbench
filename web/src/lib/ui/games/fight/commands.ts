// Each command as the fighting-game test lists it (docs/plan.md, The fighting-game test): first as
// players know it, its motion's common name with the button it is known by, such as "Quarter-circle
// forward + Punch", then its notation, and the name of the move it does, padbench's own.

import { commandFor, type CommandMove } from '$lib/model/fight/move-list';
import type { Motion } from '$lib/model/motions';
import { m } from '$lib/paraglide/messages.js';
import { MOTION_NAMES } from '../../motion-names';

/** The moves' names, padbench's own, never a game's. */
export const MOVE_NAMES: Record<CommandMove, () => string> = {
  'palm-flare': m.move_palm_flare,
  'updraft-fist': m.move_updraft_fist,
  'pinwheel-kick': m.move_pinwheel_kick,
  'recoil-kick': m.move_recoil_kick,
  'shoulder-ram': m.move_shoulder_ram,
  'hammer-heel': m.move_hammer_heel,
  'grand-flare': m.move_grand_flare,
  'pinwheel-storm': m.move_pinwheel_storm,
  'turnstile-slam': m.move_turnstile_slam,
  'quake-fist': m.move_quake_fist,
  'comet-roll': m.move_comet_roll,
  'crescent-flip': m.move_crescent_flip,
  dash: m.move_dash,
  backdash: m.move_backdash
};

/** The move a command does, by the move list. */
export function moveFor(motion: Motion): CommandMove {
  return commandFor(motion).move;
}

/** The button a command is known by, P or K, or none for a dash, by the move list. */
export function buttonFor(motion: Motion): 'P' | 'K' | undefined {
  return commandFor(motion).button;
}

/** A command as players know it: its motion's common name, with the button it is known by. */
export function commandName(motion: Motion): string {
  const button = buttonFor(motion);
  if (!button) return MOTION_NAMES[motion]();
  return m.fight_command({
    motion: MOTION_NAMES[motion](),
    button: button === 'P' ? m.fight_punch() : m.fight_kick()
  });
}

/** A command in notation, with the button it is known by: 236P, or 66. */
export function commandNotation(motion: Motion): string {
  return motion + (buttonFor(motion) ?? '');
}
