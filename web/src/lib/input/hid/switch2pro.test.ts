import { describe, expect, it } from 'vitest';
import { BATTERY_STATUSES } from '../contract';
import { decoderFor } from './decoders';
import { formatOf, type ReportFormat } from './formats';
import { SWITCH_2_PRO_MODEL, isSwitch2Pro } from './switch2pro';

// The decoder's report 0x09 is checked against a genuine pad's capture in
// shared/fixtures/hid/057e-2069-usb/ (fixtures.test.ts); here, what that capture does not hold:
// report 0x05, as SDL's SDL_hidapi_switch2.c reads it, and the buttons of 0x09's the capture
// leaves out, as ndeadly's switch2_controller_research gives them.

/** A report's 63 bytes after its id, those `set` given, the rest 0. */
function report(set: Record<number, number> = {}): number[] {
  const bytes = new Array<number>(63).fill(0);
  for (const [at, value] of Object.entries(set)) bytes[Number(at)] = value;
  return bytes;
}

/** What a format reads of a report: the buttons held, by id, and each axis's raw value. */
function read(format: ReportFormat, bytes: number[]) {
  const held = new Uint8Array(format.buttons.length);
  const values = new Int32Array(format.axes.length);
  expect(format.read(new DataView(Uint8Array.from(bytes).buffer), held, values)).toBe(true);
  return {
    held: format.buttons.filter((_, i) => held[i]).map(({ id }) => id),
    axes: Object.fromEntries(format.axes.map(({ id }, i) => [id, values[i]]))
  };
}

const plain = formatOf(SWITCH_2_PRO_MODEL, 0x09, 63, 'usb')!;
const chosen = formatOf(SWITCH_2_PRO_MODEL, 0x05, 63, 'usb')!;

