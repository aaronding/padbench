import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeviceInfo, InputSink } from './contract';
import { nameControls } from './control-map';
import {
  GamepadSource,
  button17ByMaker,
  canRumble,
  canRumbleTriggers,
  faceByLabel,
  gamepadLayout,
  isController,
  numberingOf,
  ordersAsStandard,
  parseGamepadId
} from './gamepad';
import { PadShape, hatDirections, hatOnTwoAxes } from './gamepad-shape';

// The Gamepad API faked in Node: navigator.getGamepads() returns snapshots the test controls,
// animation frames and timers run when the test says so, and performance.now() is the test's clock.

interface FakeButton {
  pressed: boolean;
  touched?: boolean;
  value: number;
}
interface FakePad {
  id: string;
  index: number;
  connected: boolean;
  mapping: string;
  buttons: FakeButton[];
  axes: number[];
  timestamp: number;
}

const DS4 = 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)';

function pad(index: number, fields: Partial<FakePad> = {}): FakePad {
  return {
    id: DS4,
    index,
    connected: true,
    mapping: 'standard',
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
    axes: [0, 0, 0, 0],
    timestamp: 1,
    ...fields
  };
}

let slots: (FakePad | null)[];
let frames: FrameRequestCallback[];
/** The timers set and still to run, by handle, in the order they were set. */
let timers: Map<number, { callback: () => void; ms: number }>;
let clock: number;
let win: EventTarget;
let doc: EventTarget & { visibilityState: string };
let calls: [string, ...unknown[]][];

const sink: InputSink = {
  connected: (device, state) => calls.push(['connected', device, state]),
  changed: (device, state) => calls.push(['changed', device, state]),
  input: (batch) => calls.push(['input', batch]),
  rate: (measurement) => calls.push(['rate', measurement]),
  gap: (gap) => calls.push(['gap', gap]),
  disconnected: (device, t) => calls.push(['disconnected', device, t]),
  status: (kind, status) => calls.push(['status', kind, status])
};

/** Runs the next animation frame, `ms` after the last. */
function frame(ms = 10): void {
  clock += ms;
  frames.shift()!(clock);
}

/** Runs the first timer still to run, `ms` after the last frame or timer. */
function look(ms = 100): void {
  clock += ms;
  const [[handle, { callback }]] = timers;
  timers.delete(handle);
  callback();
}

/** Runs the frames a source measures their interval over, with no pad, so it looks by a timer. */
function measureFrames(): void {
  for (let i = 0; i < 34; i++) frame(16);
}

function gamepadEvent(type: string, gamepad: FakePad): void {
  // GamepadEvent needs a real Gamepad, so the event is a plain one carrying the fake.
  const event = new Event(type);
  Object.defineProperty(event, 'gamepad', { value: gamepad });
  win.dispatchEvent(event);
}

function of(kind: string) {
  return calls.filter((call) => call[0] === kind);
}

