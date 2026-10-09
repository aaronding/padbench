import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BATTERY_STATUSES, motionValues, touchValues } from '../contract';
import { INPUT_SEED, sonyCrc } from './crc32';
import { decoderFor } from './decoders';
import { DUALSHOCK_4_MODEL, DUALSHOCK_4_SECOND_MODEL } from './dualshock4';
import { buildOutputs, type OutputFixture } from './fixtures';
import { formatOf, type ReportFormat } from './formats';

// Reports built from the DualShock 4's layout, beside the Tarantula Pro's USB capture in
// shared/fixtures/hid/, which fixtures.test.ts checks. No genuine DualShock 4 has been captured,
// so its Bluetooth reports are built ones alone (see docs/plan.md, WebHID: opt-in, pad by pad).

/** The body USB's report and Bluetooth's full one share, with USB's touch reports after it, at
 * rest: sticks centred, the hat centred (8), nothing held, no finger on the touchpad. */
function body(): Uint8Array {
  const bytes = new Uint8Array(63);
  bytes.set([128, 128, 128, 128, 0x08], 0);
  bytes[32] = 1;
  bytes[34] = bytes[38] = 0x80;
  return bytes;
}

/** A full Bluetooth report around `inner`, `length` long as Windows may pad it: the two leading
 * bytes, the HID flag set, the body and its touch reports, and the CRC in bytes 73 to 76. */
function bluetoothReport(inner: Uint8Array, length = 77, flags = 0xc0): DataView {
  const bytes = new Uint8Array(length);
  bytes[0] = flags;
  bytes.set(inner, 2);
  const view = new DataView(bytes.buffer);
  view.setUint32(73, sonyCrc(INPUT_SEED, 0x11, view, 73), true);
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

/** Reads a report's touch, motion and battery. */
function extras(format: ReportFormat, data: DataView) {
  const touch = new Float64Array(touchValues(format.touch!));
  const motion = new Float64Array(motionValues(format.motion!));
  const battery = new Int32Array(2);
  format.readExtras!(data, touch, motion, battery);
  return {
    touch: Array.from(touch),
    motion: Array.from(motion),
    battery: { level: battery[0], status: BATTERY_STATUSES[battery[1]] }
  };
}

const [usb, reduced, bluetooth] = DUALSHOCK_4_MODEL.formats;
const view = (bytes: Uint8Array) => new DataView(bytes.buffer);

describe('the DualShock 4 over USB', () => {
  it('declares SDL names, with where each sits in the report, and no Mute', () => {
    expect(usb.bus).toBe('usb');
    expect(usb.buttons.find((b) => b.id === 'south')).toEqual({ id: 'south', raw: '[4].5' });
    expect(usb.buttons.find((b) => b.id === 'touchpad')).toEqual({ id: 'touchpad', raw: '[6].1' });
    expect(usb.buttons.find((b) => b.id === 'dpad_left')).toEqual({
      id: 'dpad_left',
      raw: '[4].0-3'
    });
    expect(usb.buttons.some((b) => b.id === 'misc1')).toBe(false);
    expect(usb.axes.map((a) => [a.id, a.raw, a.center])).toEqual([
      ['leftx', '[0]', 128],
      ['lefty', '[1]', 128],
      ['rightx', '[2]', 128],
      ['righty', '[3]', 128],
      ['left_trigger', '[7]', 0],
      ['right_trigger', '[8]', 0]
    ]);
    expect([usb.touch, usb.motion, usb.battery]).toEqual([
      { raw: '[34]-[41]', contacts: 2, width: 1920, height: 942 },
      { raw: '[9]-[23]', gyroRange: 2000, accelRange: 4, clock: { hz: 187_500, bits: 16 } },
      { raw: '[29]', max: 10 }
    ]);
  });

  it('reads nothing held from a report at rest', () => {
    expect(read(usb, view(body()))).toEqual({ held: [], axes: [128, 128, 128, 128, 0, 0] });
  });

  it('reads every button, the hat as two directions, and the axes', () => {
    const bytes = body();
    bytes.set([0, 255, 200, 30], 0);
    bytes[4] = 0xf0 | 3; // □ ✕ ○ △, and the hat right and down
    bytes[5] = 0xff; // L1 R1, L2 R2's bits, Share Options, L3 R3
    bytes[6] = 0xfc | 0x03; // the counter, PS and the touchpad's click
    bytes.set([12, 255], 7);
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
        'dpad_right',
        'dpad_down'
      ].sort()
    );
    expect(reading.axes).toEqual([0, 255, 200, 30, 12, 255]);
  });

  it('reads the touchpad, the motion sensors and their clock, and the battery', () => {
    const bytes = body();
    const data = view(bytes);
    // Contact 0 down as finger 5 at 960, 540; contact 1 lifted, last at 1919, 941.
    bytes.set([0x05, 0xc0, 0xc3, 0x21, 0x80 | 3, 0x7f, 0xd7, 0x3a], 34);
    [-32768, 32767, 1, -1, 8192, -8192].forEach((v, i) => data.setInt16(12 + 2 * i, v, true));
    data.setUint16(9, 0xffff, true);
    bytes[29] = 0x08;
    expect(extras(usb, data)).toEqual({
      touch: [5, 960, 540, -1, 1919, 941],
      motion: [-32768, 32767, 1, -1, 8192, -8192, 0xffff],
      battery: { level: 8, status: 'discharging' }
    });
  });

  it("reads the battery as Linux's driver does: by its level, unless a cable is in", () => {
    const battery = (byte: number) => {
      const bytes = body();
      bytes[29] = byte;
      return extras(usb, view(bytes)).battery;
    };
    // Without a cable: its level, never past 10.
    expect(battery(0x00)).toEqual({ level: 0, status: 'discharging' });
    expect(battery(0x0f)).toEqual({ level: 10, status: 'discharging' });
    // With one: charging up to 10, full at 11, its faults at 14 and 15, and nothing it reads
    // between.
    expect(battery(0x13)).toEqual({ level: 3, status: 'charging' });
    expect(battery(0x1a)).toEqual({ level: 10, status: 'charging' });
    expect(battery(0x1b)).toEqual({ level: 10, status: 'full' });
    expect(battery(0x1e)).toEqual({ level: 0, status: 'error' });
    expect(battery(0x1f)).toEqual({ level: 0, status: 'error' });
    expect(battery(0x1c)).toEqual({ level: 0, status: 'unknown' });
  });
});

