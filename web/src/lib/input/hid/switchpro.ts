// The Switch Pro Controller, from Linux's hid-nintendo driver, SDL's Switch driver, Chromium's
// nintendo_controller.cc and dekuNukem's Nintendo_Switch_Reverse_Engineering notes: Nintendo's
// 057e:2009, which copies present too, such as GameSir's G7 Pro 8K in its Switch mode and
// GP2040-CE in its Switch Pro mode. Its descriptor does not describe the reports it sends, so only
// this decoder reads it, never the generic one (decoders.ts).
//
// It sends its full report, 0x30, only once a host has shaken hands with it (switchpro-link.ts,
// which also writes to it after): over USB nothing at all until then, and over Bluetooth a simple
// report, 0x3F. Only the Bluetooth descriptor declares 0x3F, which gives the bus. Windows pads
// every Bluetooth report to the length of the longest its descriptor declares, 361 bytes, so a
// report is read at its own length, not at the length that arrives.
//
// The full report, 48 bytes after the id over Bluetooth and 63 over USB, the rest zeros: a timer
// at 0; the battery and the connection at 1; three button bytes, 2 holding Y X B A, SR SL (a
// Joy-Con's) and R ZR, 3 holding − +, the right and left stick clicks, Home, Capture and the
// charging grip's bit, and 4 holding the d-pad's down, up, right and left, SR SL and L ZL; then
// the left stick at 5 to 7 and the right at 8 to 10, each two 12-bit values, x then y, up growing;
// a byte for the rumble at 11; and three motion samples, 12 bytes each from 12, five milliseconds
// apart, each the accelerometer's x, y and z, then the gyroscope's, little-endian signed 16-bit.
// Its replies, 0x21, start with the same 12 bytes, but come only while something writes to the
// pad, so they are passed on raw. ZL and ZR are buttons, declared as triggers of one bit, fully
// pulled or let go. A stick is declared with the pad's own calibration, which the handshake reads,
// up running the other way from SDL's.
//
// The latest motion sample, the third as Linux and dekuNukem's notes order them, is the report's
// motion row, turned into the DualSense's axes as SDL turns it: x is the sensors' −y, y their z,
// z their −x. The sensors run at 8 g and 2000 degrees a second, which at their 0.244 mg and 70
// millidegrees a second a unit (dekuNukem's notes, SDL) a raw 32768 stands for as 8 g and 2294
// degrees a second. The battery's high nibble holds its level from 0 to 4 in its top three bits
// and whether it is charging, and its low bit whether a cable powers the pad, which Linux reads as
// full at 4 once it stops charging there.
//
// The simple report, 11 bytes after the id: B A Y X L R ZL ZR at 0; − +, the left and right stick
// clicks, Home and Capture at 1; a hat at 2; then the left stick's x and y and the right's, each
// little-endian unsigned 16-bit, centred at 0x8000 and growing downward, as SDL reads them.

import { BATTERY_STATUSES, type AxisInfo, type BatteryStatus, type ButtonId } from '../contract';
import {
  declare,
  fieldName,
  readBits,
  readLayout,
  stickRange,
  type AxisRange,
  type Layout,
  type PadModel,
  type ReportFormat,
  type Spots
} from './formats';
import { DEFAULT_RANGE, SwitchProLink } from './switchpro-link';

export const NINTENDO = 0x057e;
export const SWITCH_PRO = 0x2009;

/** The bytes of the full report read, after its id. */
const FULL_LENGTH = 48;
/** The simple report's length after its id. */
const SIMPLE_LENGTH = 11;

/** The full report's buttons: id, byte, bit. */
const FULL_BUTTONS: readonly (readonly [ButtonId, number, number])[] = [
  ['west', 2, 0],
  ['north', 2, 1],
  ['south', 2, 2],
  ['east', 2, 3],
  ['right_shoulder', 2, 6],
  ['back', 3, 0],
  ['start', 3, 1],
  ['right_stick', 3, 2],
  ['left_stick', 3, 3],
  ['guide', 3, 4],
  ['misc1', 3, 5],
  ['dpad_down', 4, 0],
  ['dpad_up', 4, 1],
  ['dpad_right', 4, 2],
  ['dpad_left', 4, 3],
  ['left_shoulder', 4, 6]
];

