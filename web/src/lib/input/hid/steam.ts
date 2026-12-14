// Valve's Steam Controller of 2026, from SDL's SDL_hidapi_steam_triton.c and its
// steam/controller_structs.h and controller_constants.h, where SDL calls it Triton (docs/plan.md,
// The Steam Controller): 28de:1302 over USB, 28de:1303 over Bluetooth LE, and 28de:1304 and
// 28de:1305, the dongles SDL names Proteus and Nereid, through which the Puck carries it. Built
// from SDL's reading, as no pad is on hand to capture, and checked against a player's pad, read
// through its Puck.
//
// It acts as a mouse and keyboard, and keeps its motion to itself, until a host asks otherwise,
// which its link does and keeps doing (steam-link.ts). Then its state comes about every 4 ms in
// report 0x42, or over Bluetooth 0x45, 45 bytes after the id that padbench reads: a counter at 0;
// 32 bits of buttons at 1 to 4; the triggers at 5 and 7, each signed 16-bit from 0 to 32767; the
// sticks' x and y at 9 to 16, each signed 16-bit, up growing; the left trackpad's x, y and
// pressure at 17 to 22 and the right's at 23 to 28; and the motion from 29, a 32-bit clock, then
// the accelerometer's x, y and z, at 2 g full scale, and the gyroscope's, at 2000 degrees a
// second, each signed 16-bit, little-endian like every field. The player's Puck declared it at 53
// bytes, its orientation after the motion, a quaternion's w, x, y and z, each signed 16-bit, as
// SDL's TritonMTUFull_t lays it out, which padbench leaves to the Raw tab. Report 0x47, which SDL
// also reads, is 45 bytes too, with a 16-bit trackpad clock at 17 that moves the trackpads two
// bytes on, and a 16-bit motion clock at 31, so its motion sits where 0x42's does. Report 0x43,
// which came every 3.5 seconds, holds its battery: its charge state at 0, and its level, from 0 to
// 100, at 1. The Puck declared every input report at 53 bytes, and filled what a report leaves of
// them with bytes of earlier reports. It also sent report 0x7b every half second and 0x44 now and
// then, which SDL reads neither of, and declared 0x79, which SDL reads to know whether a pad is on
// its slot; padbench reads none of them, and each shows in the Raw tab as it comes.
//
// The buttons, by bit from the first byte's lowest: A, B, X, Y, Quick Access, the right stick's
// click, Start, R4, R5, R, the d-pad's down, right, left and up, Back, the left stick's click, the
// Steam button, L4, L5 and L; then a touch of the right stick, of the right trackpad, the right
// trackpad's click and the right trigger pulled all the way, and the same four on the left; and
// last a touch of the right grip and of the left. SDL's header calls Start's bit View and Back's
// Menu, yet SDL reads Back from the bit it calls Menu and Start from the one it calls View, as
// padbench does: the player, asked to press View and then Menu, set bit 14 and then bit 6, so
// SDL's reading is right and its header's names are swapped. The touches of the sticks' tops and
// of the grips are its touch sensors, as SDL's capsense reads them, which no button reads; the
// triggers' full pull, which their travel shows, is left to the Raw tab's raw reports.
//
// Its trackpads are declared as two touch surfaces of one contact each, the left's then the
// right's, each finger's x and y from the top left of 65536 by 65536, as SDL places it: x is the
// pad's x from its least, and y its y from its most, since the pad's grows upwards. The pad numbers
// no fingers, so each contact's id is its own, 0 on the left and 1 on the right, and −1 while the
// trackpad's touch bit says no finger is on it. The pressure each trackpad reports beside its place
// shows in the Raw tab.
//
// The motion is turned into the DualSense's axes as SDL turns it, as the Switch 2 Pro
// Controller's is: x is the sensors' x, y their z and z their −y. The player's pad, at rest,
// read about 16400 in all, 1 g at 2 g full scale, most of it on the sensors' z, up from its face.
// Its clocks count differently in the two reports (SDL), so padbench leaves them out and times
// the motion by its reports.

import {
  BATTERY_STATUSES,
  type AxisInfo,
  type BatteryStatus,
  type Bus,
  type ButtonId,
  type CapSenseId,
  type CapSenseInfo,
  type TouchInfo
} from '../contract';
import { fieldName, readBits, type PadModel, type ReportFormat, type Spots } from './formats';
import { SteamLink } from './steam-link';

/** Valve's vendor id, and the product ids of the Steam Controller, by how each carries it. */
export const VALVE = 0x28de;
const PRODUCTS: readonly (readonly [product: number, bus: Bus])[] = [
  [0x1302, 'usb'],
  [0x1303, 'bluetooth'],
  [0x1304, 'dongle'],
  [0x1305, 'dongle']
];

