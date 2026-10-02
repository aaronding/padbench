import { describe, expect, it } from 'vitest';
import { BANDS, BAND_HOLD_US, PedalsGame, STRIP_HOLD_US, SteeringGame, TravelGaps } from './racing';
import { HeldWander } from './held-wander';

const FRAME_US = 1_000_000 / 60;

describe('the travel gaps', () => {
  it('find nothing until the pedal is eased through, then the widest stretch it never reported', () => {
    const gaps = new TravelGaps();
    // An 8-bit trigger eased through slowly, but jumping from 30% to 60%.
    for (let raw = 0; raw <= 255; raw++) {
      const v = raw / 255;
      if (v > 0.3 && v < 0.6) continue;
      gaps.sample(v);
      if (raw === 100) expect(gaps.biggest).toBeUndefined();
    }
    expect(gaps.eased).toBe(true);
    expect(gaps.biggest).toBeCloseTo(0.3, 1);
  });

  it('fill in what a quick pull skipped as the pedal is eased slowly', () => {
    const gaps = new TravelGaps();
    for (const v of [0, 0.4, 1]) gaps.sample(v);
    expect(gaps.biggest).toBeGreaterThan(0.5);
    for (let raw = 0; raw <= 255; raw++) gaps.sample(raw / 255);
    expect(gaps.biggest).toBeCloseTo(1 / 255, 2);
  });
});

describe('the wander while held', () => {
  it('keeps each hold kept, drops one let go, and gives the median', () => {
    const wander = new HeldWander();
    for (const v of [0.5, 0.52, 0.48]) wander.add(v);
    wander.keep();
    for (const v of [0.3, 0.9]) wander.add(v);
    wander.drop();
    for (const v of [0.2, 0.2, 0.2]) wander.add(v);
    wander.keep();
    expect(wander.holds).toHaveLength(2);
    expect(wander.holds[0]).toBeCloseTo(0.02);
    expect(wander.holds[1]).toBe(0);
    expect(wander.median).toBeCloseTo(0.01);
  });
});

describe('steering', () => {
  it('holds the car in a strip for two seconds, then places the next one well apart', () => {
    const game = new SteeringGame(5);
    const strip = game.strip;
    let held = false;
    for (let t = 0; t < STRIP_HOLD_US + FRAME_US; t += FRAME_US) {
      held = game.step(strip + (t % 2 === 0 ? 0.01 : -0.01), FRAME_US) || held;
    }
    expect(held).toBe(true);
    expect(game.held).toBe(1);
    expect(game.wander.holds).toHaveLength(1);
    expect(Math.abs(game.strip - strip)).toBeGreaterThanOrEqual(0.3);
  });

  it('starts the hold again when the car leaves the strip', () => {
    const game = new SteeringGame(5);
    game.step(game.strip, STRIP_HOLD_US / 2);
    expect(game.fill).toBeCloseTo(0.5);
    game.step(game.strip + 0.5, FRAME_US);
    expect(game.fill).toBe(0);
  });
});

describe('pedals', () => {
  it("takes each band in turn, the throttle's and then the brake's", () => {
    const game = new PedalsGame();
    const hold = (pedal: 'throttle' | 'brake', value: number) => {
      for (let t = 0; t < BAND_HOLD_US + FRAME_US; t += FRAME_US)
        game.step({ [pedal]: value }, FRAME_US);
    };
    for (const band of BANDS) {
      expect(game.pedal).toBe('throttle');
      hold('throttle', band);
    }
    expect(game.pedal).toBe('brake');
    expect(game.band).toBe(0);
    expect(game.wander.throttle.holds).toHaveLength(3);
  });

  it('takes only the pedals the pad has', () => {
    const game = new PedalsGame(['brake']);
    expect(game.pedal).toBe('brake');
    // A throttle it does not have holds nothing.
    game.step({ throttle: BANDS[0] }, BAND_HOLD_US * 2);
    expect(game.band).toBe(0);
  });
});
