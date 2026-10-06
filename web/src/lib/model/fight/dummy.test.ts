import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DUMMY,
  DOWN_FRAMES,
  Dummy,
  GETUP_FRAMES,
  GUARD_FRAMES,
  JUGGLES,
  JUMP_WAIT,
  MAX_HEALTH,
  REFILL_AFTER,
  type DummySettings
} from './dummy';
import { moveOf, type Hit } from './moves';

const JAB = moveOf('5LP').hits[0];
const SWEEP = moveOf('2HK').hits[0];
const UPPERCUT = moveOf('updraft-fist', 'H').hits[0];
const HEEL = moveOf('hammer-heel').hits[0];

function dummy(settings: DummySettings = DEFAULT_DUMMY): Dummy {
  const made = new Dummy();
  made.place(0, -1, settings);
  return made;
}

/** Plays `frames` frames as `settings` say. */
function play(made: Dummy, frames: number, settings: DummySettings = DEFAULT_DUMMY): void {
  for (let i = 0; i < frames; i++) made.advance(settings);
}

describe("the fighting-game test's dummy", () => {
  it('is struck by a hit, held in hitstun as it slides back, then stands free again', () => {
    const made = dummy();
    expect(made.take(JAB, 1, DEFAULT_DUMMY)).toBe('hit');
    expect(made.action).toBe('hit');
    expect(made.health).toBe(MAX_HEALTH - JAB.damage);
    play(made, JAB.hitstun - 1);
    expect(made.action).toBe('hit');
    expect(made.x).toBeCloseTo(JAB.push, 0);
    play(made, 1);
    expect(made.action).toBe('stand');
  });

  it('blocks everything set to, standing for an overhead and crouching for a low', () => {
    const all: DummySettings = { stance: 'stand', block: 'all' };
    const made = dummy(all);
    expect(made.take(SWEEP, 1, all)).toBe('block');
    expect(made.low).toBe(true);
    expect(made.health).toBe(MAX_HEALTH);
    play(made, 30, all);
    const crouching: DummySettings = { stance: 'crouch', block: 'all' };
    const low = dummy(crouching);
    expect(low.take(HEEL, 1, crouching)).toBe('block');
    expect(low.low).toBe(false);
    expect(low.take(JAB, 1, crouching)).toBe('block');
  });

  it('blocks from the hit after the first until it has stood free for half a second', () => {
    const after: DummySettings = { stance: 'stand', block: 'after-first' };
    const made = dummy(after);
    expect(made.take(JAB, 1, after)).toBe('hit');
    play(made, JAB.hitstun, after);
    expect(made.take(JAB, 1, after)).toBe('block');
    play(made, 12 + GUARD_FRAMES, after);
    expect(made.take(JAB, 1, after)).toBe('hit');
  });

  it('is thrown up by a launcher, juggled a few times, and knocked down to get up again', () => {
    const made = dummy();
    expect(made.take(UPPERCUT, 1, DEFAULT_DUMMY)).toBe('hit');
    expect(made.action).toBe('air');
    play(made, 4);
    for (let i = 0; i < JUGGLES; i++) expect(made.take(JAB, 1, DEFAULT_DUMMY)).toBe('hit');
    expect(made.take(JAB, 1, DEFAULT_DUMMY)).toBe('miss');
    let frames = 0;
    while (made.action === 'air' && frames++ < 200) made.advance(DEFAULT_DUMMY);
    expect(made.action).toBe('down');
    expect(made.take(JAB, 1, DEFAULT_DUMMY)).toBe('miss');
    play(made, DOWN_FRAMES + GETUP_FRAMES);
    expect(made.action).toBe('stand');
  });

  it('is never blocked in the air: a hit in its own jump lands it on its feet', () => {
    const jumping: DummySettings = { stance: 'jump', block: 'all' };
    const made = dummy(jumping);
    play(made, JUMP_WAIT + 4 + 5, jumping);
    expect(made.airborne).toBe(true);
    expect(made.take(JAB, 1, jumping)).toBe('hit');
    let frames = 0;
    while (made.airborne && frames++ < 200) made.advance(jumping);
    expect(made.action).toBe('land');
  });

  it('jumps on the spot again and again, set to jump', () => {
    const jumping: DummySettings = { stance: 'jump', block: 'none' };
    const made = dummy(jumping);
    let jumps = 0;
    for (let i = 0; i < 300; i++) {
      const before = made.airborne;
      made.advance(jumping);
      if (!before && made.airborne) jumps++;
    }
    expect(jumps).toBeGreaterThanOrEqual(4);
    expect(made.x).toBe(0);
  });

  it('refills its health once it has stood free for a second, so it is never knocked out', () => {
    const made = dummy();
    const heavy: Hit = { ...JAB, damage: 5000 };
    made.take(heavy, 1, DEFAULT_DUMMY);
    expect(made.health).toBe(0);
    play(made, JAB.hitstun + REFILL_AFTER - 2);
    expect(made.health).toBe(0);
    play(made, 60);
    expect(made.health).toBe(MAX_HEALTH);
  });

  it('crouches set to, and stands again once set back', () => {
    const made = dummy({ stance: 'crouch', block: 'none' });
    expect(made.low).toBe(true);
    play(made, 1, DEFAULT_DUMMY);
    expect(made.action).toBe('stand');
    expect(made.low).toBe(false);
  });
});
