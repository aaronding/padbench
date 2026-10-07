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

  it('leaves out the way into a hold and the way out of it', () => {
    const held = new HeldWander(3, 5);
    let t = 0;
    // Turned to 30° at 120° a second, read every 5 ms: the stretch the hold is in begins on the
    // turn's last degrees.
    for (let k = 1; k <= 50; k++) held.sample(Math.min(30, k * 0.6), (t += 5000));
    // Held there a second and a half, wobbling a tenth of a degree either way.
    for (let k = 0; k < 300; k++) held.sample(30 + (k % 2 === 0 ? 0.1 : -0.1), (t += 5000));
    expect(held.wander).toBeCloseTo(0.1, 3);
    // Turned back, the stretch ends on the turn's first degrees.
    for (let k = 1; k <= 50; k++) held.sample(Math.max(0, 30 - k * 0.6), (t += 5000));
    expect(held.wander).toBeCloseTo(0.1, 3);
  });

  it('leaves out a reading caught on the way in, however long it stood', () => {
    const held = new HeldWander(3, 5);
    // Read a quarter of a second at a time, as a busy page takes the motion: the turn to 30° read
    // once on its way, a degree short of it, then only at 30°.
    let t = 0;
    held.sample(0, t);
    held.sample(29, (t += 240_000));
    for (let k = 0; k < 8; k++) held.sample(30, (t += 240_000));
    expect(held.wander).toBe(0);
  });

  it('starts over where time runs backwards, as after another pad', () => {
    const held = new HeldWander(0.03, 0.05, 0.95);
    let t = 10_000_000;
    for (let k = 0; k < 300; k++) held.sample(0.5, (t += 5000));
    held.sample(0.5, 0);
    expect(held.wander).toBe(0);
  });
});
