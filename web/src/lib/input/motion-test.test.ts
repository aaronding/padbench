import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Find, HistoryEntry, Motion } from '$lib/model/motions';
import type { DeviceInfo } from './contract';
import { MOTIONS_KEY, MotionTest, takesMotionTest } from './motion-test.svelte';

/** `motion` performed with a punch, in `frames`. */
function find(motion: Motion, frames = 8): Find {
  return { motion, attack: 'P', controls: ['west'], t: 0, frames };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the motion test', () => {
  it('keeps each motion performed: how often, the latest, and its fewest frames', () => {
    const test = new MotionTest();
    test.start('pad');
    test.record(find('236', 9));
    test.record({ ...find('236', 6), attack: 'K' });
    test.record(find('623', 7));
    expect(test.count).toBe(2);
    expect(test.found['236']).toMatchObject({ count: 2, best: 6, last: { attack: 'K' } });
    expect(test.latest?.motion).toBe('623');
  });

  it('goes on with the same pad, and starts over for another', () => {
    const test = new MotionTest();
    test.start('pad');
    test.record(find('236'));
    test.stop();
    expect(test.device).toBeUndefined();
    test.start('pad');
    expect(test.count).toBe(1);
    test.stop();
    test.start('other');
    expect(test.count).toBe(0);
    expect(test.latest).toBeUndefined();
  });

  it("copies the matcher's history only when it changed", () => {
    const test = new MotionTest();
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

  it('remembers facing left, forgets facing right, and drops what an older version kept', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k)
    });
    store.set(MOTIONS_KEY, JSON.stringify({ found: { '236': {} }, facingLeft: true, show: false }));
    const test = new MotionTest();
    test.restore();
    expect(test.facingLeft).toBe(true);
    expect(JSON.parse(store.get(MOTIONS_KEY)!)).toEqual({ facingLeft: true });
    test.face(false);
    expect(store.has(MOTIONS_KEY)).toBe(false);
  });

  it('is taken by a device with a d-pad or a left stick', () => {
    const info = (buttons: string[], axes: string[]) =>
      ({
        buttons: buttons.map((id) => ({ id })),
        axes: axes.map((id) => ({ id }))
      }) as unknown as DeviceInfo;
    expect(takesMotionTest(info(['south', 'dpad_up'], []))).toBe(true);
    expect(takesMotionTest(info(['south'], ['leftx', 'lefty']))).toBe(true);
    expect(takesMotionTest(info(['south'], ['rightx', 'righty']))).toBe(false);
  });
});
