import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { HidDescription, HidItem } from '../contract';
import { fromHex } from '../hex';
import { formatOf, readBits, sameControls } from './formats';
import { genericLayout, genericModel, logicalRange } from './generic';

// Descriptors as Chromium gives them: every item of a top-level collection's input reports, its
// children's included, in order, with extended usages.

function item(reportId: number, size: number, count: number, rest: Partial<HidItem> = {}): HidItem {
  return {
    reportId,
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

const buttons = (reportId: number, from: number, to: number) =>
  item(reportId, 1, to - from + 1, { usageMinimum: 0x9_0000 | from, usageMaximum: 0x9_0000 | to });
const values = (reportId: number, size: number, usages: number[], min: number, max: number) =>
  item(reportId, size, usages.length, { usages, logicalMinimum: min, logicalMaximum: max });
const hat = (reportId: number, size: number, min: number, max: number) =>
  item(reportId, size, 1, {
    usages: [0x1_0039],
    logicalMinimum: min,
    logicalMaximum: max,
    hasNull: true
  });
const padding = (reportId: number, bits: number) =>
  item(reportId, bits, 1, { isConstant: true, isArray: true });

function gamepad(...items: HidItem[]): HidDescription['collections'] {
  return [{ usagePage: 1, usage: 5, inputReports: [], items }];
}

const [X, Y, Z, RX, RY, RZ] = [0x1_0030, 0x1_0031, 0x1_0032, 0x1_0033, 0x1_0034, 0x1_0035];
const [ACCELERATOR, BRAKE] = [0x2_00c4, 0x2_00c5];

/** GP2040-CE's Generic HID descriptor, at its release v0.7.12 (HIDDescriptors.h): 32 buttons, a
 * hat and four bits of padding, then X, Y, Z and Rz, one byte each, with no report id. */
const GP2040 = gamepad(
  buttons(0, 1, 32),
  hat(0, 4, 0, 7),
  padding(0, 4),
  values(0, 8, [X, Y, Z, RZ], 0, 255)
);

const view = (bytes: number[]) => new DataView(Uint8Array.from(bytes).buffer);

/** Reads one report with a model's format for it, into fresh arrays. */
function read(collections: HidDescription['collections'], id: number, bytes: number[]) {
  const model = genericModel(0x1234, 0x5678, collections)!;
  const format = formatOf(model, id, bytes.length, 'unknown')!;
  const held = new Uint8Array(format.buttons.length);
  const axes = Int32Array.from(format.axes, (axis) => axis.center);
  format.read(view(bytes), held, axes);
  const ids = (list: readonly { id: string }[], on: ArrayLike<number>) =>
    list.filter((_, i) => on[i]).map(({ id }) => id);
  return {
    held: ids(format.buttons, held),
    axes: Object.fromEntries(format.axes.map((axis, i) => [axis.id, axes[i]]))
  };
}

describe('genericModel', () => {
  it("numbers GP2040-CE's controls as Chrome does, its hat the d-pad", () => {
    const model = genericModel(0x10c4, 0x82c0, GP2040)!;
    expect(model.formats).toHaveLength(1);
    const [format] = model.formats;
    expect(format).toMatchObject({
      id: 0,
      length: 9,
      bus: 'unknown',
      reduced: false,
      continuous: false
    });
    expect(model.busOf(new Map([[0, 9]]))).toBe('unknown');
    expect(model.output).toBeUndefined();
    expect(format.buttons.map(({ id }) => id)).toEqual([
      ...Array.from({ length: 32 }, (_, i) => `button${i}`),
      'dpad_up',
      'dpad_right',
      'dpad_down',
      'dpad_left'
    ]);
    expect(format.buttons[9]).toEqual({ id: 'button9', raw: '[1].1' });
    expect(format.buttons.at(-1)).toEqual({ id: 'dpad_left', raw: '[4].0-3' });
    // Rz keeps its own number, 5, as in Chrome, though Rx and Ry are missing.
    expect(format.axes).toEqual([
      { id: 'axis0', raw: '[5]', min: 0, max: 255, center: 128, inverted: false },
      { id: 'axis1', raw: '[6]', min: 0, max: 255, center: 128, inverted: false },
      { id: 'axis2', raw: '[7]', min: 0, max: 255, center: 128, inverted: false },
      { id: 'axis5', raw: '[8]', min: 0, max: 255, center: 128, inverted: false }
    ]);
    expect(genericLayout(GP2040)).toEqual({
      buttons: Array.from({ length: 32 }, (_, i) => ({ id: `button${i}`, usage: 0x9_0001 + i })),
      axes: [
        { id: 'axis0', usage: X, free: false },
        { id: 'axis1', usage: Y, free: false },
        { id: 'axis2', usage: Z, free: false },
        { id: 'axis5', usage: RZ, free: false }
      ],
      hat: true
    });
  });

  it('reads its report: the buttons, the hat and the sticks', () => {
    // Button 2, GP2040-CE's B1; the hat at 4, down, and Button 18, which repeats it; and the
    // sticks.
    expect(read(GP2040, 0, [0x02, 0x00, 0x02, 0x00, 0x04, 0, 128, 255, 64])).toEqual({
      held: ['button1', 'button17', 'dpad_down'],
      axes: { axis0: 0, axis1: 128, axis2: 255, axis5: 64 }
    });
    // At rest the hat is 8, outside its range: nothing held.
    expect(read(GP2040, 0, [0, 0, 0, 0, 0x08, 128, 128, 128, 128]).held).toEqual([]);
  });

  it('reads a hat of eight positions, or four, from wherever its range starts', () => {
    const eight = [0, 1, 2, 3, 4, 5, 6, 7].map((p) => read(GP2040, 0, [0, 0, 0, 0, p, 0, 0, 0, 0]));
    expect(eight.map((r) => r.held)).toEqual([
      ['dpad_up'],
      ['dpad_up', 'dpad_right'],
      ['dpad_right'],
      ['dpad_right', 'dpad_down'],
      ['dpad_down'],
      ['dpad_down', 'dpad_left'],
      ['dpad_left'],
      ['dpad_up', 'dpad_left']
    ]);
    const four = gamepad(hat(0, 2, 0, 3), padding(0, 6));
    expect([0, 1, 2, 3].map((p) => read(four, 0, [p]).held)).toEqual([
      ['dpad_up'],
      ['dpad_right'],
      ['dpad_down'],
      ['dpad_left']
    ]);
    // From 1 to 8, with 0 its null state.
    const fromOne = gamepad(hat(0, 4, 1, 8), padding(0, 4));
    expect(read(fromOne, 0, [0]).held).toEqual([]);
    expect(read(fromOne, 0, [1]).held).toEqual(['dpad_up']);
    expect(read(fromOne, 0, [8]).held).toEqual(['dpad_up', 'dpad_left']);
  });

  it('reads fields that start inside a byte, and signed ones', () => {
    // Ten buttons, then X and Y in twelve signed bits each, then two bits of padding.
    const packed = gamepad(buttons(0, 1, 10), values(0, 12, [X, Y], -2048, 2047), padding(0, 2));
    const format = genericModel(1, 2, packed)!.formats[0];
    expect(format.length).toBe(5);
    expect(format.axes.map(({ raw, min, max, center }) => ({ raw, min, max, center }))).toEqual([
      { raw: '[1].2-[2].5', min: -2048, max: 2047, center: 0 },
      { raw: '[2].6-[4].1', min: -2048, max: 2047, center: 0 }
    ]);
    // Button 10 held; X at −2048, 0x800; Y at 1000, 0x3e8.
    const bits = 0x200 | (0x800 << 10) | (0x3e8 << 22);
    const bytes = [0, 1, 2, 3].map((i) => (bits >>> (8 * i)) & 0xff);
    expect(read(packed, 0, [...bytes, 0])).toEqual({
      held: ['button9'],
      axes: { axis0: -2048, axis1: 1000 }
    });
  });

  it('reads each report id into one set of controls, which a usage in both shares', () => {
    const collections = gamepad(
      buttons(1, 1, 8),
      values(1, 8, [X, Y], 0, 255),
      buttons(2, 9, 12),
      padding(2, 4),
      values(2, 8, [RZ, X], 0, 255)
    );
    const model = genericModel(1, 2, collections)!;
    const [one, two] = [1, 2].map((id) => model.formats.find((format) => format.id === id)!);
    expect(sameControls(one, two)).toBe(true);
    expect(one.buttons.map(({ id }) => id)).toEqual(
      Array.from({ length: 12 }, (_, i) => `button${i}`)
    );
    expect(one.axes.map(({ id }) => id)).toEqual(['axis0', 'axis1', 'axis5']);
    expect([one.length, two.length]).toEqual([3, 3]);
    // Each reads its own controls and leaves the rest as they were.
    const held = new Uint8Array(12).fill(7);
    const axes = new Int32Array(3).fill(7);
    two.read(view([0x05, 200, 10]), held, axes);
    expect([...held]).toEqual([7, 7, 7, 7, 7, 7, 7, 7, 1, 0, 1, 0]);
    expect([...axes]).toEqual([10, 7, 200]);
    // Reports a format lays out apart from its spots, for the guided capture.
    expect([...one.spots.bits]).toEqual([0xff, 0, 0]);
    expect(two.spots.axes.map(({ bit }) => bit)).toEqual([8, 16]);
  });

  it('leaves out constants, vendor-defined items, arrays, relative values and repeats', () => {
    const collections = gamepad(
      buttons(0, 1, 4),
      padding(0, 4),
      // A vendor-defined byte, a counter, as many pads have.
      values(0, 8, [0xff00_0020], 0, 255),
      // The Consumer page as an array, as keyboards carry it.
      item(0, 8, 1, { usageMinimum: 0xc_0000, usageMaximum: 0xc_00ff, isArray: true }),
      // A relative X, as a mouse moves; then X and Y, and X again.
      item(0, 8, 1, { usages: [X], logicalMinimum: -127, logicalMaximum: 127, isAbsolute: false }),
      values(0, 8, [X, Y, X], 0, 255)
    );
    const format = genericModel(1, 2, collections)!.formats[0];
    expect(format.buttons.map(({ id }) => id)).toEqual([
      'button0',
      'button1',
      'button2',
      'button3'
    ]);
    expect(format.axes.map(({ id, raw }) => [id, raw])).toEqual([
      ['axis0', '[4]'],
      ['axis1', '[5]']
    ]);
    // The vendor byte moving is no control moving.
    expect(format.spots.bits[1]).toBe(0);
    expect(format.spots.axes.map(({ bit }) => bit / 8)).toEqual([4, 5]);
  });

  it('reads only the controller collections, not a mouse or a keyboard beside them', () => {
    const mouse = { usagePage: 1, usage: 2, inputReports: [], items: [buttons(2, 1, 3)] };
    const collections = [mouse, ...gamepad(buttons(1, 1, 2))];
    const model = genericModel(1, 2, collections)!;
    expect(model.formats.map((format) => format.id)).toEqual([1]);
    expect(genericModel(1, 2, [mouse])).toBeUndefined();
  });

  it('gives a pad nothing where its descriptor has nothing padbench reads', () => {
    expect(genericModel(1, 2, gamepad(padding(0, 8), values(0, 8, [0xff00_0001], 0, 255)))).toBe(
      undefined
    );
    expect(genericModel(1, 2, [{ usagePage: 1, usage: 5, inputReports: [[0, 8]] }])).toBe(
      undefined
    );
    expect(genericLayout([])).toBeUndefined();
  });

  it('numbers the buttons pads put off the Button page in the numbers left, as Chrome does', () => {
    const collections = gamepad(
      buttons(0, 1, 12),
      item(0, 1, 2, { usages: [0xc_0224, 0xc_0223] }),
      padding(0, 2)
    );
    const layout = genericLayout(collections)!;
    // Home comes before Back in Chrome's list, whatever the descriptor's order.
    expect(layout.buttons.slice(12)).toEqual([
      { id: 'button12', usage: 0xc_0223 },
      { id: 'button13', usage: 0xc_0224 }
    ]);
    expect(read(collections, 0, [0, 0x10]).held).toEqual(['button13']);
  });

  it("gives an accelerator and a brake the numbers left, after the hat's", () => {
    // An Android pad's: the sticks on X, Y, Z and Rz, the triggers on brake and accelerator.
    const android = gamepad(
      values(0, 8, [X, Y, Z, RZ], 0, 255),
      values(0, 8, [BRAKE, ACCELERATOR], 0, 255),
      hat(0, 4, 0, 7),
      padding(0, 4)
    );
    expect(genericLayout(android)!.axes).toEqual([
      { id: 'axis0', usage: X, free: false },
      { id: 'axis1', usage: Y, free: false },
      { id: 'axis2', usage: Z, free: false },
      { id: 'axis3', usage: BRAKE, free: true },
      { id: 'axis4', usage: ACCELERATOR, free: true },
      { id: 'axis5', usage: RZ, free: false }
    ]);
    // With X to Wheel all taken, 9 is the hat's: the brake gets 10.
    const full = gamepad(
      values(0, 8, [X, Y, Z, RX, RY, RZ, 0x1_0036, 0x1_0037, 0x1_0038, BRAKE], 0, 255),
      hat(0, 4, 0, 7),
      padding(0, 4)
    );
    expect(genericLayout(full)!.axes.at(-1)).toEqual({ id: 'axis10', usage: BRAKE, free: true });
  });

  it('declares and reads what the engine does: the device lines in shared/protocol/messages/generic.jsonl', () => {
    // The HORI Fighting Stick α in its PS4 and PS5 modes, declared from the items its captures
    // keep. The engine's generic decoder is held to the same lines
    // (engine/Engine.Tests/GenericTests.cs), so a generic pad reads the same through WebHID and
    // through the app.
    const sample = new URL(
      '../../../../../shared/protocol/messages/generic.jsonl',
      import.meta.url
    );
    const lines = readFileSync(sample, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line));
    const devices = lines.filter((line) => line.type === 'device');
    expect(devices).toHaveLength(2);
    for (const device of devices) {
      const model = genericModel(device.vendor, device.product, device.hid.collections)!;
      expect(model.formats).toHaveLength(1);
      const [format] = model.formats;
      expect({ buttons: format.buttons, axes: format.axes }).toEqual({
        buttons: device.buttons,
        axes: device.axes
      });

      // Every raw report the sample passes on reads as the state the lines give the pad by then.
      const held = new Set<number>(device.state.held);
      let axes: number[] = device.state.axes;
      for (const batch of lines.filter((line) => line.type === 'batch' && line.id === device.id)) {
        for (const [, index, value] of batch.b) {
          if (value) held.add(index);
          else held.delete(index);
        }
        if (batch.a.length > 0) axes = batch.a.at(-1).slice(1);
        for (const report of batch.r ?? []) {
          const data = fromHex(report.data);
          const read = new Uint8Array(format.buttons.length);
          const values = Int32Array.from(format.axes, (axis) => axis.center);
          formatOf(model, report.id, data.byteLength, 'unknown')!.read(data, read, values);
          expect([...read.keys()].filter((i) => read[i])).toEqual([...held].sort((a, b) => a - b));
          expect([...values]).toEqual(axes);
        }
      }
    }
  });
});

describe('logicalRange', () => {
  it('reads the range in the field’s own width, as Chrome does', () => {
    // 0 to the one byte 0xff, which WebHID gives as −1: unsigned, 0 to 255.
    expect(logicalRange({ logicalMinimum: 0, logicalMaximum: -1 }, 8)).toEqual({
      min: 0,
      max: 255,
      signed: false
    });
    expect(logicalRange({ logicalMinimum: 0, logicalMaximum: -1 }, 16)?.max).toBe(65535);
    expect(logicalRange({ logicalMinimum: -127, logicalMaximum: 127 }, 8)).toEqual({
      min: -127,
      max: 127,
      signed: true
    });
    expect(logicalRange({ logicalMinimum: -32768, logicalMaximum: 32767 }, 16)?.signed).toBe(true);
    expect(logicalRange({ logicalMinimum: 0, logicalMaximum: 1023 }, 10)?.max).toBe(1023);
  });

  it('gives no range for one that is none, or wider than the arrays hold', () => {
    expect(logicalRange({ logicalMinimum: 0, logicalMaximum: 0 }, 8)).toBeUndefined();
    expect(logicalRange({ logicalMinimum: 0, logicalMaximum: -1 }, 32)).toBeUndefined();
  });
});

describe('readBits', () => {
  it('reads from the low bit of each byte, across bytes, signed or not', () => {
    const data = view([0b1011_0000, 0b0000_0110, 0xff, 0xff, 0xff, 0xff]);
    expect(readBits(data, 4, 4)).toBe(0b1011);
    expect(readBits(data, 4, 8)).toBe(0b0110_1011);
    expect(readBits(data, 12, 4, true)).toBe(0);
    expect(readBits(data, 9, 2, true)).toBe(-1);
    expect(readBits(data, 16, 32)).toBe(0xffff_ffff);
    expect(readBits(data, 16, 32, true)).toBe(-1);
  });
});
