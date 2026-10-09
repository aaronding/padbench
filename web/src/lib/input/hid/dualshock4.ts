// The DualShock 4, from Linux's hid-playstation driver and SDL's PS4 driver: Sony's first,
// 054c:05c4, and its second, 054c:09cc, whose reports are the same. Pads presenting either's ids
// send them too, since a PS4 reads them by those ids, as GameSir's Tarantula Pro does in its PS4
// mode, and GP2040-CE in its PS4 mode set to Sony's ids.
//
// Over USB it sends input report 0x01, 63 bytes after the id. Over Bluetooth it starts in a
// reduced mode, sending a nine-byte report 0x01 with the buttons, sticks and triggers only, until
// something switches it to its full report, 0x11: two leading bytes, the first with its top bit
// set when the report carries the pad's controls, then the 32-byte body USB's report starts with,
// its touch reports, and a CRC-32 in bytes 73 to 76. The switch lasts until the pad is powered
// off (see docs/plan.md, WebHID: opt-in, pad by pad). Windows pads every report of a Bluetooth
// DualShock 4 to the length of the longest input report its descriptor declares, so which 0x01 a
// report is depends on the bus, which the descriptor gives, and 0x11's checksum is where its own
// length puts it, not at the end of what arrives.
//
// The body: sticks at 0 to 3 (left x, left y, right x, right y); three button bytes, 4 holding
// the hat switch in its low four bits and the face buttons above (□ ✕ ○ △), 5 holding L1 R1, L2
// R2 as buttons, Share, Options, L3 R3, and 6 holding PS and the touchpad's click under a counter;
// then the triggers at 7 and 8. The reduced report is these nine bytes alone, as the DualSense's
// is. L2 and R2's bits are left out: the triggers are axes, with padbench's own pressed
// thresholds.
//
// The full body goes on with the motion sensors: their clock at 9, a little-endian unsigned
// 16-bit count of 16/3 µs; the gyroscope's x, y and z at 12, 14 and 16, and the accelerometer's
// at 18, 20 and 22, each a little-endian signed 16-bit value as the sensor gives it, which the
// pad's calibration corrects (calibration.ts): its feature report 0x02 over USB, and 0x05 over
// Bluetooth, which gives the gyroscope's limits in another order. The battery is byte
// 29: its level from 0 to 10 in the low four bits, and bit 4 set while a cable is in, when 11
// says it is full and 14 and 15 are the faults it reports. The touch reports follow the body:
// their count at 32, then nine bytes each, a counter and two contacts laid out as the DualSense's
// are. Only the first is read, as SDL reads it: GP2040-CE counts none while no finger is down,
// and keeps its contacts there, lifted.

import { BATTERY_STATUSES, type BatteryStatus } from '../contract';
import type { CalibrationReport } from './calibration';
import { signOutput, sonyCrcMatches } from './crc32';
import { SONY } from './dualsense';
import type { Layout, OutputFormat, PadModel, ReportFormat } from './formats';
import { declare, readLayout } from './formats';

export const DUALSHOCK_4 = 0x05c4;
export const DUALSHOCK_4_SECOND = 0x09cc;