describe('the DualShock 4 over Bluetooth', () => {
  it('reads the full report as USB’s body two bytes later, with the positions to match', () => {
    const bytes = body();
    bytes[1] = 0; // left stick up
    bytes[4] = 0x20 | 0x08; // ✕
    bytes[6] = 0x02; // the touchpad's click
    expect(read(bluetooth, bluetoothReport(bytes))).toEqual({
      held: ['south', 'touchpad'],
      axes: [128, 0, 128, 128, 0, 0]
    });
    expect(bluetooth.buttons.find((b) => b.id === 'south')?.raw).toBe('[6].5');
    expect(bluetooth.axes[0].raw).toBe('[2]');
  });

  it('reads the touchpad, motion and battery two bytes later too', () => {
    const bytes = body();
    bytes.set([0x02, 0x10, 0x20, 0x03], 34); // finger 2 at 16, 50
    new DataView(bytes.buffer).setInt16(20, 8192, true);
    bytes[29] = 0x1b;
    expect(extras(bluetooth, bluetoothReport(bytes))).toEqual({
      touch: [2, 16, 50, -1, 0, 0],
      motion: [0, 0, 0, 0, 8192, 0, 0],
      battery: { level: 10, status: 'full' }
    });
    expect([bluetooth.touch?.raw, bluetooth.motion?.raw, bluetooth.battery?.raw]).toEqual([
      '[36]-[43]',
      '[11]-[25]',
      '[31]'
    ]);
  });

  it('reads nothing from a full report whose checksum does not match, or that has no controls', () => {
    const report = bluetoothReport(body());
    report.setUint8(6, 0x20 | 0x08);
    expect(read(bluetooth, report)).toBe(false);
    expect(read(bluetooth, bluetoothReport(body(), 77, 0x40))).toBe(false);
  });

  it('finds the checksum at the report’s own length when Windows pads it', () => {
    const bytes = body();
    bytes[4] = 0x40 | 0x08; // ○
    const padded = bluetoothReport(bytes, 546);
    expect(formatOf(DUALSHOCK_4_MODEL, 0x11, 546, 'bluetooth')).toBe(bluetooth);
    expect(read(bluetooth, padded)).toEqual({
      held: ['east'],
      axes: [128, 128, 128, 128, 0, 0]
    });
  });

  it('reads the reduced report, the body’s first nine bytes, with no touchpad, motion or battery', () => {
    expect(reduced.reduced).toBe(true);
    expect(reduced.buttons).toEqual(usb.buttons);
    expect([reduced.touch, reduced.motion, reduced.battery, reduced.readExtras]).toEqual([
      undefined,
      undefined,
      undefined,
      undefined
    ]);
    const bytes = new Uint8Array([128, 128, 255, 128, 0x40 | 0x08, 0x02, 0x01 | 0xfc, 0, 99]);
    expect(read(reduced, view(bytes))).toEqual({
      held: ['east', 'right_shoulder', 'guide'],
      axes: [128, 128, 255, 128, 0, 99]
    });
  });
});

