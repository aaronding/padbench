import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BATTERY_STATUSES, motionValues, touchValues } from '../contract';
import { fromHex } from '../hex';
import { INPUT_SEED, OUTPUT_SEED, sonyCrc } from './crc32';
import { DUALSENSE_MODEL } from './dualsense';
import { buildOutputs, type OutputFixture } from './fixtures';
import { formatOf, type OutputState, type ReportFormat } from './formats';

// Reports built from the DualSense's layout, until reports captured from a real pad join them
// in shared/fixtures/hid/ (see docs/plan.md, WebHID: opt-in, pad by pad).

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
    const lines = readFileSync(sample, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line));
    const device = lines.find((line) => line.type === 'device');
    const { buttons, axes, touch, motion, battery } = usb;
    expect({ buttons, axes, touch, motion, battery }).toEqual({
      buttons: device.buttons,
      axes: device.axes,
      touch: device.touch,
      motion: device.motion,
      battery: device.battery
    });

    // And the state the sample gives, from the report at rest the USB capture holds, which the
    // sample passes on raw.
    const report = lines.find((line) => line.type === 'batch' && line.r?.[0].t === device.t);
    expect(extras(usb, fromHex(report.r[0].data))).toEqual({
      touch: device.state.touch,
      motion: device.state.motion,
      battery: device.state.battery
    });
  });

  it('reads the touchpad, the motion sensors and the battery', () => {
    const bytes = body();
    const data = view(bytes);
    // Contact 0 lifted, last at 1919, 1079; contact 1 down as finger 127 at 0, 0.
    bytes.set([0x80 | 3, 0x7f, 0x77, 0x43, 0x7f, 0, 0, 0], 32);
    [-32768, 32767, 1, -1, 8192, -8192].forEach((v, i) => data.setInt16(15 + 2 * i, v, true));
    data.setUint32(27, 0xffffffff, true);
    bytes[52] = 0x1f;
    expect(extras(usb, data)).toEqual({
      touch: [-1, 1919, 1079, 127, 0, 0],
      motion: [-32768, 32767, 1, -1, 8192, -8192, 0xffffffff],
      // A level above 10 is taken as 10, so it never passes the declared most.
      battery: { level: 10, status: 'charging' }
    });
  });

  it("reads the battery's status and level as Linux's driver does", () => {
    const battery = (bits: number) => {
      const bytes = body();
      bytes[52] = (bits << 4) | 5;
      const { status, level } = extras(usb, view(bytes)).battery;
      return `${status} ${level}`;
    };
    // Full is the most whatever the level bits say, and a fault, or a status Linux does not
    // know, has no level.
    expect([0x0, 0x1, 0x2, 0xa, 0xb, 0xf, 0x3, 0xe].map(battery)).toEqual([
      'discharging 5',
      'charging 5',
      'full 10',
      'error 0',
      'error 0',
      'error 0',
      'unknown 0',
      'unknown 0'
    ]);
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

  it('reads the touchpad, motion and battery one byte later too', () => {
    const bytes = body();
    bytes.set([0x02, 0x10, 0x20, 0x03], 32); // finger 2 at 16, 50
    new DataView(bytes.buffer).setInt16(23, 8192, true);
    bytes[52] = 0x08;
    expect(extras(bluetooth, bluetoothReport(bytes))).toEqual({
      touch: [2, 16, 50, 0, 0, 0],
      motion: [0, 0, 0, 0, 8192, 0, 0],
      battery: { level: 8, status: 'discharging' }
    });
    expect([bluetooth.touch?.raw, bluetooth.motion?.raw, bluetooth.battery?.raw]).toEqual([
      '[33]-[40]',
      '[16]-[31]',
      '[53]'
    ]);
  });

  it('reads nothing from a full report whose checksum does not match', () => {
    const report = bluetoothReport(body());
    report.setUint8(8, 0x20 | 0x08);
    expect(read(bluetooth, report)).toBe(false);
  });

  it('reads the reduced report, which has no Mute and its triggers last', () => {
    expect(reduced.reduced).toBe(true);
    expect(reduced.buttons.some((b) => b.id === 'misc1')).toBe(false);
    // Nor any touchpad, motion or battery.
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

describe("the DualSense's output report", () => {
  const file = new URL('../../../../../shared/fixtures/hid/dualsense-output.json', import.meta.url);
  const fixture = JSON.parse(readFileSync(file, 'utf8')) as Record<
    'reports' | 'lights' | 'triggers' | 'audio',
    OutputFixture[]
  >;
  const output = DUALSENSE_MODEL.output!;

  it('builds every rumble report in shared/fixtures/hid/dualsense-output.json, byte for byte', () => {
    expect(fixture.reports.length).toBeGreaterThan(0);
    for (const { id, bytes } of buildOutputs(output, fixture.reports)) {
      expect(id[0]).toBe(id[1]);
      expect(bytes[0]).toBe(bytes[1]);
    }
  });

  it('builds its light reports, the hand-over first, and its trigger reports, byte for byte', () => {
    expect(fixture.lights.length).toBeGreaterThan(0);
    expect(fixture.triggers.length).toBeGreaterThan(0);
    for (const { id, bytes } of buildOutputs(output, [...fixture.lights, ...fixture.triggers])) {
      expect(id[0]).toBe(id[1]);
      expect(bytes[0]).toBe(bytes[1]);
    }
  });

  it('builds the hand-back of its actuators to its audio, which sets nothing, byte for byte', () => {
    expect(fixture.audio.length).toBeGreaterThan(0);
    for (const { id, bytes } of buildOutputs(output, fixture.audio)) {
      expect(id[0]).toBe(id[1]);
      expect(bytes[0]).toBe(bytes[1]);
    }
  });

  it('sets the parts a write is for and leaves the rest to the pad', () => {
    // A light while a trigger effect and a rumble are set: the light alone is flagged.
    const state: OutputState = {
      motors: [200, 100],
      light: [1, 2, 3],
      right: new Uint8Array(11).fill(0x21)
    };
    const data = output.report('usb', state, ['light'], true, 0, 47)!;
    expect([data[0], data[1], data[38]]).toEqual([0, 0x04, 0]);
    expect([data[2], data[3], data[10]]).toEqual([0, 0, 0]);
    expect(output.sets).toEqual({ light: true, players: true, triggers: true, setup: true });
  });

  it('signs a Bluetooth report where its own 77 bytes end, at any length Windows gives', () => {
    const state: OutputState = { light: [0, 255, 0] };
    const own = output.report('bluetooth', state, ['light'], true, 3, 77)!;
    const view = new DataView(own.buffer);
    expect(view.getUint32(73, true)).toBe(sonyCrc(OUTPUT_SEED, 0x31, view, 73));
    // 0x39's length, which Windows gives every output report of a Bluetooth DualSense: the same
    // report, then zeros.
    const padded = output.report('bluetooth', state, ['light'], true, 3, 546)!;
    expect(padded).toHaveLength(546);
    expect([...padded.subarray(0, 77)]).toEqual([...own]);
    expect(padded.subarray(77).every((byte) => byte === 0)).toBe(true);
    // Too short for the report and its checksum, nothing is written.
    expect(output.report('bluetooth', state, ['light'], true, 3, 76)).toBeUndefined();
  });
});
