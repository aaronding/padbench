import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { LABEL_SETS } from '$lib/model/controls';
import { LAYOUTS, PADDLES, shownControls } from './layouts';
import PadDrawing from './PadDrawing.svelte';

function draw(
  ...[layout, labels, paddles]: [
    (typeof LAYOUTS)[number],
    (typeof LABEL_SETS)[number],
    (typeof PADDLES)[number][]?
  ]
) {
  return render(PadDrawing, { props: { layout, labels, paddles } }).body;
}

const drawnControls = (svg: string) =>
  [...svg.matchAll(/data-control="([a-z0-9_]+)"/g)].map((match) => match[1]);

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

  it('draw the back buttons a pad has, and only those', () => {
    for (const layout of ['pad', 'fight-pad'] as const) {
      for (const paddles of [[], ['left_paddle1', 'right_paddle1'], [...PADDLES]] as const) {
        const drawn = drawnControls(draw(layout, 'xbox', [...paddles]));
        expect(drawn.toSorted()).toEqual([...shownControls(layout, 'xbox', paddles)].sort());
      }
    }
    expect(draw('pad', 'xbox', [...PADDLES])).toContain('>P1<');
  });

  it('print a retro pad and a GameCube-style pad with their own letters, in any label set', () => {
    for (const labels of LABEL_SETS) {
      const retro = draw('retro', labels);
      for (const letter of ['A', 'B', 'C', 'X', 'Y', 'Z', 'L', 'R']) {
        expect(retro).toContain(`>${letter}<`);
      }
      const gamecube = draw('gamecube', labels);
      for (const letter of ['A', 'B', 'X', 'Y', 'Z', 'ZL', 'L', 'R']) {
        expect(gamecube).toContain(`>${letter}<`);
      }
    }
  });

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

  it("draw each family's pad with grips of its own, and every fight pad with the same ones", () => {
    const outline = (svg: string) => svg.match(/class="body" d="([^"]+)"/)?.[1];
    const pads = LABEL_SETS.map((labels) => outline(draw('pad', labels)));
    expect(pads.every(Boolean)).toBe(true);
    expect(new Set(pads).size).toBe(LABEL_SETS.length);
    const fightPads = LABEL_SETS.map((labels) => outline(draw('fight-pad', labels)));
    expect(new Set(fightPads).size).toBe(1);
  });

  it('draw a fight pad with one stick, R1 and R2 among its face buttons, the stick clicks on its left shoulder and L1 and L2 on its right', () => {
    const pad = draw('fight-pad', 'playstation');
    expect(pad).toContain('data-stick="left"');
    expect(pad).not.toContain('data-stick="right"');
    for (const control of ['right_shoulder', 'right_trigger']) {
      expect(pad).toMatch(new RegExp(`class="control round[^"]*" data-control="${control}"`));
    }
    for (const control of ['left_stick', 'right_stick']) {
      expect(pad).not.toMatch(new RegExp(`class="control knob[^"]*" data-control="${control}"`));
    }
    // The left shoulder is drawn round x = 150, the right round x = 450.
    for (const [control, x] of [
      ['left_stick', 146],
      ['right_stick', 150],
      ['left_shoulder', 454],
      ['left_trigger', 450]
    ] as const) {
      expect(pad).toMatch(new RegExp(`data-control="${control}" transform="translate\\(${x} `));
    }
  });

  it('show what is printed on the controller', () => {
    expect(draw('pad', 'xbox')).toContain('>LB<');
    expect(draw('arcade', 'playstation')).toContain('>R2<');
    expect(draw('leverless', 'nintendo')).toContain('>ZL<');
  });
});
