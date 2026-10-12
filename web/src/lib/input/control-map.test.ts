import { describe, expect, it } from 'vitest';
import {
  normalizeAxis,
  type DeviceInfo,
  type DeviceState,
  type HidItem,
  type InputBatch,
  type InputSink
} from './contract';
import {
  NamedControls,
  fits,
  hasNumbered,
  nameControls,
  nameState,
  wholeSticks,
  type ControlMap,
  type Resolved
} from './control-map';
import { genericLayout, genericModel } from './hid/generic';
import { fromSdl } from './sdl-mapping';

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

/** GP2040-CE's Generic HID descriptor at v0.7.12: 32 buttons, a hat, X, Y, Z and Rz. */
const GP2040 = [
  {
    usagePage: 1,
    usage: 5,
    inputReports: [[0, 9]] as [number, number][],
    items: [
      item(1, 32, { usageMinimum: 0x9_0001, usageMaximum: 0x9_0020 }),
      item(4, 1, { usages: [0x1_0039], logicalMaximum: 7, hasNull: true }),
      item(4, 1, { isConstant: true, isArray: true }),
      item(8, 4, { usages: [0x1_0030, 0x1_0031, 0x1_0032, 0x1_0035], logicalMaximum: 255 })
    ]
  }
];

/** Its record's map, from its firmware's HIDDriver.cpp: B3 B1 B2 B4 as Buttons 1 to 4, then L1
 * R1, L2 R2, S1 S2, L3 R3, A1 A2; Buttons 17 to 20 repeat the d-pad its hat gives. */
const GP2040_MAP: ControlMap = {
  map: {
    west: 'button0',
    south: 'button1',
    east: 'button2',
    north: 'button3',
    left_shoulder: 'button4',
    right_shoulder: 'button5',
    left_trigger: 'button6',
    right_trigger: 'button7',
    back: 'button8',
    start: 'button9',
    left_stick: 'button10',
    right_stick: 'button11',
    guide: 'button12',
    misc1: 'button13',
    leftx: 'axis0',
    lefty: 'axis1',
    rightx: 'axis2',
    righty: 'axis5'
  },
  repeats: ['button16', 'button17', 'button18', 'button19']
};

const format = genericModel(0x10c4, 0x82c0, GP2040)!.formats[0];
const BOARD: DeviceInfo = {
  id: 'webhid:0',
  source: 'webhid',
  key: '10c4:82c0',
  name: 'GP2040-CE (Generic)',
  vendor: 0x10c4,
  product: 0x82c0,
  bus: 'unknown',
  buttons: format.buttons,
  axes: format.axes,
  capabilities: { buttonChanges: { kind: 'complete' }, reportRate: 'reports' },
  hid: { productName: 'GP2040-CE (Generic)', collections: GP2040 }
};
const index = (list: readonly { id: string }[], id: string) => list.findIndex((c) => c.id === id);
const sourceButton = (id: string) => index(BOARD.buttons, id);