beforeEach(() => {
  slots = [];
  frames = [];
  timers = new Map();
  clock = 1000;
  calls = [];
  win = new EventTarget();
  doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  // A new array each call, as every browser gives.
  vi.stubGlobal('navigator', { getGamepads: () => [...slots] });
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.push(callback);
    return frames.length;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  let handles = 0;
  vi.stubGlobal('setTimeout', (callback: () => void, ms: number) => {
    timers.set(++handles, { callback, ms });
    return handles;
  });
  vi.stubGlobal('clearTimeout', (handle: number) => timers.delete(handle));
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('GamepadSource', () => {
  it('describes a standard pad by SDL names, with the triggers as axes', () => {
    const source = new GamepadSource();
    source.start(sink);
    expect(calls).toEqual([['status', 'gamepad', 'live']]);

    slots[0] = pad(0, { buttons: pad(0).buttons.map((b, i) => ({ ...b, pressed: i === 3 })) });
    slots[0].buttons[7].value = 0.5;
    gamepadEvent('gamepadconnected', slots[0]);

    const [[, device, state]] = of('connected');
    expect(device).toMatchObject({
      id: 'gamepad:0',
      source: 'gamepad',
      key: '054c:0ce6',
      name: 'Wireless Controller',
      vendor: 0x054c,
      product: 0x0ce6,
      bus: 'unknown',
      // The Gamepad API gives none of a DualSense's touchpad, motion or battery.
      capabilities: {
        buttonChanges: { kind: 'sampled', intervalUs: 16667 },
        reportRate: 'none',
        touch: 'none',
        motion: 'none',
        battery: 'none'
      }
    });
    const info = device as { buttons: { id: string; raw: string }[]; axes: unknown[] };
    expect(info.buttons.map((b) => `${b.id}=${b.raw}`)).toEqual([
      'south=B0',
      'east=B1',
      'west=B2',
      'north=B3',
      'left_shoulder=B4',
      'right_shoulder=B5',
      'back=B8',
      'start=B9',
      'left_stick=B10',
      'right_stick=B11',
      'dpad_up=B12',
      'dpad_down=B13',
      'dpad_left=B14',
      'dpad_right=B15',
      'guide=B16'
    ]);
    expect(info.axes).toEqual([
      { id: 'leftx', raw: 'A0', min: -1, max: 1, center: 0, inverted: false },
      { id: 'lefty', raw: 'A1', min: -1, max: 1, center: 0, inverted: false },
      { id: 'rightx', raw: 'A2', min: -1, max: 1, center: 0, inverted: false },
      { id: 'righty', raw: 'A3', min: -1, max: 1, center: 0, inverted: false },
      { id: 'left_trigger', raw: 'B6', min: 0, max: 1, center: 0, inverted: false },
      { id: 'right_trigger', raw: 'B7', min: 0, max: 1, center: 0, inverted: false }
    ]);
    // Declared at rest just before what the first snapshot holds, which revealed the pad and
    // comes as changes, so the press counts.
    expect(state).toEqual({ t: 999_999, held: [], axes: [0, 0, 0, 0, 0, 0], changeCount: 0 });
    expect(of('input')).toEqual([
      [
        'input',
        {
          device: 'gamepad:0',
          firstChange: 0,
          buttons: [[1_000_000, 3, 1]],
          axes: [[1_000_000, 0, 0, 0, 0, 0, 0.5]]
        }
      ]
    ]);
    source.stop();
  });

  it('turns snapshots into numbered changes and one axis row per poll', () => {
    const source = new GamepadSource();
    source.start(sink);
    slots[0] = pad(0);
    gamepadEvent('gamepadconnected', slots[0]);

    slots[0].buttons[0] = { pressed: true, value: 1 };
    frame();
    slots[0].buttons[0] = { pressed: false, value: 0 };
    slots[0].buttons[12] = { pressed: true, value: 1 };
    slots[0].axes[1] = -0.5;
    slots[0].buttons[6] = { pressed: false, value: 0.25 };
    frame();
    frame();

    expect(of('input')).toEqual([
      ['input', { device: 'gamepad:0', firstChange: 0, buttons: [[1_010_000, 0, 1]], axes: [] }],
      [
        'input',
        {
          device: 'gamepad:0',
          firstChange: 1,
          buttons: [
            [1_020_000, 0, 0],
            [1_020_000, 10, 1]
          ],
          axes: [[1_020_000, 0, -0.5, 0, 0, 0.25, 0]]
        }
      ]
    ]);
    source.stop();
  });

  it('gives a pad a new id each time it connects, never its index', () => {
    const source = new GamepadSource();
    source.start(sink);
    slots[0] = pad(0);
    gamepadEvent('gamepadconnected', slots[0]);
    gamepadEvent('gamepaddisconnected', slots[0]);
    slots[0] = null;
    frame();
    slots[0] = pad(0);
    gamepadEvent('gamepadconnected', slots[0]);

    expect(of('connected').map((call) => (call[1] as { id: string }).id)).toEqual([
      'gamepad:0',
      'gamepad:1'
    ]);
    expect(of('disconnected')).toEqual([['disconnected', 'gamepad:0', 1_000_000]]);
    source.stop();
    expect(of('disconnected')).toEqual([
      ['disconnected', 'gamepad:0', 1_000_000],
      ['disconnected', 'gamepad:1', 1_010_000]
    ]);
  });

  it('finds pads connected before it started, and takes their event as the same connection', () => {
    slots[2] = pad(2);
    const source = new GamepadSource();
    source.start(sink);
    gamepadEvent('gamepadconnected', slots[2]);
    expect(of('connected')).toHaveLength(1);
    expect(of('disconnected')).toHaveLength(0);
    source.stop();
  });

  it('notices a pad gone from its slot without an event', () => {
    const source = new GamepadSource();
    source.start(sink);
    slots[0] = pad(0);
    frame();
    slots[0] = null;
    frame();
    expect(of('disconnected')).toEqual([['disconnected', 'gamepad:0', 1_020_000]]);
    source.stop();
  });

  it('reads every frame while it measures them, then looks for a pad ten times a second', () => {
    const source = new GamepadSource();
    source.start(sink);
    // The 33rd frame completes the measure, and the one after looks by a timer.
    for (let i = 0; i < 33; i++) frame(16);
    expect(frames).toHaveLength(1);
    frame(16);
    expect(frames).toHaveLength(0);
    expect([...timers.values()].map(({ ms }) => ms)).toEqual([100]);
    // A pad shown before its event, as Chrome shows one, is found by the next look, and read
    // every frame from then on.
    slots[0] = pad(0);
    look();
    expect(of('connected')).toHaveLength(1);
    expect(frames).toHaveLength(1);
    expect(timers.size).toBe(0);
    // Once the last pad is gone, it looks by a timer again.
    slots[0] = null;
    frame();
    frame();
    expect(of('disconnected')).toHaveLength(1);
    expect(frames).toHaveLength(0);
    expect(timers.size).toBe(1);
    source.stop();
    expect(timers.size).toBe(0);
  });

  it('reads every frame as soon as a pad connects between looks', () => {
    const source = new GamepadSource();
    source.start(sink);
    measureFrames();
    expect(frames).toHaveLength(0);
    slots[0] = pad(0);
    gamepadEvent('gamepadconnected', slots[0]);
    expect(timers.size).toBe(0);
    expect(frames).toHaveLength(1);
    slots[0].buttons[0] = { pressed: true, value: 1 };
    frame();
    expect(of('input')).toEqual([
      ['input', { device: 'gamepad:0', firstChange: 0, buttons: [[1_554_000, 0, 1]], axes: [] }]
    ]);
    source.stop();
  });

  it('looks for no pad while the page is hidden, as frames stop then', () => {
    const source = new GamepadSource();
    source.start(sink);
    measureFrames();
    doc.visibilityState = 'hidden';
    doc.dispatchEvent(new Event('visibilitychange'));
    slots[0] = pad(0);
    look(1000);
    expect(of('connected')).toHaveLength(0);
    expect(timers.size).toBe(1);
    doc.visibilityState = 'visible';
    doc.dispatchEvent(new Event('visibilitychange'));
    look();
    expect(of('connected')).toHaveLength(1);
    expect(of('gap')).toEqual([]);
    source.stop();
  });

  it('numbers every control of a pad without the standard layout', () => {
    const source = new GamepadSource();
    source.start(sink);
    slots[0] = pad(0, {
      id: 'USB Joystick (Vendor: 0079 Product: 0006)',
      mapping: '',
      buttons: [0, 1, 2].map(() => ({ pressed: false, value: 0 })),
      axes: [0, 0, 0, 0, 0]
    });
    gamepadEvent('gamepadconnected', slots[0]);
    const info = of('connected')[0][1] as { buttons: { id: string }[]; axes: { id: string }[] };
    expect(info.buttons.map((b) => b.id)).toEqual(['button0', 'button1', 'button2']);
    expect(info.axes.map((a) => a.id)).toEqual(['axis0', 'axis1', 'axis2', 'axis3', 'axis4']);
    source.stop();
  });

  /** A headset as Chrome and Edge on Windows list it, for its volume and mute keys. */
  const headset = (index: number) =>
    pad(index, {
      id: 'HyperX Cloud III Wireless (Vendor: 03f0 Product: 05b7)',
      mapping: '',
      buttons: Array.from({ length: 7 }, () => ({ pressed: false, value: 0 })),
      axes: []
    });

  it('sets aside a headset the browser lists as a gamepad, and reads the pad beside it', () => {
    const source = new GamepadSource();
    source.start(sink);
    slots[0] = headset(0);
    gamepadEvent('gamepadconnected', slots[0]);
    // Found again by every read, and still set aside, a key of its pressed or not.
    frame();
    slots[0] = { ...headset(0), timestamp: 2 };
    slots[0].buttons[0] = { pressed: true, value: 1 };
    frame();
    expect(calls).toEqual([['status', 'gamepad', 'live']]);

    slots[1] = pad(1);
    gamepadEvent('gamepadconnected', slots[1]);
    frame();
    expect(of('connected').map(([, device]) => (device as DeviceInfo).name)).toEqual([
      'Wireless Controller'
    ]);
    // Unplugged, it was never there.
    slots[0] = null;
    gamepadEvent('gamepaddisconnected', headset(0));
    frame();
    expect(of('disconnected')).toEqual([]);
    source.stop();
  });

  /** A generic pad as Chrome on Windows gives it: 12 buttons, and ten axes by their usages, X, Y
   * and Z, a trigger resting at -1, then Rz, and its hat on 9, at rest past 1. */
  const generic = (hat: number) =>
    pad(0, {
      id: 'USB Gamepad (Vendor: abcd Product: 1234)',
      mapping: '',
      buttons: Array.from({ length: 12 }, () => ({ pressed: false, value: 0 })),
      axes: [0.0039, 0.0039, -1, 0, 0, 0.0039, 0, 0, 0, hat]
    });
  /** A hat's value at each of its eight positions, clockwise from up, as Chrome gives it. */
  const position = (p: number) => Math.fround(-1 + (p * 2) / 7);
  /** A source started, with gamepad-shape.ts come, as it comes once the source has started. */
  const started = async () => {
    const source = new GamepadSource();
    source.start(sink);
    await vi.dynamicImportSettled();
    return source;
  };

  it('reads the hat of a pad with no standard layout as the d-pad, after its buttons', async () => {
    const source = await started();
    slots[0] = generic(23 / 7);
    gamepadEvent('gamepadconnected', slots[0]);
    const [[, info, state]] = of('connected') as [string, DeviceInfo, { axes: number[] }][];
    expect(info.buttons.slice(12)).toEqual([
      { id: 'dpad_up', raw: 'A9' },
      { id: 'dpad_right', raw: 'A9' },
      { id: 'dpad_down', raw: 'A9' },
      { id: 'dpad_left', raw: 'A9' }
    ]);
    // Its axes but the hat's, the trigger at rest at -1, where it was declared.
    expect(info.axes.map(({ id }) => id)).toEqual(Array.from({ length: 9 }, (_, i) => `axis${i}`));
    expect(info.axes.map(({ center }) => center)).toEqual([0, 0, -1, 0, 0, 0, 0, 0, 0]);
    expect(state.axes).toEqual([0, 0, -1, 0, 0, 0, 0, 0, 0]);

    // Up and right, then right, then let go.
    for (const value of [position(1), position(2), 23 / 7]) {
      slots[0].axes = [...slots[0].axes];
      slots[0].axes[9] = value;
      frame();
    }
    expect(of('input').map(([, batch]) => (batch as { buttons: number[][] }).buttons)).toEqual([
      // The first snapshot's sticks, which only move the axes.
      [],
      [
        [1_010_000, 12, 1],
        [1_010_000, 13, 1]
      ],
      [[1_020_000, 12, 0]],
      [[1_030_000, 13, 0]]
    ]);
    expect(of('changed')).toEqual([]);
    source.stop();
  });

  it('declares the pad anew with its d-pad once its hat shows, as Chrome reads 0 until then', async () => {
    const source = await started();
    slots[0] = generic(0);
    gamepadEvent('gamepadconnected', slots[0]);
    const [[, connected]] = of('connected') as [string, DeviceInfo][];
    expect(connected.buttons).toHaveLength(12);
    expect(connected.axes.at(-1)?.id).toBe('axis9');

    slots[0].axes = [...slots[0].axes];
    slots[0].axes[9] = 23 / 7;
    frame();
    slots[0].axes = [...slots[0].axes];
    slots[0].axes[9] = position(4);
    frame();
    const [[, info, state]] = of('changed') as [string, DeviceInfo, { held: number[] }][];
    expect(info.buttons.slice(12).map(({ id }) => id)).toEqual([
      'dpad_up',
      'dpad_right',
      'dpad_down',
      'dpad_left'
    ]);
    expect(info.axes.map(({ id }) => id)).not.toContain('axis9');
    expect(state.held).toEqual([]);
    // Down comes after, as a press of its own.
    const last = of('input').at(-1)![1] as { buttons: number[][] };
    expect(last.buttons).toEqual([[1_020_000, 14, 1]]);
    source.stop();
  });

  it('gives a pad read before its shape could come the d-pad once it comes', async () => {
    const source = new GamepadSource();
    source.start(sink);
    slots[0] = generic(23 / 7);
    gamepadEvent('gamepadconnected', slots[0]);
    const [[, connected]] = of('connected') as [string, DeviceInfo][];
    expect(connected.axes.at(-1)?.id).toBe('axis9');
    expect(of('changed')).toEqual([]);

    await vi.dynamicImportSettled();
    const [[, info, state]] = of('changed') as [string, DeviceInfo, { axes: number[] }][];
    expect(info.buttons.slice(12).map(({ id }) => id)).toEqual([
      'dpad_up',
      'dpad_right',
      'dpad_down',
      'dpad_left'
    ]);
    expect(info.axes.map(({ id }) => id)).not.toContain('axis9');
    // Declared as the pad is now, its trigger at rest.
    expect(info.axes[2].center).toBe(-1);
    expect(state.axes.slice(0, 3)).toEqual([0.0039, 0.0039, -1]);
    source.stop();
  });

  it('leaves a standard pad as it is, whatever its axes read', async () => {
    const source = await started();
    slots[0] = pad(0, { axes: [-1, 0, 0, 23 / 7] });
    gamepadEvent('gamepadconnected', slots[0]);
    frame();
    const [[, info]] = of('connected') as [string, DeviceInfo][];
    // Its own d-pad alone, and its sticks centred.
    expect(info.buttons.filter(({ id }) => id === 'dpad_up')).toEqual([
      { id: 'dpad_up', raw: 'B12' }
    ]);
    expect(info.axes.slice(0, 4).map(({ center }) => center)).toEqual([0, 0, 0, 0]);
    expect(of('changed')).toEqual([]);
    source.stop();
  });

  describe('on Linux', () => {
    const LINUX = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/141.0.0.0';
    beforeEach(() => {
      vi.stubGlobal('navigator', { getGamepads: () => [...slots], userAgent: LINUX });
    });

    /** A generic pad as the kernel gives it: its sticks, then its hat on two axes, 4 and 5. */
    const kernel = () =>
      pad(0, {
        id: 'USB Gamepad (Vendor: abcd Product: 1234)',
        mapping: '',
        buttons: Array.from({ length: 12 }, () => ({ pressed: false, value: 0 })),
        axes: [0, 0, 0, 0, 0, 0]
      });
    const move = (axis: number, value: number) => {
      slots[0]!.axes = [...slots[0]!.axes];
      slots[0]!.axes[axis] = value;
      frame();
    };

    it("reads two axes that only go to their ends and back as the hat's, across and down", async () => {
      const source = await started();
      slots[0] = kernel();
      gamepadEvent('gamepadconnected', slots[0]);
      // Right and back, then up and back: the d-pad from then on.
      move(4, 1);
      move(4, 0);
      move(5, -1);
      expect(of('changed')).toEqual([]);
      move(5, 0);
      const [[, info]] = of('changed') as [string, DeviceInfo][];
      expect(info.buttons.slice(12)).toEqual([
        { id: 'dpad_up', raw: 'A5' },
        { id: 'dpad_right', raw: 'A4' },
        { id: 'dpad_down', raw: 'A5' },
        { id: 'dpad_left', raw: 'A4' }
      ]);
      expect(info.axes.map(({ id }) => id)).toEqual(['axis0', 'axis1', 'axis2', 'axis3']);
      move(4, -1);
      expect((of('input').at(-1)![1] as { buttons: number[][] }).buttons).toEqual([
        [1_050_000, 15, 1]
      ]);
      source.stop();
    });

    it('takes two such axes for a stick again once they read between, and for good', async () => {
      const source = await started();
      slots[0] = kernel();
      gamepadEvent('gamepadconnected', slots[0]);
      // A stick flicked so fast that two frames saw only its ends, then moved slowly.
      for (const [axis, value] of [
        [4, 1],
        [4, 0],
        [5, 1],
        [5, 0],
        [4, 0.5]
      ]) {
        move(axis, value);
      }
      const changed = of('changed') as [string, DeviceInfo][];
      expect(changed).toHaveLength(2);
      expect(changed[1][1].buttons).toHaveLength(12);
      expect(changed[1][1].axes.map(({ id }) => id)).toEqual([
        'axis0',
        'axis1',
        'axis2',
        'axis3',
        'axis4',
        'axis5'
      ]);
      // Never the hat again.
      for (const [axis, value] of [
        [4, 1],
        [4, 0],
        [5, 1],
        [5, 0]
      ]) {
        move(axis, value);
      }
      expect(of('changed')).toHaveLength(2);
      source.stop();
    });

    it('takes no axis for a hat that goes anywhere but its ends', async () => {
      const source = await started();
      slots[0] = kernel();
      gamepadEvent('gamepadconnected', slots[0]);
      // A stick pushed across, through the values between, beside an axis that goes to its end
      // and back with no other to pair with.
      for (const [axis, value] of [
        [0, 0.4],
        [0, 1],
        [0, 0],
        [1, 1],
        [1, 0]
      ]) {
        move(axis, value);
      }
      expect(of('changed')).toEqual([]);
      source.stop();
    });
  });

  it('reads two axes that only go to their ends and back as axes, away from Linux', async () => {
    const source = await started();
    slots[0] = pad(0, {
      mapping: '',
      buttons: Array.from({ length: 12 }, () => ({ pressed: false, value: 0 })),
      axes: [0, 0, 0, 0, 0, 0]
    });
    gamepadEvent('gamepadconnected', slots[0]);
    for (const [axis, value] of [
      [4, 1],
      [4, 0],
      [5, 1],
      [5, 0]
    ]) {
      slots[0].axes = [...slots[0].axes];
      slots[0].axes[axis] = value;
      frame();
    }
    expect(of('changed')).toEqual([]);
    source.stop();
  });

  const XBOX_SERIES = 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)';
  const ELITE =
    'Xbox Elite Wireless Controller Series 2 (STANDARD GAMEPAD Vendor: 045e Product: 0b22)';

  it.each([
    ['a Sony pad', DS4, 18, 'touchpad'],
    ['a Switch Pro', 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)', 18, 'misc1'],
    ['an Xbox Series pad', XBOX_SERIES, 18, 'misc1'],
    // An Elite's 17 to 20 are its paddles, not Share.
    ['an Xbox Elite pad', ELITE, 21, 'button17'],
    ['another maker', '8BitDo Pro 2 (STANDARD GAMEPAD Vendor: 2dc8 Product: 6006)', 19, 'button17'],
    ['a pad without ids', 'Some Pad (STANDARD GAMEPAD)', 19, 'button17']
  ])('names button 17 of %s by its maker, and numbers the rest', (_, id, count, button17) => {
    const source = new GamepadSource();
    source.start(sink);
    slots[0] = pad(0, {
      id,
      buttons: Array.from({ length: count }, () => ({ pressed: false, touched: false, value: 0 }))
    });
    gamepadEvent('gamepadconnected', slots[0]);
    const info = of('connected')[0][1] as { buttons: { id: string; raw: string }[] };
    expect(info.buttons.slice(info.buttons.findIndex((b) => b.raw === 'B16'))).toEqual([
      { id: 'guide', raw: 'B16' },
      { id: button17, raw: 'B17' },
      ...Array.from({ length: count - 18 }, (_, i) => ({
        id: `button${18 + i}`,
        raw: `B${18 + i}`
      }))
    ]);
    source.stop();
  });

  it('numbers button 17 of a pad without the standard layout, whoever made it', () => {
    const source = new GamepadSource();
    source.start(sink);
    slots[0] = pad(0, {
      mapping: '',
      buttons: Array.from({ length: 18 }, () => ({ pressed: false, value: 0 }))
    });
    gamepadEvent('gamepadconnected', slots[0]);
    const info = of('connected')[0][1] as { buttons: { id: string }[] };
    expect(info.buttons.at(-1)).toEqual({ id: 'button17', raw: 'B17' });
    source.stop();
  });

  it('reports what it could not see while the page was hidden', () => {
    const source = new GamepadSource();
    source.start(sink);
    slots[0] = pad(0);
    gamepadEvent('gamepadconnected', slots[0]);
    doc.visibilityState = 'hidden';
    doc.dispatchEvent(new Event('visibilitychange'));
    clock += 5000;
    doc.visibilityState = 'visible';
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(of('gap')).toEqual([
      ['gap', { device: 'gamepad:0', from: 1_000_000, to: 6_000_000, lost: 'all', cause: 'hidden' }]
    ]);
    source.stop();
  });

  it('declares the interval its frames are measured at, never less than the browser reads', () => {
    const source = new GamepadSource();
    source.start(sink);
    slots[0] = pad(0, { buttons: pad(0).buttons.map((b, i) => ({ ...b, pressed: i === 0 })) });
    gamepadEvent('gamepadconnected', slots[0]);
    const declared = () =>
      of('changed').map(([, device, state]) => [
        (device as { capabilities: { buttonChanges: { intervalUs: number } } }).capabilities
          .buttonChanges.intervalUs,
        (state as { held: number[] }).held
      ]);
    // 60 Hz is what was declared: nothing changes.
    for (let i = 0; i < 33; i++) frame(16.667);
    expect(declared()).toEqual([]);
    // A 120 Hz screen reads twice as often; the pad is declared anew as it stands.
    for (let i = 0; i < 33; i++) frame(8.333);
    expect(declared()).toEqual([[8333, [0]]]);
    // A 500 Hz one reads no more than the browser does.
    for (let i = 0; i < 33; i++) frame(2);
    expect(declared()).toEqual([
      [8333, [0]],
      [4000, [0]]
    ]);
    source.stop();
  });

  it('times a change read with a new declaration after it, though stamped before', () => {
    const source = new GamepadSource();
    source.start(sink);
    slots[0] = pad(0, { timestamp: clock });
    gamepadEvent('gamepadconnected', slots[0]);
    const press = (down: boolean, stamp: number) => {
      slots[0]!.buttons[0] = { pressed: down, value: down ? 1 : 0 };
      slots[0]!.timestamp = stamp;
    };
    // A 120 Hz screen: two changes 100 ms apart tell the unit, milliseconds.
    press(true, clock + 5);
    frame(8.333);
    for (let i = 0; i < 18; i++) frame(8.333);
    press(false, clock + 5);
    const stamped = clock + 5;
    for (let i = 0; i < 13; i++) frame(8.333);
    // Read with the poll that declares the pad anew, its 33rd, a change stamped no later than the
    // last.
    press(true, stamped);
    frame(8.333);
    const [[, , state]] = of('changed') as [string, unknown, { t: number }][];
    const last = of('input').at(-1)![1] as { buttons: number[][] };
    expect(state.t).toBe(Math.round(stamped * 1000));
    expect(last.buttons[0][0]).toBeGreaterThan(state.t);
    source.stop();
  });

  it.each([
    [
      'Firefox on macOS up to 158, which reads pads in a burst every 50 ms',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:157.0) Gecko/20100101 Firefox/157.0',
      true,
      50_000
    ],
    [
      'Firefox on macOS from 159',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:159.0) Gecko/20100101 Firefox/159.0',
      true,
      4000
    ],
    [
      'Safari, which sends pads at most 120 times a second',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15',
      false,
      8334
    ],
    [
      'WebKitGTK, which gathers them every 50 ms',
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 Epiphany/605.1.15',
      false,
      50_000
    ]
  ])('declares no shorter interval than %s', (_, userAgent, touched, intervalUs) => {
    vi.stubGlobal('navigator', { getGamepads: () => [...slots], userAgent });
    const source = new GamepadSource();
    source.start(sink);
    const buttons = pad(0).buttons.map(({ pressed, value }) =>
      touched ? { pressed, touched: false, value } : { pressed, value }
    );
    slots[0] = pad(0, { buttons });
    gamepadEvent('gamepadconnected', slots[0]);
    // A fast screen reads more often than the browser hands pads over.
    for (let i = 0; i < 33; i++) frame(4);
    const declared = [...of('connected'), ...of('changed')].map(
      ([, device]) =>
        (device as { capabilities: { buttonChanges: { intervalUs: number } } }).capabilities
          .buttonChanges.intervalUs
    );
    expect(declared.at(-1)).toBe(intervalUs);
    if (intervalUs > 16_667) expect(declared).toEqual([intervalUs]);
    source.stop();
  });

  it("times a change by the pad's timestamp once its unit is told", () => {
    const source = new GamepadSource();
    source.start(sink);
    slots[0] = pad(0, { timestamp: clock });
    gamepadEvent('gamepadconnected', slots[0]);
    // Chrome's stamp: when the browser's poll found the change, 6 ms before this frame.
    const press = (down: boolean) => {
      slots[0]!.buttons[0] = { pressed: down, value: down ? 1 : 0 };
      slots[0]!.timestamp = clock + 4;
      frame();
    };
    press(true);
    for (let i = 0; i < 10; i++) frame();
    press(false);
    const times = of('input').map(([, batch]) => (batch as { buttons: number[][] }).buttons[0][0]);
    // The first is timed by its poll, while one stamp alone cannot tell the unit.
    expect(times).toEqual([1_010_000, 1_114_000]);
    source.stop();
  });

  it("reads a snapshot's buttons and axes once, as Safari makes them afresh each time", () => {
    const source = new GamepadSource();
    source.start(sink);
    const real = pad(0);
    const reads = { buttons: 0, axes: 0 };
    // Safari's Gamepad: each read of buttons or axes builds a new array.
    const safari = {
      ...real,
      get buttons() {
        reads.buttons++;
        return real.buttons.map((b) => ({ ...b }));
      },
      get axes() {
        reads.axes++;
        return [...real.axes];
      }
    };
    slots[0] = safari as unknown as FakePad;
    gamepadEvent('gamepadconnected', slots[0]);
    // Once each on a frame with a change, and on one without.
    for (const change of [true, false]) {
      reads.buttons = reads.axes = 0;
      if (change) real.buttons[0] = { pressed: true, value: 1 };
      frame();
      expect(reads).toEqual({ buttons: 1, axes: 1 });
    }
    expect(of('input')).toHaveLength(1);
    source.stop();
  });

  it('keeps the last value of an axis that reads as no number', () => {
    const source = new GamepadSource();
    source.start(sink);
    slots[0] = pad(0);
    gamepadEvent('gamepadconnected', slots[0]);
    slots[0].axes[0] = 0.25;
    frame();
    slots[0].axes[0] = Number.NaN;
    frame();
    frame();
    slots[0].axes[0] = 0.5;
    frame();
    const rows = of('input').flatMap(([, batch]) => (batch as { axes: number[][] }).axes);
    expect(rows.map((row) => row[1])).toEqual([0.25, 0.5]);
    source.stop();
  });

  it('takes another pad of the same name in a slot, with no event, as a new connection', () => {
    const source = new GamepadSource();
    source.start(sink);
    slots[0] = pad(0);
    gamepadEvent('gamepadconnected', slots[0]);
    // The same id, but 18 buttons: another pad, as Chrome can swap one in without an event.
    slots[0] = pad(0, { buttons: pad(0).buttons.concat({ pressed: false, value: 0 }) });
    frame();
    expect(of('disconnected')).toEqual([['disconnected', 'gamepad:0', 1_010_000]]);
    expect(of('connected').map((call) => (call[1] as { id: string }).id)).toEqual([
      'gamepad:0',
      'gamepad:1'
    ]);
    source.stop();
  });

  it.each([
    ['Safari', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', 'Example'],
    ['WebKitGTK', 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15', 'Example Gamepad']
  ])("names a pad as %s's WebKit writes its id", (_, userAgent, name) => {
    vi.stubGlobal('navigator', { getGamepads: () => [...slots], userAgent });
    const source = new GamepadSource();
    source.start(sink);
    // WebKit's buttons, without `touched`.
    const buttons = pad(0).buttons.map(({ pressed, value }) => ({ pressed, value }));
    slots[0] = pad(0, { id: 'Example Gamepad', buttons });
    gamepadEvent('gamepadconnected', slots[0]);
    expect((of('connected')[0][1] as { name: string }).name).toBe(name);
    source.stop();
  });

  it.each([
    [
      'Chrome on Android',
      'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36',
      'south'
    ],
    [
      'Chrome on Linux',
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
      'button0'
    ]
  ])(
    'names the buttons of a pad %s gives no standard layout by its order there',
    (_, userAgent, first) => {
      vi.stubGlobal('navigator', { getGamepads: () => [...slots], userAgent });
      const source = new GamepadSource();
      source.start(sink);
      slots[0] = pad(0, { id: 'GameSir-X5 Lite', mapping: '' });
      gamepadEvent('gamepadconnected', slots[0]);
      const info = of('connected')[0][1] as DeviceInfo;
      expect(info.buttons[0].id).toBe(first);
      // What the browser said stays as it said it.
      expect(info.reported?.mapping).toBe('');
      source.stop();
    }
  );

  it("ignores Safari's second gamepadconnected for a pad it already reads", () => {
    const source = new GamepadSource();
    source.start(sink);
    slots[0] = pad(0);
    gamepadEvent('gamepadconnected', slots[0]);
    frame();
    // Safari's live object: the very one the last poll read.
    gamepadEvent('gamepadconnected', slots[0]);
    expect(of('connected')).toHaveLength(1);
    expect(of('disconnected')).toEqual([]);
    source.stop();
  });

  it('answers whether a pad can rumble at once when it connects between frames', () => {
    const source = new GamepadSource();
    source.start(sink);
    frame();
    // The press that reveals a pad comes in its own task, before the next frame.
    const actuator = { effects: ['dual-rumble'], playEffect: async () => 'complete' };
    slots[0] = Object.assign(pad(0), { vibrationActuator: actuator });
    gamepadEvent('gamepadconnected', slots[0]);
    expect(source.canVibrate('gamepad:0')).toBe(true);
    source.stop();
  });

  it('answers whether a pad can rumble from the last poll, never asking the browser', () => {
    const source = new GamepadSource();
    source.start(sink);
    const actuator = { effects: ['dual-rumble'], playEffect: async () => 'complete' };
    slots[0] = Object.assign(pad(0), { vibrationActuator: actuator });
    gamepadEvent('gamepadconnected', slots[0]);
    frame();
    // Chrome can fire gamepadconnected inside getGamepads(), which a reactive read must not do.
    const asked = vi.fn(() => slots);
    vi.stubGlobal('navigator', { getGamepads: asked });
    expect(source.canVibrate('gamepad:0')).toBe(true);
    expect(asked).not.toHaveBeenCalled();
    source.stop();
  });

  it('counts the time WebKit kept input from a page out of front as a gap', () => {
    let focused = true;
    Object.assign(doc, { hasFocus: () => focused });
    const source = new GamepadSource();
    source.start(sink);
    // WebKit's pad: its buttons have no `touched`.
    slots[0] = pad(0, {
      buttons: pad(0).buttons.map(({ pressed, value }) => ({ pressed, value }))
    });
    slots[0].buttons[0] = { pressed: true, value: 1 };
    gamepadEvent('gamepadconnected', slots[0]);
    frame();
    // Another window in front: the snapshot freezes, button 0 still held.
    focused = false;
    win.dispatchEvent(new Event('blur'));
    for (let i = 0; i < 5; i++) frame();
    focused = true;
    win.dispatchEvent(new Event('focus'));
    expect(of('gap')).toEqual([
      [
        'gap',
        { device: 'gamepad:0', from: 1_010_000, to: 1_060_000, lost: 'all', cause: 'unfocused' }
      ]
    ]);
    source.stop();
  });

  it('counts a WebKit page hidden while out of front as hidden, until it is back in front', () => {
    let focused = true;
    Object.assign(doc, { hasFocus: () => focused });
    const source = new GamepadSource();
    source.start(sink);
    slots[0] = pad(0, {
      buttons: pad(0).buttons.map(({ pressed, value }) => ({ pressed, value }))
    });
    gamepadEvent('gamepadconnected', slots[0]);
    focused = false;
    win.dispatchEvent(new Event('blur'));
    doc.visibilityState = 'hidden';
    doc.dispatchEvent(new Event('visibilitychange'));
    clock += 5000;
    // Shown again, but its window still not in front: input still does not reach it.
    doc.visibilityState = 'visible';
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(of('gap')).toEqual([]);
    clock += 1000;
    focused = true;
    win.dispatchEvent(new Event('focus'));
    expect(of('gap')).toEqual([
      ['gap', { device: 'gamepad:0', from: 1_000_000, to: 7_000_000, lost: 'all', cause: 'hidden' }]
    ]);
    source.stop();
  });

  it('counts no gap for a page out of focus in other browsers, which keep reading', () => {
    let focused = true;
    Object.assign(doc, { hasFocus: () => focused });
    const source = new GamepadSource();
    source.start(sink);
    slots[0] = pad(0);
    gamepadEvent('gamepadconnected', slots[0]);
    focused = false;
    win.dispatchEvent(new Event('blur'));
    // Read while out of front, as Chrome and Firefox do.
    slots[0].buttons[0] = { pressed: true, touched: true, value: 1 };
    frame();
    focused = true;
    win.dispatchEvent(new Event('focus'));
    expect(of('gap')).toEqual([]);
    expect(of('input')).toHaveLength(1);
    source.stop();
  });

  it('counts a rumble cut short by its own next one as played, and none other', async () => {
    const source = new GamepadSource();
    source.start(sink);
    const results: ((result: string) => void)[] = [];
    const actuator = {
      effects: ['dual-rumble'],
      playEffect: () => new Promise<string>((done) => results.push(done))
    };
    slots[0] = Object.assign(pad(0), { vibrationActuator: actuator });
    gamepadEvent('gamepadconnected', slots[0]);
    frame();
    // Cut short by another page, or by haptics that failed to start, as Safari says: not played,
    // but the pad can still be asked again.
    const alone = source.vibrate('gamepad:0', 0.8, 0.8, 500);
    results.shift()!('preempted');
    expect(await alone).toBe(false);
    expect(source.canVibrate('gamepad:0')).toBe(true);
    // Cut short by padbench's own next rumble: played.
    const first = source.vibrate('gamepad:0', 0.8, 0.8, 500);
    const second = source.vibrate('gamepad:0', 0.8, 0.8, 500);
    results.shift()!('preempted');
    results.shift()!('complete');
    expect(await first).toBe(true);
    expect(await second).toBe(true);
    source.stop();
  });

  it('rumbles each motor as asked, the strong and the weak each from 0 to 1', async () => {
    const source = new GamepadSource();
    source.start(sink);
    const played: unknown[][] = [];
    const actuator = {
      effects: ['dual-rumble'],
      playEffect: async (...effect: unknown[]) => {
        played.push(effect);
        return 'complete';
      }
    };
    slots[0] = Object.assign(pad(0), { vibrationActuator: actuator });
    gamepadEvent('gamepadconnected', slots[0]);
    frame();
    expect(await source.vibrate('gamepad:0', 0.8, 0, 500)).toBe(true);
    expect(await source.vibrate('gamepad:0', 0, 1.5, 250)).toBe(true);
    expect(played).toEqual([
      ['dual-rumble', { duration: 500, startDelay: 0, strongMagnitude: 0.8, weakMagnitude: 0 }],
      ['dual-rumble', { duration: 250, startDelay: 0, strongMagnitude: 0, weakMagnitude: 1 }]
    ]);
    source.stop();
  });

  it("rumbles an Xbox pad's trigger motors beside its grips, and a refusal of them keeps the grips", async () => {
    const source = new GamepadSource();
    source.start(sink);
    const played: unknown[][] = [];
    const actuator = {
      effects: ['dual-rumble', 'trigger-rumble'],
      playEffect: async (...effect: unknown[]) => {
        played.push(effect);
        return effect[0] === 'trigger-rumble' && played.length > 1 ? 'not-supported' : 'complete';
      }
    };
    slots[0] = Object.assign(pad(0), { vibrationActuator: actuator });
    gamepadEvent('gamepadconnected', slots[0]);
    frame();
    expect(source.listsTriggerRumble('gamepad:0')).toBe(true);
    expect(source.canRumbleTriggers('gamepad:0')).toBe(true);
    expect(await source.vibrate('gamepad:0', 0, 0, 1000, { left: 0.5, right: 2 })).toBe(true);
    expect(played).toEqual([
      [
        'trigger-rumble',
        {
          duration: 1000,
          startDelay: 0,
          strongMagnitude: 0,
          weakMagnitude: 0,
          leftTrigger: 0.5,
          rightTrigger: 1
        }
      ]
    ]);
    // Refused once, the trigger motors are not asked again, and the grips still are.
    expect(await source.vibrate('gamepad:0', 0, 0, 1000, { left: 0, right: 0.5 })).toBe(false);
    expect(source.canRumbleTriggers('gamepad:0')).toBe(false);
    expect(source.listsTriggerRumble('gamepad:0')).toBe(true);
    expect(await source.vibrate('gamepad:0', 0, 0, 1000, { left: 0, right: 0.5 })).toBe(false);
    expect(source.canVibrate('gamepad:0')).toBe(true);
    expect(await source.vibrate('gamepad:0', 0.5, 0, 1000)).toBe(true);
    expect(played).toHaveLength(3);
    source.stop();
  });

  const DUALSHOCK_4 = 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 05c4)';
  const DUALSENSE = 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)';

  it.each([
    ['a DualShock 4 in Chrome on Windows', DUALSHOCK_4, 'Windows NT 10.0', true],
    ['a DualShock 4 elsewhere', DUALSHOCK_4, 'Macintosh', false],
    ['a DualSense in Chrome on Windows', DUALSENSE, 'Windows NT 10.0', false]
  ])('may switch %s to its full report by rumbling it, until it has', async (_, id, os, maybe) => {
    vi.stubGlobal('navigator', { getGamepads: () => slots, userAgent: `Mozilla/5.0 (${os})` });
    const source = new GamepadSource();
    source.start(sink);
    const actuator = { effects: ['dual-rumble'], playEffect: async () => 'complete' };
    slots[0] = Object.assign(pad(0, { id }), { vibrationActuator: actuator });
    gamepadEvent('gamepadconnected', slots[0]);
    frame();
    expect(source.mayHaveToSwitch('gamepad:0')).toBe(maybe);
    await source.vibrate('gamepad:0', 0.8, 0.8, 500);
    expect(source.mayHaveToSwitch('gamepad:0')).toBe(false);
    source.stop();
  });

  it('is unavailable without the Gamepad API', () => {
    vi.stubGlobal('navigator', {});
    new GamepadSource().start(sink);
    expect(calls).toEqual([['status', 'gamepad', 'unavailable']]);
  });
});

