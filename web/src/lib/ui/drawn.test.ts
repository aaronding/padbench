import { describe, expect, it } from 'vitest';
import type { DeviceInfo } from '$lib/input/contract';
import type { Recognition } from '$lib/model/models';
import { drawnControls, extrasOf, listsTouchpad } from './drawn';

const pad: Pick<DeviceInfo, 'buttons' | 'axes'> = {
  buttons: [
    { id: 'south', raw: 'B0' },
    { id: 'touchpad', raw: 'B17' },
    { id: 'button20', raw: 'B20' }
  ],
  axes: [{ id: 'left_trigger', raw: 'B6', min: 0, max: 1, center: 0, inverted: false }]
};

describe('drawnControls', () => {
  it('keeps the controls the drawing shows, in the screen’s order', () => {
    const ids = (layout: 'pad' | 'arcade', labels: 'xbox' | 'playstation') =>
      drawnControls(pad, layout, labels).map(({ control }) => control.id);
    // PlayStation's pad draws a touchpad, and a board the touchpad's button the device has;
    // nothing draws a numbered button.
    expect(ids('pad', 'playstation')).toEqual(['south', 'left_trigger', 'touchpad']);
    expect(ids('pad', 'xbox')).toEqual(['south', 'left_trigger']);
    expect(ids('arcade', 'xbox')).toEqual(['south', 'left_trigger', 'touchpad']);
    const untouched = { ...pad, buttons: pad.buttons.filter(({ id }) => id !== 'touchpad') };
    expect(
      drawnControls(untouched, 'arcade', 'playstation').map(({ control }) => control.id)
    ).toEqual(['south', 'left_trigger']);
  });
});

describe('extrasOf', () => {
  it("gives the extra buttons the device has, and a touchpad's button its record gives", () => {
    const buttons = [
      { id: 'south', raw: 'B0' },
      { id: 'left_paddle1', raw: 'B16' }
    ] as const;
    expect(extrasOf({ buttons: [...buttons] })).toEqual(['left_paddle1']);
    // While its source only numbers some of its buttons, any of which may be the touchpad's.
    const numbered = [...buttons, { id: 'button13', raw: 'B13' }] as const;
    expect(extrasOf({ buttons: [...numbered] }, true)).toEqual(['left_paddle1', 'touchpad']);
    // Not where its source names every button and none the touchpad's, as XInput does.
    expect(extrasOf({ buttons: [...buttons] }, true)).toEqual(['left_paddle1']);
  });
});

describe('listsTouchpad', () => {
  it("says whether the pad's record, or the one it presents as, gives it a touchpad's button", () => {
    const model = (...extras: string[]) => ({ extras }) as unknown as Recognition['model'];
    expect(listsTouchpad({ model: model('touchpad') })).toBe(true);
    expect(listsTouchpad({ presenting: model('misc1', 'touchpad') })).toBe(true);
    expect(listsTouchpad({ model: model('misc1'), presenting: model('touchpad') })).toBe(false);
    expect(listsTouchpad({})).toBe(false);
  });
});
