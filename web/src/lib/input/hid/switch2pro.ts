// The Switch 2 Pro Controller, from ndeadly's switch2_controller_research, SDL's
// SDL_hidapi_switch2.c and padbench's captures of a genuine pad (shared/fixtures/hid/057e-2069-usb/):
// Nintendo's 057e:2069, read over USB alone (docs/plan.md, The Switch 2 Pro Controller). It sends
// nothing until its setup through WebUSB starts its reports (switch2-setup.ts); then one every 4
// ms, report 0x09 where nothing chose another, or 0x05, which SDL's setup, and so padbench's,
// chooses.
//
// Report 0x09, 63 bytes after the id, which its descriptor describes and the captures check: a
// counter at 0; its power at 1; three button bytes, 2 holding B A Y X, R ZR, + and the right
// stick's click, 3 holding the d-pad's down, right, left and up, L ZL, − and the left stick's
// click, and 4 holding Home, Capture, GR, GL and C; then the left stick at 5 to 7 and the right at
// 8 to 10, each two 12-bit values, x then y, up growing; and motion, packed in a form nobody has
// decoded. The power byte holds, as ndeadly's notes give it, whether a cable powers the pad in bit
// 0, whether it is charging in bit 1, and the battery's level from 0 to 9 in bits 2 to 5. Padbench
// reads the level and the charging as they say, and a pad not charging as full: read over USB
// alone, it is always on a cable, though the pad captured on one read 0x20, level 8 with bit 0
// clear, which a capture at another charge can tell right or wrong.
//
// Report 0x05, 63 vendor-defined bytes after the id, from SDL's decoder and ndeadly's notes, not
// captured yet: a 32-bit counter at 0 to 3; four button bytes, 4 holding Y X B A, a Joy-Con's SR and
// SL, R and ZR, 5 holding − +, the right and left stick clicks, Home, Capture and C, 6 holding the
// d-pad's down, up, right and left, a Joy-Con's SR and SL, L and ZL, and 7 holding GR and GL; then
// the left stick at 10 to 12 and the right at 13 to 15, as in 0x09. Then the battery's voltage in
// millivolts at 0x1F and its charging at 0x21, which padbench does not read: over USB the pad is
// always on its charge, which lifts its voltage, so no level follows from it. Then the motion, from
// 0x2A: a clock, the temperature, then the accelerometer's x, y and z, at 8 g full scale, and the
// gyroscope's, at 2000 degrees a second, each little-endian signed 16-bit, turned into the
// DualSense's axes as SDL turns them: x is the sensors' x, y their z and z their −y. The clock
// counts microseconds, though not on every pad (ndeadly's notes, SDL), so padbench leaves it out
// and times the motion by its reports.
//
// ZL and ZR are buttons, declared as triggers of one bit, fully pulled or let go, as the Switch Pro
// Controller's are (switchpro.ts). Each stick is declared with the pad's own calibration, which
// the setup reads from its memory (switch2-setup.ts), and failing one with a Switch Pro
// Controller's default: SDL's driver takes the whole 12 bits where it reads none, which leaves a
// full push, some 1500 to 1700 from rest on the pad captured, short of the end.

import { BATTERY_STATUSES, type AxisInfo, type BatteryStatus, type ButtonId } from '../contract';
import {
  fieldName,
  readBits,
  stickRange,
  type AxisRange,
  type PadModel,
  type ReportFormat,
  type Spots
} from './formats';
import { Switch2ProLink } from './switch2pro-link';
import { NINTENDO } from './switchpro';
import { DEFAULT_RANGE } from './switchpro-link';

/** The Switch 2 Pro Controller's USB ids. */
export const SWITCH_2_PRO = { vendorId: 0x057e, productId: 0x2069 } as const;

/** Whether a device is a Switch 2 Pro Controller, which sends nothing until it is set up
 * (switch2-setup.ts). */
export function isSwitch2Pro(vendor: number | undefined, product: number | undefined): boolean {
  return vendor === SWITCH_2_PRO.vendorId && product === SWITCH_2_PRO.productId;
}

