// The DualSense (054c:0ce6), from Linux's hid-playstation driver and SDL's PS5 driver.
//
// Over USB it sends input report 0x01, 63 bytes after the id. Over Bluetooth it starts in a
// reduced mode, sending a nine-byte report 0x01 with the buttons, sticks and triggers only, until
// something switches it to its full report, 0x31: one leading byte, the same 63-byte body as
// USB's, more bytes, and a CRC-32 in its last four. The switch lasts until the pad is powered off
// (see docs/plan.md, WebHID: opt-in, pad by pad). Windows may pad the reduced report to 0x31's
// length, so which 0x01 a report is depends on the bus, which the descriptor gives.
//
// The full body: sticks at 0 to 3 (left x, left y, right x, right y), triggers at 4 and 5, a
// counter at 6, then three button bytes: 7 holds the hat switch in its low four bits and the
// face buttons above (□ ✕ ○ △); 8 holds L1 R1, L2 R2 as buttons, Create, Options, L3 R3; 9 holds
// PS, the touchpad's click and Mute. L2 and R2's bits are left out: the triggers are axes, with
// padbench's own pressed thresholds.
//
// After the buttons, the full body carries the motion sensors: the gyroscope's x, y and z at 15,
// 17 and 19, and the accelerometer's at 21, 23 and 25, each a little-endian signed 16-bit value as
// the sensor gives it, which the pad's calibration, its feature report 0x05 on both buses,
// corrects (calibration.ts); then the sensors' clock at 27, a little-endian unsigned 32-bit count
// of thirds of a microsecond. The touchpad's two contacts are four bytes each from 32: the first byte's top
// bit is set while no finger is on the contact, and its low seven bits number the finger; x is
// the next byte and the low four bits of the one after, y that byte's high four bits and the
// fourth byte. The battery is byte 52: its level from 0 to 10 in the low four bits, and in the
// high four its status, which says whether that level counts, as Linux reads it: a full battery is
// at 10 whatever the low bits say, as the USB capture's 0x29 shows they can, and a fault at none.
// The reduced Bluetooth report carries none of them.

import { BATTERY_STATUSES, type BatteryStatus } from '../contract';
import type { Bus } from '../contract';
import type { CalibrationReport } from './calibration';
import type { OutputFormat, PadModel, ReportFormat, Layout } from './formats';
import { declare, readLayout } from './formats';
import { signOutput, sonyCrcMatches } from './crc32';

export const SONY = 0x054c;
export const DUALSENSE = 0x0ce6;

/** The full body's controls, from its first byte. */
const FULL: Layout = {
  bits: [
    ['west', 7, 4],
    ['south', 7, 5],
    ['east', 7, 6],
    ['north', 7, 7],
    ['left_shoulder', 8, 0],
    ['right_shoulder', 8, 1],
    ['back', 8, 4],
    ['start', 8, 5],
    ['left_stick', 8, 6],
    ['right_stick', 8, 7],
    ['guide', 9, 0],
    ['touchpad', 9, 1],
    ['misc1', 9, 2]
  ],
  hat: 7,
  bytes: [
    ['leftx', 0],
    ['lefty', 1],
    ['rightx', 2],
    ['righty', 3],
    ['left_trigger', 4],
    ['right_trigger', 5]
  ]
};

/** The reduced Bluetooth report's controls: the sticks, the same three button bytes, whose
 * third also carries a counter above its low two bits, so it has no Mute; then the triggers. */
const REDUCED: Layout = {
  bits: [
    ['west', 4, 4],
    ['south', 4, 5],
    ['east', 4, 6],
    ['north', 4, 7],
    ['left_shoulder', 5, 0],
    ['right_shoulder', 5, 1],
    ['back', 5, 4],
    ['start', 5, 5],
    ['left_stick', 5, 6],
    ['right_stick', 5, 7],
    ['guide', 6, 0],
    ['touchpad', 6, 1]
  ],
  hat: 4,
  bytes: [
    ['leftx', 0],
    ['lefty', 1],
    ['rightx', 2],
    ['righty', 3],
    ['left_trigger', 7],
    ['right_trigger', 8]
  ]
};

/** The length of the body USB and Bluetooth's full report share, and of the full Bluetooth
 * report after its id. */
const BODY = 63;
const BLUETOOTH_LENGTH = 77;

/** Where the full body's motion, touch and battery start. */
const MOTION = 15;
const TOUCH = 32;
const BATTERY = 52;

/** The battery's byte, as Linux's hid-playstation reads it: by its high four bits, 0x0
 * discharging and 0x1 charging at the level in its low four, from 0 to 10; 0x2 full, at 10; and
 * 0xa, 0xb and 0xf the faults it reports, and anything else, at no level. */
