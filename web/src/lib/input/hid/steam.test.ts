import { describe, expect, it } from 'vitest';
import { BATTERY_STATUSES } from '../contract';
import { controllerFilters, decoderFor, isController } from './decoders';
import { formatOf, sameControls, type ReportFormat } from './formats';
import { STEAM_CONTROLLER_MODELS, VALVE, chargeStatus } from './steam';

// The Steam Controller's decoder against reports built from SDL's reading of the pad, its
// SDL_hidapi_steam_triton.c and steam/controller_structs.h (docs/plan.md, The Steam Controller),
// and from what a player's pad showed of it, since no pad is on hand to capture.

const [USB, BLUETOOTH, PROTEUS, NEREID] = STEAM_CONTROLLER_MODELS;

/** A state report, 45 bytes after its id, as SDL's TritonMTUNoQuat_t lays it out, or with
 * `timed`, as its TritonMTUFull_t does report 0x47: a trackpad clock before the trackpads, and a
 * 16-bit motion clock, so the motion stays where it was. */
interface State {
  buttons?: number;
  triggers?: [left: number, right: number];
  sticks?: [lx: number, ly: number, rx: number, ry: number];
  /** Each trackpad's x, y and pressure, the left's then the right's. */
  pads?: [lx: number, ly: number, lp: number, rx: number, ry: number, rp: number];
  accel?: [x: number, y: number, z: number];
  gyro?: [x: number, y: number, z: number];
  timed?: true;
}

function stateReport({ buttons = 0, triggers, sticks, pads, accel, gyro, timed }: State): DataView {
  const view = new DataView(new ArrayBuffer(45));
  view.setUint8(0, 7);
  view.setUint32(1, buttons >>> 0, true);
  triggers?.forEach((v, i) => view.setInt16(5 + 2 * i, v, true));
  sticks?.forEach((v, i) => view.setInt16(9 + 2 * i, v, true));
  if (timed) view.setUint16(17, 4321, true);
  pads?.forEach((v, i) => view.setInt16((timed ? 19 : 17) + 2 * i, v, true));
  if (timed) view.setUint16(31, 1234, true);
  else view.setUint32(29, 123_456, true);
  accel?.forEach((v, i) => view.setInt16(33 + 2 * i, v, true));
  gyro?.forEach((v, i) => view.setInt16(39 + 2 * i, v, true));
  return view;
}

/** The trackpads' touch bits, the left's and the right's. */
const LEFT_TOUCH = 2 ** 25;
const RIGHT_TOUCH = 2 ** 21;

/** Report 0x43, as SDL's TritonBatteryStatus_t lays it out. */
function batteryReport(charge: number, level: number): DataView {
  const view = new DataView(new ArrayBuffer(14));
  view.setUint8(0, charge);
  view.setUint8(1, level);
  view.setUint16(2, 3900, true);
  return view;
}

/** What a format reads from a report: each button held, by id, and each axis's raw value. */
function read(format: ReportFormat, data: DataView) {
  const buttons = new Uint8Array(format.buttons.length);
  const axes = Int32Array.from(format.axes, (axis) => axis.center);
  expect(format.read(data, buttons, axes)).toBe(true);
  return {
    held: format.buttons.filter((_, i) => buttons[i] === 1).map((b) => b.id),
    axes: Object.fromEntries(format.axes.map((a, i) => [a.id, axes[i]]))
  };
}

/** What a format reads beside its controls, into arrays as the reader keeps them: the touch from
 * no finger down and the battery from unknown, as the reader starts them. */
function extras(
  format: ReportFormat,
  data: DataView,
  battery = Int32Array.of(0, BATTERY_STATUSES.indexOf('unknown')),
  touch = Float64Array.of(-1, 0, 0, -1, 0, 0)
) {
  const motion = new Float64Array(6);
  format.readExtras?.(data, touch, motion, battery);
  return {
    touch: [...touch],
    motion: [...motion],
    battery: [battery[0], BATTERY_STATUSES[battery[1]]]
  };
}

const state = (id = 0x42) => formatOf(USB, id, 45, 'usb')!;