/** Where the full report's sticks and its ZL and ZR sit, as fields: the first bit and the size. */
const STICKS = [
  ['leftx', 40],
  ['lefty', 52],
  ['rightx', 64],
  ['righty', 76]
] as const;
const FULL_TRIGGERS = [
  ['left_trigger', 4 * 8 + 7],
  ['right_trigger', 2 * 8 + 7]
] as const;

/** How far a 12-bit stick must move from rest for the guided capture to notice it: a quarter of
 * the travel a stick with no calibration of its own is taken to have. */
const STICK_TRAVEL = Math.round((DEFAULT_RANGE.max - DEFAULT_RANGE.min) / 4);

/** Where the latest motion sample starts, and the battery. */
const LATEST_SAMPLE = 36;
const BATTERY = 1;

/** A trigger of one bit, at bit `bit` of the report. */
function triggerAxis(id: 'left_trigger' | 'right_trigger', bit: number): AxisInfo {
  return { id, raw: fieldName(bit, 1), min: 0, max: 1, center: 0, inverted: false };
}

/** The battery's byte, as Linux reads it: its level in the top three bits, charging, and on a
 * cable; full at its most on a cable once it stops charging. */
function battery(byte: number): [level: number, status: BatteryStatus] {
  const level = byte >> 5;
  if (byte & 0x10) return [level, 'charging'];
  return [level, level === 4 && byte & 0x01 ? 'full' : 'discharging'];
}

/** The full report on `bus`, its sticks declared with `sticks`, each axis's range. */
function full(bus: 'usb' | 'bluetooth', sticks: readonly AxisRange[]): ReportFormat {
  const bits = new Uint8Array(5);
  for (const [, byte, bit] of FULL_BUTTONS) bits[byte] |= 1 << bit;
  const spots: Spots = {
    bits,
    axes: [
      ...STICKS.map(([, bit]) => ({ bit, size: 12, signed: false, travel: STICK_TRAVEL })),
      ...FULL_TRIGGERS.map(([, bit]) => ({ bit, size: 1, signed: false, travel: 1 }))
    ]
  };
  return {
    id: 0x30,
    length: FULL_LENGTH,
    bus,
    reduced: false,
    // The handshake that switches it runs as the pad opens, not only when the player asks.
    afterSwitch: false,
    // A copy may send it only on a change, as GP2040-CE does, so one that goes silent is kept
    // rather than taken as gone.
    continuous: false,
    buttons: FULL_BUTTONS.map(([id, byte, bit]) => ({ id, raw: `[${byte}].${bit}` })),
    axes: [
      ...STICKS.map(([id, bit], i) => ({
        id,
        raw: fieldName(bit, 12),
        ...stickRange(sticks[i]),
        inverted: id === 'lefty' || id === 'righty'
      })),
      ...FULL_TRIGGERS.map(([id, bit]) => triggerAxis(id, bit))
    ],
    read(data, buttons, axes) {
      for (let i = 0; i < FULL_BUTTONS.length; i++) {
        const [, byte, bit] = FULL_BUTTONS[i];
        buttons[i] = (data.getUint8(byte) >> bit) & 1;
      }
      for (let i = 0; i < STICKS.length; i++) axes[i] = readBits(data, STICKS[i][1], 12);
      for (let i = 0; i < FULL_TRIGGERS.length; i++) {
        axes[STICKS.length + i] = readBits(data, FULL_TRIGGERS[i][1], 1);
      }
      return true;
    },
    spots,
    motion: { raw: '[12]-[47]', gyroRange: 2294, accelRange: 8 },
    battery: { raw: `[${BATTERY}]`, max: 4 },
    readExtras(data, _touch, motion, levels) {
      const value = (n: number) => data.getInt16(LATEST_SAMPLE + 2 * n, true);
      const [ax, ay, az, gx, gy, gz] = [0, 1, 2, 3, 4, 5].map(value);
      // In the DualSense's axes, never −0, which would tell a still sensor from one at rest at 0.
      motion[0] = 0 - gy;
      motion[1] = gz;
      motion[2] = 0 - gx;
      motion[3] = 0 - ay;
      motion[4] = az;
      motion[5] = 0 - ax;
      const [level, status] = battery(data.getUint8(BATTERY));
      levels[0] = level;
      levels[1] = BATTERY_STATUSES.indexOf(status);
    }
  };
}

