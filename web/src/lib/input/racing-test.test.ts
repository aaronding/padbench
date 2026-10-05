import { afterEach, describe, expect, it, vi } from 'vitest';
import { RacingGame } from '$lib/model/racing/game';
import { RacingReadings } from '$lib/model/racing/readings';
import { DEFAULT_STEERING, LOCKS } from '$lib/model/racing/steering';
import type { DeviceInfo } from './contract';
import { RACING_KEY, RacingTest, takesRacingTest } from './racing-test.svelte';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** A device with the given buttons and axes. */
function device(buttons: string[], axes: string[]): DeviceInfo {
  return {
    id: 'pad',
    source: 'gamepad',
    buttons: buttons.map((id) => ({ id })),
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

describe('the racing test', () => {
  it('is for a pad with a left stick, and triggers or shoulders', () => {
    const stick = ['leftx', 'lefty'];
    expect(takesRacingTest(device([], [...stick, 'left_trigger', 'right_trigger']))).toBe(true);
    expect(takesRacingTest(device(['left_shoulder', 'right_shoulder'], stick))).toBe(true);
    expect(takesRacingTest(device(['left_shoulder'], [...stick, 'right_trigger']))).toBe(false);
    expect(takesRacingTest(device([], ['left_trigger', 'right_trigger']))).toBe(false);
  });

  it('goes on with the same pad, and starts over for another', () => {
    storage();
    const test = new RacingTest();
    test.use(RacingReadings, RacingGame);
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

  it("starts from the game's own steering, and the speed in km/h", () => {
    storage();
    const test = new RacingTest();
    test.use(RacingReadings, RacingGame);
    expect(test.settings).toEqual({ ...DEFAULT_STEERING, speed: 'kmh' });
    expect(test.defaults).toBe(true);
  });

  it("starts the speed in the unit it is given, by the browser's language, and goes back to it", () => {
    const store = storage();
    const test = new RacingTest();
    test.use(RacingReadings, RacingGame, 'mph');
    expect(test.settings.speed).toBe('mph');
    expect(test.defaults).toBe(true);
    test.set({ speed: 'kmh' });
    expect(JSON.parse(store.get(RACING_KEY)!)).toMatchObject({ speed: 'kmh' });
    test.reset();
    expect(test.settings.speed).toBe('mph');
    expect(store.has(RACING_KEY)).toBe(false);
    // What this browser remembers holds whatever its language.
    test.set({ speed: 'kmh' });
    const again = new RacingTest();
    again.use(RacingReadings, RacingGame, 'mph');
    expect(again.settings.speed).toBe('kmh');
  });

  it('remembers the settings once changed, forgets them at the defaults, and checks what it reads', () => {
    const store = storage();
    const test = new RacingTest();
    test.use(RacingReadings, RacingGame);
    test.set({ lock: 60 });
    test.set({ curve: 'exponential' });
    test.set({ speed: 'mph' });
    expect(JSON.parse(store.get(RACING_KEY)!)).toEqual({
      lock: 60,
      curve: 'exponential',
      speed: 'mph'
    });

    const again = new RacingTest();
    again.use(RacingReadings, RacingGame);
    expect(again.settings).toEqual({ lock: 60, curve: 'exponential', speed: 'mph' });
    again.reset();
    expect(store.has(RACING_KEY)).toBe(false);
    // The speed's unit alone, changed, is remembered too.
    again.set({ speed: 'mph' });
    expect(again.defaults).toBe(false);
    expect(JSON.parse(store.get(RACING_KEY)!)).toMatchObject({ speed: 'mph' });

    store.set(RACING_KEY, JSON.stringify({ lock: 400, curve: 'wobbly', speed: 'knots' }));
    const checked = new RacingTest();
    checked.use(RacingReadings, RacingGame);
    expect(checked.settings).toEqual({
      lock: LOCKS.most,
      curve: DEFAULT_STEERING.curve,
      speed: 'kmh'
    });
    store.set(RACING_KEY, JSON.stringify({ lock: 47 }));
    const stepped = new RacingTest();
    stepped.use(RacingReadings, RacingGame);
    expect(stepped.settings.lock).toBe(50);

    store.set(RACING_KEY, '{garbled');
    const garbled = new RacingTest();
    garbled.use(RacingReadings, RacingGame);
    expect(garbled.settings).toEqual({ ...DEFAULT_STEERING, speed: 'kmh' });
  });
});
