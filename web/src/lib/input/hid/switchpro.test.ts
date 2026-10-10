import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BATTERY_STATUSES, motionValues, normalizeAxis, type BatteryState } from '../contract';
import { fromHex } from '../hex';
import { decoderFor, decoderOf } from './decoders';
import { formatOf, type ReportFormat } from './formats';
import { SWITCH_PRO_MODEL } from './switchpro';
import { DEFAULT_RANGE } from './switchpro-link';

// Reports built from the Switch Pro Controller's layout in shared/fixtures/hid/switch-pro-input.json,
// which the engine's tests read too (engine/Engine.Tests/SwitchProTests.cs). No genuine pad has
// been captured, and the copies at hand are captured over USB alone, so its Bluetooth reports are
// built ones alone (see docs/plan.md, Nintendo's handshake).

interface Built {
  about: string;
  bus: 'usb' | 'bluetooth';
  id: number;
  data: string;
  held: string[];
  axes: number[];
  motion?: number[];
  battery?: BatteryState;
}

const { reports } = JSON.parse(
  readFileSync(
    new URL('../../../../../shared/fixtures/hid/switch-pro-input.json', import.meta.url),
    'utf8'
  )
) as { reports: Built[] };

/** Reads a report: the ids of the buttons held, every axis's raw value, and its extras. */
function read(format: ReportFormat, data: DataView) {
  const buttons = new Uint8Array(format.buttons.length);
  const axes = new Int32Array(format.axes.length);
  expect(format.read(data, buttons, axes)).toBe(true);
  const held = format.buttons.filter((_, i) => buttons[i] === 1).map((b) => b.id);
  if (!format.readExtras) return { held, axes: Array.from(axes) };
  const motion = new Float64Array(motionValues(format.motion!));
  const battery = new Int32Array(2);
  format.readExtras(data, new Float64Array(0), motion, battery);
  return {
    held,
    axes: Array.from(axes),
    motion: Array.from(motion),
    battery: { level: battery[0], status: BATTERY_STATUSES[battery[1]] }
  };
}

const [usb, bluetooth, simple] = SWITCH_PRO_MODEL.formats;

