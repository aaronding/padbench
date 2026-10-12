import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { AxisInfo, ButtonInfo, HidItem } from './contract';
import {
  ASKED,
  guessAxes,
  guessAxesInTurn,
  guessButtons,
  guessAxesByUsage,
  guessMap,
  guessSticks,
  numberedLayout,
  sdlMappings,
  withGuessedSticks
} from './control-guess';
import { SDL_NAMES, fromSdl } from './sdl-mapping';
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
    // Where each axis rested, by its number: the sticks in their middle, the pedals at their ends.
    expect(guessAxes(layout, axes, [128, 128, 128, 0, 0, 128])).toEqual({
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

/** A pad as the Gamepad API source declares one it gives no standard layout: `buttons` numbered
 * buttons, then the d-pad where it has a hat, and an axis for each of `rests`, an axis resting at
 * -1 declared resting there, as a trigger (gamepad-shape.ts). */
function gamepad(buttons: number, rests: number[], hat = false) {
  const axes: AxisInfo[] = rests.map((rest, i) => ({
    id: `axis${i}`,
    raw: `A${i}`,
    min: -1,
    max: 1,
    center: rest === -1 ? -1 : 0,
    inverted: false
  }));
  const declared: ButtonInfo[] = [
    ...Array.from({ length: buttons }, (_, i): ButtonInfo => ({ id: `button${i}`, raw: `B${i}` })),
    ...(hat
      ? (['dpad_up', 'dpad_right', 'dpad_down', 'dpad_left'] as const).map((id): ButtonInfo => ({
          id,
          raw: `A${rests.length}`
        }))
      : [])
  ];
  return { buttons: declared, axes };
}

describe('guessAxesInTurn', () => {
  it('takes the first two axes for the left stick, and the only two others at rest in the middle for the right', () => {
    const { axes } = gamepad(12, [0, 0, 0, 0]);
    expect(guessAxesInTurn(axes, [0, 0, 0, 0])).toEqual({
      leftx: 'axis0',
      lefty: 'axis1',
      rightx: 'axis2',
      righty: 'axis3'
    });
  });

  it('tells the right stick from the triggers by where they rest', () => {
    // A DualShock 4's axes, X, Y, Z, Rx, Ry and Rz, numbered in turn: its triggers rest at -1.
    const ds4 = gamepad(14, [0, 0, 0, -1, -1, 0]);
    expect(guessAxesInTurn(ds4.axes, [0, 0, 0, -1, -1, 0])).toEqual({
      leftx: 'axis0',
      lefty: 'axis1',
      rightx: 'axis2',
      righty: 'axis5',
      left_trigger: 'axis3',
      right_trigger: 'axis4'
    });
    // Three at rest in the middle say nothing of the right stick, as Windows' one axis for both
    // of an Xbox pad's triggers rests there too.
    const xbox = gamepad(10, [0, 0, 0, 0, 0]);
    expect(guessAxesInTurn(xbox.axes, [0, 0, 0, 0, 0])).toEqual({
      leftx: 'axis0',
      lefty: 'axis1'
    });
    // Nor does a pad with one axis, or none.
    expect(guessAxesInTurn(gamepad(4, [0]).axes, [0])).toEqual({});
  });
});

/** Where a Gamepad API pad's axes rest as its source declares it, at rest: at 0, but a trigger
 * resting at -1 (gamepad-shape.ts). */
const declared = (axes: readonly AxisInfo[]) => axes.map(({ center }) => center);
/** Which of `values` read anything but 0. */
const liveOf = (values: readonly number[]) => values.map((value) => (value !== 0 ? 1 : 0));

describe('guessAxesByUsage', () => {
  it("takes the axes Chrome lists that read anything but 0 for the pad's own, as Firefox's in turn", () => {
    // Chrome's axes for a pad with its sticks on X, Y, Z and Rz, resting a hair off centre, and Rx
    // and Ry, which it lacks, at exactly 0.
    const values = [0.0039, 0.0039, 0.0039, 0, 0, 0.0039];
    const pad = gamepad(16, values);
    expect(guessAxesByUsage(pad.axes, declared(pad.axes), liveOf(values))).toEqual({
      leftx: 'axis0',
      lefty: 'axis1',
      rightx: 'axis2',
      righty: 'axis5'
    });
    // With triggers on Rx and Ry, resting at -1, as the pad was declared.
    const triggers = [0.0039, 0.0039, 0.0039, -1, -1, 0.0039];
    const ds4 = gamepad(16, triggers);
    expect(guessAxesByUsage(ds4.axes, declared(ds4.axes), liveOf(triggers))).toEqual({
      leftx: 'axis0',
      lefty: 'axis1',
      rightx: 'axis2',
      righty: 'axis5',
      left_trigger: 'axis3',
      right_trigger: 'axis4'
    });
    // An axis of its own resting at exactly 0 is taken for one it lacks until it moves: X and Y
    // are its left stick wherever they rest, and its right stick waits for Z to move.
    const centred = [0, 0, 0, 0, 0, 0.0039];
    const signed = gamepad(16, centred);
    expect(guessAxesByUsage(signed.axes, declared(signed.axes), liveOf(centred))).toEqual({
      leftx: 'axis0',
      lefty: 'axis1'
    });
    const moved = liveOf([0, 0, 0.5, 0, 0, 0.0039]);
    expect(guessAxesByUsage(signed.axes, declared(signed.axes), moved)).toEqual({
      leftx: 'axis0',
      lefty: 'axis1',
      rightx: 'axis2',
      righty: 'axis5'
    });
  });
});

describe('withGuessedSticks', () => {
  // The GameSir X5 Lite's mapping, which puts its right stick on DirectInput's fourth and fifth
  // axes, where on a Mac it gives four.
  const x5 =
    'a:b0,b:b1,back:b10,guide:b12,leftshoulder:b6,leftstick:b13,lefttrigger:b8,leftx:a0,' +
    'lefty:a1,rightshoulder:b7,rightstick:b14,righttrigger:b9,rightx:a3,righty:a4,start:b11,' +
    'x:b3,y:b4';

  it("places a stick SDL's mapping places one axis of, or none, as the guess does", () => {
    // In Firefox on the Mac, four axes, X, Y, Z and Rz in turn: the mapping places the right
    // stick's x alone, on Rz, which is no stick.
    const firefox = gamepad(16, [0, 0, 0, 0]);
    const sdl = fromSdl(x5, numberedLayout(firefox, 'firefox-mac'))!;
    expect([sdl.map.rightx, sdl.map.righty]).toEqual(['axis3', undefined]);
    const named = withGuessedSticks(sdl, guessAxesInTurn(firefox.axes, [0, 0, 0, 0])).map;
    expect([named.leftx, named.lefty, named.rightx, named.righty]).toEqual([
      'axis0',
      'axis1',
      'axis2',
      'axis3'
    ]);
    // The buttons as the mapping names them, the triggers among them.
    expect([named.south, named.left_trigger]).toEqual(['button0', 'button8']);
    // In Chrome, which lists the Rx and Ry the pad lacks: the mapping places X and Y alone, and
    // the guess the right stick, on the axes that rest off 0.
    const values = [0.0039, 0.0039, 0.0039, 0, 0, 0.0039];
    const chrome = gamepad(16, values);
    const placed = withGuessedSticks(
      fromSdl(x5, numberedLayout(chrome, 'hid'))!,
      guessAxesByUsage(chrome.axes, declared(chrome.axes), liveOf(values))
    ).map;
    expect([placed.leftx, placed.lefty, placed.rightx, placed.righty]).toEqual([
      'axis0',
      'axis1',
      'axis2',
      'axis5'
    ]);
    // Through its descriptor, X, Y, Z and Rz: the mapping's fourth axis is Rz, and it has no fifth.
    const { layout, axes } = generic([X, Y, Z, RZ], 16);
    const read = withGuessedSticks(
      fromSdl(x5, layout)!,
      guessAxes(layout, axes, [128, 128, 128, 128])
    ).map;
    expect([read.rightx, read.righty]).toEqual(['axis2', 'axis5']);
  });

  it('keeps what the mapping places, and leaves out a guess on a control it uses', () => {
    const sdl = {
      map: {
        leftx: 'axis0',
        lefty: 'axis1',
        rightx: 'axis2',
        righty: 'axis3',
        left_trigger: 'axis4'
      }
    };
    const guessed = {
      leftx: 'axis0',
      lefty: 'axis1',
      rightx: 'axis3',
      righty: 'axis4',
      left_trigger: 'axis5',
      right_trigger: 'axis2~'
    };
    expect(withGuessedSticks(sdl, guessed)).toEqual(sdl);
    // A trigger the mapping places nowhere, on an axis it leaves free, is guessed.
    expect(withGuessedSticks(sdl, { right_trigger: 'axis6~' }).map.right_trigger).toBe('axis6~');
  });
});

describe('numberedLayout', () => {
  it('lays a pad out as far as the numbering says: in Chrome, X and Y alone of its axes', () => {
    const { buttons, axes } = gamepad(12, [0, 0, -1, 0, 0, 0], true);
    const layout = numberedLayout({ buttons, axes }, 'hid');
    expect(layout.buttons).toHaveLength(12);
    expect(layout.buttons[2]).toEqual({ id: 'button2', usage: 0x9_0003 });
    expect(layout.axes).toEqual([
      { id: 'axis0', usage: 0x1_0030, free: false },
      { id: 'axis1', usage: 0x1_0031, free: false }
    ]);
    expect(layout.hat).toBe(true);
    // In Firefox on the Mac, every axis, in turn.
    expect(numberedLayout({ buttons, axes }, 'firefox-mac').axes.map(({ id }) => id)).toEqual(
      axes.map(({ id }) => id)
    );
  });

  it('names a pad SDL_GameControllerDB maps, its axes too where Firefox on the Mac counts them as SDL does', () => {
    // The GameSir X5 Lite's mapping, as models.json keeps it: its sixteen buttons, and its sticks
    // on DirectInput's first, second, fourth and fifth axes.
    const x5 =
      'a:b0,b:b1,back:b10,guide:b12,leftshoulder:b6,leftstick:b13,lefttrigger:b8,leftx:a0,' +
      'lefty:a1,rightshoulder:b7,rightstick:b14,righttrigger:b9,rightx:a3,righty:a4,start:b11,' +
      'x:b3,y:b4';
    const pad = gamepad(16, [0, 0, 0, 0, 0, 0]);
    const buttons = {
      south: 'button0',
      east: 'button1',
      back: 'button10',
      guide: 'button12',
      left_shoulder: 'button6',
      left_stick: 'button13',
      left_trigger: 'button8',
      right_shoulder: 'button7',
      right_stick: 'button14',
      right_trigger: 'button9',
      start: 'button11',
      west: 'button3',
      north: 'button4'
    };
    expect(fromSdl(x5, numberedLayout(pad, 'firefox-mac'))?.map).toEqual({
      ...buttons,
      leftx: 'axis0',
      lefty: 'axis1',
      rightx: 'axis3',
      righty: 'axis4'
    });
    // Chrome lists an axis for every usage up to the pad's last, so only X and Y are placed.
    expect(fromSdl(x5, numberedLayout(pad, 'hid'))?.map).toEqual({
      ...buttons,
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
    const sticks = guessSticks(layout, axes, rest);
    expect(sticks).toEqual(guessAxes(layout, axes, rest));
    expect(guessMap(layout, sticks)).toEqual({ map: sticks });
    // A mapping that names its triggers by buttons leaves those the descriptor placed on axes.
    const mappings = ['a:b1,b:b2,x:b0,y:b3,lefttrigger:b6,righttrigger:b7,leftshoulder:b4'];
    expect(guessMap(layout, sticks, { south: 'button1' }, mappings)).toEqual({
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
    expect(guessMap(layout, guessSticks(layout, axes, [0]))).toBeUndefined();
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
