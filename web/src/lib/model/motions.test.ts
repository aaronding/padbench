import { describe, expect, it } from 'vitest';
import { CHARGE_FRAMES, FRAME_US, MOTIONS, MotionInput, stickDirection } from './motions';

/** Feeds `digits` on the d-pad, one every `every` frames from frame 0, then presses `control`
 * `after` frames after the last, and gives what the check found. */
function play(
  digits: string,
  { every = 2, after = 2, control = 'west', check = new MotionInput() } = {}
) {
  const dirs: Record<string, ('up' | 'down' | 'left' | 'right')[]> = {
    1: ['down', 'left'],
    2: ['down'],
    3: ['down', 'right'],
    4: ['left'],
    5: [],
    6: ['right'],
    7: ['up', 'left'],
    8: ['up'],
    9: ['up', 'right']
  };
  const held = new Set<string>();
  let frame = 0;
  for (const digit of digits) {
    const want = new Set(dirs[digit]);
    const t = frame * FRAME_US;
    for (const d of ['up', 'down', 'left', 'right'] as const) {
      if (held.has(d) && !want.has(d)) check.dpad(d, false, t);
      if (!held.has(d) && want.has(d)) check.dpad(d, true, t);
    }
    held.clear();
    for (const d of want) held.add(d);
    frame += every;
  }
  check.press(control, (frame - every + after) * FRAME_US);
  return check.flush();
}

describe('the motion check', () => {
  it('knows twelve motions', () => {
    expect(MOTIONS).toHaveLength(12);
  });

  it('finds each motion followed by an attack', () => {
    const cases: [string, string][] = [
      ['236', '5236'],
      ['214', '5214'],
      ['623', '6523'],
      ['421', '4521'],
      ['41236', '41236'],
      ['63214', '63214'],
      ['236236', '236236'],
      ['214214', '214214'],
      ['360', '63214789'],
      ['22', '252']
    ];
    for (const [motion, digits] of cases) {
      expect(
        play(digits).map((f) => f.motion),
        digits
      ).toEqual([motion]);
    }
  });

  it('counts the frames from the first direction to the last', () => {
    const [find] = play('236', { every: 3 });
    expect(find.frames).toBe(6);
    expect(find.control).toBe('west');
  });

  it('needs the attack within 5 frames of the last direction', () => {
    expect(play('236', { after: 5 })).toHaveLength(1);
    expect(play('236', { after: 7 })).toEqual([]);
  });

  it('never fires on a direction alone, nor on a button that is not an attack', () => {
    expect(play('236', { control: 'start' })).toEqual([]);
  });

  it('finds a charge held long enough, and not a short one', () => {
    const charge = (frames: number) => {
      const check = new MotionInput();
      check.dpad('left', true, 0);
      check.dpad('left', false, frames * FRAME_US);
      check.dpad('right', true, frames * FRAME_US);
      check.press('east', (frames + 2) * FRAME_US);
      return check.flush().map((f) => f.motion);
    };
    expect(charge(CHARGE_FRAMES + 5)).toEqual(['[4]6']);
    expect(charge(CHARGE_FRAMES - 10)).toEqual([]);
  });

  it('reads a player facing left with left and right swapped', () => {
    const check = new MotionInput();
    check.facingLeft = true;
    expect(play('214', { check }).map((f) => f.motion)).toEqual(['236']);
  });

  it('reads the stick where the d-pad is at rest, in any order the batch gives', () => {
    const check = new MotionInput();
    // The attack comes first in the batch, as a source's button pass does, but last in time.
    check.press('south', 7 * FRAME_US);
    check.stick(0, 1, 0);
    check.stick(0.7, 0.7, 2 * FRAME_US);
    check.stick(1, 0, 4 * FRAME_US);
    expect(check.flush().map((f) => f.motion)).toEqual(['236']);
  });

  it('uses a motion up with its attack', () => {
    const check = new MotionInput();
    expect(play('236', { check })).toHaveLength(1);
    check.press('west', 20 * FRAME_US);
    expect(check.flush()).toEqual([]);
  });

  it('reads the stick in eight directions, with a dead centre', () => {
    expect(stickDirection(0, 0)).toBe(5);
    expect(stickDirection(0.3, 0.3)).toBe(5);
    expect(stickDirection(1, 0)).toBe(6);
    expect(stickDirection(0, -1)).toBe(8);
    expect(stickDirection(-0.7, 0.7)).toBe(1);
  });
});