/** The body's controls, from its first byte: the whole of the reduced report. */
const BODY: Layout = {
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

/** The full Bluetooth report's length after its id, and where its body starts. */
const BLUETOOTH_LENGTH = 77;
const BLUETOOTH_BODY = 2;

/** Where the full body's motion, battery and first touch report's contacts start. */
const CLOCK = 9;
const MOTION = 12;
const BATTERY = 29;
const TOUCH = 34;

/** The battery's byte, as Linux's hid-playstation reads it. Without a cable, the level from 0 to
 * 10; with one, charging up to 10, full at 11, and 14 and 15 its faults, which give no level. */
function battery(byte: number): [level: number, status: BatteryStatus] {
  const level = byte & 0x0f;
  if (!(byte & 0x10)) return [Math.min(level, 10), 'discharging'];
  if (level <= 10) return [level, 'charging'];
  if (level === 11) return [10, 'full'];
  return [0, level >= 14 ? 'error' : 'unknown'];
}

/** The touchpad, motion sensors and battery of a full body whose first byte is at `offset`. */
function extras(offset: number): Pick<ReportFormat, 'touch' | 'motion' | 'battery' | 'readExtras'> {
  const at = (byte: number) => offset + byte;
  return {
    touch: { raw: `[${at(TOUCH)}]-[${at(TOUCH + 7)}]`, contacts: 2, width: 1920, height: 942 },
    motion: {
      raw: `[${at(CLOCK)}]-[${at(MOTION + 11)}]`,
      gyroRange: 2000,
      accelRange: 4,
      clock: { hz: 187_500, bits: 16 }
    },
    battery: { raw: `[${at(BATTERY)}]`, max: 10 },
    readExtras(data, touch, motion, levels) {
      for (let i = 0; i < 6; i++) motion[i] = data.getInt16(at(MOTION + 2 * i), true);
      motion[6] = data.getUint16(at(CLOCK), true);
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

const usb: ReportFormat = {
  id: 0x01,
  length: 63,
  bus: 'usb',
  reduced: false,
  afterSwitch: false,
  continuous: false,
  ...declare(BODY, 0),
  read(data, buttons, axes) {
    readLayout(BODY, data, 0, buttons, axes);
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
  continuous: false,
  ...declare(BODY, 0),
  read(data, buttons, axes) {
    readLayout(BODY, data, 0, buttons, axes);
    return true;
  }
};

// The full Bluetooth report, which Sony's own sends all the time, as SDL's PS4 driver and
// DS4Windows count on to notice one turned off. Pads presenting its ids may send their reduced
// report only on a change, as SDL says 8BitDo's Zero 2 does, so only this one is continuous; over
// USB, a pad unplugged disconnects.
const bluetooth: ReportFormat = {
  id: 0x11,
  length: BLUETOOTH_LENGTH,
  bus: 'bluetooth',
  reduced: false,
  afterSwitch: true,
  continuous: true,
  ...declare(BODY, BLUETOOTH_BODY),
  read(data, buttons, axes) {
    if (!sonyCrcMatches(0x11, data, BLUETOOTH_LENGTH) || !(data.getUint8(0) & 0x80)) return false;
    readLayout(BODY, data, BLUETOOTH_BODY, buttons, axes);
    return true;
  },
  ...extras(BLUETOOTH_BODY)
};

// Writing, from Linux's hid-playstation driver and SDL's PS4 driver. The output report, 0x05 over
// USB, 31 bytes after the id, and 0x11 over Bluetooth, 77, sets the motors and the light bar from
// its body: valid_flag0 at 0 (0x01 the motors, 0x02 the light bar), motor_right, the
// high-frequency motor, at 3, motor_left, the low-frequency one, at 4, and the light bar's red,
// green and blue at 5 to 7. Some pads presenting a DualShock 4's ids cancel one of the two when
// the other is set alone, Linux says, so once padbench has set both, every report sets both.
// Over Bluetooth the body follows two bytes, the first 0xC0, saying the report carries controls
// and a checksum, with the pad's report interval in its low six bits, kept at the 4 ms SDL and
// Linux set; the report ends in a CRC-32 over the seed 0xA2 and the rest, and writing it to a pad
// in its reduced mode switches it to its full report until it is turned off.
const OUTPUT_USB = 31;
const OUTPUT_BLUETOOTH = 77;
const REPORT_INTERVAL_MS = 4;

const DUALSHOCK_4_OUTPUT: OutputFormat = {
  reportId: (bus) => (bus === 'usb' ? 0x05 : bus === 'bluetooth' ? 0x11 : undefined),
  report(bus, state, parts, _newer, _seq, length) {
    const bluetooth = bus === 'bluetooth';
    const size = bluetooth ? OUTPUT_BLUETOOTH : OUTPUT_USB;
    if (length < size) return undefined;
    const data = new Uint8Array(length);
    if (bluetooth) data[0] = 0xc0 | REPORT_INTERVAL_MS;
    const body = data.subarray(bluetooth ? 2 : 0);
    const either = parts.includes('motors') || parts.includes('light');
    if (either && state.motors) {
      const [strong, weak] = state.motors;
      body[0] |= 0x01;
      body[3] = weak;
      body[4] = strong;
    }
    if (either && state.light) {
      body[0] |= 0x02;
      body.set(state.light, 5);
    }
    if (bluetooth) signOutput(0x11, data.subarray(0, size));
    return data;
  },
  sets: { light: true, players: false, triggers: false, setup: false }
};

/** Its calibration over USB, its gyroscope's limits axis by axis, and over Bluetooth, every plus
 * limit before the minus ones. */
const USB_CALIBRATION: CalibrationReport = { id: 0x02, order: 'by-axis' };
const BLUETOOTH_CALIBRATION: CalibrationReport = { id: 0x05, order: 'by-sign' };

/** Both of Sony's, which differ only in their product id. */
function model(product: number): PadModel {
  return {
    vendor: SONY,
    product,
    productName: 'Wireless Controller',
    formats: [usb, bluetoothReduced, bluetooth],
    // Only the Bluetooth descriptor declares the full report 0x11; over USB, 0x01 is the full one.
    busOf: (declared) => (declared.has(0x11) ? 'bluetooth' : declared.size > 0 ? 'usb' : undefined),
    output: DUALSHOCK_4_OUTPUT,
    calibration: (bus) =>
      bus === 'usb' ? USB_CALIBRATION : bus === 'bluetooth' ? BLUETOOTH_CALIBRATION : undefined,
    // SDL notes that reading the USB calibration report switches a Bluetooth DualShock 4 to its
    // full report.
    switchReads: [USB_CALIBRATION.id]
  };
}

export const DUALSHOCK_4_MODEL = model(DUALSHOCK_4);
export const DUALSHOCK_4_SECOND_MODEL = model(DUALSHOCK_4_SECOND);