/** The reports it sends: the one it sends where nothing chose another, and the one SDL chooses. */
const PLAIN = 0x09;
const CHOSEN = 0x05;
type Report = typeof PLAIN | typeof CHOSEN;

/** A bit of a report, after its id: its byte, and the bit in it. */
type Spot = readonly [byte: number, bit: number];

/** The buttons, each by where it sits in report 0x09 and in report 0x05. */
const BUTTONS: readonly (readonly [ButtonId, Spot, Spot])[] = [
  ['south', [2, 0], [4, 2]],
  ['east', [2, 1], [4, 3]],
  ['west', [2, 2], [4, 0]],
  ['north', [2, 3], [4, 1]],
  ['right_shoulder', [2, 4], [4, 6]],
  ['start', [2, 6], [5, 1]],
  ['right_stick', [2, 7], [5, 2]],
  ['dpad_down', [3, 0], [6, 0]],
  ['dpad_right', [3, 1], [6, 2]],
  ['dpad_left', [3, 2], [6, 3]],
  ['dpad_up', [3, 3], [6, 1]],
  ['left_shoulder', [3, 4], [6, 6]],
  ['back', [3, 6], [5, 0]],
  ['left_stick', [3, 7], [5, 3]],
  ['guide', [4, 0], [5, 4]],
  ['misc1', [4, 1], [5, 5]],
  ['right_paddle1', [4, 2], [7, 0]],
  ['left_paddle1', [4, 3], [7, 1]],
  ['misc2', [4, 4], [5, 6]]
];

/** ZL and ZR, each by where it sits in report 0x09 and in report 0x05. */
const TRIGGERS: readonly (readonly ['left_trigger' | 'right_trigger', Spot, Spot])[] = [
  ['left_trigger', [3, 5], [6, 7]],
  ['right_trigger', [2, 5], [4, 7]]
];

/** The sticks' axes, in the order their 12-bit fields follow each other, and the byte each
 * report's first starts at. */
const STICKS = ['leftx', 'lefty', 'rightx', 'righty'] as const;
const STICKS_AT: Readonly<Record<Report, number>> = { [PLAIN]: 5, [CHOSEN]: 10 };

/** How far a stick must move from rest for the guided capture to notice it: a quarter of the
 * travel a stick with no calibration of its own is taken to have. */
const STICK_TRAVEL = Math.round((DEFAULT_RANGE.max - DEFAULT_RANGE.min) / 4);

/** Report 0x09's power byte, and the most its battery's level reads. */
const POWER = 1;
const LEVELS = 9;

/** Where report 0x05's motion is read from, the accelerometer's x, y and z, then the gyroscope's,
 * and where it ends. */
const MOTION = 0x30;
const MOTION_END = 0x3c;

/** The first bit of a spot in a report. */
const bitOf = ([byte, bit]: Spot) => byte * 8 + bit;

/** The battery's level and status from report 0x09's power byte, as ndeadly's notes give it:
 * charging in bit 1 and the level in bits 2 to 5; and full where it is not charging, as a pad on
 * a cable is once it stops, whatever bit 0, a cable's power in the notes, says. */
function power(byte: number): [level: number, status: BatteryStatus] {
  const level = Math.min((byte >> 2) & 0x0f, LEVELS);
  return [level, byte & 0x02 ? 'charging' : 'full'];
}

