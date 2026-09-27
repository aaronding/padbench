// The DualSense (054c:0ce6), from Linux's hid-playstation driver and SDL's PS5 driver.
//
// Over USB it sends input report 0x01, 63 bytes after the id. Over Bluetooth it starts in a
// reduced mode, sending a nine-byte report 0x01 with the buttons, sticks and triggers only, until
// something switches it to its full report, 0x31: one leading byte, the same 63-byte body as
// USB's, more bytes, and a CRC-32 in its last four. The switch lasts until the pad is powered off
// (see docs/plan.md, WebHID: opt-in advanced mode). Windows may pad the reduced report to 0x31's
// length, so which 0x01 a report is depends on the bus, which the descriptor gives.
//
// The full body: sticks at 0 to 3 (left x, left y, right x, right y), triggers at 4 and 5, a
// counter at 6, then three button bytes: 7 holds the hat switch in its low four bits and the
// face buttons above (□ ✕ ○ △); 8 holds L1 R1, L2 R2 as buttons, Create, Options, L3 R3; 9 holds
// PS, the touchpad's click and Mute. L2 and R2's bits are left out: the triggers are axes, with
// padbench's own pressed thresholds.
//
// After the buttons, the full body carries the motion sensors: the gyroscope's x, y and z at 15,
// 17 and 19, and the accelerometer's at 21, 23 and 25, each a little-endian signed 16-bit value,
// uncalibrated; then the sensors' clock at 27, a little-endian unsigned 32-bit count of thirds of
// a microsecond. The touchpad's two contacts are four bytes each from 32: the first byte's top
// bit is set while no finger is on the contact, and its low seven bits number the finger; x is
// the next byte and the low four bits of the one after, y that byte's high four bits and the
// fourth byte. The battery is byte 52: its level from 0 to 10 in the low four bits, and in the
// high four whether it is charging. The reduced Bluetooth report carries none of them.

import { BATTERY_STATUSES, type BatteryStatus } from '../contract';
import type { PadModel, ReportFormat, Layout } from './formats';
import { declare, readLayout } from './formats';
import { sonyCrcMatches } from './crc32';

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

/** The length of the body USB and Bluetooth's full report share. */
const BODY = 63;

/** Where the full body's motion, touch and battery start. */
const MOTION = 15;
const TOUCH = 32;
const BATTERY = 52;

/** The battery's high four bits, as Linux's hid-playstation reads them: 0x0 discharging, 0x1
 * charging, 0x2 full, and 0xa, 0xb and 0xf the faults it reports. */
function batteryStatus(bits: number): BatteryStatus {
  if (bits === 0x0) return 'discharging';
  if (bits === 0x1) return 'charging';
  if (bits === 0x2) return 'full';
  if (bits === 0xa || bits === 0xb || bits === 0xf) return 'error';
  return 'unknown';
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
    readExtras(data, touch, motion, battery) {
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
      const status = data.getUint8(at(BATTERY));
      battery[0] = Math.min(status & 0x0f, 10);
      battery[1] = BATTERY_STATUSES.indexOf(batteryStatus(status >> 4));
    }
  };
}

const usb: ReportFormat = {
  id: 0x01,
  length: BODY,
  bus: 'usb',
  reduced: false,
  afterSwitch: false,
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
  ...declare(REDUCED, 0),
  read(data, buttons, axes) {
    readLayout(REDUCED, data, 0, buttons, axes);
    return true;
  }
};

const bluetooth: ReportFormat = {
  id: 0x31,
  length: 77,
  bus: 'bluetooth',
  reduced: false,
  afterSwitch: true,
  ...declare(FULL, 1),
  read(data, buttons, axes) {
    if (!sonyCrcMatches(0x31, data)) return false;
    readLayout(FULL, data, 1, buttons, axes);
    return true;
  },
  ...extras(1)
};

export const DUALSENSE_MODEL: PadModel = {
  vendor: SONY,
  product: DUALSENSE,
  formats: [usb, bluetoothReduced, bluetooth],
  // Only the Bluetooth descriptor declares the full report 0x31; over USB, 0x01 is the full one.
  busOf: (declared) => (declared.has(0x31) ? 'bluetooth' : declared.size > 0 ? 'usb' : undefined),
  // It reports every 4 ms over USB and more often over Bluetooth, whether or not anything moves.
  continuous: true
};