describe('the Switch 2 Pro Controller’s decoder', () => {
  it('is the pad’s own, read over USB', () => {
    expect(decoderFor(0x057e, 0x2069)).toBe(SWITCH_2_PRO_MODEL);
    expect(SWITCH_2_PRO_MODEL.busOf(new Map([[0x05, 63]]))).toBe('usb');
    expect(SWITCH_2_PRO_MODEL.busOf(new Map())).toBeUndefined();
  });

  it('is the only pad set up before it reports, by its ids', () => {
    expect(isSwitch2Pro(0x057e, 0x2069)).toBe(true);
    expect(isSwitch2Pro(0x057e, 0x2009)).toBe(false);
    expect(isSwitch2Pro(undefined, undefined)).toBe(false);
  });

  it('declares the same controls in both its reports', () => {
    const ids = (format: ReportFormat) => [...format.buttons, ...format.axes].map(({ id }) => id);
    expect(ids(chosen)).toEqual(ids(plain));
  });

  it('reads Home, Capture, GR, GL and C in report 0x09, as ndeadly’s notes give them', () => {
    const byte4: [string, number][] = [
      ['guide', 0x01],
      ['misc1', 0x02],
      ['right_paddle1', 0x04],
      ['left_paddle1', 0x08],
      ['misc2', 0x10]
    ];
    for (const [id, bit] of byte4) expect(read(plain, report({ 4: bit })).held).toEqual([id]);
  });

  it('reads report 0x05 as SDL does: each button by its bit, ZL and ZR as triggers, the sticks', () => {
    // SDL's HandleSwitchProState, whose data[n] is byte n - 1 here, after the id.
    const bits: [string, number, number][] = [
      ['west', 4, 0x01],
      ['north', 4, 0x02],
      ['south', 4, 0x04],
      ['east', 4, 0x08],
      ['right_shoulder', 4, 0x40],
      ['back', 5, 0x01],
      ['start', 5, 0x02],
      ['right_stick', 5, 0x04],
      ['left_stick', 5, 0x08],
      ['guide', 5, 0x10],
      ['misc1', 5, 0x20],
      ['misc2', 5, 0x40],
      ['dpad_down', 6, 0x01],
      ['dpad_up', 6, 0x02],
      ['dpad_right', 6, 0x04],
      ['dpad_left', 6, 0x08],
      ['left_shoulder', 6, 0x40],
      ['right_paddle1', 7, 0x01],
      ['left_paddle1', 7, 0x02]
    ];
    for (const [id, byte, bit] of bits) {
      expect(read(chosen, report({ [byte]: bit })).held).toEqual([id]);
    }
    // A Joy-Con's SR and SL, which this pad has none of, light nothing.
    expect(read(chosen, report({ 4: 0x30, 6: 0x30 })).held).toEqual([]);
    // ZL and ZR pulled; the left stick at 310 and 3791, the right at 3734 and 377, each two 12-bit
    // values packed in three bytes, x then y.
    const pulled = report({
      4: 0x80,
      6: 0x80,
      10: 0x36,
      11: 0xf1,
      12: 0xec,
      13: 0x96,
      14: 0x9e,
      15: 0x17
    });
    expect(read(chosen, pulled).axes).toEqual({
      leftx: 310,
      lefty: 3791,
      rightx: 3734,
      righty: 377,
      left_trigger: 1,
      right_trigger: 1
    });
  });

  it('reads report 0x09’s battery from its power byte, as ndeadly’s notes give it', () => {
    expect(plain.battery).toEqual({ raw: '[1]', max: 9 });
    expect(plain.motion).toBeUndefined();
    const battery = (byte: number) => {
      const levels = new Int32Array(2);
      const data = new DataView(Uint8Array.from(report({ 1: byte })).buffer);
      plain.readExtras!(data, new Float64Array(0), new Float64Array(0), levels);
      return [levels[0], BATTERY_STATUSES[levels[1]]];
    };
    // Its level in bits 2 to 5 and charging in bit 1; not charging, on the cable every pad read
    // here is on, it is full, whether or not bit 0 says a cable powers it, as the pad captured on
    // one read 0x20.
    expect(battery(0x20)).toEqual([8, 'full']);
    expect(battery(0x25)).toEqual([9, 'full']);
    expect(battery(0x16)).toEqual([5, 'charging']);
    expect(battery(0x17)).toEqual([5, 'charging']);
    // A level past 9, which the notes do not give, reads as 9.
    expect(battery(0x3c)).toEqual([9, 'full']);
  });

  it('reads report 0x05’s motion in the DualSense’s axes, as SDL turns it', () => {
    expect(chosen.motion).toEqual({ raw: '[48]-[59]', gyroRange: 2000, accelRange: 8 });
    expect(chosen.battery).toBeUndefined();
    // The accelerometer's x, y and z from 0x30, then the gyroscope's, little-endian signed.
    const bytes = report();
    const view = new DataView(Uint8Array.from(bytes).buffer);
    [100, -200, 4096, 10, -20, 30].forEach((value, i) => view.setInt16(0x30 + 2 * i, value, true));
    const motion = new Float64Array(6);
    chosen.readExtras!(view, new Float64Array(0), motion, new Int32Array(0));
    // The gyroscope's x, z and −y, then the accelerometer's.
    expect([...motion]).toEqual([10, 30, 20, 100, 4096, 200]);
    // Still, never −0.
    const still = new DataView(Uint8Array.from(report()).buffer);
    chosen.readExtras!(still, new Float64Array(0), motion, new Int32Array(0));
    expect([motion[2], motion[5]].every((value) => Object.is(value, 0))).toBe(true);
  });

  it('declares each stick with the pad’s own calibration, up growing', () => {
    const ranges = [
      { min: 310, center: 2000, max: 3700 },
      { min: 544, center: 2194, max: 3794 },
      { min: 579, center: 2224, max: 3734 },
      { min: 379, center: 2079, max: 3669 }
    ];
    for (const format of SWITCH_2_PRO_MODEL.calibrate!(ranges).formats) {
      expect(format.axes.slice(0, 4)).toEqual(
        ['leftx', 'lefty', 'rightx', 'righty'].map((id, i) =>
          expect.objectContaining({ id, ...ranges[i], inverted: id.endsWith('y') })
        )
      );
      expect(format.axes.some((axis) => axis.assumed)).toBe(false);
      // The pad's own, which ZL and ZR, a bit each, have none of.
      expect(format.axes.map((axis) => axis.calibrated === true)).toEqual([
        true,
        true,
        true,
        true,
        false,
        false
      ]);
    }
    // Uncalibrated, as a Switch Pro Controller's default, its range assumed.
    expect(plain.axes[0]).toMatchObject({ min: 615, center: 2048, max: 3481, assumed: true });
    expect(plain.axes[0].calibrated).toBeUndefined();
  });
});
