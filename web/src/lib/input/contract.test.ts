import { describe, expect, it } from 'vitest';
import { deviceKey, normalizeAxis, type AxisInfo } from './contract';

describe('deviceKey', () => {
  it.each([
    [0x054c, 0x0ce6, 'Wireless Controller', '054c:0ce6'],
    [0x45e, 0x28e, undefined, '045e:028e'],
    [0, 0, undefined, '0000:0000'],
    [0x045e, undefined, '  Arcade Stick ', 'name:Arcade Stick'],
    [undefined, undefined, 'GP2040-CE (Generic)', 'name:GP2040-CE (Generic)'],
    [undefined, undefined, '   ', 'unknown'],
    [undefined, undefined, undefined, 'unknown']
  ])('%s, %s and %s give %s', (vendor, product, name, key) => {
    expect(deviceKey(vendor, product, name)).toBe(key);
  });
});

const axis = (min: number, max: number, center: number, inverted = false): AxisInfo => ({
  id: 'leftx',
  raw: 'A0',
  min,
  max,
  center,
  inverted
});

describe('normalizeAxis', () => {
  // XInput's sticks run from -32768 to 32767 with up positive, so lefty is inverted.
  const xinputY = axis(-32768, 32767, 0, true);
  const xinputTrigger = axis(0, 255, 0);
  const hidStick = axis(0, 255, 128);
  const gamepadApi = axis(-1, 1, 0);

  it.each([
    ['XInput lefty, pushed up', xinputY, 32767, -1],
    ['XInput lefty, pulled down', xinputY, -32768, 1],
    ['XInput lefty, at rest', xinputY, 0, 0],
    ['a trigger at rest', xinputTrigger, 0, 0],
    ['a trigger fully pressed', xinputTrigger, 255, 1],
    ['a trigger a fifth of the way', xinputTrigger, 51, 0.2],
    ['a 0..255 axis at its centre', hidStick, 128, 0],
    ['a 0..255 axis at its top', hidStick, 255, 1],
    ['a 0..255 axis at its bottom', hidStick, 0, -1],
    ['a 0..255 axis halfway up', hidStick, 128 + 127 / 2, 0.5],
    ['a 0..255 axis halfway down', hidStick, 64, -0.5],
    ['a Gamepad API axis', gamepadApi, -0.25, -0.25],
    ['a value past the range, unclamped', xinputTrigger, 510, 2]
  ])('%s', (_, info, value, expected) => {
    expect(normalizeAxis(info, value)).toBeCloseTo(expected, 10);
  });
});
