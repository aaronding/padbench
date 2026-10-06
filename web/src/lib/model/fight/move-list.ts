// The fighter's move list (docs/plan.md, The fighting-game test): the command that does each of its
// moves, a motion and the button players know it by, as a fighting game's move list gives it, and
// the two buttons its throw takes. It is the one place a command is bound to a move. The fighter
// does, and the test's commands, callouts and legend name, whatever it says, so a move takes
// another motion by changing its line here and nothing else; the matcher reads each motion the
// same whatever it does. A game can be given another list (see FightGame).

import type { Motion, Role } from '../fighting';
import type { Button, SpecialId } from './moves';

/** What a command does: a special, or a dash. */
export type CommandMove = SpecialId | 'dash' | 'backdash';

export interface Command {
  motion: Motion;
  move: CommandMove;
  /** The button players know it by, a punch or a kick, though either ends its motion all the
   * same; none for a dash, which needs no attack. */
  button?: Button;
}

/** A move list: a command for each motion the matcher finds. */
export type MoveList = readonly Command[];

export const MOVE_LIST: MoveList = [
  { motion: '236', move: 'palm-flare', button: 'P' },
  { motion: '214', move: 'pinwheel-kick', button: 'K' },
  { motion: '623', move: 'updraft-fist', button: 'P' },
  { motion: '421', move: 'recoil-kick', button: 'K' },
  { motion: '41236', move: 'shoulder-ram', button: 'P' },
  { motion: '63214', move: 'hammer-heel', button: 'K' },
  { motion: '236236', move: 'grand-flare', button: 'P' },
  { motion: '214214', move: 'pinwheel-storm', button: 'K' },
  { motion: '360', move: 'turnstile-slam', button: 'P' },
  { motion: '22', move: 'quake-fist', button: 'P' },
  { motion: '[4]6', move: 'comet-roll', button: 'P' },
  { motion: '[2]8', move: 'crescent-flip', button: 'K' },
  { motion: '66', move: 'dash' },
  { motion: '44', move: 'backdash' }
];

/** The throw's command: these two attacks pressed together throw the dummy ahead, or with back
 * held, behind. */
export const THROW_ROLES: readonly [Role, Role] = ['LP', 'LK'];

/** The command `list` gives `motion`. Every motion the matcher finds has one. */
export function commandFor(motion: Motion, list: MoveList = MOVE_LIST): Command {
  for (const command of list) if (command.motion === motion) return command;
  throw new Error(`The move list gives ${motion} no move.`);
}
