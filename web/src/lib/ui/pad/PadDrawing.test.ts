import type { ComponentProps } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { LABEL_SETS } from '$lib/model/controls';
import type { Family } from '$lib/model/models';
import { EXTRA_BUTTONS, LAYOUTS, PADDLES, shownControls, type ExtraButton } from './layouts';
import PadDrawing from './PadDrawing.svelte';
import { DRAWINGS, SKINS, type Skin } from './skins';
import type { SonySkin } from './sony';
import { STEAM_SKIN } from './steam';
import { XBOX_SKINS } from './xbox';

function draw(
  ...[layout, labels, extras, printed]: [
    (typeof LAYOUTS)[number],
    (typeof LABEL_SETS)[number],
    ExtraButton[]?,
    Family?
  ]
) {
  return render(PadDrawing, { props: { layout, labels, extras, printed } }).body;
}

const drawnControls = (svg: string) =>
  [...svg.matchAll(/data-control="([a-z0-9_]+)"/g)].map((match) => match[1]);

/** A pad drawn as itself, in the labels its drawing prints, with the lights given. */
const skinned = (skin: Skin, shown: Pick<ComponentProps<typeof PadDrawing>, 'lights'> = {}) =>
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

  it('draw C where a pad has it and the drawing has a place for it: the Nintendo pad alone', () => {
    for (const layout of ['pad', 'fight-pad'] as const) {
      for (const labels of LABEL_SETS) {
        const drawn = drawnControls(draw(layout, labels, ['misc2']));
        expect(drawn.toSorted()).toEqual([...shownControls(layout, labels, ['misc2'])].sort());
        expect(drawn.includes('misc2')).toBe(layout === 'pad' && labels === 'nintendo');
      }
    }
  });

  it("draw a board's touchpad's button where it has one, and a pad's touchpad by its labels alone", () => {
    for (const layout of ['arcade', 'leverless', 'leverless-keys'] as const) {
      for (const labels of LABEL_SETS) {
        const drawn = drawnControls(draw(layout, labels, ['touchpad']));
        expect(drawn.toSorted()).toEqual([...shownControls(layout, labels, ['touchpad'])].sort());
        expect(drawn).toContain('touchpad');
        expect(drawnControls(draw(layout, labels))).not.toContain('touchpad');
      }
    }
    for (const layout of ['pad', 'fight-pad'] as const) {
      for (const labels of LABEL_SETS) {
        expect(drawnControls(draw(layout, labels, ['touchpad'])).toSorted()).toEqual(
          drawnControls(draw(layout, labels)).toSorted()
        );
      }
    }
  });

  it('label a Switch 2 pad’s back buttons and C as it prints them', () => {
    const svg = draw('pad', 'nintendo', [...EXTRA_BUTTONS], 'switch-2');
    expect(part(svg, 'left_paddle1')).toContain('>GL<');
    expect(part(svg, 'right_paddle1')).toContain('>GR<');
    expect(part(svg, 'misc2')).toContain('>C<');
    // The paddles it has no words for keep the Elite's numbers.
    expect(part(svg, 'left_paddle2')).toContain('>P4<');
    // Another pad's C, whose family prints no word for it, is drawn blank.
    expect(part(draw('pad', 'nintendo', ['misc2']), 'misc2')).not.toContain('<text');
    expect(part(draw('pad', 'nintendo', [...PADDLES]), 'left_paddle1')).toContain('>P3<');
  });

  it("read the direction in numpad notation on a lever's ball and by a fight pad's d-pad, not on a leverless board", () => {
    for (const layout of LAYOUTS) {
      for (const labels of LABEL_SETS) {
        expect(draw(layout, labels).includes('data-readout="numpad"')).toBe(
          layout === 'arcade' || layout === 'fight-pad'
        );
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

  it("draw each family's pad in an outline of its own, and fight pads in a PC one and a PlayStation one", () => {
    const outline = (svg: string) => svg.match(/class="body" d="([^"]+)"/)?.[1];
    const pads = LABEL_SETS.map((labels) => outline(draw('pad', labels)));
    expect(pads.every(Boolean)).toBe(true);
    expect(new Set(pads).size).toBe(LABEL_SETS.length);
    const [xbox, playstation, nintendo] = (['xbox', 'playstation', 'nintendo'] as const).map(
      (labels) => draw('fight-pad', labels)
    );
    expect(outline(xbox)).toBe(outline(nintendo));
    expect(outline(playstation)).not.toBe(outline(xbox));
    expect(new Set([...pads, outline(xbox), outline(playstation)]).size).toBe(5);
    // The PC one sets its d-pad and stick on one plate.
    const plates = (svg: string) => svg.match(/<path class="well"/g)?.length ?? 0;
    expect(plates(xbox)).toBeGreaterThan(plates(playstation));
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
    // L3 on the left shoulder in front and R3 behind it, where a trigger is; L1 and L2 so on the
    // right one.
    for (const [control, kind, left] of [
      ['left_stick', 'bar', true],
      ['right_stick', 'trigger', true],
      ['left_shoulder', 'bar', false],
      ['left_trigger', 'trigger', false]
    ] as const) {
      expect(pad).toMatch(new RegExp(`class="control ${kind}" data-control="${control}"`));
      const x = Number(part(pad, control).match(/class="cap" d="M ([\d.]+)/)?.[1]);
      expect(x < 300, control).toBe(left);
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

  it('fill the triggers of the Sony, Xbox and Steam pads from behind their shoulders, in the shoulders’ shape', () => {
    for (const skin of [...SONY, ...XBOX_SKINS, STEAM_SKIN] as const) {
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

  it('light a Switch Pro Controller’s Home ring as padbench last set it, unknown until it has', () => {
    const ring = (home?: number) =>
      skinned('switch-pro', { lights: { home } }).match(/data-ring="([a-z]+)"/)?.[1];
    expect([undefined, 0, 4, 8, 9, 15].map(ring)).toEqual([
      'unknown',
      'off',
      'dim',
      'dim',
      'bright',
      'bright'
    ]);
  });

  it('draw a Switch Pro Controller in outlines, as the DualSense, its grips seams with no fill', () => {
    const svg = skinned('switch-pro');
    expect(svg.match(/class="seam"/g)).toHaveLength(2);
    // No colours of its own on the drawing, and no part painted apart from the body.
    expect(svg).not.toMatch(/class="(grip|edge)"|data-grip|data-colours|style="[^"]*--stored/);
  });

  it('draw a Switch Pro Controller’s motors in its grips as round magnets, as its actuators are', () => {
    const svg = skinned('switch-pro');
    expect(svg.match(/data-motor="(left|right)"/g)).toHaveLength(2);
    expect(svg.match(/<circle class="weight[^"]*" r="7"/g)).toHaveLength(2);
  });

  it('draw a Switch 2 Pro Controller with C, GL and GR as it prints them, and no lights or word of Nintendo’s', () => {
    const svg = skinned('switch-2-pro');
    expect(svg).toContain('data-skin="switch-2-pro"');
    expect(svg).not.toMatch(/nintendo/i);
    expect(part(svg, 'misc2')).toContain('>C<');
    expect(part(svg, 'left_paddle1')).toContain('>GL<');
    expect(part(svg, 'right_paddle1')).toContain('>GR<');
    // Behind the body, as GL and GR are on its back.
    const body = svg.indexOf('class="body"');
    for (const control of ['left_paddle1', 'right_paddle1']) {
      expect(svg.indexOf(`data-control="${control}"`)).toBeLessThan(body);
    }
    // Its player lights are on its top edge, out of view, and Home has no ring that lights.
    expect(svg).not.toMatch(/data-player=|data-ring=/);
    // The seam round its face, a half each side, and its actuators in its grips.
    expect(svg.match(/class="seam"/g)).toHaveLength(2);
    expect(svg.match(/data-motor="(left|right)"/g)).toHaveLength(2);
  });

  it('draw the Xbox pads with no touchpad or lights, and no word of Microsoft’s', () => {
    for (const skin of XBOX_SKINS) {
      const svg = skinned(skin);
      expect(svg).toContain(`data-skin="${skin}"`);
      expect(svg).not.toMatch(/data-control="touchpad"|data-fingers|data-light\b|data-player=/);
      // Its skin's name aside, nothing in it names Microsoft or Xbox.
      expect(svg.replace(`data-skin="${skin}"`, '')).not.toMatch(/xbox|microsoft/i);
      // View and Menu carry their icons, and the guide button the house every drawing's carries.
      for (const control of ['back', 'start', 'guide']) {
        expect(part(svg, control)).toContain('class="glyph"');
      }
      expect(part(svg, 'guide')).toContain('d="M -7 -0.5 L 0 -7 L 7 -0.5');
      // Spinning motors in the grips, as an Xbox pad's are.
      expect(svg.match(/data-motor="(left|right)"/g)).toHaveLength(2);
      expect(svg).not.toMatch(/<circle class="weight/);
    }
  });

  it('draw Share on the Series alone, and the paddles, P1 to P4, on the Elite alone', () => {
    const [one, series, elite] = XBOX_SKINS.map((skin) => skinned(skin));
    expect(series).toContain('data-control="misc1"');
    expect(part(series, 'misc1')).toContain('class="glyph"');
    for (const svg of [one, elite]) expect(svg).not.toContain('data-control="misc1"');
    for (const label of ['P1', 'P2', 'P3', 'P4']) {
      expect(elite).toContain(`>${label}<`);
      for (const svg of [one, series]) expect(svg).not.toContain(`>${label}<`);
    }
    // Drawn behind the body, as the paddles are on the pad's back.
    expect(elite.indexOf('data-control="right_paddle1"')).toBeLessThan(
      elite.indexOf('class="body"')
    );
  });

  it('draw the face’s dip under the guide button on the One and the Elite, and the Elite’s grips', () => {
    const [one, series, elite] = XBOX_SKINS.map((skin) => skinned(skin));
    expect(one.match(/class="seam"/g)).toHaveLength(1);
    expect(series).not.toContain('class="seam"');
    expect(elite.match(/class="seam"/g)).toHaveLength(3);
  });

  it('draw the Elite’s profile button and lights as parts that never light, and its d-pad’s marks', () => {
    const elite = skinned('xbox-elite-2');
    expect(elite.match(/class="profile"/g)).toHaveLength(3);
    expect(elite).toContain('class="tick"');
    // Both are drawn on the body, inside no group, so in no control, and neither lights.
    for (const mark of ['class="profile"', 'class="tick"']) {
      const before = elite.slice(elite.indexOf('<svg'), elite.indexOf(mark));
      const depth = (before.match(/<g[\s>]/g) ?? []).length - (before.match(/<\/g>/g) ?? []).length;
      expect(depth, mark).toBe(0);
    }
  });

  it('draw the Steam Controller with its trackpads, Quick Access and back buttons as it prints them, and no word of Valve’s', () => {
    const svg = skinned(STEAM_SKIN);
    expect(svg).toContain(`data-skin="${STEAM_SKIN}"`);
    // Its skin's name aside, nothing in it names Valve or Steam.
    expect(svg.replace(`data-skin="${STEAM_SKIN}"`, '')).not.toMatch(/valve|steam/i);
    // Its trackpads click, the left as SDL's touchpad and the right as misc2, and each has a finger
    // of its own, the left's first, as the pad declares its surfaces, outlined by its click.
    for (const control of ['touchpad', 'misc2']) {
      expect(svg).toContain(`class="control trackpad" data-control="${control}"`);
    }
    expect([...svg.matchAll(/data-fingers="([^"]*)"/g)].map(([, control]) => control)).toEqual([
      'touchpad',
      'misc2'
    ]);
    expect(svg.match(/data-finger="0"/g)).toHaveLength(2);
    expect(svg).not.toMatch(/data-light\b|data-player=/);
    // View, Menu, Quick Access and the Steam button carry their icons: the Steam button the house
    // every drawing's guide button carries, and Quick Access its three dots.
    for (const control of ['back', 'start', 'misc1', 'guide']) {
      expect(part(svg, control)).toContain('class="glyph"');
    }
    expect(part(svg, 'guide')).toContain('d="M -7 -0.5 L 0 -7 L 7 -0.5');
    expect(part(svg, 'misc1').match(/<circle class="solid"/g)).toHaveLength(3);
    // L4, L5, R4 and R5, behind the body, as they are on its back.
    const body = svg.indexOf('class="body"');
    for (const [control, label] of [
      ['left_paddle1', 'L4'],
      ['left_paddle2', 'L5'],
      ['right_paddle1', 'R4'],
      ['right_paddle2', 'R5']
    ]) {
      expect(part(svg, control)).toContain(`>${label}<`);
      expect(svg.indexOf(`data-control="${control}"`)).toBeLessThan(body);
    }
    // Its status light, in no control, so it never lights; the tray's edge; and its actuators in
    // its grips.
    expect(svg.match(/class="lamp"/g)).toHaveLength(1);
    expect(svg.match(/class="seam"/g)).toHaveLength(1);
    expect(svg.match(/<circle class="weight[^"]*" r="7"/g)).toHaveLength(2);
  });

  it('show what is printed on the controller', () => {
    expect(draw('pad', 'xbox')).toContain('>LB<');
    expect(draw('arcade', 'playstation')).toContain('>R2<');
    expect(draw('leverless', 'nintendo')).toContain('>ZL<');
  });
});
