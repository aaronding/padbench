import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeviceId, DeviceInfo } from '$lib/input/contract';
import { magnitudes, vibrationTest, type Rumblers, type Vibrating } from './vibrate';

/** Every source's rumble, recorded, each answered when the test says. */
function fakeRumblers() {
  const asked: {
    source: DeviceInfo['source'];
    args: unknown[];
    answer: (ok: boolean) => void;
  }[] = [];
  const rumble =
    (source: DeviceInfo['source']) =>
    (...args: unknown[]): Promise<boolean> =>
      new Promise((answer) => asked.push({ source, args, answer }));
  const rumblers = {
    gamepad: { vibrate: rumble('gamepad') },
    webhid: { rumble: rumble('webhid') },
    engine: { rumble: rumble('engine') }
  } as unknown as Rumblers;
  return { rumblers, asked };
}

function pad(source: DeviceInfo['source'] = 'webhid', id = `${source}:0`): DeviceInfo {
  return {
    id,
    source,
    key: '054c:0ce6',
    bus: 'usb',
    buttons: [],
    axes: [],
    capabilities: { buttonChanges: { kind: 'complete' }, reportRate: 'reports', rumble: 'write' }
  };
}

/** What the test reads and sets on the screen, as plain fields. */
function screenOf(chosen: DeviceId) {
  return {
    chosen: chosen as DeviceId | undefined,
    vibrating: undefined as Vibrating | undefined,
    vibrateFailed: undefined as DeviceId | undefined,
    rumbles: 0
  };
}

const step = (screen: ReturnType<typeof screenOf>) =>
  screen.vibrating && [screen.vibrating.motor, screen.vibrating.on];

