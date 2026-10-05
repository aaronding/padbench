import { describe, expect, it } from 'vitest';
import { AXLE_WIDTH, Car, G, lockAt, MOST_LOCK, LEAST_LOCK, REVERSE_TOP } from './car';
import { KERB, ROAD_HALF, START_AT, Track, type Piece } from './track';

const STEP = 1 / 120;
const DEGREES = 180 / Math.PI;
const circuit = new Track();

/** A rounded rectangle with a long straight first, its corners `bank` degrees into themselves. */
function rectangle(radius = 120, bank = 0): Track {
  const corner: Piece = { turn: -90, radius, spiral: 30, bank, runoff: [20, 6] };
  return new Track([
    { straight: 2000 },
    corner,
    { straight: 'fit' },
    corner,
    { straight: 'fit' },
    corner,
    { straight: 300 },
    corner
  ]);
}
const long = rectangle();

/** Drives `car` for `seconds`, as `drive` says each step, giving what it did each step. */
function drive(
  car: Car,
  seconds: number,
  drive: (car: Car) => { steer?: number; throttle?: number; brake?: number },
  each?: (car: Car) => void
): void {
  for (let k = 0; k < Math.round(seconds / STEP); k++) {
    const { steer = 0, throttle = 0, brake = 0 } = drive(car);
    car.step(STEP, steer, throttle, brake);
    each?.(car);
  }
}

/** A driver: steers at a point on the middle of the road a little ahead, and keeps to the speed
 * the curvature ahead allows at `pace` of the tyres' grip, braking for it in time. */
function driver(pace: number) {
  return (car: Car) => {
    const { track, where } = car;
    const n = track.count;
    const ahead = (where.index + Math.round(Math.max(8, car.u * 0.6) / track.spacing)) % n;
    const dx = track.x[ahead] - car.x;
    const dz = track.z[ahead] - car.z;
    const off = Math.atan2(-dx, -dz) - car.heading;
    const wheels = Math.atan(
      (2 * 2.6 * Math.sin(Math.atan2(Math.sin(off), Math.cos(off)))) / Math.hypot(dx, dz)
    );
    let target = 80;
    for (let k = 0; k < 250; k += 2) {
      const bend = Math.abs(track.curvature[(where.index + k) % n]);
      const allowed = bend > 1e-4 ? Math.sqrt((pace * 1.2 * G) / bend) : 80;
      target = Math.min(target, Math.sqrt(allowed * allowed + 2 * 9 * Math.max(0, k - 5)));
    }
    return {
      steer: Math.max(-1, Math.min(1, wheels / lockAt(car.u))),
      throttle: car.u < target - 0.5 ? 1 : car.u < target ? 0.3 : 0,
      brake: car.u > target + 1 ? Math.min(1, (car.u - target) / 4) : 0
    };
  };
}

