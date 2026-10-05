import { describe, expect, it } from 'vitest';
import {
  TRIGGER_PRESS,
  TRIGGER_RELEASE,
  keyboardControls,
  type AxisId,
  type AxisInfo,
  type DeviceInfo
} from '$lib/input/contract';
import { SWITCH_PRO_MODEL } from '$lib/input/hid/switchpro';
import { meteredTriggers, TriggerState, triggerClicks, triggerPressed } from './triggers';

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

describe('triggerClicks', () => {
  const trigger = (min: number, max: number, id: AxisId = 'right_trigger'): AxisInfo => ({
    id,
    raw: 'B7',
    min,
    max,
    center: min,
    inverted: false
  });
  const device = (
    source: DeviceInfo['source'],
    axes: AxisInfo[],
    vendor?: number
  ): Pick<DeviceInfo, 'source' | 'axes' | 'vendor'> => ({ source, axes, vendor });

  it("takes as clicks the triggers a source declares over one step: a Switch pad's, a map's from a button, the keyboard's", () => {
    for (const format of SWITCH_PRO_MODEL.formats) {
      const axes = [...format.axes];
      const zl = axes.findIndex((axis) => axis.id === 'left_trigger');
      expect(triggerClicks(device('webhid', axes), zl)).toBe(true);
      expect(triggerClicks(device('engine', axes), zl)).toBe(true);
      // Its sticks are no triggers.
      expect(triggerClicks(device('webhid', axes), 0)).toBe(false);
    }
    const keyboard = keyboardControls({ left_trigger: 'KeyQ', right_trigger: 'KeyE' }).axes;
    expect(triggerClicks(device('keyboard', keyboard), 1)).toBe(true);
    expect(triggerClicks(device('webhid', [trigger(0, 255)]), 0)).toBe(false);
    expect(triggerClicks(device('engine', [trigger(0, 255)]), 0)).toBe(false);
  });

  it("takes a Gamepad API pad's triggers as clicks only on a Switch pad, by its family or Nintendo's id", () => {
    const gamepad = (vendor?: number) => device('gamepad', [trigger(0, 1)], vendor);
    expect(triggerClicks(gamepad(0x057e), 0)).toBe(true);
    expect(triggerClicks(gamepad(), 0, { family: 'switch-pro' })).toBe(true);
    expect(triggerClicks(gamepad(), 0, { family: 'joy-con' })).toBe(true);
    expect(triggerClicks(gamepad(0x045e), 0)).toBe(false);
    expect(triggerClicks(gamepad(0x045e), 0, { family: 'xinput' })).toBe(false);
    // The Switch 2's GameCube controller has analog L and R.
    expect(triggerClicks(gamepad(0x057e), 0, { family: 'switch-2' })).toBe(false);
    expect(triggerClicks(gamepad(), 0)).toBe(false);
  });

  it('takes every trigger as a click on a layout that draws triggers as buttons', () => {
    for (const layout of ['fight-pad', 'arcade', 'leverless', 'leverless-keys'] as const) {
      expect(triggerClicks(device('engine', [trigger(0, 255)]), 0, { layout })).toBe(true);
    }
    expect(triggerClicks(device('engine', [trigger(0, 255)]), 0, { layout: 'pad' })).toBe(false);
  });

  it('takes nothing else as a trigger that clicks', () => {
    expect(triggerClicks(device('webhid', [trigger(0, 1, 'leftx')]), 0)).toBe(false);
    expect(triggerClicks(device('webhid', [trigger(0, 1)]), 1)).toBe(false);
  });

  it('gives a meter to each trigger that does not only click, L2 first, by its axis', () => {
    const both = [
      trigger(0, 255, 'right_trigger'),
      trigger(0, 255, 'leftx'),
      trigger(0, 255, 'left_trigger')
    ];
    expect(meteredTriggers(device('engine', both))).toEqual([
      { id: 'left_trigger', index: 2 },
      { id: 'right_trigger', index: 0 }
    ]);
    expect(meteredTriggers(device('engine', both), { layout: 'fight-pad' })).toEqual([]);
    expect(meteredTriggers(device('gamepad', [trigger(0, 1)], 0x057e))).toEqual([]);
    expect(meteredTriggers(device('webhid', [trigger(0, 1, 'leftx')]))).toEqual([]);
  });
});
