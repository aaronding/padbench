import { describe, expect, it } from 'vitest';
import { MotionReadings, RacingReadings, REST_US } from './readings';

/** A DualSense's units: a step of its gyroscope in degrees a second, and of its accelerometer in
 * g. */
const GYRO = 2000 / 32768;
const ACCEL = 4 / 32768;

describe('the motion sensors at rest', () => {
  it("read the gyroscope's drift and noise once the pad has lain still a second", () => {
    const motion = new MotionReadings();
    let t = 0;
    // Still, the gyroscope reading 0.5°/s on its second axis, wobbling a step either way.
    const still = (rows: number) => {
      for (let k = 0; k < rows; k++) {
        const wobble = k % 2 === 0 ? GYRO : -GYRO;
        motion.sample([0, 0.5 + wobble, 0.1], [0, 1, 0], (t += 4000), true);
      }
    };
    still(200);
    expect(t).toBeLessThan(REST_US);
    expect(motion.drift).toBeUndefined();
    expect(motion.noise).toBeUndefined();
    still(100);
    expect(motion.drift).toBeCloseTo(0.5, 6);
    expect(motion.noise).toBeCloseTo(GYRO, 3);
  });

  it('start over each time the pad lies still, and keep what the last stretch read', () => {
    const motion = new MotionReadings();
    let t = 0;
    for (let k = 0; k < 300; k++) motion.sample([0.2, 0, 0], [0, 1, 0], (t += 4000), true);
    expect(motion.drift).toBeCloseTo(0.2, 9);
    // Picked up and turned: nothing new is read until it has lain still a second again.
    for (let k = 0; k < 100; k++) motion.sample([40, 10, 0], [0.3, 0.9, 0], (t += 4000), false);
    for (let k = 0; k < 100; k++) motion.sample([0, 0, -0.3], [0, 1, 0], (t += 4000), true);
    expect(motion.drift).toBeCloseTo(0.2, 9);
    for (let k = 0; k < 200; k++) motion.sample([0, 0, -0.3], [0, 1, 0], (t += 4000), true);
    expect(motion.drift).toBeCloseTo(0.3, 9);
    expect(motion.noise).toBeCloseTo(0, 9);
  });

  it("read the smallest change in steering angle as the accelerometer's smallest step across the pad", () => {
    const motion = new MotionReadings();
    expect(motion.angleStep).toBeUndefined();
    let t = 0;
    for (const steps of [0, 3, 2, 5, 0]) {
      motion.sample([0, 0, 0], [steps * ACCEL, 1, 0], (t += 4000), false);
    }
    expect(motion.step).toBeCloseTo(ACCEL, 9);
    // A step of 1/8192 g turns the grip by about 0.007°.
    expect(motion.angleStep).toBeCloseTo(0.007, 3);
  });

  it('read the angle by what the accelerometer reads at rest, for a copy whose sensor reads high', () => {
    const motion = new MotionReadings();
    let t = 0;
    // A copy reading 1.15 g at rest.
    for (let k = 0; k < 300; k++) {
      motion.sample([0, 0, 0], [(k % 2) * ACCEL, 1.15, 0], (t += 4000), true);
    }
    expect(motion.angleStep).toBeCloseTo(((ACCEL / 1.15) * 180) / Math.PI, 5);
  });
});

describe('the readings', () => {
  it('take the left stick, R2 as the throttle and L2 as the brake, where the pad has them', () => {
    const readings = new RacingReadings();
    readings.sample(0.5, 0, 0, 1, 4000);
    readings.sample(undefined, undefined, 0.2, undefined, 8000);
    expect(readings.stick.reach).toBeCloseTo(0.5);
    expect(readings.throttle.high).toBe(1);
    expect(readings.brake.high).toBeCloseTo(0.2);
    expect(readings.brake.points.rest).toBe(0);
  });

  it('read how steadily the steering angle holds through a corner', () => {
    const readings = new RacingReadings();
    let t = 0;
    // Straight ahead is no corner.
    for (let k = 0; k < 300; k++) readings.steer(0.3 * (k % 2), (t += 8333));
    expect(readings.steady.wander).toBeUndefined();
    // Held 25° left through a corner, wobbling half a degree either way.
    for (let k = 0; k < 300; k++) readings.steer(25 + (k % 2 === 0 ? 0.5 : -0.5), (t += 8333));
    expect(readings.steady.wander).toBeCloseTo(0.5, 2);
  });

  it('take the steering angle once a motion row, however many frames read it', () => {
    const readings = new RacingReadings();
    let t = 0;
    // Held 25° left through a corner, its rows wobbling half a degree either way, each read by a
    // frame or more: those to the left by three, as when frames come faster than the rows.
    for (let k = 0; k < 300; k++) {
      t += 8000;
      const left = k % 2 === 0;
      for (let frame = 0; frame < (left ? 3 : 1); frame++) readings.steer(left ? 25.5 : 24.5, t);
    }
    expect(readings.steady.wander).toBeCloseTo(0.5, 2);
  });
});
