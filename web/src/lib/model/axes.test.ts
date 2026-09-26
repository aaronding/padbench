import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type AxisInfo, type DeviceMessage } from '$lib/input/contract';
import { gamepadLayout } from '$lib/input/gamepad';
import { POSITION_STEPS, axisGroups, positionStep, positionText } from './axes';

// The engine's declarations, from the samples every side's tests read.
const devices = new URL('../../../../shared/protocol/messages/devices.jsonl', import.meta.url);
const declared = readFileSync(devices, 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((line) => JSON.parse(line) as DeviceMessage)
  .filter((message) => message.type === 'device');
const xinput = declared.find((message) => message.id === 4)!;
const generic = declared.find((message) => message.id === 3)!;

const twoSided = (id: AxisInfo['id']): AxisInfo => ({
  id,
  raw: id,
  min: -1,
  max: 1,
  center: 0,
  inverted: false
});

const standardPad = (axes: number) =>
  gamepadLayout({
    mapping: 'standard',
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
    axes: new Array<number>(axes).fill(0)
  });

describe('axisGroups', () => {
  it('draws both sticks and both triggers of an XInput pad, leaving nothing else', () => {
    expect(axisGroups(xinput.axes)).toEqual({
      sticks: [
        { side: 'left', x: 0, y: 1 },
        { side: 'right', x: 2, y: 3 }
      ],
      triggers: [4, 5],
      others: []
    });
  });

  it('reads a standard pad the same, from the Gamepad API', () => {
    const { axes } = standardPad(4);
    expect(axisGroups(axes)).toEqual({
      sticks: [
        { side: 'left', x: 0, y: 1 },
        { side: 'right', x: 2, y: 3 }
      ],
      triggers: [4, 5],
      others: []
    });
  });

  it('lists the axes past a standard layout as others', () => {
    const { axes } = standardPad(6);
    expect(axes.map((axis) => axis.id)).toEqual([
      'leftx',
      'lefty',
      'rightx',
      'righty',
      'left_trigger',
      'right_trigger',
      'axis4',
      'axis5'
    ]);
    expect(axisGroups(axes).others).toEqual([6, 7]);
  });

  it('lists every axis of a pad nothing can name as others', () => {
    expect(axisGroups(generic.axes)).toEqual({ sticks: [], triggers: [], others: [0, 1] });
  });

  it('finds a stick whose axes are declared apart and out of order', () => {
    const axes = [twoSided('righty'), twoSided('axis0'), twoSided('rightx')];
    expect(axisGroups(axes)).toEqual({
      sticks: [{ side: 'right', x: 2, y: 0 }],
      triggers: [],
      others: [1]
    });
  });

  it('shows half a stick as a plain value', () => {
    const axes = [twoSided('leftx'), twoSided('rightx'), twoSided('righty')];
    expect(axisGroups(axes)).toEqual({
      sticks: [{ side: 'right', x: 1, y: 2 }],
      triggers: [],
      others: [0]
    });
  });

  it('orders the triggers left then right, whatever the device order', () => {
    const trigger = (id: AxisInfo['id']): AxisInfo => ({
      id,
      raw: id,
      min: 0,
      max: 255,
      center: 0,
      inverted: false
    });
    const axes = [trigger('right_trigger'), trigger('left_trigger')];
    expect(axisGroups(axes).triggers).toEqual([1, 0]);
  });
});

describe('positionStep', () => {
  it.each([
    [0, 0],
    [1, POSITION_STEPS],
    [-1, -POSITION_STEPS],
    [0.5, POSITION_STEPS / 2],
    [-0.25, -POSITION_STEPS / 4],
    // Past the range, as a worn stick reports: drawn at the edge.
    [1.2, POSITION_STEPS],
    [-3, -POSITION_STEPS],
    [NaN, 0]
  ])('draws %s at step %s', (value, step) => {
    expect(positionStep(value)).toBe(step);
  });

  it('rounds to the nearest step', () => {
    expect(positionStep(1 / (4 * POSITION_STEPS))).toBe(0);
    expect(positionStep(3 / (4 * POSITION_STEPS))).toBe(1);
  });

  it('keeps a trigger from filling backwards', () => {
    expect(positionStep(-0.1, 0)).toBe(0);
    expect(positionStep(0.5, 0)).toBe(POSITION_STEPS / 2);
    expect(positionStep(2, 0)).toBe(POSITION_STEPS);
  });
});

describe('positionText', () => {
  it('names every step as CSS reads a number, the same text each time', () => {
    expect(positionText(-POSITION_STEPS)).toBe('-1');
    expect(positionText(0)).toBe('0');
    expect(positionText(-0)).toBe('0');
    expect(positionText(POSITION_STEPS / 2)).toBe('0.5');
    expect(positionText(POSITION_STEPS)).toBe('1');
    expect(positionText(7)).toBe(positionText(7));
    for (let step = -POSITION_STEPS; step <= POSITION_STEPS; step++) {
      expect(Number(positionText(step))).toBeCloseTo(step / POSITION_STEPS, 10);
    }
  });
});
