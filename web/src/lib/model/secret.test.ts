import { describe, expect, it } from 'vitest';
import type { ButtonId } from '$lib/input/contract';
import { SecretSequence } from './secret';

const ABXYYBA: ButtonId[] = ['south', 'east', 'west', 'north', 'north', 'east', 'south'];

/** Presses each button 100 ms after the last, from `start`, and says whether the last completed
 * the sequence. */
function pressAll(secret: SecretSequence, ids: ButtonId[], start = 0): boolean[] {
  return ids.map((id, i) => secret.press(id, start + i * 100_000));
}

describe('SecretSequence', () => {
  it('completes on A B X Y Y B A, and only on its last press', () => {
    const results = pressAll(new SecretSequence(), ABXYYBA);
    expect(results).toEqual([false, false, false, false, false, false, true]);
  });

  it('does not complete on A pressed over and over', () => {
    const results = pressAll(new SecretSequence(), Array<ButtonId>(20).fill('south'));
    expect(results.some(Boolean)).toBe(false);
  });

  it('starts over after a wrong press, which may begin the sequence again', () => {
    const secret = new SecretSequence();
    pressAll(secret, ['south', 'east', 'south']);
    expect(pressAll(secret, ABXYYBA.slice(1), 300_000).at(-1)).toBe(true);
  });

  it('must fit in four seconds', () => {
    const secret = new SecretSequence();
    const slow = ABXYYBA.map((id, i) => secret.press(id, i * 700_000));
    expect(slow.some(Boolean)).toBe(false);
  });

  it('takes the first four raw buttons of an unmapped pad as A, B, X and Y', () => {
    const raw: ButtonId[] = [
      'button0',
      'button1',
      'button2',
      'button3',
      'button3',
      'button1',
      'button0'
    ];
    expect(pressAll(new SecretSequence(), raw).at(-1)).toBe(true);
  });

  it('can be completed again', () => {
    const secret = new SecretSequence();
    expect(pressAll(secret, ABXYYBA).at(-1)).toBe(true);
    expect(pressAll(secret, ABXYYBA, 1_000_000).at(-1)).toBe(true);
  });
});
