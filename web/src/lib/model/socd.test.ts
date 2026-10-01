import { describe, expect, it } from 'vitest';
import { outcomeOf, SocdCheck, STEPS, type Direction, type Held } from './socd';

// The boards' cleaning, as GP2040-CE's runSOCDCleaner does it: Off passes both on, Neutral reads a
// pair held together as neither, Last Win as the one added and First Win as the one held first,
// both bringing the other back when one is let go, and Up Priority reads up for up and down, and
// neither for left and right.
type Mode = 'off' | 'neutral' | 'last' | 'first' | 'up';

function board(mode: Mode) {
  const physical: Held = { up: false, down: false, left: false, right: false };
  const last = { horizontal: 'none' as Direction | 'none', vertical: 'none' as Direction | 'none' };
  const clean = (a: Direction, b: Direction, pair: 'horizontal' | 'vertical') => {
    const [hasA, hasB] = [physical[a], physical[b]];
    if (hasA !== hasB) last[pair] = hasA ? a : b;
    if (!hasA && !hasB) last[pair] = 'none';
    if (!(hasA && hasB)) return { [a]: hasA, [b]: hasB };
    if (mode === 'off') return { [a]: true, [b]: true };
    if (mode === 'up' && pair === 'vertical') return { up: true, down: false };
    const before = last[pair];
    if ((mode === 'last' || mode === 'first') && before !== 'none') {
      const wins = mode === 'first' ? before : before === a ? b : a;
      return { [a]: wins === a, [b]: wins === b };
    }
    return { [a]: false, [b]: false };
  };
  return {
    physical,
    reported(): Held {
      return {
        ...clean('left', 'right', 'horizontal'),
        ...clean('up', 'down', 'vertical')
      } as Held;
    }
  };
}

/** A player at a board: presses and lets go of directions, and presses an attack button, each
 * in a report of its own. */
function player(mode: Mode, check = new SocdCheck()) {
  const pad = board(mode);
  let shown = pad.reported();
  const change = (direction: Direction, down: boolean) => {
    pad.physical[direction] = down;
    shown = pad.reported();
    check.take(shown, false);
  };
  return {
    check,
    hold: (d: Direction) => change(d, true),
    let: (d: Direction) => change(d, false),
    attack: () => {
      check.take(shown, true);
      check.take(shown, false);
    },
    /** Every step done as the screen asks. */
    all() {
      check.start(shown);
      for (const step of STEPS) {
        if (step.kind === 'add') {
          if (step.fresh) for (const d of ['up', 'down', 'left', 'right'] as const) this.let(d);
          this.hold(step.first);
          this.hold(step.second);
        } else {
          this.let(step.first);
        }
        this.attack();
      }
    }
  };
}