describe('isController', () => {
  const listed = (mapping: string, buttons: number, axes: number) =>
    isController({ mapping, buttons: { length: buttons }, axes: { length: axes } });

  it('is no headset, microphone or dongle, listed for its seven keys alone', () => {
    expect(listed('', 7, 0)).toBe(false);
  });

  it('is anything with an axis, another count of keys than a headset has, or the standard layout', () => {
    // A pad the browser numbers, and one with a single axis.
    expect(listed('', 12, 10)).toBe(true);
    expect(listed('', 7, 1)).toBe(true);
    // A board, a button box or a pedal with no axes.
    expect(listed('', 3, 0)).toBe(true);
    expect(listed('', 6, 0)).toBe(true);
    expect(listed('', 8, 0)).toBe(true);
    expect(listed('', 32, 0)).toBe(true);
    // Whatever a browser gives the standard layout.
    expect(listed('standard', 7, 0)).toBe(true);
    expect(listed('standard', 17, 4)).toBe(true);
  });
});

describe('button17ByMaker', () => {
  const SONY = 0x054c;
  const MICROSOFT = 0x045e;

  /** What the source declares of a pad `Gamepad.id` names `id`, with `count` buttons. */
  function declared(id: string, count = 18, mapping = 'standard'): DeviceInfo {
    const source = new GamepadSource();
    source.start(sink);
    slots[0] = pad(0, {
      id,
      mapping,
      buttons: Array.from({ length: count }, () => ({ pressed: false, touched: false, value: 0 }))
    });
    gamepadEvent('gamepadconnected', slots[0]);
    source.stop();
    return of('connected').at(-1)![1] as DeviceInfo;
  }

  it("names button 17 of a pad Chrome on a Mac gives no ids by its model's maker", () => {
    const dualSense = declared('DualSense Wireless Controller (STANDARD GAMEPAD)');
    expect(dualSense.buttons.at(-1)).toEqual({ id: 'button17', raw: 'B17' });
    const map = button17ByMaker(dualSense, SONY);
    expect(map).toEqual({ map: { touchpad: 'button17' } });
    expect(nameControls(dualSense, map!)?.buttons.at(-1)).toEqual({ id: 'touchpad', raw: 'B17' });

    const xbox = declared('Xbox Wireless Controller (STANDARD GAMEPAD)');
    expect(button17ByMaker(xbox, MICROSOFT)).toEqual({ map: { misc1: 'button17' } });
  });

  it('names none where its maker is not known, nor an Elite pad’s, whose 17 is a paddle', () => {
    const pad = declared('Some Pad (STANDARD GAMEPAD)');
    expect(button17ByMaker(pad, undefined)).toBeUndefined();
    expect(button17ByMaker(pad, 0x2dc8)).toBeUndefined();
    const elite = declared('Xbox Elite Wireless Controller Series 2 (STANDARD GAMEPAD)', 21);
    expect(button17ByMaker(elite, MICROSOFT)).toBeUndefined();
  });

  it('leaves a pad with ids, with no button 17 or without the standard layout to its source', () => {
    expect(button17ByMaker(declared(DS4), SONY)).toBeUndefined();
    expect(button17ByMaker(declared('DualSense Wireless Controller', 17), SONY)).toBeUndefined();
    expect(button17ByMaker(declared('Some Pad', 18, ''), SONY)).toBeUndefined();
  });
});

