import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { INPUT_SEED, sonyCrc } from './crc32';
import { DUALSENSE_MODEL } from './dualsense';
import { formatOf, type ReportFormat } from './formats';

// Reports built from the DualSense's layout, until reports captured from a real pad join them
// in shared/fixtures/hid/ (see docs/plan.md, WebHID: opt-in advanced mode).

/** The body USB's report and Bluetooth's full one share, at rest: sticks centred, the hat
 * centred (8), nothing held. */
function body(): Uint8Array {
  const bytes = new Uint8Array(63);
  bytes.set([128, 128, 128, 128, 0, 0], 0);
  bytes[7] = 0x08;
  return bytes;
}

/** A full Bluetooth report around `inner`: a leading byte, the body, padding and the CRC. */
function bluetoothReport(inner: Uint8Array): DataView {
  const bytes = new Uint8Array(77);
  bytes[0] = 0x10;
  bytes.set(inner, 1);
  const view = new DataView(bytes.buffer);
  view.setUint32(73, sonyCrc(INPUT_SEED, 0x31, view, 73), true);
  return view;
}

/** Reads a report, returning the ids of the buttons held and every axis's raw value. */
function read(format: ReportFormat, data: DataView): { held: string[]; axes: number[] } | false {
  const buttons = new Uint8Array(format.buttons.length);
  const axes = new Int32Array(format.axes.length);
  if (!format.read(data, buttons, axes)) return false;
  return {
    held: format.buttons.filter((_, i) => buttons[i] === 1).map((b) => b.id),
    axes: Array.from(axes)
  };
}

const [usb, reduced, bluetooth] = DUALSENSE_MODEL.formats;
const view = (bytes: Uint8Array) => new DataView(bytes.buffer);

describe('the DualSense over USB', () => {
  it('declares SDL names, with where each sits in the report', () => {
    expect(usb.bus).toBe('usb');
    expect(usb.buttons.find((b) => b.id === 'south')).toEqual({ id: 'south', raw: '[7].5' });
    expect(usb.buttons.find((b) => b.id === 'misc1')).toEqual({ id: 'misc1', raw: '[9].2' });
    expect(usb.buttons.find((b) => b.id === 'dpad_left')).toEqual({
      id: 'dpad_left',
      raw: '[7].0-3'
    });
    expect(usb.axes.map((a) => [a.id, a.raw, a.center])).toEqual([
      ['leftx', '[0]', 128],
      ['lefty', '[1]', 128],
      ['rightx', '[2]', 128],
      ['righty', '[3]', 128],
      ['left_trigger', '[4]', 0],
      ['right_trigger', '[5]', 0]
    ]);
  });

  it('declares what the engine does: the device line in shared/protocol/messages/hid.jsonl', () => {
    // The engine's decoder is held to the same line (engine/Engine.Tests/DualSenseTests.cs), so
    // a DualSense reads the same through WebHID and through the app.
    const sample = new URL('../../../../../shared/protocol/messages/hid.jsonl', import.meta.url);
    const device = readFileSync(sample, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line))
      .find((line) => line.type === 'device');
    expect({ buttons: usb.buttons, axes: usb.axes }).toEqual({
      buttons: device.buttons,
      axes: device.axes
    });
  });

  it('reads nothing held from a report at rest', () => {
    expect(read(usb, view(body()))).toEqual({ held: [], axes: [128, 128, 128, 128, 0, 0] });
  });

  it('reads every button, the hat as two directions, and the axes', () => {
    const bytes = body();
    bytes.set([0, 255, 200, 30, 12, 255], 0);
    bytes[7] = 0xf0 | 1; // □ ✕ ○ △, and the hat up and right
    bytes[8] = 0xff; // L1 R1, L2 R2's bits, Create Options, L3 R3
    bytes[9] = 0x07; // PS, the touchpad's click, Mute
    const reading = read(usb, view(bytes));
    expect(reading).not.toBe(false);
    if (!reading) return;
    expect(reading.held.sort()).toEqual(
      [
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
        'touchpad',
        'misc1',
        'dpad_up',
        'dpad_right'
      ].sort()
    );
    expect(reading.axes).toEqual([0, 255, 200, 30, 12, 255]);
  });

  it('reads each hat value as its directions, and anything past 7 as none', () => {
    const expected = [
      ['dpad_up'],
      ['dpad_up', 'dpad_right'],
      ['dpad_right'],
      ['dpad_right', 'dpad_down'],
      ['dpad_down'],
      ['dpad_down', 'dpad_left'],
      ['dpad_left'],
      ['dpad_up', 'dpad_left'],
      [],
      []
    ];
    for (const [hat, directions] of expected.entries()) {
      const bytes = body();
      bytes[7] = hat === 9 ? 0x0f : hat;
      const reading = read(usb, view(bytes));
      expect(reading && reading.held.sort()).toEqual([...directions].sort());
    }
  });
});