describe('which DualShock 4 format a report is in', () => {
  it('takes the bus from the reports the descriptor declares', () => {
    expect(DUALSHOCK_4_MODEL.busOf(new Map([[0x01, 63]]))).toBe('usb');
    expect(
      DUALSHOCK_4_MODEL.busOf(
        new Map([
          [0x01, 9],
          [0x11, 77],
          [0x19, 546]
        ])
      )
    ).toBe('bluetooth');
    expect(DUALSHOCK_4_MODEL.busOf(new Map())).toBeUndefined();
  });

  it('goes by report id and length on that bus, a padded reduced report included', () => {
    expect(formatOf(DUALSHOCK_4_MODEL, 0x01, 63, 'usb')).toBe(usb);
    expect(formatOf(DUALSHOCK_4_MODEL, 0x01, 9, 'bluetooth')).toBe(reduced);
    expect(formatOf(DUALSHOCK_4_MODEL, 0x01, 546, 'bluetooth')).toBe(reduced);
    expect(formatOf(DUALSHOCK_4_MODEL, 0x11, 77, 'bluetooth')).toBe(bluetooth);
    expect(formatOf(DUALSHOCK_4_MODEL, 0x11, 20, 'bluetooth')).toBeUndefined();
    expect(formatOf(DUALSHOCK_4_MODEL, 0x05, 63, 'usb')).toBeUndefined();
  });
});

describe('the DualShock 4’s two ids', () => {
  it('decodes Sony’s first and second alike, and pads presenting either', () => {
    expect(decoderFor(0x054c, 0x05c4)).toBe(DUALSHOCK_4_MODEL);
    expect(decoderFor(0x054c, 0x09cc)).toBe(DUALSHOCK_4_SECOND_MODEL);
    expect(DUALSHOCK_4_SECOND_MODEL.formats).toEqual(DUALSHOCK_4_MODEL.formats);
  });

  it('takes a silent pad as gone only in the full Bluetooth report, which Sony’s sends all the time', () => {
    expect(bluetooth.continuous).toBe(true);
    expect(reduced.continuous).toBe(false);
    expect(usb.continuous).toBe(false);
  });
});

describe("the DualShock 4's output report", () => {
  const output = DUALSHOCK_4_MODEL.output!;

  it('builds every report in shared/fixtures/hid/dualshock4-output.json, byte for byte', () => {
    const file = new URL(
      '../../../../../shared/fixtures/hid/dualshock4-output.json',
      import.meta.url
    );
    const { reports } = JSON.parse(readFileSync(file, 'utf8')) as { reports: OutputFixture[] };
    expect(reports.length).toBeGreaterThan(0);
    for (const { id, bytes } of buildOutputs(output, reports)) {
      expect(id[0]).toBe(id[1]);
      expect(bytes[0]).toBe(bytes[1]);
    }
  });

  it('sets the motors and the light bar, but no player lights or trigger effects', () => {
    expect(output.sets).toEqual({ light: true, players: false, triggers: false, setup: false });
    expect(DUALSHOCK_4_SECOND_MODEL.output).toBe(output);
  });

  it('builds nothing shorter than the descriptor declares, nor over a bus it cannot', () => {
    expect(output.report('usb', { light: [1, 2, 3] }, ['light'], true, 0, 30)).toBeUndefined();
    expect(output.reportId('unknown')).toBeUndefined();
  });
});