/** What a report carries beside its controls: 0x09 its battery, and 0x05 its motion. */
const EXTRAS: Readonly<Record<Report, Pick<ReportFormat, 'motion' | 'battery' | 'readExtras'>>> = {
  [PLAIN]: {
    battery: { raw: fieldName(POWER * 8, 8), max: LEVELS },
    readExtras(data, _touch, _motion, levels) {
      const [level, status] = power(data.getUint8(POWER));
      levels[0] = level;
      levels[1] = BATTERY_STATUSES.indexOf(status);
    }
  },
  [CHOSEN]: {
    motion: {
      raw: fieldName(MOTION * 8, (MOTION_END - MOTION) * 8),
      gyroRange: 2000,
      accelRange: 8
    },
    readExtras(data, _touch, motion) {
      const word = (n: number) => data.getInt16(MOTION + 2 * n, true);
      const [ax, ay, az, gx, gy, gz] = [0, 1, 2, 3, 4, 5].map(word);
      // In the DualSense's axes, never −0, which would tell a still sensor from one at rest at 0.
      motion[0] = gx;
      motion[1] = gz;
      motion[2] = 0 - gy;
      motion[3] = ax;
      motion[4] = az;
      motion[5] = 0 - ay;
    }
  }
};

/** Report `id`, its sticks declared with `sticks`, each axis's range in the order leftx, lefty,
 * rightx, righty. */
function format(id: Report, sticks: readonly AxisRange[]): ReportFormat {
  const which = id === PLAIN ? 1 : 2;
  const buttons = BUTTONS.map((button) => bitOf(button[which]));
  const triggers = TRIGGERS.map((trigger) => bitOf(trigger[which]));
  const stickBits = STICKS.map((_, i) => STICKS_AT[id] * 8 + 12 * i);
  const controlsEnd = STICKS_AT[id] + 6;
  const length = id === PLAIN ? controlsEnd : MOTION_END;
  const bits = new Uint8Array(controlsEnd);
  for (const bit of buttons) bits[bit >> 3] |= 1 << (bit & 7);
  const spots: Spots = {
    bits,
    axes: [
      ...stickBits.map((bit) => ({ bit, size: 12, signed: false, travel: STICK_TRAVEL })),
      ...triggers.map((bit) => ({ bit, size: 1, signed: false, travel: 1 }))
    ]
  };
  return {
    id,
    length,
    bus: 'usb',
    reduced: false,
    afterSwitch: false,
    // It sends either only once it is set up, and over USB it goes with its plug, so a pad gone
    // silent is kept rather than taken as gone.
    continuous: false,
    buttons: BUTTONS.map(([button], i) => ({ id: button, raw: fieldName(buttons[i], 1) })),
    axes: [
      ...STICKS.map((axis, i): AxisInfo => ({
        id: axis,
        raw: fieldName(stickBits[i], 12),
        ...stickRange(sticks[i]),
        inverted: axis === 'lefty' || axis === 'righty'
      })),
      ...TRIGGERS.map(([axis], i): AxisInfo => ({
        id: axis,
        raw: fieldName(triggers[i], 1),
        min: 0,
        max: 1,
        center: 0,
        inverted: false
      }))
    ],
    read(data, held, values) {
      for (let i = 0; i < buttons.length; i++) held[i] = readBits(data, buttons[i], 1);
      for (let i = 0; i < stickBits.length; i++) values[i] = readBits(data, stickBits[i], 12);
      for (let i = 0; i < triggers.length; i++) {
        values[stickBits.length + i] = readBits(data, triggers[i], 1);
      }
      return true;
    },
    spots,
    ...EXTRAS[id]
  };
}

/** The model with its sticks declared by `sticks`, each axis's range in the order leftx, lefty,
 * rightx, righty. */
function model(sticks: readonly AxisRange[]): PadModel {
  return {
    vendor: NINTENDO,
    product: SWITCH_2_PRO.productId,
    formats: [format(PLAIN, sticks), format(CHOSEN, sticks)],
    // Over USB alone: over Bluetooth it speaks Bluetooth LE through services of its own, not HID.
    busOf: (declared) => (declared.size > 0 ? 'usb' : undefined),
    // What rumbles it, as SDL does, through output report 0x02.
    link: (_bus, outputs) => new Switch2ProLink(outputs),
    calibrate: (calibrated) => model(calibrated)
  };
}

export const SWITCH_2_PRO_MODEL = model([
  DEFAULT_RANGE,
  DEFAULT_RANGE,
  DEFAULT_RANGE,
  DEFAULT_RANGE
]);
