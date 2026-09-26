import { describe, expect, it } from 'vitest';
import { TRIGGER_PRESS, TRIGGER_RELEASE, type AxisInfo } from '$lib/input/contract';
import { TriggerState, triggerPressed } from './triggers';

describe('triggerPressed', () => {
  it.each([
    [false, 0, false],
    [false, TRIGGER_RELEASE, false],
    [false, (TRIGGER_RELEASE + TRIGGER_PRESS) / 2, false],
    [false, TRIGGER_PRESS, true],
    [false, 1, true],
    [true, 1, true],
    [true, (TRIGGER_RELEASE + TRIGGER_PRESS) / 2, true],
    [true, TRIGGER_RELEASE, true],
    [true, TRIGGER_RELEASE - 0.001, false],
    [true, 0, false],
    [false, NaN, false],
    [true, NaN, false]
  ])('was pressed %s, at %s of its travel: %s', (was, travel, pressed) => {
    expect(triggerPressed(was, travel)).toBe(pressed);
  });
});

// XInput's axes as the engine declares them: sticks, then triggers from 0 to 255.
const stick = (id: AxisInfo['id']): AxisInfo => ({
  id,
  raw: 'sThumb',
  min: -32768,
  max: 32767,
  center: 0,
  inverted: false
});
const trigger = (id: AxisInfo['id']): AxisInfo => ({
  id,
  raw: 'bTrigger',
  min: 0,
  max: 255,
  center: 0,
  inverted: false
});
const XINPUT = [
  stick('leftx'),
  stick('lefty'),
  stick('rightx'),
  stick('righty'),
  trigger('left_trigger'),
  trigger('right_trigger')
];

/** Raw values at 30% and 12% of a 0..255 trigger's travel: above the press point, and between
 * the two thresholds. */
const PULLED = 77;
const BETWEEN = 31;

describe('TriggerState', () => {
  it('finds the triggers among the axes, pressed or not from the state', () => {
    const triggers = new TriggerState(XINPUT, [0, 0, 0, 0, PULLED, BETWEEN]);
    expect(triggers.axes).toEqual([4, 5]);
    expect(triggers.pressed).toEqual([true, false]);
  });

  it('has no triggers on a pad without them', () => {
    const triggers = new TriggerState([stick('leftx'), trigger('axis1')], [0, 255]);
    expect(triggers.axes).toEqual([]);
    expect(triggers.sample([0, 255])).toBe(false);
  });

  it('takes every sample, with hysteresis, and says when one flipped', () => {
    const triggers = new TriggerState(XINPUT, [0, 0, 0, 0, 0, 0]);
    // An axis row: its time first.
    const row = (left: number, right = 0) => [1000, 0, 0, 0, 0, left, right];
    expect(triggers.sample(row(BETWEEN), 1)).toBe(false);
    expect(triggers.sample(row(PULLED), 1)).toBe(true);
    expect(triggers.pressed).toEqual([true, false]);
    // Down to between the thresholds: still pressed, until it falls below the release point.
    expect(triggers.sample(row(BETWEEN), 1)).toBe(false);
    expect(triggers.pressed).toEqual([true, false]);
    expect(triggers.sample(row(20, 255), 1)).toBe(true);
    expect(triggers.pressed).toEqual([false, true]);
  });

  it('keeps a trigger pressed across a new state between the thresholds', () => {
    const pulled = new TriggerState(XINPUT, [0, 0, 0, 0, PULLED, PULLED]);
    const next = new TriggerState(XINPUT, [0, 0, 0, 0, BETWEEN, 0], pulled);
    expect(next.pressed).toEqual([true, false]);
    // A trigger at rest in the earlier state is not pressed by a value between them.
    const rested = new TriggerState(XINPUT, [0, 0, 0, 0, 0, 0]);
    expect(new TriggerState(XINPUT, [0, 0, 0, 0, BETWEEN, 0], rested).pressed).toEqual([
      false,
      false
    ]);
  });

  it('reads a trigger wherever the device declares it', () => {
    const gamepadApi: AxisInfo[] = [
      { ...trigger('right_trigger'), raw: 'B7', max: 1 },
      { ...stick('leftx'), min: -1, max: 1 }
    ];
    const triggers = new TriggerState(gamepadApi, [0.5, -1]);
    expect(triggers.axes).toEqual([0]);
    expect(triggers.pressed).toEqual([true]);
    expect(triggers.sample([0.05, 1])).toBe(true);
    expect(triggers.pressed).toEqual([false]);
  });
});
