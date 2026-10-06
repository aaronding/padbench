import { describe, expect, it } from 'vitest';
import type { DeviceInfo } from '$lib/input/contract';
import { PadActions, PadTurn, type PadState } from './actions';

/** A pad with the given buttons and axes, at rest, which a test presses and moves. */
function pad(
  buttons: string[],
  axes: string[]
): PadState & {
  press(id: string, down: boolean): void;
  move(id: string, value: number): void;
} {
  const info = {
    id: 'pad',
    source: 'gamepad',
    buttons: buttons.map((id) => ({ id })),
    axes: axes.map((id) => ({
      id,
      raw: id,
      min: id.endsWith('trigger') ? 0 : -1,
      max: 1,
      center: id.endsWith('trigger') ? 0 : 0,
      inverted: false
    }))
  } as unknown as DeviceInfo;
  const presses = new Map<string, number>();
  const state = {
    info,
    pressed: buttons.map(() => false),
    triggers: axes.map(() => false),
    axes: axes.map(() => 0),
    stats: { presses },
    press(id: string, down: boolean) {
      const button = buttons.indexOf(id);
      if (button >= 0) state.pressed[button] = down;
      else state.triggers[axes.indexOf(id)] = down;
      if (down) presses.set(id, (presses.get(id) ?? 0) + 1);
    },
    move(id: string, value: number) {
      state.axes[axes.indexOf(id)] = value;
    }
  };
  return state;
}

const BINDINGS = {
  fire: ['right_trigger', 'right_shoulder'],
  jump: ['south'],
  pause: ['start']
} as const;

describe('a game’s actions', () => {
  it('are held while their control is, and pressed once for each press since the last read', () => {
    const state = pad(['south', 'start'], ['leftx', 'lefty', 'right_trigger']);
    const actions = new PadActions(BINDINGS);
    actions.read(state);
    expect(actions.held('jump')).toBe(false);
    state.press('south', true);
    actions.read(state);
    expect(actions.held('jump')).toBe(true);
    expect(actions.pressed('jump')).toBe(true);
    actions.read(state);
    expect(actions.pressed('jump')).toBe(false);
    // Pressed and let go between two reads: pressed, not held.
    state.press('south', false);
    state.press('south', true);
    state.press('south', false);
    actions.read(state);
    expect(actions.pressed('jump')).toBe(true);
    expect(actions.held('jump')).toBe(false);
  });

  it('take a trigger as padbench counts it pressed, or the next control the pad has', () => {
    const triggered = pad(['south'], ['right_trigger']);
    const actions = new PadActions(BINDINGS);
    actions.read(triggered);
    expect(actions.control('fire')).toBe('right_trigger');
    triggered.move('right_trigger', 0.6);
    triggered.press('right_trigger', true);
    actions.read(triggered);
    expect(actions.held('fire')).toBe(true);
    expect(actions.pull(triggered, 'fire')).toBeCloseTo(0.6);

    const shoulders = pad(['south', 'right_shoulder'], []);
    actions.read(shoulders);
    expect(actions.control('fire')).toBe('right_shoulder');
    expect(actions.control('pause')).toBeUndefined();
    shoulders.press('right_shoulder', true);
    actions.read(shoulders);
    expect(actions.held('fire')).toBe(true);
    expect(actions.pull(shoulders, 'fire')).toBe(1);
    expect(actions.held('pause')).toBe(false);
  });

  it('count no press from before they first read the pad, or before they forget', () => {
    const state = pad(['south'], []);
    state.press('south', true);
    state.press('south', false);
    const actions = new PadActions(BINDINGS);
    actions.read(state);
    expect(actions.pressed('jump')).toBe(false);
    actions.forget();
    state.press('south', true);
    actions.read(state);
    expect(actions.pressed('jump')).toBe(false);
    expect(actions.held('jump')).toBe(true);
  });

  it('count a press made just before the pad is described anew, as when its frame rate changes', () => {
    const state = pad(['start'], []);
    const actions = new PadActions(BINDINGS);
    actions.read(state);
    state.press('start', true);
    actions.read({ ...state, info: { ...state.info } });
    expect(actions.pressed('pause')).toBe(true);
    // Another pad's are its own, and none counts from before it was first read.
    state.press('start', false);
    state.press('start', true);
    actions.read({ ...state, info: { ...state.info, id: 'other' } });
    expect(actions.pressed('pause')).toBe(false);
  });

  it('read the sticks normalised, up negative, and none where the pad has no such stick', () => {
    const state = pad([], ['leftx', 'lefty']);
    const actions = new PadActions(BINDINGS);
    const push = { x: 9, y: 9 };
    state.move('leftx', 0.5);
    state.move('lefty', -1);
    actions.stick(state, 'left', push);
    expect(push).toEqual({ x: 0.5, y: -1 });
    actions.stick(state, 'right', push);
    expect(push).toEqual({ x: 0, y: 0 });
  });
});

describe("the pad's turn", () => {
  it('is none at first, then the turn since the last read, the shorter way round', () => {
    const turn = new PadTurn();
    const out = { yaw: 9, pitch: 9 };
    turn.read({ yaw: 170, pitch: 10 }, out);
    expect(out).toEqual({ yaw: 0, pitch: 0 });
    turn.read({ yaw: -175, pitch: 4 }, out);
    expect(out.yaw).toBeCloseTo((15 * Math.PI) / 180);
    expect(out.pitch).toBeCloseTo((-6 * Math.PI) / 180);
    turn.read({ yaw: 175, pitch: 4 }, out);
    expect(out.yaw).toBeCloseTo((-10 * Math.PI) / 180);
    turn.forget();
    turn.read({ yaw: 0, pitch: 0 }, out);
    expect(out).toEqual({ yaw: 0, pitch: 0 });
  });
});
