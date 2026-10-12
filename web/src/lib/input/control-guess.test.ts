import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { HidItem } from './contract';
import { ASKED, guessAxes, guessButtons, guessMap, sdlMappings } from './control-guess';
import { SDL_NAMES } from './control-map';
import { genericLayout, genericModel, type GenericLayout } from './hid/generic';
import type { ModelsFile } from '$lib/model/models';

function item(size: number, count: number, rest: Partial<HidItem>): HidItem {
  return {
    reportId: 0,
    reportSize: size,
    reportCount: count,
    logicalMinimum: 0,
    logicalMaximum: 1,
    isConstant: false,
    isArray: false,
    isAbsolute: true,
    hasNull: false,
    ...rest
  };
}

const [X, Y, Z, RX, RY, RZ] = [0x1_0030, 0x1_0031, 0x1_0032, 0x1_0033, 0x1_0034, 0x1_0035];
const [ACCELERATOR, BRAKE] = [0x2_00c4, 0x2_00c5];

/** A generic pad with `buttons` buttons on the Button page, a hat, and an axis of a byte for each
 * of `usages`: its layout, and its axes as the generic decoder declares them. */
function generic(usages: number[], buttons = 12) {
  const collections = [
    {
      usagePage: 1,
      usage: 5,
      inputReports: [[0, 2 + Math.ceil(buttons / 8) + usages.length]] as [number, number][],
      items: [
        item(1, buttons, { usageMinimum: 0x9_0001, usageMaximum: 0x9_0000 + buttons }),
        item(4, 1, { usages: [0x1_0039], logicalMaximum: 7, hasNull: true }),
        item(4, 1, { isConstant: true, isArray: true }),
        item(8, usages.length, { usages, logicalMaximum: 255 })
      ]
    }
  ];
  const layout = genericLayout(collections)!;
  const { axes } = genericModel(0x1234, 0x0002, collections)!.formats[0];
  return { layout, axes };
}

describe('guessAxes', () => {
  it('takes X and Y for the left stick, and Z and Rz for the right where the pad has no Rx and Ry', () => {
    const { layout, axes } = generic([X, Y, Z, RZ]);
    expect(guessAxes(layout, axes, [128, 128, 128, 128])).toEqual({
      leftx: 'axis0',
      lefty: 'axis1',
      rightx: 'axis2',
      righty: 'axis5'
    });
    // Wherever they rest, as a pad that sends its first report with a stick pushed.
    expect(guessAxes(layout, axes, [0, 0, 255, 0])).toEqual({
      leftx: 'axis0',
      lefty: 'axis1',
      rightx: 'axis2',
      righty: 'axis5'
    });
    // An axis of a pair alone is no stick: Rx, with no Ry, stays numbered.
    const dragonRise = generic([X, Y, Z, RX, RZ]);
    expect(guessAxes(dragonRise.layout, dragonRise.axes, [128, 128, 128, 128, 128])).toEqual({
      leftx: 'axis0',
      lefty: 'axis1',
      rightx: 'axis2',
      righty: 'axis5'
    });
  });

  it('takes Rx and Ry for the right stick where the pad has no Z and Rz, as Windows lays out an Xbox pad', () => {
    // Both triggers on Z, resting in its middle, which stays numbered.
    const { layout, axes } = generic([X, Y, Z, RX, RY]);
    expect(guessAxes(layout, axes, [128, 128, 128, 128, 128])).toEqual({
      leftx: 'axis0',
      lefty: 'axis1',
      rightx: 'axis3',
      righty: 'axis4'
    });
  });

  it('tells the right stick from the triggers by where they rest, where the pad has all four', () => {
    const { layout, axes } = generic([X, Y, Z, RX, RY, RZ]);
    // A DualShock 4's layout: the right stick on Z and Rz, the triggers on Rx and Ry, at rest.
    expect(guessAxes(layout, axes, [128, 128, 128, 0, 0, 128])).toEqual({
      leftx: 'axis0',
      lefty: 'axis1',
      rightx: 'axis2',
      righty: 'axis5',
      left_trigger: 'axis3',
      right_trigger: 'axis4'
    });
    // An Xbox pad's: the triggers on Z and Rz, one resting at its top, which runs the other way.
    expect(guessAxes(layout, axes, [128, 128, 0, 128, 128, 255])).toEqual({
      leftx: 'axis0',
      lefty: 'axis1',
      rightx: 'axis3',
      righty: 'axis4',
      left_trigger: 'axis2',
      right_trigger: 'axis5~'
    });
    // All four resting in their middles, or at their ends, say neither.
    expect(guessAxes(layout, axes, [128, 128, 128, 128, 128, 128])).toEqual({
      leftx: 'axis0',
      lefty: 'axis1'
    });
    expect(guessAxes(layout, axes, [0, 0, 0, 0, 0, 0])).toEqual({ leftx: 'axis0', lefty: 'axis1' });
    // Nor where they were not given.
    expect(guessAxes(layout, axes, [])).toEqual({ leftx: 'axis0', lefty: 'axis1' });
  });

  it('takes Brake and Accelerator for the triggers, before any other axis', () => {
    const { layout, axes } = generic([X, Y, Z, RZ, BRAKE, ACCELERATOR]);
    // They take the first numbers Rx and Ry, which the pad lacks, leave free.
    expect(guessAxes(layout, axes, [128, 128, 128, 128, 0, 0])).toEqual({
      leftx: 'axis0',
      lefty: 'axis1',
      rightx: 'axis2',
      righty: 'axis5',
      left_trigger: 'axis3',
      right_trigger: 'axis4'
    });
    const one = generic([X, Y, ACCELERATOR]);
    expect(guessAxes(one.layout, one.axes, [128, 128, 0])).toEqual({
      leftx: 'axis0',
      lefty: 'axis1'
    });
  });
});