/** Its reports: its state, over USB and through its dongles, over Bluetooth, and with the
 * trackpads' clock; and its battery. */
const STATE = 0x42;
const STATE_BLUETOOTH = 0x45;
const STATE_TIMED = 0x47;
const BATTERY = 0x43;

/** How much of its state reports and its battery's padbench reads after the id: a report as long
 * or longer, as the Puck's are, is read by its format. */
const STATE_LENGTH = 45;
const BATTERY_LENGTH = 14;

/** Where the buttons' 32 bits start, after the id. */
const BUTTONS_AT = 1;

/** The buttons, each by its bit among the 32. */
const BUTTONS: readonly (readonly [ButtonId, bit: number])[] = [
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

/** Its touch sensors, in SDL's order, each by its bit among the buttons' 32. */
const SENSORS: readonly (readonly [CapSenseId, bit: number])[] = [
  ['left_stick', 24],
  ['right_stick', 20],
  ['left_grip', 29],
  ['right_grip', 28]
];

/** The triggers and the sticks, each by the byte its signed 16 bits start at. */
const TRIGGERS: readonly (readonly ['left_trigger' | 'right_trigger', byte: number])[] = [
  ['left_trigger', 5],
  ['right_trigger', 7]
];
const STICKS: readonly (readonly ['leftx' | 'lefty' | 'rightx' | 'righty', byte: number])[] = [
  ['leftx', 9],
  ['lefty', 11],
  ['rightx', 13],
  ['righty', 15]
];

/** The most a trigger reads. */
const TRIGGER_MAX = 32767;

/** Where the trackpads start in reports 0x42 and 0x45, and in 0x47, after its trackpads' clock:
 * the left's x, y and pressure, then the right's, each 16 bits. */
const TRACKPADS = 17;
const TRACKPADS_TIMED = 19;
const TRACKPAD_BYTES = 6;

/** Each trackpad's touch bit among the buttons, in the order the pad's touch declares them. */
const TRACKPAD_TOUCHES = [25, 21];

/** How far a finger's x and y run, and where the pad's least x and most y fall on them. */
const TRACKPAD_SIZE = 65536;
const TRACKPAD_HALF = 32768;

/** Where the motion is read from, the accelerometer's x, y and z, then the gyroscope's, and where
 * it ends: the same in each state report. */
const MOTION = 33;
const MOTION_END = 45;

/** Where the battery's charge state and level sit in report 0x43, and the most its level reads. */
const CHARGE = 0;
const LEVEL = 1;
const LEVEL_MAX = 100;

/** Each charge state SDL names, by its number, as the battery's status: 1 discharging, 2
 * charging, 4 charged; the rest, a reset and a check of the power source, say nothing padbench
 * shows. */
const CHARGE_STATES: Readonly<Record<number, BatteryStatus>> = {
  1: 'discharging',
  2: 'charging',
  4: 'full'
};

/** The battery's status from report 0x43's charge state. */
export function chargeStatus(state: number): BatteryStatus {
  return CHARGE_STATES[state] ?? 'unknown';
}

/** The buttons' bits in a report, from its first byte. */
const buttonBits = BUTTONS.map(([, bit]) => BUTTONS_AT * 8 + bit);

/** Where the controls sit, the same in every state report. */
const SPOTS: Spots = (() => {
  const bits = new Uint8Array(STICKS[STICKS.length - 1][1] + 2);
  for (const bit of buttonBits) bits[bit >> 3] |= 1 << (bit & 7);
  return {
    bits,
    axes: [
      ...STICKS.map(([, byte]) => ({ bit: byte * 8, size: 16, signed: true, travel: 16384 })),
      ...TRIGGERS.map(([, byte]) => ({ bit: byte * 8, size: 16, signed: true, travel: 8192 }))
    ]
  };
})();

/** The controls every report declares, one array of each for all, so a battery report reads with
 * the controls a state report declared (formats.ts, `sameControls`). */
const DECLARED_BUTTONS = BUTTONS.map(([id], i) => ({ id, raw: fieldName(buttonBits[i], 1) }));
const DECLARED_AXES: AxisInfo[] = [
  ...STICKS.map(([id, byte]): AxisInfo => ({
    id,
    raw: fieldName(byte * 8, 16),
    min: -32768,
    max: 32767,
    center: 0,
    inverted: id === 'lefty' || id === 'righty'
  })),
  ...TRIGGERS.map(([id, byte]): AxisInfo => ({
    id,
    raw: fieldName(byte * 8, 16),
    min: 0,
    max: TRIGGER_MAX,
    center: 0,
    inverted: false
  }))
];

/** What every report declares beside its controls: the motion, which a state report carries, and
 * the battery, which report 0x43 does. The trackpads, which a state report carries too, are
 * declared below. */
const MOTION_INFO = {
  raw: fieldName(MOTION * 8, (MOTION_END - MOTION) * 8),
  gyroRange: 2000,
  accelRange: 2
};
const BATTERY_INFO = { raw: fieldName(LEVEL * 8, 8), max: LEVEL_MAX };

/** Its touch sensors, which every format declares, and only a state report carries: the bits
 * from the right stick's to the left grip's. */
const CAPSENSE_INFO: CapSenseInfo = {
  raw: fieldName(BUTTONS_AT * 8 + 20, 10),
  sensors: SENSORS.map(([id]) => id)
};

/** The touch sensors touched in a state report, a bit each in their declared order. */
function readCapSense(data: DataView): number {
  return SENSORS.reduce(
    (touched, [, bit], i) => touched | (readBits(data, BUTTONS_AT * 8 + bit, 1) << i),
    0
  );
}

/** The trackpads, as a report whose trackpads start at `at` declares them: a surface each, of one
 * contact. */
function touchInfo(at: number): TouchInfo {
  const pads = TRACKPAD_TOUCHES.length;
  return {
    raw: fieldName(at * 8, pads * TRACKPAD_BYTES * 8),
    contacts: pads,
    surfaces: pads,
    width: TRACKPAD_SIZE,
    height: TRACKPAD_SIZE
  };
}

/** Reads each trackpad's finger, from a report whose trackpads start at `at`, into `touch`. */
function readTrackpads(data: DataView, at: number, touch: Float64Array): void {
  TRACKPAD_TOUCHES.forEach((bit, k) => {
    const from = at + k * TRACKPAD_BYTES;
    const id = readBits(data, BUTTONS_AT * 8 + bit, 1) ? k : -1;
    const x = TRACKPAD_HALF + data.getInt16(from, true);
    const y = TRACKPAD_HALF - 1 - data.getInt16(from + 2, true);
    touch.set([id, x, y], 3 * k);
  });
}

/** A state report, `id`, on `bus`, whose trackpads start at `trackpads`. */
function state(id: number, bus: Bus, trackpads: number): ReportFormat {
  return {
    id,
    length: STATE_LENGTH,
    bus,
    reduced: false,
    afterSwitch: false,
    continuous: true,
    buttons: DECLARED_BUTTONS,
    axes: DECLARED_AXES,
    read(data, held, values) {
      for (let i = 0; i < buttonBits.length; i++) held[i] = readBits(data, buttonBits[i], 1);
      for (let i = 0; i < STICKS.length; i++) values[i] = data.getInt16(STICKS[i][1], true);
      for (let i = 0; i < TRIGGERS.length; i++) {
        values[STICKS.length + i] = data.getInt16(TRIGGERS[i][1], true);
      }
      return true;
    },
    spots: SPOTS,
    touch: touchInfo(trackpads),
    motion: MOTION_INFO,
    battery: BATTERY_INFO,
    capsense: CAPSENSE_INFO,
    readCapSense,
    readExtras(data, touch, motion) {
      readTrackpads(data, trackpads, touch);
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
  };
}

/** Report 0x43 on `bus`, which holds the battery alone and leaves the controls, the trackpads,
 * the motion and the touch sensors as they were. Until it comes, the battery's status is unknown (reader.ts). */
function batteryReport(bus: Bus): ReportFormat {
  return {
    id: BATTERY,
    length: BATTERY_LENGTH,
    bus,
    reduced: false,
    afterSwitch: false,
    continuous: false,
    buttons: DECLARED_BUTTONS,
    axes: DECLARED_AXES,
    read: () => true,
    spots: { bits: new Uint8Array(0), axes: [] },
    touch: touchInfo(TRACKPADS),
    motion: MOTION_INFO,
    battery: BATTERY_INFO,
    capsense: CAPSENSE_INFO,
    readExtras(data, _touch, _motion, battery) {
      battery[0] = Math.min(data.getUint8(LEVEL), LEVEL_MAX);
      battery[1] = BATTERY_STATUSES.indexOf(chargeStatus(data.getUint8(CHARGE)));
    }
  };
}

/** The model for `product`, carried on `bus`. */
function model(product: number, bus: Bus): PadModel {
  return {
    vendor: VALVE,
    product,
    formats: [
      state(STATE, bus, TRACKPADS),
      state(STATE_BLUETOOTH, bus, TRACKPADS),
      state(STATE_TIMED, bus, TRACKPADS_TIMED),
      batteryReport(bus)
    ],
    // Each product id is one way of carrying it.
    busOf: () => bus,
    link: (_bus, outputs) => new SteamLink(outputs)
  };
}

export const STEAM_CONTROLLER_MODELS: readonly PadModel[] = PRODUCTS.map(([product, bus]) =>
  model(product, bus)
);
