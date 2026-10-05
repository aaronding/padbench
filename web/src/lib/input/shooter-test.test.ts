import { afterEach, describe, expect, it, vi } from 'vitest';
import { ShooterGame } from '$lib/model/shooter/game';
import { DEFAULT_LOOK } from '$lib/model/shooter/player';
import { ShooterReadings } from '$lib/model/shooter/readings';
import type { DeviceInfo } from './contract';
import { SHOOTER_KEY, ShooterTest, takesShooterTest } from './shooter-test.svelte';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** A device with the given axes and no buttons. */
function device(axes: string[]): DeviceInfo {
  return {
    id: 'pad',
    source: 'gamepad',
    buttons: [],
    axes: axes.map((id) => ({ id, raw: id, min: -1, max: 1, center: 0, inverted: false }))
  } as unknown as DeviceInfo;
}

/** Local storage kept in a map, which the test reads back. */
function storage(): Map<string, string> {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k)
  });
  return store;
}

describe('the first-person shooter test', () => {
  it('is for a pad with both sticks', () => {
    expect(takesShooterTest(device(['leftx', 'lefty', 'rightx', 'righty']))).toBe(true);
    expect(takesShooterTest(device(['leftx', 'lefty', 'left_trigger', 'right_trigger']))).toBe(
      false
    );
    expect(takesShooterTest(device([]))).toBe(false);
  });

  it('goes on with the same pad, and starts over for another', () => {
    storage();
    const test = new ShooterTest();
    test.use(ShooterReadings, ShooterGame);
    test.start('pad');
    const { readings, game } = test;
    test.stop();
    expect(test.device).toBeUndefined();
    test.start('pad');
    expect(test.readings).toBe(readings);
    expect(test.game).toBe(game);
    test.start('other');
    expect(test.readings).not.toBe(readings);
    expect(test.game).not.toBe(game);
  });

  it("starts from the game's own defaults", () => {
    storage();
    const test = new ShooterTest();
    test.use(ShooterReadings, ShooterGame);
    expect(test.look).toEqual(DEFAULT_LOOK);
    expect(test.defaults).toBe(true);
  });

  it('remembers the look settings once changed, forgets them at the defaults, and checks what it reads', () => {
    const store = storage();
    const test = new ShooterTest();
    test.use(ShooterReadings, ShooterGame);
    test.set({ sensitivity: 7 });
    test.set({ curve: 'dynamic' });
    expect(JSON.parse(store.get(SHOOTER_KEY)!)).toEqual({
      ...DEFAULT_LOOK,
      sensitivity: 7,
      curve: 'dynamic'
    });

    const again = new ShooterTest();
    again.use(ShooterReadings, ShooterGame);
    expect(again.look).toMatchObject({ sensitivity: 7, curve: 'dynamic' });
    again.reset();
    expect(store.has(SHOOTER_KEY)).toBe(false);

    store.set(SHOOTER_KEY, JSON.stringify({ sensitivity: 40, curve: 'wobbly', gyro: 'always' }));
    const checked = new ShooterTest();
    checked.use(ShooterReadings, ShooterGame);
    expect(checked.look).toEqual({ sensitivity: 10, curve: DEFAULT_LOOK.curve, gyro: 'always' });

    store.set(SHOOTER_KEY, '{garbled');
    const garbled = new ShooterTest();
    garbled.use(ShooterReadings, ShooterGame);
    expect(garbled.look).toEqual(DEFAULT_LOOK);
  });
});
