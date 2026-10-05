import { describe, expect, it } from 'vitest';
import { triggerEffect } from '../trigger-effects';
import type { Car } from './car';
import { BRAKE_ABS, BRAKE_FEEL, Feedback, THROTTLE_FEEL, THROTTLE_SPIN } from './feedback';

const STEP_US = 1_000_000 / 120;

/** What the feedback reads of a car, at rest on the road unless said. */
function car(state: Partial<Pick<Car, 'abs' | 'spin' | 'hit' | 'kerbs' | 'grass' | 'speed'>>): Car {
  return { abs: false, spin: false, hit: 0, kerbs: 0, grass: 0, speed: 0, ...state } as Car;
}

/** Steps `feedback` with `state` for `us`. */
function hold(feedback: Feedback, state: Parameters<typeof car>[0], us: number): void {
  for (let t = 0; t < us; t += STEP_US) feedback.step(car(state), STEP_US);
}

describe('what the pad feels as the car is driven', () => {
  it('is a brake that firms up and a light throttle, motors still, as it starts', () => {
    const feedback = new Feedback();
    expect(feedback.brake).toBe(BRAKE_FEEL);
    expect(feedback.throttle).toBe(THROTTLE_FEEL);
    expect(feedback.strong).toBe(0);
    expect(feedback.weak).toBe(0);
    for (const effect of [BRAKE_FEEL, BRAKE_ABS, THROTTLE_FEEL, THROTTLE_SPIN]) {
      expect(triggerEffect(effect)).toBeDefined();
    }
  });

  it('buzzes the brake while the ABS works, and the throttle while the rear tyres are held back', () => {
    const feedback = new Feedback();
    // A moment at the limit flickers nothing.
    hold(feedback, { abs: true, speed: 30 }, 30_000);
    expect(feedback.brake).toBe(BRAKE_FEEL);
    hold(feedback, { abs: true, speed: 30 }, 60_000);
    expect(feedback.brake).toBe(BRAKE_ABS);
    hold(feedback, { speed: 30 }, 100_000);
    expect(feedback.brake).toBe(BRAKE_ABS);
    hold(feedback, { speed: 30 }, 100_000);
    expect(feedback.brake).toBe(BRAKE_FEEL);
    hold(feedback, { spin: true, speed: 10 }, 100_000);
    expect(feedback.throttle).toBe(THROTTLE_SPIN);
    expect(feedback.brake).toBe(BRAKE_FEEL);
  });

  it('buzzes the weak motor on the kerbs and rumbles the strong one on the grass, harder with speed', () => {
    const feedback = new Feedback();
    feedback.step(car({ kerbs: 2, speed: 10 }), STEP_US);
    const slow = feedback.weak;
    expect(slow).toBeGreaterThan(0);
    expect(feedback.strong).toBe(0);
    feedback.step(car({ kerbs: 2, speed: 40 }), STEP_US);
    expect(feedback.weak).toBeGreaterThan(slow);
    feedback.step(car({ grass: 4, speed: 20 }), STEP_US);
    expect(feedback.strong).toBeGreaterThan(0);
    expect(feedback.weak).toBe(0);
    // Stopped on either, nothing.
    feedback.step(car({ grass: 4, kerbs: 2, speed: 0.2 }), STEP_US);
    expect(feedback.strong).toBe(0);
    expect(feedback.weak).toBe(0);
  });

  it('thumps the strong motor for a hit, harder the faster, for a moment', () => {
    const feedback = new Feedback();
    feedback.step(car({ hit: 0.2 }), STEP_US);
    expect(feedback.strong).toBe(0);
    feedback.step(car({ hit: 2 }), STEP_US);
    const light = feedback.strong;
    expect(light).toBeGreaterThan(0);
    hold(feedback, {}, 150_000);
    expect(feedback.strong).toBe(light);
    hold(feedback, {}, 100_000);
    expect(feedback.strong).toBe(0);
    feedback.step(car({ hit: 9 }), STEP_US);
    expect(feedback.strong).toBeGreaterThan(light);
  });
});
