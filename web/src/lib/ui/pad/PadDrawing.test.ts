import type { ComponentProps } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { PadColours } from '$lib/input/contract';
import { LABEL_SETS } from '$lib/model/controls';
import { LAYOUTS, PADDLES, shownControls } from './layouts';
import PadDrawing from './PadDrawing.svelte';
import { DRAWINGS, SKINS, type Skin } from './skins';
import type { SonySkin } from './sony';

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

/** A pad drawn as itself, in the labels its drawing prints, with the lights and colours given. */
const skinned = (
  skin: Skin,
  shown: Pick<ComponentProps<typeof PadDrawing>, 'lights' | 'colours'> = {}
) =>
  render(PadDrawing, { props: { layout: 'pad', labels: DRAWINGS[skin].labels, skin, ...shown } })
    .body;

const SONY: readonly SonySkin[] = ['dualsense', 'dualshock-4'];

/** A control's part of a drawing: from its data-control to the next control's. */
function part(svg: string, control: string): string {
  const from = svg.indexOf(`data-control="${control}"`);
  expect(from).toBeGreaterThan(0);
  const to = svg.indexOf('data-control="', from + 1);
  return svg.slice(from, to < 0 ? undefined : to);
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

  it('stay out of the accessibility tree, which gets the grid of controls instead', () => {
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

  for (const skin of SKINS) {
    it(`draw each control of the ${skin} drawn as itself exactly once`, () => {
      expect(drawnControls(skinned(skin)).toSorted()).toEqual(
        [...shownControls('pad', DRAWINGS[skin].labels, [], skin)].sort()
      );
    });
  }

  it('draw a DualSense with Mute and its player lights, and a DualShock 4 with neither', () => {
    const dualsense = skinned('dualsense');
    expect(dualsense).toContain('data-skin="dualsense"');
    expect(dualsense).toContain('data-control="misc1"');
    expect(dualsense.match(/data-player="/g)).toHaveLength(5);
    const ds4 = skinned('dualshock-4');
    expect(ds4).toContain('data-skin="dualshock-4"');
    expect(ds4).not.toContain('data-control="misc1"');
    expect(ds4).not.toContain('data-player="');
  });

  it('draw a DualSense with its seams and the bezel round its touchpad, and no black core', () => {
    const dualsense = skinned('dualsense');
    expect(dualsense).not.toContain('class="core"');
    expect(dualsense.match(/class="seam"/g)).toHaveLength(2);
    expect(dualsense.match(/class="bezel"/g)).toHaveLength(1);
    const ds4 = skinned('dualshock-4');
    expect(ds4).not.toMatch(/class="(core|seam|bezel)"/);
    for (const svg of [dualsense, ds4]) {
      // The touchpad is a button like any other, in the button's colour.
      expect(svg).toMatch(/data-control="touchpad">\s*<path class="cap" d=/);
    }
  });

  it('draw the shoulders and triggers of each behind the body, so only their tops show', () => {
    for (const skin of SKINS) {
      const svg = skinned(skin);
      const body = svg.indexOf('class="body"');
      expect(body).toBeGreaterThan(0);
      for (const control of ['left_trigger', 'right_trigger', 'left_shoulder', 'right_shoulder']) {
        expect(svg.indexOf(`data-control="${control}"`)).toBeLessThan(body);
      }
    }
  });

  it('fill the triggers of both Sony pads from behind their shoulders, in the shoulders’ shape', () => {
    for (const skin of SONY) {
      const svg = skinned(skin);
      for (const side of ['left', 'right']) {
        const shoulder = svg.match(
          new RegExp(`data-control="${side}_shoulder">\\s*<path class="cap" d="([^"]+)"`)
        )?.[1];
        expect(shoulder).toBeDefined();
        const trigger = svg.slice(svg.indexOf(`data-control="${side}_trigger"`));
        const fill = trigger.slice(trigger.indexOf('class="rise"'));
        expect(fill.slice(0, fill.indexOf('</g>'))).toContain(`d="${shoulder}"`);
        expect(fill).toMatch(/^class="rise" style="--reach: \d+(\.\d+)?;"/);
      }
    }
  });

  it('draw each light bar, with the touchpad and its fingers, and no PS logo or word', () => {
    for (const skin of SONY) {
      const svg = skinned(skin);
      expect(svg).toContain('data-light');
      expect(svg).toContain('data-fingers');
      expect(svg).toContain('aria-hidden="true"');
      // The PS button is plain: no label and no glyph, and nothing names Sony.
      expect(svg).not.toMatch(/>PS</);
      expect(svg).not.toMatch(/SHARE|OPTIONS|Sony|PlayStation/i);
      const guide = svg.slice(svg.indexOf('data-control="guide"'));
      expect(guide.slice(0, guide.indexOf('</g>'))).not.toMatch(/glyph|label/);
    }
  });

  it('draw a Switch Pro Controller with no touchpad or light bar, and no word of Nintendo’s', () => {
    const svg = skinned('switch-pro');
    expect(svg).toContain('data-skin="switch-pro"');
    expect(svg).toContain('aria-hidden="true"');
    expect(svg).not.toMatch(/data-control="touchpad"|data-fingers|data-light\b|class="rise"/);
    expect(svg).not.toMatch(/nintendo/i);
    // − and + are shapes, never text, and Capture and Home carry their icons: Home the house
    // every drawing's guide button carries.
    expect(svg).not.toMatch(/>[−+]</);
    for (const control of ['back', 'start', 'misc1', 'guide']) {
      expect(part(svg, control)).toContain('class="glyph"');
    }
    expect(part(svg, 'guide')).toContain('d="M -7 -0.5 L 0 -7 L 7 -0.5');
  });

  it('stand a Switch Pro Controller’s ZL and ZR behind L and R with no fill, as they only click', () => {
    const svg = skinned('switch-pro');
    for (const control of ['left_trigger', 'right_trigger']) {
      expect(part(svg, control)).not.toMatch(/class="(rise|level)"|clip-path|--reach/);
      expect(part(svg, control)).toContain('class="cap"');
    }
  });

  it('draw a Switch Pro Controller’s four player lights as it reports them, unlit until it has', () => {
    const shown = (lights?: { players?: number; flashing?: number }) => {
      const svg = skinned('switch-pro', { lights });
      expect(svg.match(/data-player="/g)).toHaveLength(4);
      return [0, 1, 2, 3].map((i) => {
        const classes = svg.match(new RegExp(`class="([^"]*)" data-player="${i}"`))![1].split(' ');
        return classes.includes('on') ? 'lit' : classes.includes('flashing') ? 'flashing' : 'unlit';
      });
    };
    expect(shown()).toEqual(['unlit', 'unlit', 'unlit', 'unlit']);
    expect(shown({ players: 0b0101, flashing: 0b1010 })).toEqual([
      'lit',
      'flashing',
      'lit',
      'flashing'
    ]);
    // A light both lit and flashing shows lit.
    expect(shown({ players: 0b0001, flashing: 0b1001 })).toEqual([
      'lit',
      'unlit',
      'unlit',
      'flashing'
    ]);
  });

  it('light a Switch Pro Controller’s Home ring as padbench set it, unlit where it set none', () => {
    const ring = (home?: number) =>
      skinned('switch-pro', { lights: { home } }).match(/data-ring="([a-z]+)"/)?.[1];
    expect([undefined, 0, 4, 8, 9, 15].map(ring)).toEqual([
      'off',
      'off',
      'dim',
      'dim',
      'bright',
      'bright'
    ]);
  });

  it('paint a Switch Pro Controller in the colours it stores, and no other pad', () => {
    const colours: PadColours = {
      body: [50, 50, 50],
      buttons: [230, 230, 230],
      grips: [
        [30, 220, 0],
        [255, 60, 140]
      ]
    };
    const svg = skinned('switch-pro', { colours });
    expect(svg).toContain('data-colours=""');
    for (const paint of [
      '--stored-body: rgb(50 50 50);',
      '--stored-buttons: rgb(230 230 230);',
      '--stored-label: var(--black);',
      '--stored-ink: var(--white);',
      '--stored-grip-left: rgb(30 220 0);',
      '--stored-grip-right: rgb(255 60 140);'
    ]) {
      expect(svg).toContain(paint);
    }
    // Each grip is a part of its own, to take its colour.
    expect(svg).toMatch(/class="grip" data-grip="left"/);
    expect(svg).toMatch(/class="grip" data-grip="right"/);
    // Without them it keeps the tokens, and a Sony pad never takes them.
    expect(skinned('switch-pro')).not.toMatch(/data-colours|--stored/);
    expect(skinned('dualsense', { colours })).not.toMatch(/data-colours|--stored/);
  });

  it('draw a Switch Pro Controller’s motors in its grips as round magnets, as its actuators are', () => {
    const svg = skinned('switch-pro');
    expect(svg.match(/data-motor="(left|right)"/g)).toHaveLength(2);
    expect(svg.match(/<circle class="weight[^"]*" r="7"/g)).toHaveLength(2);
  });

  it('show what is printed on the controller', () => {
    expect(draw('pad', 'xbox')).toContain('>LB<');
    expect(draw('arcade', 'playstation')).toContain('>R2<');
    expect(draw('leverless', 'nintendo')).toContain('>ZL<');
  });
});