describe('the DualSense over Bluetooth', () => {
  it('reads the full report as USB’s body one byte later, with the positions to match', () => {
    const bytes = body();
    bytes[1] = 0; // left stick up
    bytes[7] = 0x20 | 0x08; // ✕
    bytes[9] = 0x04; // Mute
    expect(read(bluetooth, bluetoothReport(bytes))).toEqual({
      held: ['south', 'misc1'],
      axes: [128, 0, 128, 128, 0, 0]
    });
    expect(bluetooth.buttons.find((b) => b.id === 'south')?.raw).toBe('[8].5');
    expect(bluetooth.axes[0].raw).toBe('[1]');
  });

  it('reads nothing from a full report whose checksum does not match', () => {
    const report = bluetoothReport(body());
    report.setUint8(8, 0x20 | 0x08);
    expect(read(bluetooth, report)).toBe(false);
  });

  it('reads the reduced report, which has no Mute and its triggers last', () => {
    expect(reduced.reduced).toBe(true);
    expect(reduced.buttons.some((b) => b.id === 'misc1')).toBe(false);
    const bytes = new Uint8Array([128, 128, 255, 128, 0x40 | 0x08, 0x02, 0x01 | 0xfc, 0, 99]);
    expect(read(reduced, view(bytes))).toEqual({
      held: ['east', 'right_shoulder', 'guide'],
      axes: [128, 128, 255, 128, 0, 99]
    });
  });
});

describe('which DualSense format a report is in', () => {
  it('takes the bus from the reports the descriptor declares', () => {
    expect(DUALSENSE_MODEL.busOf(new Map([[0x01, 63]]))).toBe('usb');
    expect(
      DUALSENSE_MODEL.busOf(
        new Map([
          [0x01, 9],
          [0x31, 77]
        ])
      )
    ).toBe('bluetooth');
    expect(DUALSENSE_MODEL.busOf(new Map())).toBeUndefined();
  });

  it('goes by report id and length on that bus', () => {
    expect(formatOf(DUALSENSE_MODEL, 0x01, 63, 'usb')).toBe(usb);
    expect(formatOf(DUALSENSE_MODEL, 0x01, 9, 'bluetooth')).toBe(reduced);
    expect(formatOf(DUALSENSE_MODEL, 0x31, 77, 'bluetooth')).toBe(bluetooth);
    expect(formatOf(DUALSENSE_MODEL, 0x31, 20, 'bluetooth')).toBeUndefined();
    expect(formatOf(DUALSENSE_MODEL, 0x02, 63, 'usb')).toBeUndefined();
  });

  it('reads a reduced report that Windows padded to the longest report’s length as reduced', () => {
    expect(formatOf(DUALSENSE_MODEL, 0x01, 77, 'bluetooth')).toBe(reduced);
    const bytes = new Uint8Array(77);
    bytes.set([128, 128, 128, 128, 0x20 | 0x08, 0, 0, 40, 0]);
    expect(read(reduced, view(bytes))).toEqual({
      held: ['south'],
      axes: [128, 128, 128, 128, 40, 0]
    });
  });

  it('goes by exact length alone when the bus is not known, and places no padded report', () => {
    expect(formatOf(DUALSENSE_MODEL, 0x01, 63)).toBe(usb);
    expect(formatOf(DUALSENSE_MODEL, 0x01, 9)).toBe(reduced);
    // 77 bytes of 0x01 can only be a reduced report Windows padded, but only the bus says so.
    expect(formatOf(DUALSENSE_MODEL, 0x01, 77)).toBeUndefined();
  });
});
