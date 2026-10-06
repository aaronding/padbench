import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FightGame } from '$lib/model/fight/game';
import type { Find, HistoryEntry, Motion, MotionInput, Press } from '$lib/model/motions';
import type { DeviceInfo } from './contract';
import { FightingTest, takesFightingTest } from './fighting-test.svelte';

/** `motion` performed with a punch, in `frames`. */
function find(motion: Motion, frames = 8): Find {
  return { motion, attack: 'P', controls: ['west'], t: 0, frames };
}

/** A game the test makes, which is told apart from the next one made. */
let made = 0;
class Game {
  readonly id = made++;
}
const AnyGame = Game as unknown as new () => FightGame;
class Matcher {}
const AnyMatcher = Matcher as unknown as new () => MotionInput;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the fighting-game test', () => {
  it('keeps each command performed: how often, the latest, and its fewest frames', () => {
    const test = new FightingTest();
    test.start('pad');
    test.record(find('236', 9));
    test.record({ ...find('236', 6), attack: 'K' });
    test.record(find('623', 7));
    expect(test.count).toBe(2);
    expect(test.found['236']).toMatchObject({ count: 2, best: 6, last: { attack: 'K' } });
    expect(test.latest?.motion).toBe('623');
  });

  it('keeps the command a press performed, and holds every press for the game', () => {
    const test = new FightingTest();
    test.start('pad');
    const jab: Press = { t: 0, controls: ['west'] };
    const dash: Press = {
      t: 1,
      controls: [],
      found: { motion: '66', controls: [], t: 1, frames: 6 }
    };
    test.take(jab);
    test.take(dash);
    expect(test.count).toBe(1);
    expect(test.found['66']).toMatchObject({ count: 1, best: 6 });
    const presses: Press[] = [];
    test.drain(presses);
    expect(presses).toEqual([jab, dash]);
    test.drain(presses);
    expect(presses).toHaveLength(2);
    // Nothing is held while the test watches no pad.
    test.stop();
    test.take(jab);
    test.drain(presses);
    expect(presses).toHaveLength(2);
  });

  it('goes on with the same pad and its game, and starts over for another', () => {
    const test = new FightingTest();
    test.use(AnyMatcher, AnyGame);
    test.start('pad');
    const game = test.game;
    test.record(find('236'));
    test.stop();
    expect(test.device).toBeUndefined();
    test.start('pad');
    expect(test.count).toBe(1);
    expect(test.game).toBe(game);
    test.stop();
    test.start('other');
    expect(test.count).toBe(0);
    expect(test.latest).toBeUndefined();
    expect(test.game).not.toBe(game);
  });

  it("copies the matcher's history only when it changed", () => {
    const test = new FightingTest();
    test.start('pad');
    const entry: HistoryEntry = { d: 2, held: [], pressed: [], t: 0 };
    const matcher = { history: [entry], version: 3 };
    test.follow(matcher);
    const shown = test.history;
    expect(shown).toEqual([entry]);
    test.follow(matcher);
    expect(test.history).toBe(shown);
    test.follow({ history: [entry, { ...entry, d: 3 }], version: 4 });
    expect(test.history).toHaveLength(2);
  });

  it('changes how the dummy stands and blocks, for the visit', () => {
    const test = new FightingTest();
    expect(test.dummy).toEqual({ stance: 'stand', block: 'none' });
    test.set({ block: 'after-first' });
    expect(test.dummy).toEqual({ stance: 'stand', block: 'after-first' });
  });

  it('removes which way the player faced, which an older version kept', () => {
    const store = new Map<string, string>([['padbench.motions', '{"facingLeft":true}']]);
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k)
    });
    new FightingTest().restore();
    expect(store.size).toBe(0);
  });

  it('is taken by a device with a d-pad or a left stick', () => {
    const info = (buttons: string[], axes: string[]) =>
      ({
        buttons: buttons.map((id) => ({ id })),
        axes: axes.map((id) => ({ id }))
      }) as unknown as DeviceInfo;
    expect(takesFightingTest(info(['south', 'dpad_up'], []))).toBe(true);
    expect(takesFightingTest(info(['south'], ['leftx', 'lefty']))).toBe(true);
    expect(takesFightingTest(info(['south'], ['rightx', 'righty']))).toBe(false);
  });
});