describe('gamepadLayout', () => {
  const standard = { mapping: 'standard', buttons: pad(0).buttons, axes: [0, 0, 0, 0] } as const;
  const face = (byLabel: boolean) =>
    gamepadLayout(standard as unknown as Gamepad, undefined, byLabel)
      .buttons.slice(0, 4)
      .map((button) => button.id);

  it('names the face buttons by where they sit, as the standard layout has them', () => {
    expect(face(false)).toEqual(['south', 'east', 'west', 'north']);
  });

  it("names them by their labels' places where the browser hands them on by label", () => {
    // A, which sits east, comes first, then B, X and Y.
    expect(face(true)).toEqual(['east', 'south', 'north', 'west']);
  });

  it("takes the pads Apple's WebKit names Pro Controller as handed on by label, there alone", () => {
    expect(faceByLabel('apple', 'Pro Controller')).toBe(true);
    expect(faceByLabel('gtk', 'Pro Controller')).toBe(false);
    expect(faceByLabel(undefined, 'Pro Controller')).toBe(false);
    expect(faceByLabel('apple', 'DualSense Wireless Controller')).toBe(false);
    expect(faceByLabel('apple', undefined)).toBe(false);
  });

  it('names a pad with no standard layout as a standard one where the browser orders it so', () => {
    // As Chromium on Android gives a pad it does not know: its Home at 16, and an axis of its own
    // after the sticks.
    const unsaid = { mapping: '', buttons: pad(0).buttons, axes: [0, 0, 0, 0, 0] };
    const ordered = gamepadLayout(unsaid as unknown as Gamepad, undefined, false, true);
    expect(ordered.buttons.map(({ id }) => id)).toEqual([
      'south',
      'east',
      'west',
      'north',
      'left_shoulder',
      'right_shoulder',
      'back',
      'start',
      'left_stick',
      'right_stick',
      'dpad_up',
      'dpad_down',
      'dpad_left',
      'dpad_right',
      'guide'
    ]);
    expect(ordered.axes.map(({ id, raw }) => `${id} ${raw}`)).toEqual([
      'leftx A0',
      'lefty A1',
      'rightx A2',
      'righty A3',
      'left_trigger B6',
      'right_trigger B7',
      'axis4 A4'
    ]);
    // A pad with no Home has 16 buttons, the d-pad last.
    const noHome = { ...unsaid, buttons: pad(0).buttons.slice(0, 16) };
    const buttons = gamepadLayout(noHome as unknown as Gamepad, undefined, false, true).buttons;
    expect(buttons.at(-1)?.id).toBe('dpad_right');
    // Elsewhere the same pad is only numbered.
    const numbered = gamepadLayout(unsaid as unknown as Gamepad);
    expect(numbered.buttons.every(({ id }) => id.startsWith('button'))).toBe(true);
    expect(numbered.axes.every(({ id }) => id.startsWith('axis'))).toBe(true);
  });
});

