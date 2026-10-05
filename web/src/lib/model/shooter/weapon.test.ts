import { describe, expect, it } from 'vitest';
import { seeded } from '../seeded';
import {
  AIM_US,
  AIMED_KICK,
  AIMED_SPREAD,
  AIRBORNE_SPREAD,
  HIP_KICK,
  HIP_SPREAD,
  MAGAZINE,
  MOST_BLOOM,
  MOVING_SPREAD,
  RELOAD_US,
  Rifle,
  scatter,
  SHOT_US,
  type Asks
} from './weapon';

const STEP_US = 1_000_000 / 120;
const RADIANS = Math.PI / 180;

/** Steps the rifle for `us` as `asks` says, the reload pressed only at first; gives the shots. */
function hold(rifle: Rifle, asks: Partial<Asks>, us: number, random = seeded(1)): number {
  const asked: Asks = { fire: false, aim: false, reload: false, ...asks };
  let shots = 0;
  for (let t = 0; t < us - 1e-6; t += STEP_US) {
    shots += rifle.step(STEP_US, asked, random);
    asked.reload = false;
  }
  return shots;
}

describe('the rifle', () => {
  it('fires ten a second while the trigger is held, and once at a tap', () => {
    const rifle = new Rifle();
    expect(hold(rifle, { fire: true }, 1_000_000)).toBe(10);
    expect(rifle.rounds).toBe(MAGAZINE - 10);
    hold(rifle, {}, 500_000);
    expect(hold(rifle, { fire: true }, STEP_US)).toBe(1);
    expect(SHOT_US).toBe(100_000);
  });

  it('reloads by itself once empty, and with a press only short of full', () => {
    const rifle = new Rifle();
    expect(hold(rifle, { reload: true }, STEP_US)).toBe(0);
    expect(rifle.reloading).toBe(0);
    expect(hold(rifle, { fire: true }, 3_500_000)).toBe(MAGAZINE);
    expect(rifle.reloading).toBeGreaterThan(0);
    hold(rifle, {}, RELOAD_US);
    expect(rifle.rounds).toBe(MAGAZINE);

    const pressed = new Rifle();
    hold(pressed, { fire: true }, 300_000);
    hold(pressed, { reload: true }, STEP_US);
    expect(pressed.reloading).toBeGreaterThan(0);
    // Nothing fires while it reloads.
    expect(hold(pressed, { fire: true }, RELOAD_US - 100_000)).toBe(0);
    hold(pressed, {}, 200_000);
    expect(pressed.rounds).toBe(MAGAZINE);
  });

  it('comes up to the sights and back down in a fifth of a second', () => {
    const rifle = new Rifle();
    hold(rifle, { aim: true }, AIM_US / 2);
    expect(rifle.aim).toBeCloseTo(0.5, 1);
    hold(rifle, { aim: true }, AIM_US);
    expect(rifle.aim).toBe(1);
    hold(rifle, {}, AIM_US);
    expect(rifle.aim).toBe(0);
  });

  it('spreads less down the sights, more on the move and in the air, and more as it fires', () => {
    const rifle = new Rifle();
    expect(rifle.spread(0, false)).toBe(HIP_SPREAD);
    expect(rifle.spread(1, false)).toBe(HIP_SPREAD + MOVING_SPREAD);
    expect(rifle.spread(0, true)).toBe(HIP_SPREAD + AIRBORNE_SPREAD);
    hold(rifle, { aim: true }, AIM_US);
    expect(rifle.spread(0, false)).toBe(AIMED_SPREAD);
    hold(rifle, { aim: true, fire: true }, 2_000_000);
    expect(rifle.spread(0, false)).toBe(AIMED_SPREAD + MOST_BLOOM);
    // Rested, the shots' spread goes again.
    hold(rifle, { aim: true }, 1_000_000);
    expect(rifle.spread(0, false)).toBe(AIMED_SPREAD);
  });

  it('kicks the view up with each shot, less down the sights, and to either side', () => {
    const kicked = (aim: boolean) => {
      const rifle = new Rifle();
      if (aim) hold(rifle, { aim: true }, AIM_US);
      const random = seeded(3);
      const out = { up: 0, left: 0 };
      let up = 0;
      let left = 0;
      for (let t = 0; t < 1_000_000; t += STEP_US) {
        rifle.step(STEP_US, { fire: t < 450_000, aim, reload: false }, random);
        rifle.kick(STEP_US, out);
        up += out.up;
        left += out.left;
      }
      return { up: up / RADIANS, left: left / RADIANS };
    };
    const hip = kicked(false);
    expect(hip.up).toBeCloseTo(5 * HIP_KICK, 3);
    expect(Math.abs(hip.left)).toBeLessThan(5 * 0.25);
    expect(kicked(true).up).toBeCloseTo(5 * AIMED_KICK, 3);
  });
});

describe('scattering a shot', () => {
  it('keeps it within the spread, all round the line', () => {
    const random = seeded(7);
    const d = { x: 0.6, y: 0.48, z: -0.64 };
    const out = { x: 0, y: 0, z: 0 };
    let widest = 0;
    let left = 0;
    for (let k = 0; k < 2000; k++) {
      scatter(d, 3, random(), random(), out);
      expect(Math.hypot(out.x, out.y, out.z)).toBeCloseTo(1);
      const angle = Math.acos(Math.min(1, out.x * d.x + out.y * d.y + out.z * d.z)) / RADIANS;
      widest = Math.max(widest, angle);
      if (out.y > d.y) left++;
    }
    expect(widest).toBeLessThanOrEqual(3 + 1e-9);
    expect(widest).toBeGreaterThan(2.8);
    // About as many above the line as below it.
    expect(left).toBeGreaterThan(800);
    expect(left).toBeLessThan(1200);
  });

  it('works straight up, where no level direction is square to the line', () => {
    const out = { x: 0, y: 0, z: 0 };
    scatter({ x: 0, y: 1, z: 0 }, 2, 1, 0.25, out);
    expect(Math.acos(out.y) / RADIANS).toBeCloseTo(2);
  });
});
