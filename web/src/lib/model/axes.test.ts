import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type AxisInfo, type DeviceMessage } from '$lib/input/contract';
import { gamepadLayout } from '$lib/input/gamepad';
import { NumberPace, axisGroups, percentFormat, readoutFraction, stickCalibration } from './axes';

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

describe('stickCalibration', () => {
  const stick = (side: 'left' | 'right', flag: 'calibrated' | 'assumed' | undefined): AxisInfo[] =>
    (['x', 'y'] as const).map((axis) => ({
      ...twoSided(`${side}${axis}`),
      ...(flag && { [flag]: true })
    }));

  it('reads both sticks with the pad’s own calibration as read', () => {
    expect(
      stickCalibration([...stick('left', 'calibrated'), ...stick('right', 'calibrated')])
    ).toBe('read');
  });

  it('reads both sticks at an assumed range as unread, their figures estimates', () => {
    expect(stickCalibration([...stick('left', 'assumed'), ...stick('right', 'assumed')])).toBe(
      'unread'
    );
  });

  it('reads one stick calibrated and the other assumed as partly', () => {
    expect(stickCalibration([...stick('left', 'calibrated'), ...stick('right', 'assumed')])).toBe(
      'partly'
    );
  });

  it('counts a stick with either axis assumed as unread', () => {
    const [x, y] = stick('left', 'calibrated');
    expect(stickCalibration([x, { ...y, calibrated: undefined, assumed: true }])).toBe('unread');
  });

  it('says nothing for sticks whose range their reports fix, nor for half a stick', () => {
    expect(stickCalibration(xinput.axes)).toBeUndefined();
    expect(stickCalibration([stick('left', 'calibrated')[0]])).toBeUndefined();
    expect(stickCalibration([])).toBeUndefined();
  });

  it('goes by the sticks that say, where only one does', () => {
    expect(stickCalibration([...stick('left', 'calibrated'), ...stick('right', undefined)])).toBe(
      'read'
    );
  });
});

describe('readoutFraction', () => {
  const [leftx, lefty, , , leftTrigger] = xinput.axes;
  const browser = standardPad(6).axes;

  it("counts a stick pushed up as positive, from XInput's up-positive integers", () => {
    expect(readoutFraction(lefty, 32767, true)).toBe(1);
    expect(readoutFraction(lefty, -32768, true)).toBe(-1);
    expect(readoutFraction(leftx, 32767, false)).toBe(1);
    expect(readoutFraction(leftx, -32768, false)).toBe(-1);
  });

  it("counts a stick pushed up as positive, from the Gamepad API's up-negative fractions", () => {
    expect(readoutFraction(browser[1], -1, true)).toBe(1);
    expect(readoutFraction(browser[1], 0.5, true)).toBe(-0.5);
    expect(readoutFraction(browser[0], 0.25, false)).toBe(0.25);
  });

  it('reads a trigger from 0 at rest to 1 pulled all the way, from either source', () => {
    expect(readoutFraction(leftTrigger, 0, false)).toBe(0);
    expect(readoutFraction(leftTrigger, 255, false)).toBe(1);
    expect(readoutFraction(browser[4], 0.5, false)).toBe(0.5);
  });

  it('leaves any other axis, and half a stick, as normalizeAxis gives it', () => {
    expect(readoutFraction(browser[6], -0.5, false)).toBe(-0.5);
    expect(readoutFraction(lefty, 32767, false)).toBe(-1);
  });

  it('does not clamp a value past its range', () => {
    expect(readoutFraction(browser[0], 1.2, false)).toBeCloseTo(1.2, 10);
    expect(readoutFraction(browser[1], -1.2, true)).toBeCloseTo(1.2, 10);
  });
});

describe('percentFormat', () => {
  const percent = percentFormat('en');
  const [, lefty, , , leftTrigger] = xinput.axes;

  it('writes a percentage to a tenth', () => {
    expect(percent.format(readoutFraction(leftTrigger, 128, false))).toBe('50.2%');
    expect(percent.format(readoutFraction(lefty, 32767, true))).toBe('100%');
    expect(percent.format(-12000 / 32768)).toBe('-36.6%');
    expect(percent.format(0.18)).toBe('18%');
  });

  it('never writes −0%', () => {
    // A stick's y at rest is flipped to −0.
    expect(Object.is(readoutFraction(lefty, 0, true), -0)).toBe(true);
    expect(percent.format(readoutFraction(lefty, 0, true))).toBe('0%');
    expect(percent.format(-0)).toBe('0%');
    expect(percent.format(-0.0004)).toBe('0%');
  });

  it('writes a value past its range as more than 100%', () => {
    expect(percent.format(1.2)).toBe('120%');
    expect(percent.format(-3)).toBe('-300%');
  });
});

describe('NumberPace', () => {
  it('lets the numbers change on the first frame, then once in each tenth of a second', () => {
    const pace = new NumberPace();
    expect(pace.due(5)).toBe(true);
    expect(pace.due(99)).toBe(false);
    expect(pace.due(100)).toBe(true);
  });

  it('lets them change at most ten times a second, however fast the frames come', () => {
    const pace = new NumberPace();
    let changes = 0;
    for (let now = 0; now < 1000; now += 1000 / 144) if (pace.due(now)) changes++;
    expect(changes).toBe(10);
  });
});
