import { describe, expect, it } from 'vitest';
import type { DeviceInfo } from '$lib/input/contract';
import { drawnControls } from './drawn';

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
    // PlayStation's pad draws a touchpad; nothing draws a numbered button.
    expect(ids('pad', 'playstation')).toEqual(['south', 'left_trigger', 'touchpad']);
    expect(ids('pad', 'xbox')).toEqual(['south', 'left_trigger']);
    expect(ids('arcade', 'xbox')).toEqual(['south', 'left_trigger']);
  });
});
