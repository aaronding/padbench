import { describe, expect, it } from 'vitest';
import { calibrate, readCalibration, type Calibration } from './calibration';
import { FEATURE_SEED, sonyCrc } from './crc32';

// A genuine DualShock 4's calibration, which GP2040-CE's PS4 mode answers its report 0x02 with:
// the gyroscope's biases (pitch, yaw, roll), its limits axis by axis, the speed they stand for,
// the accelerometer's limits, and a last word Linux does not read.
const BIASES = [-2, 14, 4];
const PLUS = [8916, 8891, 8833];
const MINUS = [-8918, -8866, -8828];
const SPEED = [540, 540];
const ACCEL = [8069, -8016, 8390, -8011, 8369, -8317];
const BY_AXIS = [...BIASES, ...PLUS.flatMap((p, i) => [p, MINUS[i]]), ...SPEED, ...ACCEL, 12];
const BY_SIGN = [...BIASES, ...PLUS, ...MINUS, ...SPEED, ...ACCEL, 12];

/** Both pads' nominal full scales: 2000 °/s and 4 g. */
const RANGES = { gyroRange: 2000, accelRange: 4 };

/** A calibration report of `words`: its id first, as Chrome gives it, unless `bare`; 41 bytes
 * with the id, ending over Bluetooth in its checksum. */
function report(id: number, words: number[], { bluetooth = false, bare = false } = {}): DataView {
  const bytes = new DataView(new ArrayBuffer(41));
  bytes.setUint8(0, id);
  words.forEach((word, i) => bytes.setInt16(1 + 2 * i, word, true));
  if (bluetooth) {
    bytes.setUint32(37, sonyCrc(FEATURE_SEED, id, new DataView(bytes.buffer, 1), 36), true);
  }
  return bare ? new DataView(bytes.buffer, 1) : bytes;
}

/** The calibration Linux makes of those words, in the nominal units: each gyroscope axis's speed
 * over the span between its limits, and each accelerometer axis's bias, its plus limit less half
 * the span in whole numbers, with 2 g over the span. */
function expected(): Calibration {
  const gyro = [0, 1, 2].map((i) => {
    const span = Math.abs(PLUS[i] - BIASES[i]) + Math.abs(MINUS[i] - BIASES[i]);
    return ((SPEED[0] + SPEED[1]) / span) * (32768 / 2000);
  });
  const accel = [0, 1, 2].map((i) => {
    const span = ACCEL[2 * i] - ACCEL[2 * i + 1];
    return { bias: ACCEL[2 * i] - Math.trunc(span / 2), scale: (2 / span) * (32768 / 4) };
  });
  return {
    bias: [0, 0, 0, ...accel.map((a) => a.bias)],
    scale: [...gyro, ...accel.map((a) => a.scale)]
  };
}

function expectClose(actual: Calibration | undefined, wanted: Calibration): void {
  expect(actual).toBeDefined();
  expect(actual!.bias).toEqual(wanted.bias);
  actual!.scale.forEach((scale, i) => expect(scale).toBeCloseTo(wanted.scale[i], 12));
}