/** The simple report's buttons and hat, from its first byte. */
const SIMPLE: Layout = {
  bits: [
    ['south', 0, 0],
    ['east', 0, 1],
    ['west', 0, 2],
    ['north', 0, 3],
    ['left_shoulder', 0, 4],
    ['right_shoulder', 0, 5],
    ['back', 1, 0],
    ['start', 1, 1],
    ['left_stick', 1, 2],
    ['right_stick', 1, 3],
    ['guide', 1, 4],
    ['misc1', 1, 5]
  ],
  hat: 2,
  bytes: []
};
const SIMPLE_STICKS = [
  ['leftx', 3],
  ['lefty', 5],
  ['rightx', 7],
  ['righty', 9]
] as const;
const SIMPLE_TRIGGERS = [
  ['left_trigger', 6],
  ['right_trigger', 7]
] as const;

const simple: ReportFormat = (() => {
  const { buttons, spots } = declare(SIMPLE, 0);
  return {
    id: 0x3f,
    length: SIMPLE_LENGTH,
    bus: 'bluetooth',
    reduced: false,
    afterSwitch: false,
    continuous: false,
    buttons,
    axes: [
      ...SIMPLE_STICKS.map(([id, byte]) => ({
        id,
        raw: `[${byte}]-[${byte + 1}]`,
        min: 0,
        max: 0xffff,
        center: 0x8000,
        inverted: false
      })),
      ...SIMPLE_TRIGGERS.map(([id, bit]) => triggerAxis(id, bit))
    ],
    read(data, buttons, axes) {
      readLayout(SIMPLE, data, 0, buttons, axes);
      for (let i = 0; i < SIMPLE_STICKS.length; i++) {
        axes[i] = data.getUint16(SIMPLE_STICKS[i][1], true);
      }
      for (let i = 0; i < SIMPLE_TRIGGERS.length; i++) {
        axes[SIMPLE_STICKS.length + i] = (data.getUint8(0) >> SIMPLE_TRIGGERS[i][1]) & 1;
      }
      return true;
    },
    spots: {
      bits: spots.bits,
      axes: [
        ...SIMPLE_STICKS.map(([, byte]) => ({
          bit: byte * 8,
          size: 16,
          signed: false,
          travel: 0x4000
        })),
        ...SIMPLE_TRIGGERS.map(([, bit]) => ({ bit, size: 1, signed: false, travel: 1 }))
      ]
    }
  };
})();

/** The model with its sticks declared by `sticks`, each axis's range in the order leftx, lefty,
 * rightx, righty. */
function model(sticks: readonly AxisRange[]): PadModel {
  return {
    vendor: NINTENDO,
    product: SWITCH_PRO,
    productName: 'Pro Controller',
    formats: [full('usb', sticks), full('bluetooth', sticks), simple],
    // Only the Bluetooth descriptor declares the simple report; over USB it declares 0x81, the
    // replies to the USB handshake, but a copy's may not, so anything else is taken as USB.
    busOf: (declared) => (declared.has(0x3f) ? 'bluetooth' : declared.size > 0 ? 'usb' : undefined),
    // Each output report at the length its descriptor declares: 63 bytes over USB and 48 over
    // Bluetooth, as Chrome writes them where a copy's descriptor declares none.
    link: (bus, outputs) => new SwitchProLink(bus, outputs),
    calibrate: (calibrated) => model(calibrated),
    playerLights: { count: 4 }
  };
}

export const SWITCH_PRO_MODEL = model([DEFAULT_RANGE, DEFAULT_RANGE, DEFAULT_RANGE, DEFAULT_RANGE]);