function battery(byte: number): [level: number, status: BatteryStatus] {
  const bits = byte >> 4;
  if (bits === 0x0) return [Math.min(byte & 0x0f, 10), 'discharging'];
  if (bits === 0x1) return [Math.min(byte & 0x0f, 10), 'charging'];
  if (bits === 0x2) return [10, 'full'];
  return [0, bits === 0xa || bits === 0xb || bits === 0xf ? 'error' : 'unknown'];
}

/** The touchpad, motion sensors and battery of a full body whose first byte is at `offset`. */
function extras(offset: number): Pick<ReportFormat, 'touch' | 'motion' | 'battery' | 'readExtras'> {
  const at = (byte: number) => offset + byte;
  return {
    touch: { raw: `[${at(TOUCH)}]-[${at(TOUCH + 7)}]`, contacts: 2, width: 1920, height: 1080 },
    motion: {
      raw: `[${at(MOTION)}]-[${at(MOTION + 15)}]`,
      gyroRange: 2000,
      accelRange: 4,
      clock: { hz: 3_000_000, bits: 32 }
    },
    battery: { raw: `[${at(BATTERY)}]`, max: 10 },
    readExtras(data, touch, motion, levels) {
      for (let i = 0; i < 6; i++) motion[i] = data.getInt16(at(MOTION + 2 * i), true);
      motion[6] = data.getUint32(at(MOTION + 12), true);
      for (let contact = 0; contact < 2; contact++) {
        const byte = at(TOUCH + 4 * contact);
        const id = data.getUint8(byte);
        const middle = data.getUint8(byte + 2);
        touch[3 * contact] = id & 0x80 ? -1 : id & 0x7f;
        touch[3 * contact + 1] = data.getUint8(byte + 1) | ((middle & 0x0f) << 8);
        touch[3 * contact + 2] = (middle >> 4) | (data.getUint8(byte + 3) << 4);
      }
      const [level, status] = battery(data.getUint8(at(BATTERY)));
      levels[0] = level;
      levels[1] = BATTERY_STATUSES.indexOf(status);
    }
  };
}

// Each report comes every 4 ms over USB and more often over Bluetooth, whether or not anything
// moves.
const usb: ReportFormat = {
  id: 0x01,
  length: BODY,
  bus: 'usb',
  reduced: false,
  afterSwitch: false,
  continuous: true,
  ...declare(FULL, 0),
  read(data, buttons, axes) {
    readLayout(FULL, data, 0, buttons, axes);
    return true;
  },
  ...extras(0)
};

const bluetoothReduced: ReportFormat = {
  id: 0x01,
  length: 9,
  bus: 'bluetooth',
  reduced: true,
  afterSwitch: false,
  continuous: true,
  ...declare(REDUCED, 0),
  read(data, buttons, axes) {
    readLayout(REDUCED, data, 0, buttons, axes);
    return true;
  }
};

const bluetooth: ReportFormat = {
  id: 0x31,
  length: BLUETOOTH_LENGTH,
  bus: 'bluetooth',
  reduced: false,
  afterSwitch: true,
  continuous: true,
  ...declare(FULL, 1),
  read(data, buttons, axes) {
    if (!sonyCrcMatches(0x31, data, BLUETOOTH_LENGTH)) return false;
    readLayout(FULL, data, 1, buttons, axes);
    return true;
  },
  ...extras(1)
};