describe('the SOCD check', () => {
  it('tells every way a board resolves a pair apart, when the steps are done as asked', () => {
    const outcomes = (mode: Mode) => {
      const p = player(mode);
      p.all();
      expect(p.check.step).toBeUndefined();
      return [p.check.shown('horizontal'), p.check.shown('vertical')];
    };
    expect(outcomes('off')).toEqual([{ kind: 'both' }, { kind: 'both' }]);
    expect(outcomes('neutral')).toEqual([{ kind: 'neutral' }, { kind: 'neutral' }]);
    expect(outcomes('last')).toEqual([{ kind: 'last' }, { kind: 'last' }]);
    expect(outcomes('first')).toEqual([{ kind: 'first' }, { kind: 'first' }]);
    expect(outcomes('up')).toEqual([{ kind: 'neutral' }, { kind: 'wins', direction: 'up' }]);
  });

  it('does not count a step whose first direction was never reported on its own', () => {
    // Left and right pressed in the same report: a First Win board has no first, and reads
    // neither, which is not its answer to left held and right added.
    const check = new SocdCheck();
    const none: Held = { up: false, down: false, left: false, right: false };
    check.start(none);
    check.take(none, true);
    expect(check.retry).toEqual({ kind: 'alone' });
    expect(check.step).toBe(0);
    // Left alone first, then the marker counts.
    check.take({ ...none, left: true }, false);
    check.take({ ...none, left: true }, true);
    expect(check.retry).toBeUndefined();
    expect(check.step).toBe(1);
  });

  it('counts the markers that did not count, until one does', () => {
    const check = new SocdCheck();
    const none: Held = { up: false, down: false, left: false, right: false };
    check.start(none);
    check.take(none, true);
    check.take(none, true);
    expect(check).toMatchObject({ retry: { kind: 'alone' }, misses: 2 });
    check.take({ ...none, left: true }, false);
    check.take({ ...none, left: true }, true);
    expect(check).toMatchObject({ retry: undefined, misses: 0, step: 1 });
  });

  it('reads a marker with the directions that came in its report', () => {
    const check = new SocdCheck();
    const none: Held = { up: false, down: false, left: false, right: false };
    check.start(none);
    check.take({ ...none, left: true }, false);
    // Right added in the same report as the attack button: Off reads both.
    check.take({ ...none, left: true, right: true }, true);
    expect(check.step).toBe(1);
    check.take({ ...none, right: true }, true);
    expect(check.step).toBe(2);
  });

  it('does not take one direction swapped for the other in a report as both', () => {
    // A Last Win board passes from left to right in a report, which is never both.
    const p = player('last');
    p.hold('left');
    p.hold('right');
    expect(p.check.pairs.horizontal.together).toBe(0);
    expect(p.check.shown('horizontal')).toBeUndefined();
  });

  it('starts a step again when its directions are pressed the other way round', () => {
    const p = player('off');
    p.check.start({ up: false, down: false, left: false, right: false });
    // Left pressed and let go, then right held and left added: both, but in the wrong order.
    p.hold('left');
    p.let('left');
    p.hold('right');
    p.hold('left');
    p.attack();
    expect(p.check.retry).toEqual({ kind: 'alone' });
    expect(p.check.step).toBe(0);
  });

  it('asks to let go when both are still held where one should be', () => {
    const p = player('off');
    p.check.start({ up: false, down: false, left: false, right: false });
    p.hold('left');
    p.hold('right');
    p.attack();
    p.attack();
    expect(p.check.retry).toEqual({ kind: 'still' });
    expect(p.check.step).toBe(1);
    p.let('left');
    p.attack();
    expect(p.check.retry).toBeUndefined();
    expect(p.check.step).toBe(2);
  });

  it('catches a direction never added, rather than reading it as first pressed wins', () => {
    const p = player('neutral');
    p.check.start({ up: false, down: false, left: false, right: false });
    // Left held, right never added: it reads left, as a First Win board would.
    p.hold('left');
    p.attack();
    expect(p.check.step).toBe(1);
    // Asked to let go of left and keep right, which was never held: neither, so back a step.
    p.let('left');
    p.attack();
    expect(p.check.retry).toEqual({ kind: 'held', reading: 'none' });
    expect(p.check.step).toBe(0);
    // Done right, it goes on.
    p.hold('left');
    p.hold('right');
    p.attack();
    p.let('left');
    p.attack();
    expect(p.check.step).toBe(2);
    expect(p.check.retry).toBeUndefined();
  });

  it('counts both reported while the pad is used, which outlasts an older check', () => {
    const check = new SocdCheck();
    const neutral = player('neutral', check);
    neutral.all();
    expect(check.shown('horizontal')).toEqual({ kind: 'neutral' });
    // The board is switched to Off by a hotkey, and a dash reports both.
    const off = player('off', check);
    off.hold('left');
    off.hold('right');
    expect(check.pairs.horizontal).toMatchObject({ together: 1, seenSince: true });
    expect(check.shown('horizontal')).toEqual({ kind: 'both' });
    expect(check.shown('vertical')).toEqual({ kind: 'neutral' });
    // A check after it is what the board does now.
    off.let('left');
    off.let('right');
    neutral.all();
    expect(check.shown('horizontal')).toEqual({ kind: 'neutral' });
  });

  it('does not count both reported during the check as play', () => {
    const p = player('off');
    p.all();
    expect(p.check.pairs.horizontal.together).toBe(0);
    expect(p.check.shown('horizontal')).toEqual({ kind: 'both' });
  });

  it('calls readings that fit no way of resolving a pair unexpected', () => {
    expect(outcomeOf('both', 'none', 'left', 'right')).toEqual({
      kind: 'unexpected',
      readings: ['both', 'none']
    });
    expect(outcomeOf('right', 'right', 'left', 'right')).toEqual({
      kind: 'wins',
      direction: 'right'
    });
  });
});
