// Motion calibration for Sony's pads, from Linux's hid-playstation driver and SDL's PS4 and PS5
// drivers: the calibration feature report, which a DualSense sends as 0x05 on both buses and a
// DualShock 4 as 0x02 over USB and 0x05 over Bluetooth, read as Linux reads it. After the report
// id come little-endian signed 16-bit words: each gyroscope axis's bias (pitch, yaw, roll), then
// its limits either way, axis by axis (a DualSense's, and a DualShock 4's over USB) or every
// plus limit before the minus ones (a DualShock 4's over Bluetooth); the speed those limits stand
// for, plus and minus; then each accelerometer axis's limits, plus and minus, at 1 g each way.
// Over Bluetooth the report ends in a CRC-32 over the seed 0xA3, the id and the 36 bytes after it.
//
// Applied as Linux applies it: a gyroscope axis is scaled by the speed its limits stand for over
// the span between them, its bias left in, so its drift at rest still shows; an accelerometer
// axis loses the middle of its limits and is scaled by 2 g over their span. Calibrated values
// stay in the format's nominal units, a raw 32768 still its declared full scale, and whole, as
// Linux's are in its own, so whatever reads motion reads them as it reads raw ones (docs/plan.md,
// Engine messages). A calibration SDL would reject as wrong, as a pad copying another's may send,
// is left out, and the motion stays raw.

import type { MotionInfo } from '../contract';
import { FEATURE_SEED, sonyCrcMatches } from './crc32';

/** How to calibrate a pad's six sensor values: the gyroscope's x, y and z, then the
 * accelerometer's. Each is `(raw − bias) × scale`, in the format's nominal units. */
export interface Calibration {
  readonly bias: readonly number[];
  readonly scale: readonly number[];
}

/** The order a calibration report gives the gyroscope's limits in: each axis's plus and minus in
 * turn, or every plus before the minus ones. */
export type GyroOrder = 'by-axis' | 'by-sign';

/** Where a model keeps its calibration on a bus: the feature report, and its gyroscope's order. */
export interface CalibrationReport {
  readonly id: number;
  readonly order: GyroOrder;
}

/** The calibration's own bytes after the report id, and where a Bluetooth report's CRC-32 is. */
const BODY = 34;
const CHECKSUM = 36;

/** What SDL takes as a wrong calibration: a bias beyond this, or a scale more than half from
 * nominal. */
const MOST_BIAS = 1024;
const MOST_SCALE_OFF = 0.5;

/**
 * Reads a calibration report as the browser gives it, its id first or not, for a format whose
 * nominal full scales are `motion`'s. Undefined where it is too short, fails its checksum over
 * Bluetooth, or is wrong as SDL would have it.
 */
export function readCalibration(
  report: DataView,
  id: number,
  order: GyroOrder,
  motion: Pick<MotionInfo, 'gyroRange' | 'accelRange'>,
  bluetooth: boolean
): Calibration | undefined {
  if (report.byteLength === 0) return undefined;
  // Linux counts the report id as byte 0, as Chrome gives it.
  const start = report.getUint8(0) === id ? 1 : 0;
  const body = new DataView(report.buffer, report.byteOffset + start, report.byteLength - start);
  if (body.byteLength < (bluetooth ? CHECKSUM + 4 : BODY)) return undefined;
  if (bluetooth && !sonyCrcMatches(id, body, CHECKSUM + 4, FEATURE_SEED)) return undefined;
  const word = (n: number) => body.getInt16(2 * n, true);
  const gyroBias = [word(0), word(1), word(2)];
  const [plus, minus] =
    order === 'by-axis'
      ? [
          [word(3), word(5), word(7)],
          [word(4), word(6), word(8)]
        ]
      : [
          [word(3), word(4), word(5)],
          [word(6), word(7), word(8)]
        ];
  const speed = word(9) + word(10);
  // Degrees a second for each raw unit, then in the format's nominal units.
  const gyroScale = [0, 1, 2].map((i) => {
    const span = Math.abs(plus[i] - gyroBias[i]) + Math.abs(minus[i] - gyroBias[i]);
    return span === 0 ? NaN : ((speed / span) * 32768) / motion.gyroRange;
  });
  const accel = [0, 1, 2].map((i) => {
    const [up, down] = [word(11 + 2 * i), word(12 + 2 * i)];
    const span = up - down;
    // Linux halves the span in whole numbers.
    return { bias: up - Math.trunc(span / 2), scale: ((2 / span) * 32768) / motion.accelRange };
  });
  const biases = [...gyroBias, ...accel.map((a) => a.bias)];
  const scale = [...gyroScale, ...accel.map((a) => a.scale)];
  // A span of nothing gives no scale, NaN or infinite, which fails this too.
  const wrong =
    biases.some((bias) => Math.abs(bias) > MOST_BIAS) ||
    scale.some((s) => !(Math.abs(1 - s) <= MOST_SCALE_OFF));
  if (wrong) return undefined;
  return { bias: [0, 0, 0, ...accel.map((a) => a.bias)], scale };
}

/** Calibrates a motion row's six sensor values in place, to whole units; a clock after them is
 * left. */
export function calibrate(motion: Float64Array, calibration: Calibration): void {
  for (let i = 0; i < 6; i++) {
    // Never −0, which would tell a still sensor from one at rest at 0.
    motion[i] = Math.round((motion[i] - calibration.bias[i]) * calibration.scale[i]) || 0;
  }
}
