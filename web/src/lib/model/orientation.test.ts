import { describe, expect, it } from 'vitest';
import { Orientation, type Vector } from './orientation';

// A pad turned as each test says, read as a DualSense reports over USB: every 4 ms, with its
// clock at 3 MHz in 32 bits. Its true turn is kept here, apart from what the module works out,
// and its accelerometer reads gravity as the true turn puts it, plus any push.

type Quaternion = [number, number, number, number];

const RADIANS = Math.PI / 180;
const STEP_US = 4000;

function product(a: Quaternion, b: Quaternion): Quaternion {
  return [
    a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
    a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]
  ];
}

/** Turns a vector by a unit quaternion, as q v q*. */
function turned(q: Quaternion, [x, y, z]: Vector): Vector {
  const [, a, b, c] = product(product(q, [0, x, y, z]), [q[0], -q[1], -q[2], -q[3]]);
  return [a, b, c];
}

/** A turn about a unit axis by an angle in degrees. */
function about([x, y, z]: Vector, degrees: number): Quaternion {
  const half = (degrees * RADIANS) / 2;
  return [Math.cos(half), x * Math.sin(half), y * Math.sin(half), z * Math.sin(half)];
}

interface Move {
  /** The pad's turn, in degrees a second about its own axes. */
  rate: Vector;
  seconds: number;
  /** A push on the pad, in g in its own axes, which the accelerometer reads on top of gravity. */
  push?: Vector;
}

class Pad {
  truth: Quaternion = [1, 0, 0, 0];
  t = 1_000_000;
  ticks = 4_294_000_000;
  constructor(
    readonly orientation = new Orientation(),
    /** What the gyroscope reads on top of the turn, at rest included. */
    readonly drift: Vector = [0, 0, 0],
    /** The clock's ticks a second and its bits. */
    readonly clock = { hz: 3_000_000, bits: 32 }
  ) {}

  /** Starts the pad turned so, and reads it once. */
  start(truth: Quaternion = [1, 0, 0, 0]): this {
    this.truth = truth;
    this.read([0, 0, 0]);
    return this;
  }

  move(...moves: Move[]): this {
    for (const { rate, seconds, push } of moves) {
      const speed = Math.hypot(...rate);
      for (let k = 0; k < Math.round((seconds * 1_000_000) / STEP_US); k++) {
        if (speed > 0) {
          const axis = rate.map((r) => r / speed) as unknown as Vector;
          this.truth = product(this.truth, about(axis, (speed * STEP_US) / 1_000_000));
        }
        this.t += STEP_US;
        this.ticks = (this.ticks + (STEP_US * this.clock.hz) / 1_000_000) % 2 ** this.clock.bits;
        this.read(rate, push);
      }
    }
    return this;
  }

  /** Lies still for a time. */
  rest(seconds: number): this {
    return this.move({ rate: [0, 0, 0], seconds });
  }

  read(rate: Vector, push: Vector = [0, 0, 0]): void {
    const [w, x, y, z] = this.truth;
    const gravity = turned([w, -x, -y, -z], [0, 1, 0]);
    this.orientation.update(
      [0, 1, 2].map((i) => rate[i] + this.drift[i]) as unknown as Vector,
      [0, 1, 2].map((i) => gravity[i] + push[i]) as unknown as Vector,
      this.t,
      { ticks: this.ticks, ...this.clock }
    );
  }
}

const angles = (pad: Pad) => pad.orientation.angles();

