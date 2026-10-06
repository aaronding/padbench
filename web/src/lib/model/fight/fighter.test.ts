import { describe, expect, it } from 'vitest';
import { attackKind, FRAME_US, type Motion, type Press } from '../motions';
import {
  BUFFER,
  Fighter,
  JUMP_FORWARD,
  LANDING,
  normalOf,
  PREJUMP,
  strengthOf,
  THROW_WITHIN,
  WALK_BACK,
  WALK_FORWARD
} from './fighter';

/** An attack of `controls`, ending `motion` where given. */
function press(controls: string[], motion?: Motion): Press {
  if (!motion) return { t: 0, controls };
  const attack = controls.length > 0 ? attackKind(controls) : undefined;
  return { t: 0, controls, found: { motion, attack, controls, t: 0, frames: 8 } };
}

/** Plays `frames` frames with `direction` held, the presses taken on the first. */
function play(fighter: Fighter, frames: number, direction = 5, presses: Press[] = []): void {
  for (let i = 0; i < frames; i++) {
    if (i === 0) for (const p of presses) fighter.queue(p);
    fighter.think(direction);
    fighter.advance();
  }
}

/** Plays frames with `direction` held until `done`, at most `most` of them; gives how many. */
function until(made: Fighter, done: () => boolean, direction = 5, most = 200): number {
  for (let i = 1; i <= most; i++) {
    made.think(direction);
    made.advance();
    if (done()) return i;
  }
  throw new Error('never');
}

function fighter(facing: 1 | -1 = 1): Fighter {
  const made = new Fighter();
  made.place(0, facing);
  return made;
}