describe('the car', () => {
  it('starts on the main straight, stopped, facing the way round, and keeps still', () => {
    const car = new Car(circuit);
    expect(car.where.s).toBeCloseTo(START_AT, 0);
    expect(car.heading).toBeCloseTo(circuit.heading[circuit.indexAt(START_AT)], 9);
    const { x, z } = car;
    drive(car, 5, () => ({}));
    expect(car.speed).toBeLessThan(1e-9);
    expect(Math.hypot(car.x - x, car.z - z)).toBeLessThan(1e-9);
  });

  it('reaches 100 km/h in about five seconds, and about 240 km/h down a long straight', () => {
    const car = new Car(long);
    car.place(10);
    let hundred = 0;
    let t = 0;
    drive(
      car,
      38,
      () => ({ throttle: 1 }),
      () => {
        t += STEP;
        if (!hundred && car.u >= 100 / 3.6) hundred = t;
      }
    );
    expect(hundred).toBeGreaterThan(4);
    expect(hundred).toBeLessThan(6.5);
    expect(car.u * 3.6).toBeGreaterThan(220);
    expect(car.u * 3.6).toBeLessThan(260);
    expect(car.where.d).toBeCloseTo(0, 6);
  });

  it('stops from 200 km/h in about 130 m, its ABS holding the brakes at the limit', () => {
    const car = new Car(long);
    car.place(10);
    car.u = 200 / 3.6;
    const { x, z } = car;
    let abs = false;
    let stopped = 0;
    drive(
      car,
      8,
      () => ({ brake: 1 }),
      () => {
        abs ||= car.abs;
        if (!stopped && car.u <= 0) stopped = Math.hypot(car.x - x, car.z - z);
      }
    );
    expect(abs).toBe(true);
    expect(stopped).toBeGreaterThan(110);
    expect(stopped).toBeLessThan(160);
  });

  it('turns its front wheels less as the speed rises', () => {
    expect(lockAt(0)).toBe(MOST_LOCK);
    expect(lockAt(15)).toBeCloseTo(MOST_LOCK / 2);
    expect(lockAt(70) * DEGREES).toBeCloseTo(5.3, 1);
    expect(lockAt(200)).toBe(LEAST_LOCK);
  });

  it('turns the way it is steered, and corners at a little over 1 g at most', () => {
    const left = new Car(long);
    left.place(10);
    left.u = 20;
    drive(left, 0.5, () => ({ steer: 0.3, throttle: 0.2 }));
    expect(left.r).toBeGreaterThan(0);
    const right = new Car(long);
    right.place(10);
    right.u = 20;
    drive(right, 0.5, () => ({ steer: -0.3, throttle: 0.2 }));
    expect(right.r).toBeCloseTo(-left.r, 6);

    // Full lock at 30 m/s asks for more than the tyres grip: the most it corners is their limit.
    const hard = new Car(long);
    hard.place(10);
    hard.u = 30;
    let most = 0;
    drive(
      hard,
      1.5,
      () => ({ steer: 1, throttle: 0.3 }),
      () => (most = Math.max(most, hard.ay))
    );
    expect(most / G).toBeGreaterThan(1);
    expect(most / G).toBeLessThan(1.4);
  });

  it('still steers when braked fully, its ABS keeping the front wheels rolling', () => {
    // At 100 km/h on the main straight, steered fully left for half a second.
    const turn = (brake: number) => {
      const car = new Car(circuit);
      car.place(START_AT + 10);
      car.u = 100 / 3.6;
      const heading = car.heading;
      drive(car, 0.5, () => ({ steer: 1, brake }));
      return { turned: (car.heading - heading) * DEGREES, speed: car.u * 3.6, abs: car.abs };
    };
    const rolling = turn(0);
    const braked = turn(1);
    // Braked fully, it turns less sharply than rolling, but still turns, and slows hard.
    expect(braked.abs).toBe(true);
    expect(braked.turned).toBeGreaterThan(0.4 * rolling.turned);
    expect(braked.turned).toBeLessThan(rolling.turned);
    expect(braked.speed).toBeLessThan(85);
  });

  it('runs wide rather than round when braked hard into a corner too fast', () => {
    // At 180 km/h, 10 m before a corner it can take at about 135 km/h, braked fully as it is
    // steered round.
    const car = new Car(long);
    car.place(1990);
    car.u = 50;
    const steer = driver(1);
    let slip = 0;
    let wide = 0;
    drive(
      car,
      3,
      (c) => ({ steer: steer(c).steer, brake: 1 }),
      () => {
        slip = Math.max(slip, Math.atan2(Math.abs(car.v), Math.abs(car.u)) * DEGREES);
        wide = Math.max(wide, car.where.d);
      }
    );
    // Its tail never swings out, and it runs wide, to the left of a right-hander.
    expect(slip).toBeLessThan(5);
    expect(wide).toBeGreaterThan(ROAD_HALF);
  });

  it('is slowed hard by the grass, which it is counted on', () => {
    const car = new Car(long);
    car.place(10);
    car.u = 30;
    const sideways = ROAD_HALF + KERB + 3;
    car.x += -Math.cos(car.heading) * sideways;
    car.z += Math.sin(car.heading) * sideways;
    const { x, z } = car;
    drive(car, 12, () => ({}));
    expect(car.grass).toBe(4);
    expect(car.u).toBeLessThan(0.1);
    expect(Math.hypot(car.x - x, car.z - z)).toBeLessThan(130);
  });

  it('counts its wheels on a kerb', () => {
    const car = new Car(circuit);
    const corner = circuit.curvature.findIndex((k) => Math.abs(k) > 1 / 20);
    car.place(corner * circuit.spacing);
    // Its left wheels on the kerb, its right on the road.
    const across = ROAD_HALF + KERB / 2 - AXLE_WIDTH / 2;
    car.x += -Math.cos(car.heading) * across;
    car.z += Math.sin(car.heading) * across;
    car.u = 5;
    car.step(STEP, 0, 0, 0);
    expect(car.kerbs).toBe(2);
  });

  it('bounces off the barrier, never through it, turned by the blow', () => {
    const car = new Car(long);
    car.place(100);
    car.heading += 30 / DEGREES;
    car.u = 20;
    let hit = 0;
    let past = -Infinity;
    drive(
      car,
      3,
      () => ({}),
      () => {
        hit = Math.max(hit, car.hit);
        past = Math.max(past, car.where.d - car.where.left);
      }
    );
    expect(hit).toBeGreaterThan(2);
    expect(past).toBeLessThan(-0.9);
    // It goes on along the barrier, slower.
    expect(car.u).toBeGreaterThan(5);
    expect(car.u).toBeLessThan(20);
  });

  it('goes into reverse once L2 holds it stopped, and forward again with R2', () => {
    const car = new Car(long);
    car.place(100);
    drive(car, 0.2, () => ({ brake: 1 }));
    expect(car.gear).toBe(1);
    drive(car, 3, () => ({ brake: 1 }));
    expect(car.gear).toBe(-1);
    expect(car.u).toBeLessThan(-0.8 * REVERSE_TOP);
    expect(car.u).toBeGreaterThan(-REVERSE_TOP);
    // R2 brakes it in reverse, and once it is stopped takes it forward.
    drive(car, 3, () => ({ throttle: 1 }));
    expect(car.gear).toBe(1);
    expect(car.u).toBeGreaterThan(1);
  });

  it('goes back on the road where it is nearest, stopped and facing the way round', () => {
    const car = new Car(circuit);
    car.place(900);
    car.x += -Math.cos(car.heading) * 14;
    car.z += Math.sin(car.heading) * 14;
    car.heading += 2;
    car.u = 12;
    car.reset();
    expect(car.speed).toBe(0);
    expect(car.where.d).toBeCloseTo(0, 6);
    expect(car.where.s).toBeCloseTo(900, -1);
    expect(car.heading).toBe(circuit.heading[car.where.index]);
  });

  it('takes a banked corner faster than a flat one', () => {
    /** How far wide a car runs through the first corner at 26 m/s, steered along its middle. */
    const wide = (bank: number) => {
      const track = rectangle(50, bank);
      const car = new Car(track);
      car.place(1950);
      car.u = 26;
      let most = 0;
      const steer = driver(5);
      drive(
        car,
        6,
        (c) => ({ steer: steer(c).steer, throttle: c.u < 26 ? 0.4 : 0.1 }),
        () => (most = Math.max(most, Math.abs(car.where.d)))
      );
      return most;
    };
    expect(wide(10)).toBeLessThan(wide(0) / 2);
  });

  it('laps the circuit on the road, driven within its grip', () => {
    for (const pace of [0.75, 0.9]) {
      const car = new Car(circuit);
      let off = false;
      let round = 0;
      let last = car.where.s;
      drive(car, 100, driver(pace), () => {
        off ||= car.grass > 0 || car.hit > 0;
        round +=
          ((car.where.s - last + circuit.length * 1.5) % circuit.length) - circuit.length / 2;
        last = car.where.s;
      });
      expect(off).toBe(false);
      expect(round).toBeGreaterThan(circuit.length);
    }
  });
});