// Writing, from Linux's hid-playstation driver and SDL's PS5 driver. The main output report, 0x02
// over USB and 0x31 over Bluetooth, carries one 47-byte body, whose flags say which of its parts
// a report sets, so each is written only when it changes and the pad keeps the rest:
//
// - The motors: motor_right, the high-frequency motor, at 2, and motor_left, the low-frequency
//   one, at 3. Firmware from update version 0x0224 takes the newer, "compatible vibration 2",
//   which Sony's own software uses (valid_flag0 0x02, at 0, and valid_flag2 0x04, at 38); older
//   firmware takes the first (flag0 0x03). The version is in the firmware feature report 0x20,
//   little-endian at byte 44 counting the report id; SDL's line of 0x0224 also covers Linux's of
//   0x0215.
// - The adaptive triggers' effects, eleven bytes each: the right trigger's at 10 (flag0 0x04)
//   and the left's at 21 (flag0 0x08).
// - The light bar's red, green and blue at 44 to 46 (valid_flag1 0x04, at 1), and the five player
//   lights at 43 (flag1 0x10), a bit each from the left, with 0x20 to light them at once rather
//   than fade them in. A DualSense from its fourth hardware generation lights the bits in mirrored
//   pairs, the first with the fifth and the second with the fourth, so the light card sets them
//   in the groups every pad shows as written (model/player-lights.ts). Over Bluetooth the pad
//   plays a show on its light bar as it connects and keeps a colour of its own after, so before
//   the first colour, a report of its own hands the light bar over by fading it out (flag2 0x02
//   and 0x02 at 41), as Linux does, over USB too, and the colour lights it again. Player lights
//   set alone go with nothing before them, over USB and Bluetooth alike, as dualsense-ts sets
//   them, leaving the light bar as it is: the hand-over would leave it dark, and so would the
//   release SDL sends first over Bluetooth (flag1 0x08), which puts every light out.
// - The actuators' hand-back to the pad's audio, `audio`: the report with no flag set, which sets
//   nothing. A rumble's flags give the actuators to the rumble, and its stop keeps them so, until
//   a report without them comes, as SDL notes; only then do they play what the pad's audio sends
//   them over USB, as the motor test's tones do (docs/plan.md, The DualSense's haptics).
//
// Over Bluetooth the body follows a sequence number in the high four bits of the first byte and
// the tag 0x10, and the report, 77 bytes after its id, ends in a CRC-32 over the seed 0xA2 and the
// rest. Windows gives every output report the length of the longest the descriptor declares,
// 0x39's, and the pad checks the checksum where 0x31's own length puts it, so it goes there, with
// zeros after, as SDL writes it through hidapi. Writing it to a Bluetooth DualSense in its reduced
// mode switches it to its full report until it is turned off.
const OUTPUT_BODY = 47;
const OUTPUT_BLUETOOTH = 77;
const FIRMWARE_REPORT = 0x20;
const NEWER_RUMBLE_FROM = 0x0224;

const DUALSENSE_OUTPUT: OutputFormat = {
  reportId: (bus: Bus) => (bus === 'usb' ? 0x02 : bus === 'bluetooth' ? 0x31 : undefined),
  report(bus, state, parts, newer, seq, length) {
    const bluetooth = bus === 'bluetooth';
    const start = bluetooth ? 2 : 0;
    const size = bluetooth ? OUTPUT_BLUETOOTH : OUTPUT_BODY;
    if (length < size) return undefined;
    const data = new Uint8Array(length);
    if (bluetooth) {
      data[0] = (seq & 0x0f) << 4;
      data[1] = 0x10;
    }
    const body = data.subarray(start, start + OUTPUT_BODY);
    for (const part of parts) {
      if (part === 'motors' && state.motors) {
        const [strong, weak] = state.motors;
        body[0] |= newer ? 0x02 : 0x03;
        body[2] = weak;
        body[3] = strong;
        if (newer) body[38] |= 0x04;
      } else if (part === 'right' && state.right) {
        body[0] |= 0x04;
        body.set(state.right, 10);
      } else if (part === 'left' && state.left) {
        body[0] |= 0x08;
        body.set(state.left, 21);
      } else if (part === 'light' && state.light) {
        body[1] |= 0x04;
        body.set(state.light, 44);
      } else if (part === 'players' && state.players !== undefined) {
        body[1] |= 0x10;
        body[43] = state.players === 0 ? 0 : (state.players & 0x1f) | 0x20;
      } else if (part === 'setup') {
        body[38] |= 0x02;
        body[41] = 0x02;
      }
    }
    if (bluetooth) signOutput(0x31, data.subarray(0, size));
    return data;
  },
  sets: { light: true, players: true, triggers: true, setup: true },
  firmware: {
    id: FIRMWARE_REPORT,
    newer(report) {
      // Browsers give the report with its id first, or without it, or empty when the pad gave
      // nothing.
      if (report.byteLength === 0) return undefined;
      const at = report.getUint8(0) === FIRMWARE_REPORT ? 44 : 43;
      if (report.byteLength < at + 2) return undefined;
      return report.getUint16(at, true) >= NEWER_RUMBLE_FROM;
    }
  }
};

/** Its calibration, the same report on both buses, its gyroscope's limits axis by axis. */
const CALIBRATION: CalibrationReport = { id: 0x05, order: 'by-axis' };

export const DUALSENSE_MODEL: PadModel = {
  vendor: SONY,
  product: DUALSENSE,
  productName: 'DualSense Wireless Controller',
  formats: [usb, bluetoothReduced, bluetooth],
  // Only the Bluetooth descriptor declares the full report 0x31; over USB, 0x01 is the full one.
  busOf: (declared) => (declared.has(0x31) ? 'bluetooth' : declared.size > 0 ? 'usb' : undefined),
  output: DUALSENSE_OUTPUT,
  calibration: (bus) => (bus === 'usb' || bus === 'bluetooth' ? CALIBRATION : undefined),
  // SDL notes that reading the firmware report switches a Bluetooth DualSense to its full report.
  switchReads: [FIRMWARE_REPORT]
};