/** A pad's layout with `count` buttons, from Button 1 with no gap, as SDL numbers them. */
function buttons(count: number, hat = false): GenericLayout {
  return {
    buttons: Array.from({ length: count }, (_, i) => ({
      id: `button${i}` as const,
      usage: 0x9_0001 + i
    })),
    axes: [],
    hat
  };
}

describe('guessButtons', () => {
  // Three pads numbered one way, the way DirectInput numbers a PlayStation pad, and one another.
  const PLAYSTATION = 'a:b1,b:b2,x:b0,y:b3,leftshoulder:b4,rightshoulder:b5,back:b8,start:b9';
  const mappings = [
    PLAYSTATION,
    `${PLAYSTATION},guide:b12`,
    `${PLAYSTATION},leftstick:b10,rightstick:b11`,
    'a:b0,b:b1,x:b2,y:b3,leftshoulder:b4,rightshoulder:b5,back:b6,start:b7,guide:b8',
    'a:b2,b:b1,x:b3,y:b0,rightshoulder:b7,start:b9,dpup:b12'
  ];

  it('names each button as most of the mappings that agree with the presses do', () => {
    const pressed = { south: 'button1', west: 'button0', right_shoulder: 'button5' };
    expect(guessButtons(buttons(12), pressed, mappings)).toEqual({
      ...pressed,
      east: 'button2',
      north: 'button3',
      left_shoulder: 'button4',
      back: 'button8',
      start: 'button9',
      left_stick: 'button10',
      right_stick: 'button11'
    });
    // A pad with more buttons takes the guide button too; one with fewer, none it lacks.
    expect(guessButtons(buttons(13), pressed, mappings).guide).toBe('button12');
    expect(guessButtons(buttons(9), pressed, mappings)).toEqual({
      ...pressed,
      east: 'button2',
      north: 'button3',
      left_shoulder: 'button4',
      back: 'button8'
    });
  });

  it('keeps the presses, whatever the mappings say, and only them where none agrees', () => {
    // A press the mappings give another control, as the Xbox-style one gives button 6 to back.
    const pressed = { south: 'button0', start: 'button6' };
    expect(guessButtons(buttons(12), pressed, mappings)).toEqual(pressed);
  });

  it('gives a button once, to the control most mappings agree on', () => {
    // Two say button 7 is the right shoulder, and one Start.
    const shared = ['a:b0,rightshoulder:b7', 'a:b0,rightshoulder:b7', 'a:b0,start:b7,back:b6'];
    expect(guessButtons(buttons(8), { south: 'button0' }, shared)).toEqual({
      south: 'button0',
      right_shoulder: 'button7',
      back: 'button6'
    });
  });

  it("names nothing a hat's d-pad or another guess named, nor where SDL numbers the buttons otherwise", () => {
    const pressed = { south: 'button2' };
    const dpad = ['a:b2,dpup:b12,start:b9', 'a:b2,dpup:b12'];
    expect(guessButtons(buttons(13, true), pressed, dpad)).toEqual({
      ...pressed,
      start: 'button9'
    });
    expect(guessButtons(buttons(13), pressed, dpad, new Set(['start']))).toEqual({
      ...pressed,
      dpad_up: 'button12'
    });
    const gap: GenericLayout = {
      ...buttons(13),
      buttons: buttons(13).buttons.map((button, i) =>
        i === 12 ? { ...button, usage: 0x9_0020 } : button
      )
    };
    const offPage: GenericLayout = {
      ...buttons(13),
      buttons: [...buttons(12).buttons, { id: 'button12', usage: 0xc_0223 }]
    };
    expect(guessButtons(offPage, pressed, dpad)).toEqual(pressed);
    expect(guessButtons(gap, pressed, dpad)).toEqual({
      ...pressed,
      start: 'button9',
      dpad_up: 'button12'
    });
  });
});

