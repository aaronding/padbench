import { describe, expect, it } from 'vitest';
import { MOTIONS } from '../fighting';
import { commandFor, MOVE_LIST } from './move-list';
import { SPECIAL_IDS } from './moves';

describe("the fighter's move list", () => {
  it('binds each of the fourteen commands to a move of its own', () => {
    expect(MOVE_LIST.map((command) => command.motion).sort()).toEqual([...MOTIONS].sort());
    const moves = MOVE_LIST.map((command) => command.move);
    expect(new Set(moves).size).toBe(MOTIONS.length);
    const specials = moves.filter((move) => move !== 'dash' && move !== 'backdash');
    expect(specials.sort()).toEqual([...SPECIAL_IDS].sort());
  });

  it('names each special by the button players know it by, and a dash by none', () => {
    for (const { move, button } of MOVE_LIST) {
      if (move === 'dash' || move === 'backdash') expect(button, move).toBeUndefined();
      else expect(['P', 'K'], move).toContain(button);
    }
    expect(commandFor('236')).toEqual({ motion: '236', move: 'palm-flare', button: 'P' });
    expect(commandFor('44').move).toBe('backdash');
  });
});