describe('PadShape', () => {
  const unsaid = {
    mapping: '',
    buttons: pad(0).buttons.slice(0, 12),
    axes: Array.from({ length: 10 }, () => 0)
  } as unknown as Gamepad;
  const base = gamepadLayout(unsaid);

  it('lays the d-pad out from a hat on one axis, after the buttons, and leaves the axis out', () => {
    const shape = new PadShape(base, [0, 0, -1, 0, 0, 0, 0, 0, 0, 23 / 7], false);
    expect(shape.hat).toEqual({ axis: 9 });
    const layout = shape.layout();
    expect(layout.buttons.slice(12).map(({ id, raw }) => `${id} ${raw}`)).toEqual([
      'dpad_up A9',
      'dpad_right A9',
      'dpad_down A9',
      'dpad_left A9'
    ]);
    expect(layout.axes.map(({ id }) => id)).not.toContain('axis9');
    // The axis that rested at -1 rests there, as a trigger does.
    expect(layout.axes[2]).toEqual({
      id: 'axis2',
      raw: 'A2',
      min: -1,
      max: 1,
      center: -1,
      inverted: false
    });
  });

  it("lays it out from a hat on two axes, each direction from its own axis's", () => {
    const shape = new PadShape(
      base,
      Array.from({ length: 10 }, () => 0),
      true
    );
    shape.hat = { x: 6, y: 7 };
    const layout = shape.layout();
    expect(layout.buttons.slice(12).map(({ id, raw }) => `${id} ${raw}`)).toEqual([
      'dpad_up A7',
      'dpad_right A6',
      'dpad_down A7',
      'dpad_left A6'
    ]);
    expect(layout.axes.map(({ id }) => id)).toEqual([
      'axis0',
      'axis1',
      'axis2',
      'axis3',
      'axis4',
      'axis5',
      'axis8',
      'axis9'
    ]);
    expect(layout.axisSources).toEqual([0, 1, 2, 3, 4, 5, 8, 9]);
  });
});