describe('guessMap', () => {
  it('names the sticks and triggers before any press, and the buttons once pressed', () => {
    const { layout, axes } = generic([X, Y, Z, RX, RY, RZ], 12);
    const rest = [128, 128, 128, 0, 0, 128];
    const sticks = guessAxes(layout, axes, rest);
    expect(guessMap(layout, axes, rest)).toEqual({ map: sticks });
    // A mapping that names its triggers by buttons leaves those the descriptor placed on axes.
    const mappings = ['a:b1,b:b2,x:b0,y:b3,lefttrigger:b6,righttrigger:b7,leftshoulder:b4'];
    expect(guessMap(layout, axes, rest, { south: 'button1' }, mappings)).toEqual({
      map: {
        ...sticks,
        south: 'button1',
        east: 'button2',
        west: 'button0',
        north: 'button3',
        left_shoulder: 'button4'
      }
    });
  });

  it('names nothing on a pad with neither sticks nor presses', () => {
    const { layout, axes } = generic([0x1_0036]);
    expect(guessMap(layout, axes, [0])).toBeUndefined();
  });
});

// How good the guess is, tried on SDL_GameControllerDB's own mappings, as models.json keeps them:
// each id's hidden in turn from the others, the buttons ASKED names pressed as it gives them, on a
// pad with as many buttons as it names. The plan gives these figures (docs/plan.md, Model
// matching), and a change that makes the guess worse fails here.
describe('the guess, on SDL_GameControllerDB', () => {
  const file = JSON.parse(
    readFileSync(new URL('../../../static/models.json', import.meta.url), 'utf8')
  ) as ModelsFile;
  const mappings = sdlMappings(file);
  /** Each mapping's buttons, as a map names them. */
  const named = mappings.map((mapping) => {
    const map: Partial<Record<string, string>> = {};
    for (const field of mapping.split(',')) {
      const [sdl, value] = field.split(':');
      const control = SDL_NAMES[sdl];
      if (control && /^b\d+$/.test(value)) map[control] = `button${value.slice(1)}`;
    }
    return map;
  });

  it('names the buttons as the hidden mapping does for most pads', () => {
    const FACE = ['south', 'east', 'west', 'north'];
    const MOST = [
      ...FACE,
      'left_shoulder',
      'right_shoulder',
      'back',
      'start',
      'left_stick',
      'right_stick',
      'guide'
    ];
    const counts = { pads: 0, face: 0, most: 0, every: 0, wrong: 0, alone: 0 };
    named.forEach((hidden, i) => {
      const numbers = Object.values(hidden).map((numbered) => Number(numbered!.slice(6)));
      if (numbers.length === 0) return;
      counts.pads++;
      const pressed = Object.fromEntries(
        ASKED.flatMap((control) => (hidden[control] ? [[control, hidden[control]]] : []))
      );
      const others = mappings.filter((_, j) => j !== i);
      const guess: Partial<Record<string, string>> = guessButtons(
        buttons(Math.max(...numbers) + 1),
        pressed,
        others
      );
      /** Whether the guess names each of `controls` the hidden mapping names, as it does. */
      const right = (controls: readonly string[]) =>
        controls.every((c) => hidden[c] === undefined || guess[c] === hidden[c]);
      if (right(FACE)) counts.face++;
      if (right(MOST)) counts.most++;
      if (right(Object.keys(hidden))) counts.every++;
      if (Object.keys(guess).some((c) => hidden[c] !== undefined && guess[c] !== hidden[c])) {
        counts.wrong++;
      }
      if (Object.keys(guess).length === Object.keys(pressed).length) counts.alone++;
    });
    // In hundredths of the pads: at the commit models.json was last written from, 87 face, 76
    // most, 70 every, 11 wrong and 11 alone.
    const share = (n: number) => Math.round((n / counts.pads) * 100);
    expect(counts.pads).toBeGreaterThan(800);
    expect(share(counts.face)).toBeGreaterThanOrEqual(85);
    expect(share(counts.most)).toBeGreaterThanOrEqual(74);
    expect(share(counts.every)).toBeGreaterThanOrEqual(68);
    expect(share(counts.wrong)).toBeLessThanOrEqual(13);
    expect(share(counts.alone)).toBeLessThanOrEqual(13);
  });
});