describe('nameControls', () => {
  const naming = nameControls(BOARD, GP2040_MAP)!;

  it('names GP2040-CE as its record says, its triggers that only click as axes', () => {
    expect(naming.buttons.map(({ id }) => id)).toEqual([
      'west',
      'south',
      'east',
      'north',
      'left_shoulder',
      'right_shoulder',
      'back',
      'start',
      'left_stick',
      'right_stick',
      'guide',
      'misc1',
      'button14',
      'button15',
      ...Array.from({ length: 12 }, (_, i) => `button${20 + i}`),
      'dpad_up',
      'dpad_right',
      'dpad_down',
      'dpad_left'
    ]);
    // Raw names stay the source's.
    expect(naming.buttons[1]).toEqual({ id: 'south', raw: '[0].1' });
    expect(naming.axes).toEqual([
      { id: 'leftx', raw: '[5]', min: 0, max: 255, center: 128, inverted: false },
      { id: 'lefty', raw: '[6]', min: 0, max: 255, center: 128, inverted: false },
      { id: 'rightx', raw: '[7]', min: 0, max: 255, center: 128, inverted: false },
      { id: 'righty', raw: '[8]', min: 0, max: 255, center: 128, inverted: false },
      { id: 'left_trigger', raw: '[0].6', min: 0, max: 1, center: 0, inverted: false },
      { id: 'right_trigger', raw: '[0].7', min: 0, max: 1, center: 0, inverted: false }
    ]);
  });

  it('says where each value comes from', () => {
    expect(naming.buttonOf[sourceButton('button1')]).toBe(1);
    expect(naming.buttonOf[sourceButton('button6')]).toBe(-1);
    expect(naming.clickOf[sourceButton('button6')]).toBe(4);
    expect(naming.buttonOf[sourceButton('button16')]).toBe(-1);
    expect(naming.clickOf[sourceButton('button16')]).toBe(-1);
    expect(naming.buttonOf[sourceButton('dpad_up')]).toBe(index(naming.buttons, 'dpad_up'));
    expect([...naming.sourceOf]).toEqual([0, 1, 2, 3, -1 - 6, -1 - 7]);
  });

  it('turns a state into the names', () => {
    const state: DeviceState = {
      t: 5,
      held: [sourceButton('button1'), sourceButton('button6'), sourceButton('button16')],
      axes: [0, 128, 255, 64],
      changeCount: 3
    };
    expect(nameState(naming, state)).toEqual({
      t: 5,
      held: [1],
      axes: [0, 128, 255, 64, 1, 0],
      changeCount: 3
    });
  });

  it('rests a trigger named from an axis at its end, and turns an axis that runs the other way', () => {
    const named = nameControls(BOARD, {
      map: { left_trigger: 'axis2', right_trigger: 'axis5~', lefty: 'axis1~' }
    })!;
    const axis = (id: string) => named.axes.find((a) => a.id === id);
    expect(axis('left_trigger')).toMatchObject({ center: 0, inverted: false });
    expect(axis('right_trigger')).toMatchObject({ center: 255, inverted: true });
    expect(axis('lefty')).toMatchObject({ center: 128, inverted: true });
  });

  it("declares a stick with the range its map gives, as assumed, and reads it past that range to the axis's ends", () => {
    // A stick a full push carries from 0.15 to 0.85 of its axis, as a Switch 2 Pro Controller's
    // sticks cover their 12 bits, read as the Gamepad API gives it, from -1 to 1; and an axis the
    // map names with no range.
    const pad = {
      buttons: [],
      axes: [
        { id: 'axis0', raw: 'A0', min: -1, max: 1, center: 0, inverted: false },
        { id: 'axis1', raw: 'A1', min: -1, max: 1, center: 0, inverted: false },
        { id: 'axis2', raw: 'A2', min: -1, max: 1, center: 0, inverted: false }
      ]
    } satisfies Pick<DeviceInfo, 'buttons' | 'axes'>;
    const named = nameControls(pad, {
      map: { leftx: 'axis0', lefty: 'axis1~', rightx: 'axis2' },
      ranges: { leftx: [0.15, 0.5, 0.85], lefty: [0.15, 0.5, 0.85] }
    })!;
    const [x, y, other] = named.axes;
    expect([x.min, x.center, x.max].map((v) => Math.round(v * 100) / 100)).toEqual([-0.7, 0, 0.7]);
    expect(y).toMatchObject({ id: 'lefty', inverted: true });
    // The range stands in for the pad's own calibration, which the source did not read, so each
    // axis given one is declared as assumed, and one given none is not.
    expect([x.assumed, y.assumed, other.assumed]).toEqual([true, true, undefined]);
    // Pushed past its range, each reads beyond its edge, up and to the right alike.
    const pushed = nameState(named, { t: 0, held: [], axes: [0.84, -0.84], changeCount: 0 });
    expect(normalizeAxis(x, pushed.axes[0])).toBeCloseTo(1.2);
    expect(normalizeAxis(y, pushed.axes[1])).toBeCloseTo(1.2);
    // But never past the axis's own ends.
    expect(nameState(named, { t: 0, held: [], axes: [1.5, 0], changeCount: 0 }).axes[0]).toBe(1);
  });

  it('splits an axis into two triggers, each pulled from its middle out, as Windows gives an Xbox pad', () => {
    // Z, 0 to 255 about its middle: the left trigger its upper half, the right its lower.
    const named = nameControls(BOARD, {
      map: { right_trigger: 'axis2-', left_trigger: 'axis2+', leftx: 'axis0' }
    })!;
    expect(named.axes.map(({ id }) => id)).toEqual([
      'leftx',
      'axis1',
      'left_trigger',
      'right_trigger',
      'axis5'
    ]);
    expect([...named.sourceOf]).toEqual([0, 1, 2, 2, 3]);
    const [left, right] = [named.axes[2], named.axes[3]];
    /** Both triggers, from 0 let go to 1 pulled all the way, with Z at `z`. */
    const pulled = (z: number) => {
      const state = nameState(named, { t: 0, held: [], axes: [128, 128, z, 128], changeCount: 0 });
      return [normalizeAxis(left, state.axes[2]), normalizeAxis(right, state.axes[3])];
    };
    // At rest both are let go; each is pulled all the way at its end, while the other rests.
    expect(pulled(128)).toEqual([0, 0]);
    expect(pulled(255)).toEqual([1, 0]);
    expect(pulled(0)).toEqual([0, 1]);
    expect(pulled(64)).toEqual([0, 0.5]);
  });

  it('names an axis declared resting at an end, as a trigger rests, from its middle all the same', () => {
    // Axes the Gamepad API declared resting at -1, as they rested when the pad connected, which a
    // map names a stick, a trigger, and half of one for another.
    const rest = { min: -1, max: 1, center: -1, inverted: false };
    const pad = {
      buttons: [],
      axes: [
        { id: 'axis0', raw: 'A0', ...rest },
        { id: 'axis1', raw: 'A1', ...rest },
        { id: 'axis2', raw: 'A2', ...rest }
      ]
    } satisfies Pick<DeviceInfo, 'buttons' | 'axes'>;
    const named = nameControls(pad, {
      map: { leftx: 'axis0', left_trigger: 'axis1', right_trigger: 'axis2+' }
    })!;
    const [x, left, right] = named.axes;
    expect(x).toMatchObject({ id: 'leftx', center: 0 });
    expect(left).toMatchObject({ id: 'left_trigger', center: -1 });
    expect(right).toMatchObject({ id: 'right_trigger', min: 0, center: 0, max: 1 });
  });

  it('takes half an axis for a trigger alone, and never a half and the whole axis together', () => {
    const named = nameControls(BOARD, {
      map: { leftx: 'axis2+', left_trigger: 'axis2+', right_trigger: 'axis2', rightx: 'axis5-' }
    })!;
    // A stick is never half an axis; the whole of an axis split in halves is taken; and half an
    // axis names nothing but a trigger.
    expect(named.axes.map(({ id }) => id)).toEqual(['axis0', 'axis1', 'left_trigger', 'axis5']);
    const whole = nameControls(BOARD, { map: { right_trigger: 'axis2', left_trigger: 'axis2+' } })!;
    expect(whole.axes.map(({ id }) => id)).toEqual(['axis0', 'axis1', 'right_trigger', 'axis5']);
  });

  it('passes over what cannot apply, and names nothing where nothing does', () => {
    const named = nameControls(BOARD, {
      map: {
        // The hat gives the d-pad already; there is no button 40; a button is no axis, nor an
        // axis a stick's button; and one numbered control names one control.
        dpad_up: 'button16',
        south: 'button40',
        east: 'axis0',
        leftx: 'button3',
        west: 'button2',
        north: 'button2'
      }
    })!;
    expect(named.buttons.filter(({ id }) => !id.startsWith('button')).map(({ id }) => id)).toEqual([
      'west',
      'dpad_up',
      'dpad_right',
      'dpad_down',
      'dpad_left'
    ]);
    expect(named.axes.map(({ id }) => id)).toEqual(['axis0', 'axis1', 'axis2', 'axis5']);
    expect(nameControls(BOARD, { map: { south: 'button40' }, repeats: ['button99'] })).toBe(
      undefined
    );
  });

  it('knows a device with nothing to name', () => {
    expect(hasNumbered(BOARD)).toBe(true);
    expect(hasNumbered({ buttons: [{ id: 'south' }], axes: [] })).toBe(false);
  });
});

