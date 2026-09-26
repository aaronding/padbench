import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { LABEL_SETS } from '$lib/model/controls';
import { LAYOUTS, shownControls } from './layouts';
import PadDrawing from './PadDrawing.svelte';

function draw(...[layout, labels]: [(typeof LAYOUTS)[number], (typeof LABEL_SETS)[number]]) {
  return render(PadDrawing, { props: { layout, labels } }).body;
}

describe('the controller drawings', () => {
  for (const layout of LAYOUTS) {
    it(`draw each control of ${layout} exactly once`, () => {
      for (const labels of LABEL_SETS) {
        const drawn = [...draw(layout, labels).matchAll(/data-control="([a-z0-9_]+)"/g)].map(
          (match) => match[1]
        );
        expect(drawn.toSorted()).toEqual([...shownControls(layout, labels)].sort());
      }
    });
  }

  it('stay out of the accessibility tree, which gets the controls table instead', () => {
    for (const layout of LAYOUTS) expect(draw(layout, 'xbox')).toContain('aria-hidden="true"');
  });

  it('draw PlayStation pads with their sticks side by side, and no other pads', () => {
    for (const labels of LABEL_SETS) {
      expect(draw('pad', labels).includes('data-control="touchpad"')).toBe(
        labels === 'playstation'
      );
    }
  });

  it('show what is printed on the controller', () => {
    expect(draw('pad', 'xbox')).toContain('>LB<');
    expect(draw('arcade', 'playstation')).toContain('>R2<');
    expect(draw('leverless', 'nintendo')).toContain('>ZL<');
  });
});