describe("the fighting-game test's fighter", () => {
  it('walks forward and back, as read for the way it faces', () => {
    const right = fighter();
    play(right, 10, 6);
    expect(right.action).toBe('walk');
    expect(right.x).toBeCloseTo(10 * WALK_FORWARD);
    const left = fighter(-1);
    play(left, 10, 6);
    expect(left.x).toBeCloseTo(10 * WALK_BACK);
    expect(left.walking).toBe(-1);
  });

  it('crouches while held down, and stands at neutral', () => {
    const made = fighter();
    play(made, 2, 3);
    expect(made.action).toBe('crouch');
    play(made, 1, 5);
    expect(made.action).toBe('stand');
  });

  it('jumps after 4 frames on the floor, forward, and lands with a moment to recover', () => {
    const made = fighter();
    play(made, PREJUMP, 9);
    expect(made.action).toBe('prejump');
    expect(made.airborne).toBe(false);
    play(made, 1, 9);
    expect(made.action).toBe('jump');
    expect(made.airborne).toBe(true);
    // In the air for 41 frames, as high as it is tall.
    const flown = until(made, () => made.action === 'land');
    expect(flown + 1).toBe(41);
    expect(made.x).toBeCloseTo(41 * JUMP_FORWARD);
    play(made, LANDING);
    expect(made.action).toBe('stand');
  });

  it('dashes on 66 and back-dashes on 44', () => {
    const dash = fighter();
    play(dash, 18, 5, [press([], '66')]);
    expect(dash.x).toBeGreaterThan(90);
    play(dash, 1);
    expect(dash.action).toBe('stand');
    const back = fighter(-1);
    play(back, 22, 5, [press([], '44')]);
    expect(back.x).toBeGreaterThan(80);
  });

  it('does a normal standing, crouching or once in a jump, its punch where it pressed one', () => {
    const made = fighter();
    play(made, 1, 5, [press(['west'])]);
    expect(made.move?.id).toBe('5LP');
    const low = fighter();
    play(low, 1, 2, [press(['east'])]);
    expect(low.move?.id).toBe('2MK');
    const air = fighter();
    play(air, PREJUMP + 6, 8);
    play(air, 1, 8, [press(['right_trigger'])]);
    expect(air.move?.id).toBe('jHK');
    play(air, air.move!.frames, 8);
    expect(air.action).toBe('jump');
    play(air, 1, 8, [press(['west'])]);
    expect(air.move).toBeUndefined();
    expect(normalOf(['left_shoulder'], '5')).toBe('5HP');
    expect(normalOf(['south', 'east'], '2')).toBe('2MK');
  });

  it("does a motion's special with either button, the heaviest pressed its strength", () => {
    const made = fighter();
    play(made, 1, 5, [press(['east'], '236')]);
    expect(made.move?.id).toBe('palm-flare');
    expect(made.move?.strength).toBe('M');
    expect(made.command).toBe('236K');
    expect(strengthOf(['west', 'right_shoulder'])).toBe('H');
    expect(strengthOf(['left_trigger'])).toBe('M');
  });

  it('cancels a normal into a special from its first active frame to its cancel frame', () => {
    const inTime = fighter();
    play(inTime, 4, 5, [press(['west'])]);
    expect(inTime.frame).toBe(4);
    play(inTime, 1, 5, [press(['west'], '623')]);
    expect(inTime.move?.id).toBe('updraft-fist');

    const late = fighter();
    play(late, 11, 5, [press(['west'])]);
    play(late, 1, 5, [press(['west'], '623')]);
    expect(late.move?.id).toBe('5LP');
    // The special waits, and comes out once the jab is over.
    play(late, 2);
    expect(late.move?.id).toBe('updraft-fist');
  });

  it('throws with light punch and light kick together, and behind while held back', () => {
    const made = fighter();
    play(made, 1, 5, [press(['west', 'south'])]);
    expect(made.move?.id).toBe('throw');
    const back = fighter();
    play(back, 1, 4, [press(['west', 'south'])]);
    expect(back.move?.id).toBe('back-throw');
    // In the air the two do the jump's normal, its punch.
    const jumping = fighter();
    play(jumping, PREJUMP + 2, 8);
    play(jumping, 1, 5, [press(['west', 'south'])]);
    expect(jumping.move?.id).toBe('jLP');
  });

  it(`throws with the two pressed up to ${THROW_WITHIN} frames apart, the first's normal turned`, () => {
    for (const [first, second] of [
      ['west', 'south'],
      ['south', 'west']
    ]) {
      const made = fighter();
      play(made, 1, 5, [press([first])]);
      expect(made.move?.id).toBe(first === 'west' ? '5LP' : '5LK');
      play(made, 1, 5, [{ t: FRAME_US, controls: [second] }]);
      expect(made.move?.id, first).toBe('throw');
    }
    // Further apart, the second waits for the first's normal to end.
    const late = fighter();
    play(late, THROW_WITHIN + 1, 5, [press(['west'])]);
    play(late, 1, 5, [{ t: (THROW_WITHIN + 1) * FRAME_US, controls: ['south'] }]);
    expect(late.move?.id).toBe('5LP');
    // Pressed while it cannot act, the two wait as one, for the normal to end.
    const busy = fighter();
    play(busy, 8, 5, [press(['west'])]);
    busy.queue({ t: 0, controls: ['west'] });
    busy.queue({ t: FRAME_US, controls: ['south'] });
    until(busy, () => busy.move?.id !== '5LP');
    expect(busy.move?.id).toBe('throw');
  });

  it(`keeps a command it cannot do yet for up to ${BUFFER} frames, then lets it go`, () => {
    // The ram lasts 41 frames: a dash pressed 5 frames before its end comes out as it ends.
    const soon = fighter();
    play(soon, 36, 5, [press(['west'], '41236')]);
    play(soon, 1, 5, [press([], '66')]);
    expect(soon.move?.id).toBe('shoulder-ram');
    play(soon, 5);
    expect(soon.move?.id).toBe('dash');

    // One pressed 10 frames before its end is gone by then.
    const early = fighter();
    play(early, 31, 5, [press(['west'], '41236')]);
    play(early, 1, 5, [press([], '66')]);
    play(early, 10);
    expect(early.action).toBe('stand');
  });

  it('lets a special out of a jump that has not left the floor, as a 360 ending upwards needs', () => {
    const made = fighter();
    play(made, 2, 7);
    expect(made.action).toBe('prejump');
    play(made, 1, 7, [press(['west'], '360')]);
    expect(made.move?.id).toBe('turnstile-slam');
    expect(made.airborne).toBe(false);
  });

  it('leaves the floor in a leap and comes down with a moment to recover', () => {
    const made = fighter();
    play(made, 1, 5, [press(['right_shoulder'], '623')]);
    play(made, 10);
    expect(made.airborne).toBe(true);
    expect(made.y).toBeGreaterThan(80);
    play(made, 40);
    expect(made.landedAt).toBeDefined();
    play(made, 20);
    expect(made.action).toBe('stand');
  });
});