describe('readCalibration', () => {
  it('reads a USB report, its gyroscope’s limits axis by axis, as Linux does', () => {
    const calibration = readCalibration(report(0x02, BY_AXIS), 0x02, 'by-axis', RANGES, false);
    expectClose(calibration, expected());
    // Close to the nominal scales, as a sound calibration is; the accelerometer's biases are its
    // limits' middles, Linux's halving in whole numbers giving 27 for x.
    for (const scale of calibration!.scale) expect(Math.abs(1 - scale)).toBeLessThan(0.02);
    expect(calibration!.bias).toEqual([0, 0, 0, 27, 190, 26]);
  });

  it('reads a DualShock 4’s Bluetooth report, every plus limit first, and checks its checksum', () => {
    const bluetooth = report(0x05, BY_SIGN, { bluetooth: true });
    expectClose(readCalibration(bluetooth, 0x05, 'by-sign', RANGES, true), expected());
    // One bit off, and it is left out.
    bluetooth.setUint8(12, bluetooth.getUint8(12) ^ 0x10);
    expect(readCalibration(bluetooth, 0x05, 'by-sign', RANGES, true)).toBeUndefined();
    // Without a checksum, the same bytes are not taken over Bluetooth.
    expect(readCalibration(report(0x05, BY_SIGN), 0x05, 'by-sign', RANGES, true)).toBeUndefined();
  });

  it('reads a report with or without its id first', () => {
    const bare = report(0x05, BY_AXIS, { bluetooth: true, bare: true });
    expectClose(readCalibration(bare, 0x05, 'by-axis', RANGES, true), expected());
  });

  it('gives nothing for a report too short to hold a calibration', () => {
    expect(readCalibration(new DataView(new ArrayBuffer(0)), 0x05, 'by-axis', RANGES, false)).toBe(
      undefined
    );
    const short = new DataView(report(0x02, BY_AXIS).buffer, 0, 34);
    expect(readCalibration(short, 0x02, 'by-axis', RANGES, false)).toBeUndefined();
    // Long enough over USB, but not for a Bluetooth report's checksum.
    const usb = new DataView(report(0x05, BY_AXIS).buffer, 0, 35);
    expect(readCalibration(usb, 0x05, 'by-axis', RANGES, false)).toBeDefined();
    expect(readCalibration(usb, 0x05, 'by-axis', RANGES, true)).toBeUndefined();
  });

  it('leaves out a calibration SDL would take as wrong', () => {
    const wrong = (change: (words: number[]) => void) => {
      const words = [...BY_AXIS];
      change(words);
      return readCalibration(report(0x02, words), 0x02, 'by-axis', RANGES, false);
    };
    // As a copy that answers with zeros does.
    expect(wrong((words) => words.fill(0))).toBeUndefined();
    // No span on one gyroscope axis, or on one accelerometer axis.
    expect(
      wrong((words) => {
        words[5] = words[1];
        words[6] = words[1];
      })
    ).toBeUndefined();
    expect(wrong((words) => (words[14] = words[13]))).toBeUndefined();
    // A gyroscope bias beyond 1024, and an accelerometer whose limits' middle is.
    expect(wrong((words) => (words[0] = 1025))).toBeUndefined();
    expect(
      wrong((words) => {
        words[11] += 2000;
        words[12] += 2000;
      })
    ).toBeUndefined();
    // A scale more than half from nominal: twice the speed, or limits the wrong way round.
    expect(wrong((words) => (words[9] = words[10] = 1080))).toBeUndefined();
    expect(
      wrong((words) => {
        [words[11], words[12]] = [words[12], words[11]];
      })
    ).toBeUndefined();
    // Within those bounds it stands.
    expect(wrong((words) => (words[0] = 1024))).toBeDefined();
  });
});

describe('calibrate', () => {
  it('takes each bias off and scales, leaving the clock after the six values', () => {
    const motion = Float64Array.of(100, -200, 300, 1000, -1000, 8000, 123456);
    calibrate(motion, { bias: [0, 0, 0, 10, -20, 30], scale: [1, 2, 0.5, 1, 1, 2] });
    expect([...motion]).toEqual([100, -400, 150, 990, -980, 15940, 123456]);
  });

  it('rounds to whole units, as the wire carries them, and never to −0', () => {
    const motion = Float64Array.of(3, -3, 1, 0, 0, 0);
    calibrate(motion, { bias: [0, 0, 0, 0, 0, 0], scale: [0.5, 0.5, 0.4, 1, 1, 1] });
    expect([...motion]).toEqual([2, -1, 0, 0, 0, 0]);
    motion.set([-1, 0, 0, 0, 0, 0]);
    calibrate(motion, { bias: [0, 0, 0, 0, 0, 0], scale: [0.4, 1, 1, 1, 1, 1] });
    expect(Object.is(motion[0], 0)).toBe(true);
  });
});