describe('hatDirections', () => {
  const [UP, RIGHT, DOWN, LEFT] = [1, 2, 4, 8];

  it("reads a hat's eight positions on one axis, clockwise from up, as Chromium does", () => {
    const positions = Array.from({ length: 8 }, (_, p) => Math.fround(-1 + (p * 2) / 7));
    expect(positions.map(hatDirections)).toEqual([
      UP,
      UP | RIGHT,
      RIGHT,
      RIGHT | DOWN,
      DOWN,
      DOWN | LEFT,
      LEFT,
      UP | LEFT
    ]);
  });

  it('holds nothing at rest, past either end, nor at 0, as Chrome reads before a first report', () => {
    for (const value of [9 / 7, 23 / 7, -9 / 7, 0, NaN]) expect(hatDirections(value)).toBe(0);
  });
});

describe('hatOnTwoAxes', () => {
  it('holds on Linux and ChromeOS, whatever the browser', () => {
    for (const agent of [
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0',
      'Mozilla/5.0 (X11; Linux x86_64; rv:143.0) Gecko/20100101 Firefox/143.0',
      'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 Chrome/141.0.0.0'
    ]) {
      expect(hatOnTwoAxes(agent), agent).toBe(true);
    }
  });

  it('holds nowhere else, Android included', () => {
    for (const agent of [
      'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 Chrome/141.0.0.0 Mobile Safari/537.36',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/141.0.0.0',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:143.0) Gecko/20100101 Firefox/143.0'
    ]) {
      expect(hatOnTwoAxes(agent), agent).toBe(false);
    }
  });
});