describe('fromSdl', () => {
  const layout = genericLayout(GP2040)!;

  it("takes SDL_GameControllerDB's buttons as padbench numbers them, and its axes by their order", () => {
    // The database's one entry for 10c4:82c0, KADE's, whose right stick is its sixth axis: on
    // GP2040-CE, with four, that is no axis at all.
    const kade =
      'a:b1,b:b2,back:b8,leftshoulder:b4,leftstick:b10,lefttrigger:b6,leftx:a0,lefty:a1,' +
      'rightshoulder:b5,rightstick:b11,righttrigger:b7,rightx:a2,righty:a5,start:b9,x:b0,y:b3';
    expect(fromSdl(kade, layout)?.map).toEqual({
      south: 'button1',
      east: 'button2',
      back: 'button8',
      left_shoulder: 'button4',
      left_stick: 'button10',
      left_trigger: 'button6',
      leftx: 'axis0',
      lefty: 'axis1',
      right_shoulder: 'button5',
      right_stick: 'button11',
      right_trigger: 'button7',
      rightx: 'axis2',
      start: 'button9',
      west: 'button0',
      north: 'button3'
    });
    // DirectInput's fourth axis is GP2040-CE's Rz, whose own number is 5.
    expect(fromSdl('righty:a3~,dpup:h0.1,lefttrigger:+a2', layout)?.map).toEqual({
      righty: 'axis5~'
    });
  });

  it('matches no axis where one took a number left over, nor a button where they skip', () => {
    const android = genericLayout([
      {
        usagePage: 1,
        usage: 5,
        inputReports: [],
        items: [
          item(1, 2, { usages: [0x9_0001, 0x9_0003] }),
          item(6, 1, { isConstant: true }),
          item(8, 3, { usages: [0x1_0030, 0x1_0031, 0x2_00c5], logicalMaximum: 255 })
        ]
      }
    ])!;
    expect(fromSdl('a:b0,b:b1,leftx:a0,lefttrigger:a2', android)).toBeUndefined();
  });
});

