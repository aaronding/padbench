import { describe, expect, it } from 'vitest';
import {
  CHARGE_FRAMES,
  FRAME_US,
  HISTORY_KEPT,
  MOTIONS,
  MotionInput,
  attackKind,
  stickDirection
} from './motions';

const DIRS: Record<string, ('up' | 'down' | 'left' | 'right')[]> = {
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

/** A matcher the test watches. */
function watched(): MotionInput {
  const check = new MotionInput();
  check.watching = true;
  return check;
}

/** Feeds `digits` on the d-pad, one every `every` frames from frame `from`, then presses `control`
 * `after` frames after the last, and gives the motions found. */
function play(
  digits: string,
  {
    every = 2,
    after = 2,
    from = 0,
    control = 'west',
    check = watched()
  }: { every?: number; after?: number; from?: number; control?: string; check?: MotionInput } = {}
) {
  const held = new Set<string>();
  let frame = from;
  for (const digit of digits) {
    const want = new Set(DIRS[digit]);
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

describe('the motion test', () => {
  it('knows twelve motions', () => {
    expect(MOTIONS).toHaveLength(12);
  });

  it('finds each motion followed by an attack, the longest the directions make', () => {
    const cases: [string, string][] = [
      ['236', '5236'],
      ['214', '5214'],
      ['623', '6523'],
      ['623', '323'],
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

  it('finds a charge held long enough, and not a short one', () => {
    const charge = (frames: number) => {
      const check = watched();
      check.dpad('left', true, 0);
      check.dpad('left', false, frames * FRAME_US);
      check.dpad('right', true, frames * FRAME_US);
      check.press('east', (frames + 2) * FRAME_US);
      return check.flush().map((f) => [f.motion, f.frames]);
    };
    expect(charge(CHARGE_FRAMES + 5)).toEqual([['[4]6', CHARGE_FRAMES + 5]]);
    expect(charge(CHARGE_FRAMES - 10)).toEqual([]);
  });

  it('names the attack a punch or a kick, by where the button sits', () => {
    expect(play('236', { control: 'west' }).map((f) => f.motion + f.attack)).toEqual(['236P']);
    expect(play('236', { control: 'south' }).map((f) => f.motion + f.attack)).toEqual(['236K']);
    expect(play('236', { control: 'right_trigger' }).map((f) => f.attack)).toEqual(['K']);
    expect(attackKind(['left_shoulder'])).toBe('PK');
    expect(attackKind(['west', 'south'])).toBe('PK');
  });

  it('counts the frames from the first direction to the last', () => {
    const [find] = play('236', { every: 3 });
    expect(find.frames).toBe(6);
    expect(find.controls).toEqual(['west']);
  });

  it('takes the attack within 5 frames, pressed with the last direction or back at neutral', () => {
    expect(play('236', { after: 5 })).toHaveLength(1);
    expect(play('236', { after: 7 })).toEqual([]);
    expect(play('236', { after: 0 })).toHaveLength(1);
    // 6 at frame 4, neutral at frame 6, the attack at frame 8: 4 frames after the 6.
    expect(play('2365')).toHaveLength(1);
  });

  it('enters directions pressed in one report together, so none comes between', () => {
    // Straight from neutral to down-forward on the d-pad, then forward: no 2 came through.
    expect(play('536')).toEqual([]);
  });

  it('finds nothing on a button that is not an attack, nor while the test does not watch', () => {
    expect(play('236', { control: 'start' })).toEqual([]);
    expect(play('236', { check: new MotionInput() })).toEqual([]);
  });

  it('uses a motion up with its attack, and keeps a direction still held for the next', () => {
    const check = watched();
    expect(play('236', { check })).toHaveLength(1);
    check.press('north', 10 * FRAME_US);
    expect(check.flush()).toEqual([]);

    // Down held through an attack starts the next quarter-circle.
    const next = watched();
    next.dpad('down', true, 0);
    next.press('west', FRAME_US);
    next.release('west', 2 * FRAME_US);
    expect(next.flush()).toEqual([]);
    next.dpad('right', true, 3 * FRAME_US);
    next.dpad('down', false, 5 * FRAME_US);
    next.press('west', 6 * FRAME_US);
    expect(next.flush().map((f) => [f.motion, f.frames])).toEqual([['236', 5]]);
  });

  it('reads a player facing left with left and right swapped', () => {
    const check = watched();
    check.facingLeft = true;
    expect(play('214', { check }).map((f) => f.motion)).toEqual(['236']);
  });

  it('reads the stick where the d-pad is at rest, in any order the batch gives', () => {
    const check = watched();
    // The attack comes first in the batch, as a source's button pass does, but last in time.
    check.press('south', 7 * FRAME_US);
    check.stick(0, 1, 0);
    check.stick(0.7, 0.7, 2 * FRAME_US);
    check.stick(1, 0, 4 * FRAME_US);
    expect(check.flush().map((f) => f.motion)).toEqual(['236']);
  });

  it('keeps the history: each input as pushed, the attacks held and pressed, and what it performed', () => {
    const check = watched();
    check.facingLeft = true;
    check.dpad('down', true, 0);
    check.dpad('left', true, 2 * FRAME_US);
    check.dpad('down', false, 4 * FRAME_US);
    check.press('west', 5 * FRAME_US);
    check.press('south', 8 * FRAME_US);
    check.release('west', 10 * FRAME_US);
    check.release('south', 10 * FRAME_US);
    check.dpad('left', false, 10 * FRAME_US);
    // A button that is no attack is not an input.
    check.press('start', 12 * FRAME_US);
    const [find] = check.flush();
    expect(find.motion + find.attack).toBe('236P');
    const rows = check.history.map(({ d, held, pressed, found }) => ({
      d,
      held,
      pressed,
      found: found && found.motion + found.attack
    }));
    expect(rows).toEqual([
      { d: 2, held: [], pressed: [], found: undefined },
      { d: 1, held: [], pressed: [], found: undefined },
      { d: 4, held: [], pressed: [], found: undefined },
      { d: 4, held: ['west'], pressed: ['west'], found: '236P' },
      { d: 4, held: ['west', 'south'], pressed: ['south'], found: undefined },
      { d: 5, held: [], pressed: [], found: undefined }
    ]);
  });

  it('keeps the latest inputs only, and starts afresh when the test watches again', () => {
    const check = watched();
    for (let i = 0; i < HISTORY_KEPT + 5; i++) {
      check.dpad('up', i % 2 === 0, i * FRAME_US);
    }
    check.flush();
    expect(check.history).toHaveLength(HISTORY_KEPT);
    const version = check.version;
    check.watching = false;
    check.watching = true;
    expect(check.history).toEqual([]);
    expect(check.version).toBeGreaterThan(version);
    // Nothing is kept while the test does not watch.
    const idle = new MotionInput();
    idle.dpad('up', true, 0);
    idle.flush();
    expect(idle.history).toEqual([]);
  });

  it('reads the stick in eight directions, with a dead centre', () => {
    expect(stickDirection(0, 0)).toBe(5);
    expect(stickDirection(0.3, 0.3)).toBe(5);
    expect(stickDirection(1, 0)).toBe(6);
    expect(stickDirection(0, -1)).toBe(8);
    expect(stickDirection(-0.7, 0.7)).toBe(1);
  });
});