describe('the Steam Controller’s decoder', () => {
  it('is Valve’s, at each of its ids, each carrying it one way', () => {
    expect([USB, BLUETOOTH, PROTEUS, NEREID].map((m) => [m.vendor, m.product])).toEqual([
      [VALVE, 0x1302],
      [VALVE, 0x1303],
      [VALVE, 0x1304],
      [VALVE, 0x1305]
    ]);
    expect([USB, BLUETOOTH, PROTEUS, NEREID].map((m) => m.busOf(new Map()))).toEqual([
      'usb',
      'bluetooth',
      'dongle',
      'dongle'
    ]);
    for (const model of STEAM_CONTROLLER_MODELS) {
      expect(decoderFor(model.vendor, model.product)).toBe(model);
    }
  });

  it('is listed by the picker by its ids, and opened, though it presents no gamepad', () => {
    const filters = controllerFilters();
    for (const product of [0x1302, 0x1303, 0x1304, 0x1305]) {
      expect(filters).toContainEqual({ vendorId: VALVE, productId: product });
      expect(isController({ vendorId: VALVE, productId: product, collections: [] })).toBe(true);
    }
    // The first Steam Controller, which padbench does not read.
    expect(isController({ vendorId: VALVE, productId: 0x1102, collections: [] })).toBe(false);
  });

  it('reads each button by its bit, as SDL does', () => {
    const bits: [string, number][] = [
      ['south', 0],
      ['east', 1],
      ['west', 2],
      ['north', 3],
      ['misc1', 4],
      ['right_stick', 5],
      ['start', 6],
      ['right_paddle1', 7],
      ['right_paddle2', 8],
      ['right_shoulder', 9],
      ['dpad_down', 10],
      ['dpad_right', 11],
      ['dpad_left', 12],
      ['dpad_up', 13],
      ['back', 14],
      ['left_stick', 15],
      ['guide', 16],
      ['left_paddle1', 17],
      ['left_paddle2', 18],
      ['left_shoulder', 19],
      ['misc2', 22],
      ['touchpad', 26]
    ];
    for (const [id, bit] of bits) {
      expect(read(state(), stateReport({ buttons: 2 ** bit })).held).toEqual([id]);
    }
  });

  it('reads no button from the touches of its sticks, trackpads and grips, nor the triggers’ full pull', () => {
    const touches = [20, 21, 23, 24, 25, 27, 28, 29].reduce((all, bit) => all + 2 ** bit, 0);
    expect(read(state(), stateReport({ buttons: touches })).held).toEqual([]);
  });

  it('reads its touch sensors, the sticks’ tops and the grips, by their bits, as SDL’s capsense does', () => {
    const format = state();
    expect(format.capsense).toEqual({
      raw: '[3].4-[4].5',
      sensors: ['left_stick', 'right_stick', 'left_grip', 'right_grip']
    });
    // Each sensor alone, by its bit, then all four, with the trackpads' touches and the triggers'
    // full pull, which are none of them.
    for (const [bit, touched] of [
      [24, 0b0001],
      [20, 0b0010],
      [29, 0b0100],
      [28, 0b1000]
    ]) {
      expect(format.readCapSense!(stateReport({ buttons: 2 ** bit }))).toBe(touched);
    }
    const all = [20, 24, 28, 29].reduce((sum, bit) => sum + 2 ** bit, 0);
    expect(format.readCapSense!(stateReport({ buttons: all }))).toBe(0b1111);
    const others = [21, 23, 25, 27].reduce((sum, bit) => sum + 2 ** bit, 0);
    expect(format.readCapSense!(stateReport({ buttons: others }))).toBe(0);
    // The battery's report declares them too, and reads none, so they stay as they were.
    const battery = formatOf(USB, 0x43, 14, 'usb')!;
    expect(battery.capsense).toBe(format.capsense);
    expect(battery.readCapSense).toBeUndefined();
  });

  it('reads the sticks up growing, and the triggers from 0 to 32767', () => {
    const { axes } = read(
      state(),
      stateReport({ triggers: [32767, 1200], sticks: [-32768, 32767, 1500, -900] })
    );
    expect(axes).toEqual({
      leftx: -32768,
      lefty: 32767,
      rightx: 1500,
      righty: -900,
      left_trigger: 32767,
      right_trigger: 1200
    });
    const declared = Object.fromEntries(state().axes.map((a) => [a.id, a]));
    expect(declared.lefty).toMatchObject({ min: -32768, max: 32767, center: 0, inverted: true });
    expect(declared.leftx.inverted).toBe(false);
    expect(declared.left_trigger).toMatchObject({ min: 0, max: 32767, center: 0 });
  });

  it('reads the motion in the DualSense’s axes, as SDL turns it', () => {
    const format = state();
    expect(format.motion).toMatchObject({ gyroRange: 2000, accelRange: 2 });
    const data = stateReport({ accel: [100, -200, 16384], gyro: [10, 20, -30] });
    expect(extras(format, data).motion).toEqual([10, -30, -20, 100, 16384, 200]);
  });

  it('reads each trackpad as a touch surface of its own, from the top left, as SDL places it', () => {
    const format = state();
    expect(format.touch).toEqual({
      raw: '[17]-[28]',
      contacts: 2,
      surfaces: 2,
      width: 65536,
      height: 65536
    });
    // A finger on each: the left's at the pad's least x and most y, its top left; the right's in
    // the middle, a little right and down. Each contact's id is its own, and the pressure is left
    // to the Raw tab.
    const both = stateReport({
      buttons: LEFT_TOUCH | RIGHT_TOUCH,
      pads: [-32768, 32767, 900, 100, -200, 30000]
    });
    expect(extras(format, both).touch).toEqual([0, 0, 0, 1, 32868, 32967]);
    // The right one lifted: its contact says so, with its place as the pad still sends it.
    const left = stateReport({ buttons: LEFT_TOUCH, pads: [32767, -32768, 0, 100, -200, 0] });
    expect(extras(format, left).touch).toEqual([0, 65535, 65535, -1, 32868, 32967]);
    // A trackpad clicked is pressed only as its button, not touched unless its bit says so.
    const clicked = stateReport({ buttons: 2 ** 26 });
    expect(extras(format, clicked).touch).toEqual([-1, 32768, 32767, -1, 32768, 32767]);
  });

  it('reads its controls, trackpads and motion in the same places in reports 0x42 and 0x45, and in 0x47 past its clock', () => {
    const at = {
      buttons: 1 | LEFT_TOUCH,
      sticks: [5, 6, 7, 8],
      pads: [10, 20, 30, 40, 50, 60],
      gyro: [1, 2, 3]
    } satisfies State;
    const data = stateReport(at);
    for (const [id, report] of [
      [0x45, data],
      [0x47, stateReport({ ...at, timed: true })]
    ] as const) {
      const other = formatOf(USB, id, 45, 'usb')!;
      expect(sameControls(state(), other)).toBe(true);
      expect(read(other, report)).toEqual(read(state(), data));
      expect(extras(other, report)).toEqual(extras(state(), data));
    }
    expect(formatOf(USB, 0x47, 45, 'usb')!.touch?.raw).toBe('[19]-[30]');
  });

  it('reads its battery from report 0x43, with the controls and trackpads left as they were', () => {
    const format = formatOf(USB, 0x43, 14, 'usb')!;
    expect(sameControls(state(), format)).toBe(true);
    expect(format.touch).toEqual(state().touch);
    const touch = Float64Array.of(0, 100, 200, -1, 0, 0);
    expect(extras(format, batteryReport(1, 64), undefined, touch).touch).toEqual([
      0, 100, 200, -1, 0, 0
    ]);
    expect(format.battery).toEqual({ raw: '[1]', max: 100 });
    expect(extras(format, batteryReport(1, 64)).battery).toEqual([64, 'discharging']);
    expect(extras(format, batteryReport(2, 30)).battery).toEqual([30, 'charging']);
    expect(extras(format, batteryReport(4, 100)).battery).toEqual([100, 'full']);
    expect(extras(format, batteryReport(3, 50)).battery).toEqual([50, 'unknown']);
  });

  it('names the charge states SDL names, and no other', () => {
    expect([0, 1, 2, 3, 4, 5].map(chargeStatus)).toEqual([
      'unknown',
      'discharging',
      'charging',
      'unknown',
      'full',
      'unknown'
    ]);
  });

  it('leaves its battery to report 0x43, which its state reports never change', () => {
    const battery = Int32Array.of(0, BATTERY_STATUSES.indexOf('unknown'));
    expect(extras(state(), stateReport({}), battery).battery).toEqual([0, 'unknown']);
    extras(formatOf(USB, 0x43, 14, 'usb')!, batteryReport(1, 64), battery);
    expect(extras(state(), stateReport({}), battery).battery).toEqual([64, 'discharging']);
  });

  it('declares each format on its own bus, and the reports a dongle passes on', () => {
    expect(formatOf(BLUETOOTH, 0x45, 45, 'bluetooth')?.bus).toBe('bluetooth');
    expect(formatOf(PROTEUS, 0x42, 64, 'dongle')?.bus).toBe('dongle');
    expect(formatOf(USB, 0x42, 45, 'bluetooth')).toBeUndefined();
  });

  it('reads the reports its Puck passes on at the 53 bytes it declares them at, as a player’s pad showed', () => {
    // The state carries its orientation after its motion, as SDL's TritonMTUFull_t lays it out,
    // and the battery's report bytes of earlier reports after its own: both are passed over.
    const short = stateReport({
      buttons: 1 | LEFT_TOUCH,
      sticks: [5, 6, 7, 8],
      pads: [10, 20, 30, 40, 50, 60],
      accel: [1, 2, 16384],
      gyro: [3, 4, 5]
    });
    const long = new DataView(new ArrayBuffer(53));
    new Uint8Array(long.buffer).set(new Uint8Array(short.buffer));
    [32767, 0, 0, 0].forEach((v, i) => long.setInt16(45 + 2 * i, v, true));
    const format = formatOf(PROTEUS, 0x42, 53, 'dongle')!;
    expect(read(format, long)).toEqual(read(state(), short));
    expect(extras(format, long)).toEqual(extras(state(), short));
    const battery = new Uint8Array(53).fill(0xa5);
    battery.set(new Uint8Array(batteryReport(1, 94).buffer));
    expect(
      extras(formatOf(PROTEUS, 0x43, 53, 'dongle')!, new DataView(battery.buffer)).battery
    ).toEqual([94, 'discharging']);
    // Reports 0x44 and 0x7b, which it also sends and SDL reads neither of, are read by no format.
    expect(formatOf(PROTEUS, 0x44, 53, 'dongle')).toBeUndefined();
    expect(formatOf(PROTEUS, 0x7b, 53, 'dongle')).toBeUndefined();
  });

  it('keeps its mouse and keyboard off through its link, on every bus', () => {
    for (const model of STEAM_CONTROLLER_MODELS) {
      const link = model.link!('usb', new Map([[0x80, 9]]));
      expect(link.done).toBe(true);
      expect(link.advance(0).write).toMatchObject({ id: 0x01, feature: true });
      expect(link.can('motors')).toBe(true);
    }
  });
});