describe('wholeSticks', () => {
  it('leaves out a stick a map names one axis of, and keeps no map that names nothing else', () => {
    // A check of every control stopped after the left stick's first step, as Firefox on a Mac kept
    // one of a GameSir X5 Lite: no stick, and nothing else.
    expect(wholeSticks({ map: { leftx: 'axis2' } })).toBeUndefined();
    // Its left stick whole, and its right stick by one axis, beside a button.
    const map: ControlMap = {
      map: { leftx: 'axis0', lefty: 'axis1', righty: 'axis5', south: 'button1' },
      repeats: ['button9']
    };
    expect(wholeSticks(map)).toEqual({
      map: { leftx: 'axis0', lefty: 'axis1', south: 'button1' },
      repeats: ['button9']
    });
    expect(wholeSticks({ map: { rightx: 'axis2', righty: 'axis5~' } })).toEqual({
      map: { rightx: 'axis2', righty: 'axis5~' }
    });
  });
});

describe('fits', () => {
  // HORI's Fighting Stick α in its PS4 mode, as its capture's items give it: the sticks on X, Y, Z
  // and Rz, the hat, fourteen buttons, a counter, and L2 and R2 on Rx and Ry; and its record's map.
  const descriptor = (...items: HidItem[]) => [
    { usagePage: 1, usage: 5, inputReports: [] as [number, number][], items }
  ];
  const sticks = item(8, 4, {
    usages: [0x1_0030, 0x1_0031, 0x1_0032, 0x1_0035],
    logicalMaximum: 255
  });
  const hat = item(4, 1, { usages: [0x1_0039], logicalMaximum: 7, hasNull: true });
  const counter = item(6, 1, { usages: [0xff00_0020] });
  const triggers = item(8, 2, { usages: [0x1_0033, 0x1_0034], logicalMaximum: 255 });
  const buttons = (count: number) =>
    item(1, count, { usageMinimum: 0x9_0001, usageMaximum: 0x9_0000 + count });
  const STICK = descriptor(sticks, hat, buttons(14), counter, triggers);
  const STICK_MAP: ControlMap = {
    map: {
      west: 'button0',
      south: 'button1',
      left_trigger: 'axis3',
      right_trigger: 'axis4',
      guide: 'button12',
      touchpad: 'button13'
    },
    repeats: ['button6', 'button7']
  };

  it('fits a descriptor that declares what a map names, each at the usage its number stands for', () => {
    expect(fits(STICK_MAP, genericLayout(STICK)!)).toBe(true);
    expect(fits(GP2040_MAP, genericLayout(GP2040)!)).toBe(true);
    // An axis that runs the other way, or half of one, is the axis.
    expect(fits({ map: { lefty: 'axis1~', left_trigger: 'axis2+' } }, genericLayout(STICK)!)).toBe(
      true
    );
  });

  it('fits none where a number it names stands for another usage there, or for nothing', () => {
    // Thirteen buttons: none is Button 14, the touchpad's.
    const fewer = descriptor(sticks, hat, buttons(13), item(1, 1, { isConstant: true }), counter);
    expect(fits(STICK_MAP, genericLayout(fewer)!)).toBe(false);
    // Consumer Home off the Button page, which takes the number Button 14 would have.
    const home = descriptor(sticks, hat, buttons(13), item(1, 1, { usages: [0xc_0223] }), counter);
    expect(genericLayout(home)!.buttons.at(-1)).toEqual({ id: 'button13', usage: 0xc_0223 });
    expect(fits(STICK_MAP, genericLayout(home)!)).toBe(false);
    // L2 and R2 on brake and accelerator, which take the numbers left over, Rx's and Ry's.
    const pedals = descriptor(
      sticks,
      hat,
      buttons(14),
      counter,
      item(8, 2, { usages: [0x2_00c5, 0x2_00c4], logicalMaximum: 255 })
    );
    expect(genericLayout(pedals)!.axes.map(({ id }) => id)).toContain('axis3');
    expect(fits(STICK_MAP, genericLayout(pedals)!)).toBe(false);
  });
});