describe('the Switch Pro Controller', () => {
  it.each(reports.map((r) => [r.about, r] as const))('%s', (_, report) => {
    const data = fromHex(report.data);
    const format = formatOf(SWITCH_PRO_MODEL, report.id, data.byteLength, report.bus);
    expect(format).toBeDefined();
    if (!format) return;
    const reading = read(format, data);
    expect([...reading.held].sort()).toEqual([...report.held].sort());
    expect(reading.axes).toEqual(report.axes);
    if (report.motion) expect(reading.motion).toEqual(report.motion);
    if (report.battery) expect(reading.battery).toEqual(report.battery);
  });

  it('declares SDL names, ZL and ZR as triggers of one bit, and its sticks with up inverted', () => {
    expect(usb.buttons.find((b) => b.id === 'east')).toEqual({ id: 'east', raw: '[2].3' });
    expect(usb.buttons.find((b) => b.id === 'misc1')).toEqual({ id: 'misc1', raw: '[3].5' });
    expect(usb.axes.map((a) => [a.id, a.raw, a.min, a.center, a.max, a.inverted])).toEqual([
      ['leftx', '[5].0-[6].3', 615, 2048, 3481, false],
      ['lefty', '[6].4-[7].7', 615, 2048, 3481, true],
      ['rightx', '[8].0-[9].3', 615, 2048, 3481, false],
      ['righty', '[9].4-[10].7', 615, 2048, 3481, true],
      ['left_trigger', '[4].7', 0, 0, 1, false],
      ['right_trigger', '[2].7', 0, 0, 1, false]
    ]);
    expect([usb.motion, usb.battery, usb.touch]).toEqual([
      { raw: '[12]-[47]', gyroRange: 2294, accelRange: 8 },
      { raw: '[1]', max: 4 },
      undefined
    ]);
    expect(simple.axes.map((a) => [a.id, a.raw, a.center])).toEqual([
      ['leftx', '[3]-[4]', 0x8000],
      ['lefty', '[5]-[6]', 0x8000],
      ['rightx', '[7]-[8]', 0x8000],
      ['righty', '[9]-[10]', 0x8000],
      ['left_trigger', '[0].6', 0],
      ['right_trigger', '[0].7', 0]
    ]);
    expect([simple.motion, simple.battery, simple.reduced]).toEqual([undefined, undefined, false]);
  });

  it('reads up as up on a stick, and a pulled ZL as fully pulled', () => {
    const lefty = usb.axes[1];
    expect(normalizeAxis(lefty, DEFAULT_RANGE.max)).toBe(-1);
    expect(normalizeAxis(lefty, DEFAULT_RANGE.min)).toBe(1);
    expect(normalizeAxis(usb.axes[4], 1)).toBe(1);
  });

  it('declares its sticks by the calibration its link read, and keeps its link', () => {
    const calibrated = SWITCH_PRO_MODEL.calibrate!([
      { min: 510, center: 1980, max: 3540 },
      { min: 575, center: 2105, max: 3595 },
      { min: 510, center: 2010, max: 3530 },
      { min: 470, center: 1950, max: 3510 }
    ]);
    const [full] = calibrated.formats;
    expect(full.axes.slice(0, 4).map((a) => [a.min, a.center, a.max])).toEqual([
      [510, 1980, 3540],
      [575, 2105, 3595],
      [510, 2010, 3530],
      [470, 1950, 3510]
    ]);
    // Declared as the pad's own, which its triggers, a bit each, have none of.
    expect(full.axes.map((a) => [a.calibrated, a.assumed])).toEqual([
      ...Array<unknown>(4).fill([true, undefined]),
      [undefined, undefined],
      [undefined, undefined]
    ]);
    // Uncalibrated, its sticks take the default, assumed.
    expect(usb.axes.slice(0, 4).every((a) => a.assumed && !a.calibrated)).toBe(true);
    expect(calibrated.link).toBeDefined();
    expect(calibrated.playerLights).toEqual({ count: 4 });
  });

  it('takes its bus from the descriptor: the simple report only over Bluetooth', () => {
    const declared = (...ids: number[]) => new Map(ids.map((id) => [id, 63]));
    expect(SWITCH_PRO_MODEL.busOf(declared(0x21, 0x30, 0x31, 0x3f))).toBe('bluetooth');
    expect(SWITCH_PRO_MODEL.busOf(declared(0x21, 0x30, 0x81))).toBe('usb');
    expect(SWITCH_PRO_MODEL.busOf(new Map())).toBeUndefined();
  });

  it('passes its replies on raw, and reads a report at its own length however Windows pads it', () => {
    expect(formatOf(SWITCH_PRO_MODEL, 0x21, 63, 'usb')).toBeUndefined();
    expect(formatOf(SWITCH_PRO_MODEL, 0x30, 361, 'bluetooth')).toBe(bluetooth);
    expect(formatOf(SWITCH_PRO_MODEL, 0x3f, 361, 'bluetooth')).toBe(simple);
    expect(formatOf(SWITCH_PRO_MODEL, 0x30, 63, 'usb')).toBe(usb);
  });

  it('is decoded by its ids, the copies presenting them included, and other Nintendo pads not at all', () => {
    expect(decoderFor(0x057e, 0x2009)).toBe(SWITCH_PRO_MODEL);
    const joystick = { usagePage: 1, usage: 4, inputReports: [[0x3f, 11] as [number, number]] };
    expect(
      decoderOf({
        vendor: 0x057e,
        product: 0x2006,
        hid: { productName: 'Joy-Con (L)', collections: [joystick] }
      })
    ).toBeUndefined();
  });
});
