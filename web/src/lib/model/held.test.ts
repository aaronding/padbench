import { describe, expect, it } from 'vitest';
import { HeldWander, HOLD_US } from './held';

describe('how much a reading wanders while held', () => {
  it('reads a hold once it lasts long enough, the one going on included', () => {
    const held = new HeldWander(3, 5);
    let t = 0;
    for (let k = 0; k < 100; k++) held.sample(20 + (k % 2), (t += 5000));
    expect(t).toBeLessThan(HOLD_US);
    expect(held.wander).toBeUndefined();
    for (let k = 0; k < 150; k++) held.sample(20 + (k % 2), (t += 5000));
    expect(held.wander).toBeCloseTo(0.5, 2);
  });

  it('holds on either side of nothing, and starts a new hold where one leaves its band', () => {
    const held = new HeldWander(3, 5);
    let t = 0;
    for (let k = 0; k < 300; k++) held.sample(-30 + (k % 2) * 2, (t += 5000));
    // Too close to nothing to count, so the hold before it ends.
    held.sample(2, (t += 5000));
    for (let k = 0; k < 300; k++) held.sample(40, (t += 5000));
    expect(held.wander).toBeCloseTo(0.5, 2);
  });

  it('starts over where time runs backwards, as after another pad', () => {
    const held = new HeldWander(0.03, 0.05, 0.95);
    let t = 10_000_000;
    for (let k = 0; k < 300; k++) held.sample(0.5, (t += 5000));
    held.sample(0.5, 0);
    expect(held.wander).toBe(0);
  });
});