describe('the vibration test', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('takes the left motor as the strong one and the right as the weak', () => {
    expect(magnitudes('left')).toEqual([0.8, 0]);
    expect(magnitudes('right')).toEqual([0, 0.8]);
    expect(magnitudes('both')).toEqual([0.8, 0.8]);
  });

  it('plays the left motor alone, then the right, then both, through WebHID', async () => {
    const { rumblers, asked } = fakeRumblers();
    const info = pad('webhid');
    const screen = screenOf(info.id);
    const done = vibrationTest(info, rumblers, screen, { devices: [{ info }] as never });

    expect(asked.map((a) => a.args)).toEqual([[info.id, 0.8, 0, 500]]);
    expect(step(screen)).toEqual(['left', true]);
    // Taken: its half second runs from then, as the reader stops it then.
    asked[0].answer(true);
    await vi.advanceTimersByTimeAsync(499);
    expect(step(screen)).toEqual(['left', true]);
    await vi.advanceTimersByTimeAsync(1);
    expect(step(screen)).toEqual(['left', false]);
    // A quarter of a second's rest, then the right motor.
    await vi.advanceTimersByTimeAsync(249);
    expect(asked).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(asked.map((a) => a.args)).toEqual([
      [info.id, 0.8, 0, 500],
      [info.id, 0, 0.8, 500]
    ]);
    expect(step(screen)).toEqual(['right', true]);
    asked[1].answer(true);
    await vi.advanceTimersByTimeAsync(750);
    expect(asked[2].args).toEqual([info.id, 0.8, 0.8, 500]);
    expect(step(screen)).toEqual(['both', true]);
    asked[2].answer(true);
    await vi.advanceTimersByTimeAsync(500);
    await done;
    expect(screen.vibrating).toBeUndefined();
    expect(screen.vibrateFailed).toBeUndefined();
    expect(screen.rumbles).toBe(3);
    expect(asked).toHaveLength(3);
  });

  it('waits for the Gamepad API to end each effect, and asks the engine in microseconds', async () => {
    const { rumblers, asked } = fakeRumblers();
    const browser = pad('gamepad');
    const screen = screenOf(browser.id);
    const done = vibrationTest(browser, rumblers, screen, {
      devices: [{ info: browser }] as never
    });
    expect(asked[0].args).toEqual([browser.id, 0.8, 0, 500]);
    // The effect resolves as it ends: the rest follows at once.
    await vi.advanceTimersByTimeAsync(500);
    expect(step(screen)).toEqual(['left', true]);
    asked[0].answer(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(step(screen)).toEqual(['left', false]);
    await vi.advanceTimersByTimeAsync(250);
    expect(asked[1].args).toEqual([browser.id, 0, 0.8, 500]);
    asked[1].answer(true);
    await vi.advanceTimersByTimeAsync(250);
    asked[2].answer(true);
    await done;
    expect(asked.map((a) => a.source)).toEqual(['gamepad', 'gamepad', 'gamepad']);

    const app = pad('engine', 'engine:4f1c2a9e:1');
    screen.chosen = app.id;
    void vibrationTest(app, rumblers, screen, { devices: [{ info: app }] as never });
    expect(asked[3]).toMatchObject({ source: 'engine', args: [app.id, 0.8, 0, 500_000] });
  });

  it('ends at a step the pad did not take, and says so', async () => {
    const { rumblers, asked } = fakeRumblers();
    const info = pad('webhid');
    const screen = screenOf(info.id);
    screen.vibrateFailed = 'webhid:7';
    const done = vibrationTest(info, rumblers, screen, { devices: [{ info }] as never });
    asked[0].answer(true);
    await vi.advanceTimersByTimeAsync(750);
    expect(screen.vibrateFailed).toBeUndefined();
    asked[1].answer(false);
    await done;
    expect(screen.vibrateFailed).toBe(info.id);
    expect(screen.vibrating).toBeUndefined();
    expect(screen.rumbles).toBe(2);
    await vi.advanceTimersByTimeAsync(2000);
    expect(asked).toHaveLength(2);
  });

  it('ends when another pad is chosen, or the pad goes, the step playing running out', async () => {
    const { rumblers, asked } = fakeRumblers();
    const info = pad('webhid');
    const screen = screenOf(info.id);
    const done = vibrationTest(info, rumblers, screen, { devices: [{ info }] as never });
    asked[0].answer(true);
    await vi.advanceTimersByTimeAsync(100);
    screen.chosen = 'gamepad:3';
    await vi.advanceTimersByTimeAsync(400);
    await done;
    expect(screen.vibrating).toBeUndefined();
    await vi.advanceTimersByTimeAsync(2000);
    expect(asked).toHaveLength(1);

    const devices = [{ info }];
    screen.chosen = info.id;
    const again = vibrationTest(info, rumblers, screen, { devices: devices as never });
    asked[1].answer(true);
    await vi.advanceTimersByTimeAsync(600);
    devices.length = 0;
    await vi.advanceTimersByTimeAsync(200);
    await again;
    expect(asked).toHaveLength(2);
    expect(screen.vibrating).toBeUndefined();
  });

  it('does nothing for a press while it plays, and gives way to a test on another pad', async () => {
    const { rumblers, asked } = fakeRumblers();
    const first = pad('webhid');
    const second = pad('webhid', 'webhid:1');
    const screen = screenOf(first.id);
    const devices = { devices: [{ info: first }, { info: second }] as never };
    const done = vibrationTest(first, rumblers, screen, devices);
    void vibrationTest(first, rumblers, screen, devices);
    expect(asked).toHaveLength(1);
    asked[0].answer(true);
    await vi.advanceTimersByTimeAsync(200);
    // Another pad chosen and its test started: the first stops where it is.
    screen.chosen = second.id;
    void vibrationTest(second, rumblers, screen, devices);
    expect(screen.vibrating).toMatchObject({ device: second.id, motor: 'left' });
    await vi.advanceTimersByTimeAsync(600);
    await done;
    expect(asked.map((a) => a.args[0])).toEqual([first.id, second.id]);
    expect(screen.vibrating).toMatchObject({ device: second.id });
  });
});