/** A sink that keeps every call. */
function recorder() {
  const calls: [string, ...unknown[]][] = [];
  const sink: InputSink = {
    connected: (device, state) => calls.push(['connected', device, state]),
    changed: (device, state) => calls.push(['changed', device, state]),
    input: (batch) => calls.push(['input', batch]),
    rate: (measurement) => calls.push(['rate', measurement]),
    gap: (gap) => calls.push(['gap', gap]),
    disconnected: (device, t) => calls.push(['disconnected', device, t]),
    status: (kind, status) => calls.push(['status', kind, status])
  };
  return { calls, sink };
}

const AT_REST: DeviceState = { t: 100, held: [], axes: [128, 128, 128, 128], changeCount: 0 };
const fromRecord: Resolved = { map: GP2040_MAP, from: 'record' };

describe('NamedControls', () => {
  it('passes a device it has nothing to name as it came', () => {
    const { calls, sink } = recorder();
    const named = new NamedControls(sink);
    named.resolveWith(() => fromRecord);
    const pad: DeviceInfo = { ...BOARD, id: 'webhid:1', buttons: [{ id: 'south' }], axes: [] };
    const batch: InputBatch = {
      device: 'webhid:1',
      firstChange: 0,
      buttons: [[200, 0, 1]],
      axes: []
    };
    named.connected(pad, AT_REST);
    named.input(batch);
    expect(calls).toEqual([
      ['connected', pad, AT_REST],
      ['input', batch]
    ]);
    expect(calls[1][1]).toBe(batch);
  });

  it('names a pad its map covers, and its input with it', () => {
    const { calls, sink } = recorder();
    const named = new NamedControls(sink);
    named.resolveWith((device) => (device.key === '10c4:82c0' ? fromRecord : undefined));
    named.connected(BOARD, AT_REST);
    const [, info, state] = calls[0] as [string, DeviceInfo, DeviceState];
    expect(info.named).toBe('record');
    expect(info.buttons[1].id).toBe('south');
    expect(state).toEqual({ ...AT_REST, axes: [128, 128, 128, 128, 0, 0] });

    // South, then L2, which only clicks, and Button 17, which repeats the hat's up; and the left
    // stick pushed in the same report as L2.
    named.input({
      device: BOARD.id,
      firstChange: 0,
      buttons: [
        [200, sourceButton('button1'), 1],
        [300, sourceButton('button6'), 1],
        [300, sourceButton('button16'), 1],
        [300, sourceButton('dpad_up'), 1]
      ],
      axes: [[300, 0, 128, 128, 128]],
      reports: []
    });
    expect(calls[1]).toEqual([
      'input',
      {
        device: BOARD.id,
        firstChange: 0,
        buttons: [
          [200, 1, 1],
          [300, index(info.buttons, 'dpad_up'), 1]
        ],
        axes: [[300, 0, 128, 128, 128, 1, 0]],
        reports: []
      }
    ]);
    // The changes it delivered are counted, not the source's.
    named.input({
      device: BOARD.id,
      firstChange: 4,
      buttons: [[400, sourceButton('button6'), 0]],
      axes: []
    });
    expect(calls[2]).toEqual([
      'input',
      { device: BOARD.id, firstChange: 2, buttons: [], axes: [[400, 0, 128, 128, 128, 0, 0]] }
    ]);
  });

  it('declares a pad again when its map comes, as it was then, and keeps what follows later', () => {
    const { calls, sink } = recorder();
    const named = new NamedControls(sink);
    named.connected(BOARD, AT_REST);
    expect(calls[0]).toEqual(['connected', BOARD, AT_REST]);
    named.input({
      device: BOARD.id,
      firstChange: 0,
      buttons: [[200, sourceButton('button6'), 1]],
      axes: [[250, 10, 128, 128, 128]]
    });
    // The models are read: the board is named, as it stands at its latest time.
    named.resolveWith(() => fromRecord);
    expect(calls[2]).toEqual([
      'changed',
      {
        ...BOARD,
        buttons: nameControls(BOARD, GP2040_MAP)!.buttons,
        axes: expect.any(Array),
        named: 'record'
      },
      { t: 250, held: [], axes: [10, 128, 128, 128, 1, 0], changeCount: 1 }
    ]);
    // Asked again with nothing changed, it says nothing.
    named.refresh();
    expect(calls).toHaveLength(3);
    // Input at that same time comes after the declaration.
    named.input({
      device: BOARD.id,
      firstChange: 1,
      buttons: [[250, sourceButton('button1'), 1]],
      axes: []
    });
    expect(calls[3]).toEqual([
      'input',
      { device: BOARD.id, firstChange: 1, buttons: [[251, 1, 1]], axes: [] }
    ]);
    // A map that goes declares the board as its source did.
    named.resolveWith(() => undefined);
    expect(calls[4]).toEqual([
      'changed',
      BOARD,
      {
        t: 251,
        held: [sourceButton('button6'), sourceButton('button1')].sort((a, b) => a - b),
        axes: [10, 128, 128, 128],
        changeCount: 2
      }
    ]);
    named.disconnected(BOARD.id, 300);
    named.refresh();
    expect(calls.at(-1)).toEqual(['disconnected', BOARD.id, 300]);
  });

  it('tells what names a device where its axes rested as its source declared it, and keeps it', () => {
    const { sink } = recorder();
    const named = new NamedControls(sink);
    const rested: (readonly number[])[] = [];
    named.resolveWith((_, rest) => {
      rested.push(rest);
      return fromRecord;
    });
    named.connected(BOARD, AT_REST);
    expect(rested).toEqual([AT_REST.axes]);
    expect(named.source(BOARD.id)).toBe(BOARD);
    // Moved since, and named afresh: where the axes rested is as it was.
    named.input({ device: BOARD.id, firstChange: 0, buttons: [], axes: [[200, 0, 0, 255, 255]] });
    named.resolveWith((_, rest) => {
      rested.push(rest);
      return fromRecord;
    });
    expect(rested[1]).toEqual(AT_REST.axes);
    // Declared anew by its source, as from another report: where they rest then.
    named.changed(BOARD, { ...AT_REST, t: 300, axes: [0, 128, 128, 128] });
    expect(rested.at(-1)).toEqual([0, 128, 128, 128]);
    expect(named.source('webhid:9')).toBeUndefined();
  });

  it('names a device afresh as each of its axes first reads anything but 0, and says which have', () => {
    const { calls, sink } = recorder();
    const named = new NamedControls(sink);
    const heard: number[][] = [];
    named.resolveWith((_, rest, live) => {
      heard.push([...live]);
      // The record's map, once its third axis has read anything but 0.
      return live[2] ? fromRecord : undefined;
    });
    named.connected(BOARD, { ...AT_REST, axes: [128, 128, 0, 0] });
    expect(heard).toEqual([[1, 1, 0, 0]]);
    // Its third axis moves: it is named afresh, and declared anew with the map that now names it.
    named.input({ device: BOARD.id, firstChange: 0, buttons: [], axes: [[200, 128, 128, 5, 0]] });
    expect(heard.at(-1)).toEqual([1, 1, 1, 0]);
    expect(calls.at(-1)?.[0]).toBe('changed');
    // Moved again, it asks nothing more.
    const asked = heard.length;
    named.input({ device: BOARD.id, firstChange: 0, buttons: [], axes: [[300, 128, 128, 9, 0]] });
    expect(heard).toHaveLength(asked);
    expect(calls.at(-1)?.[0]).toBe('input');
  });
});