describe('ordersAsStandard', () => {
  const CHROME = '(KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36';

  it('holds in Chrome and the browsers built on Chromium on Android', () => {
    for (const agent of [
      `Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 ${CHROME}`,
      'Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) ' +
        'SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36',
      `Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 ${CHROME} EdgA/141.0.0.0`
    ]) {
      expect(ordersAsStandard(agent), agent).toBe(true);
    }
  });

  it('holds nowhere else, Firefox on Android included', () => {
    for (const agent of [
      'Mozilla/5.0 (Android 14; Mobile; rv:143.0) Gecko/143.0 Firefox/143.0',
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
      'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ' +
        'CriOS/141.0.0.0 Mobile/15E148 Safari/604.1'
    ]) {
      expect(ordersAsStandard(agent), agent).toBe(false);
    }
  });
});

describe('numberingOf', () => {
  const CHROME = '(KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';
  const FIREFOX = 'Gecko/20100101 Firefox/143.0';
  const AGENTS = {
    windows: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ${CHROME}`,
    edge: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ${CHROME} Edg/141.0.0.0`,
    mac: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 ${CHROME}`,
    linux: `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 ${CHROME}`,
    chromeOs: `Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 ${CHROME}`,
    android: `Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 ${CHROME}`,
    firefoxWindows: `Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:143.0) ${FIREFOX}`,
    firefoxMac: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:143.0) ${FIREFOX}`,
    firefoxLinux: `Mozilla/5.0 (X11; Linux x86_64; rv:143.0) ${FIREFOX}`,
    firefoxAndroid: 'Mozilla/5.0 (Android 14; Mobile; rv:143.0) Gecko/143.0 Firefox/143.0',
    safari:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) ' +
      'Version/26.0 Safari/605.1.15'
  };
  /** A pad the Gamepad API gives `mapping`, as the source reports it. */
  const read = (mapping: string): Pick<DeviceInfo, 'source' | 'reported'> => ({
    source: 'gamepad',
    reported: {
      id: 'If_Hid (Vendor: 057e Product: 2069)',
      mapping,
      buttons: 21,
      axes: 6,
      xinput: false
    }
  });

  it("is padbench's own for a pad with no standard layout in Chromium on Windows and macOS", () => {
    for (const agent of [AGENTS.windows, AGENTS.edge, AGENTS.mac]) {
      expect(numberingOf(read(''), agent), agent).toBe('hid');
    }
  });

  it("is padbench's own in Firefox on Windows, and Firefox's own on the Mac", () => {
    expect(numberingOf(read(''), AGENTS.firefoxWindows)).toBe('hid');
    expect(numberingOf(read(''), AGENTS.firefoxMac)).toBe('firefox-mac');
  });

  it('is none padbench knows on Linux, ChromeOS and Android, or in Safari', () => {
    for (const agent of [
      AGENTS.linux,
      AGENTS.chromeOs,
      AGENTS.android,
      AGENTS.firefoxLinux,
      AGENTS.firefoxAndroid,
      AGENTS.safari
    ]) {
      expect(numberingOf(read(''), agent), agent).toBeUndefined();
    }
  });

  it('leaves a standard pad, and a pad another source reads, to their own names', () => {
    expect(numberingOf(read('standard'), AGENTS.windows)).toBeUndefined();
    expect(numberingOf(read('standard'), AGENTS.firefoxMac)).toBeUndefined();
    expect(numberingOf({ source: 'webhid' }, AGENTS.windows)).toBeUndefined();
  });
});