describe('Orientation', () => {
  it('starts level as gravity says, facing away from the player', () => {
    // Nose up 20° and turned 30° about gravity: yaw starts from where the pad faces.
    const pad = new Pad().start(product(about([0, 1, 0], 30), about([1, 0, 0], 20)));
    const { pitch, roll, yaw } = angles(pad);
    expect(pitch).toBeCloseTo(20, 6);
    expect(roll).toBeCloseTo(0, 6);
    expect(yaw).toBeCloseTo(0, 6);
  });

  it('follows a turn made while the pad is tilted, and comes back level facing where it turned', () => {
    // Nose up 40°, a quarter turn about gravity, which the pad's y and z share while it is
    // tilted, then nose back down. Adding up the y axis alone gives 69°.
    const tilt = 40 * RADIANS;
    const pad = new Pad()
      .start()
      .move(
        { rate: [40, 0, 0], seconds: 1 },
        { rate: [0, 90 * Math.cos(tilt), -90 * Math.sin(tilt)], seconds: 1 },
        { rate: [-40, 0, 0], seconds: 1 }
      );
    const { pitch, roll, yaw } = angles(pad);
    expect(Math.abs(pitch)).toBeLessThan(0.5);
    expect(Math.abs(roll)).toBeLessThan(0.5);
    expect(yaw).toBeCloseTo(90, 0);
  });

  it('draws a pad turned every way and back where it was', () => {
    const there = [
      { rate: [0, 0, 60], seconds: 0.5 },
      { rate: [0, 120, 0], seconds: 0.5 },
      { rate: [-100, 0, 0], seconds: 0.5 },
      { rate: [30, 50, -80], seconds: 1 }
    ] satisfies Move[];
    const back = [...there]
      .reverse()
      .map(({ rate, seconds }) => ({ rate: rate.map((r) => -r) as unknown as Vector, seconds }));
    const pad = new Pad().start().move(...there);
    expect(Math.abs(angles(pad).pitch) + Math.abs(angles(pad).roll)).toBeGreaterThan(20);
    pad.move(...back);
    for (const angle of Object.values(angles(pad))) expect(Math.abs(angle)).toBeLessThan(0.5);
    // The world's up, read off the drawing, is the pad's face again.
    const face = pad.orientation.rotate([0, 1, 0]);
    expect(face[1]).toBeCloseTo(1, 4);
  });

  it('turns the drawing as the pad turns, its face towards where the pad’s faces', () => {
    // A quarter turn about the pad's z, rolling its right grip up: its right side points up.
    const pad = new Pad().start().move({ rate: [0, 0, 90], seconds: 1 });
    const right = pad.orientation.rotate([1, 0, 0]);
    expect(right[1]).toBeCloseTo(1, 2);
    expect(angles(pad).roll).toBeCloseTo(90, 0);
  });

  it('pulls a tilt the gyroscope missed back true, within a second of lying still', () => {
    // The pad lies tilted 30°, nose up, but the gyroscope saw nothing of how it got there.
    const pad = new Pad().start();
    pad.truth = about([1, 0, 0], 30);
    pad.rest(2.5);
    expect(angles(pad).pitch).toBeCloseTo(30, 0);
    expect(Math.abs(angles(pad).yaw)).toBeLessThan(0.5);
  });

  it('is not tipped by a push, which the accelerometer reads on top of gravity', () => {
    // Pushed away from the player at 0.8 g for a second.
    const pad = new Pad().start().move({ rate: [0, 0, 0], seconds: 1, push: [0, 0, -0.8] });
    expect(Math.abs(angles(pad).pitch)).toBeLessThan(0.5);
  });

  it('measures the drift while the pad lies still, and takes it out of the turn', () => {
    const drift: Vector = [0.8, -1.5, 0.6];
    const pad = new Pad(new Orientation(), drift).start().rest(2);
    const measured = pad.orientation.drift!;
    for (let i = 0; i < 3; i++) expect(measured[i]).toBeCloseTo(drift[i], 1);
    // Half a minute more: the drift alone would have turned it 45°.
    const before = angles(pad).yaw;
    pad.rest(30);
    expect(Math.abs(angles(pad).yaw - before)).toBeLessThan(0.5);
    // And a turn after it is the turn alone.
    pad.orientation.recentre();
    pad.move({ rate: [0, 90, 0], seconds: 1 });
    expect(angles(pad).yaw).toBeCloseTo(90, 0);
  });

  it('measures no drift from a pad held in the hand, nor from a slow, steady turn', () => {
    const shaking = new Pad().start();
    for (let k = 0; k < 40; k++) {
      shaking.move({ rate: [k % 2 ? 4 : -4, 0, 0], seconds: 0.05 });
    }
    expect(shaking.orientation.drift).toBeUndefined();
    const turning = new Pad().start().move({ rate: [0, 8, 0], seconds: 10 });
    expect(turning.orientation.drift).toBeUndefined();
    expect(angles(turning).yaw).toBeCloseTo(80, 0);
  });

  it('times each step by the sensors’ clock, across its wrap', () => {
    // The DualShock 4's: 16 bits at 187.5 kHz, which wraps every 0.35 s.
    const pad = new Pad(new Orientation(), [0, 0, 0], { hz: 187_500, bits: 16 })
      .start()
      .move({ rate: [0, 90, 0], seconds: 1 });
    expect(angles(pad).yaw).toBeCloseTo(90, 0);
  });

  it('adds up nothing across a gap, when the pad may have turned unseen', () => {
    const pad = new Pad().start().move({ rate: [0, 90, 0], seconds: 0.5 });
    pad.t += 2_000_000;
    pad.ticks += 6_000_000;
    pad.move({ rate: [0, 90, 0], seconds: 0.5 });
    // The row after the gap starts afresh, so only the two halves count.
    expect(angles(pad).yaw).toBeCloseTo(90 - 90 * 0.004, 0);
  });

  it('sets yaw back to zero on Recentre, and leaves the tilt', () => {
    const pad = new Pad()
      .start()
      .move({ rate: [0, 60, 0], seconds: 1 }, { rate: [25, 0, 0], seconds: 1 });
    pad.orientation.recentre();
    const { pitch, yaw } = angles(pad);
    expect(yaw).toBeCloseTo(0, 6);
    expect(pitch).toBeCloseTo(25, 0);
  });

  it('stays level when the sensors read nothing, as a copy’s that reports zeros', () => {
    const orientation = new Orientation();
    for (let k = 0; k < 10; k++) orientation.update([0, 0, 0], [0, 0, 0], 1000 + k * STEP_US);
    for (const angle of Object.values(orientation.angles())) expect(angle).toBeCloseTo(0, 9);
  });
});