describe('parseGamepadId', () => {
  it.each([
    [DS4, { name: 'Wireless Controller', vendor: 0x054c, product: 0x0ce6 }],
    [
      'USB Joystick (Vendor: 0079 Product: 0006)',
      { name: 'USB Joystick', vendor: 0x0079, product: 0x0006 }
    ],
    ['Xbox 360 Controller (XInput STANDARD GAMEPAD)', { xinput: true }],
    ['Xbox 360 Controller (XInput STANDARD ARCADE_STICK)', { xinput: true }],
    ['Xbox 360 Controller (XInput STANDARD <UNKNOWN>)', { xinput: true }],
    // Chrome and Edge on Windows, through Windows.Gaming.Input, for a pad their list lacks.
    ['Xbox 360 Controller for Windows (STANDARD GAMEPAD)', { xinput: true }],
    ['XBOX 360 Controller For Windows (STANDARD GAMEPAD)', { xinput: true }],
    // The same name in the system's language: Chinese, and a form no language has yet.
    ['支持 Windows 的 XBOX 360 手柄 (STANDARD GAMEPAD)', { xinput: true }],
    ['Manette Xbox 360 pour Windows (STANDARD GAMEPAD)', { xinput: true }],
    ['Controller (XBOX 360 For Windows) (STANDARD GAMEPAD)', { xinput: true }],
    // A pad's own name says one of the two, not both.
    ['Xbox 360 Fightstick (STANDARD GAMEPAD)', { name: 'Xbox 360 Fightstick' }],
    [
      'Xbox 360 Controller for Windows (STANDARD GAMEPAD Vendor: 045e Product: 028f)',
      { xinput: true, vendor: 0x045e, product: 0x028f }
    ],
    [
      'Unknown Gamepad (STANDARD GAMEPAD Vendor: 3537 Product: 10b7)',
      { vendor: 0x3537, product: 0x10b7 }
    ],
    ['Unknown (STANDARD GAMEPAD)', {}],
    ['xinput', { xinput: true }],
    ['beitong A1N2 XInput Gamepad Extended Gamepad', { name: 'beitong A1N2 XInput Gamepad' }],
    [
      '54c-ce6-Wireless Controller',
      { name: 'Wireless Controller', vendor: 0x054c, product: 0x0ce6 }
    ],
    [
      '054c-0ce6-DualSense Wireless Controller',
      { name: 'DualSense Wireless Controller', vendor: 0x054c, product: 0x0ce6 }
    ],
    ['Some Pad (STANDARD GAMEPAD)', { name: 'Some Pad' }],
    // Chrome on a Mac's, for a pad it reads through Apple's Game Controller framework.
    ['DualSense Wireless Controller (STANDARD GAMEPAD)', { name: 'DualSense Wireless Controller' }],
    ['Pro Controller', { name: 'Pro Controller' }],
    // Firefox's words and ids for none.
    ['054c-0ce6-Unknown Device', { vendor: 0x054c, product: 0x0ce6 }],
    ['0000-0000-Virtual Gamepad', { name: 'Virtual Gamepad' }],
    // Chrome's, cut to 127 characters: only whole ids count.
    [
      `${'A'.repeat(84)} (STANDARD GAMEPAD Vendor: 054c Product: 0c`,
      { name: 'A'.repeat(84), vendor: 0x054c }
    ],
    [`${'A'.repeat(98)} (STANDARD GAMEPAD Vendor: 05`, { name: 'A'.repeat(98) }],
    [`${'A'.repeat(111)} (STANDARD GAMEP`, { name: 'A'.repeat(111) }],
    ['', {}]
  ])('reads %j', (id, identity) => {
    expect(id.length === 127 || !id.startsWith('AAA')).toBe(true);
    expect(parseGamepadId(id)).toEqual(identity);
  });

  it.each([
    ['DualSense Wireless Controller Extended Gamepad', { name: 'DualSense Wireless Controller' }],
    ['Example Gamepad', { name: 'Example' }],
    [' Extended Gamepad', {}]
  ])("reads Safari's %j", (id, identity) => {
    expect(parseGamepadId(id, { webkit: true })).toEqual(identity);
  });
});

describe('canRumble', () => {
  const play = () => Promise.resolve('complete');

  it('goes by the effects an actuator lists, where it lists them, as Chrome does', () => {
    expect(canRumble({ type: 'dual-rumble', effects: ['dual-rumble'], playEffect: play })).toBe(
      true
    );
    expect(canRumble({ type: 'dual-rumble', effects: [], playEffect: play })).toBe(false);
  });

  it('asks an actuator that can be asked, as Safari does', () => {
    expect(canRumble({ canPlayEffectType: (t) => t === 'dual-rumble', playEffect: play })).toBe(
      true
    );
    expect(canRumble({ canPlayEffectType: () => false, playEffect: play })).toBe(false);
  });

  it('goes by the type otherwise, as older Chrome gives it', () => {
    expect(canRumble({ type: 'dual-rumble', playEffect: play })).toBe(true);
    expect(canRumble({ type: 'vibration', playEffect: play })).toBe(false);
  });

  it('refuses a pad with no actuator, or one that cannot play', () => {
    expect(canRumble(null)).toBe(false);
    expect(canRumble(undefined)).toBe(false);
    expect(canRumble({ type: 'dual-rumble' })).toBe(false);
  });
});

describe('canRumbleTriggers', () => {
  const play = () => Promise.resolve('complete');

  it('goes by the effects an actuator lists, or by asking, but never by its type alone', () => {
    expect(
      canRumbleTriggers({ effects: ['dual-rumble', 'trigger-rumble'], playEffect: play })
    ).toBe(true);
    expect(canRumbleTriggers({ effects: ['dual-rumble'], playEffect: play })).toBe(false);
    expect(
      canRumbleTriggers({ canPlayEffectType: (t) => t === 'trigger-rumble', playEffect: play })
    ).toBe(true);
    expect(canRumbleTriggers({ type: 'dual-rumble', playEffect: play })).toBe(false);
    expect(canRumbleTriggers({ effects: ['trigger-rumble'] })).toBe(false);
    expect(canRumbleTriggers(null)).toBe(false);
  });
});
