import { describe, expect, it } from 'vitest';
import { FrameIntervals, GamepadClock } from './gamepad-clock';

describe('the Gamepad API clock', () => {
  it("takes Chrome's and Firefox's milliseconds as page time, once two far apart tell them", () => {
    const clock = new GamepadClock();
    // Stamped 3 ms before the poll that read it, but the unit is not told yet.
    expect(clock.at(997, 1000)).toBe(1_000_000);
    expect(clock.at(1047, 1050)).toBe(1_050_000);
    // 100 ms on, the stamps moved as far: milliseconds.
    expect(clock.at(1096.5, 1100)).toBe(1_096_500);
    expect(clock.at(1110.2, 1116)).toBe(1_110_200);
  });

  it("takes Safari's seconds from the system's start, with the offset learnt", () => {
    const clock = new GamepadClock();
    // The page began 500 s after the system: a stamp is 500,000 ms ahead of page time, less the
    // time it took to reach the page.
    const stamp = (pageMs: number) => (pageMs + 500_000) / 1000;
    expect(clock.at(stamp(995), 1000)).toBe(1_000_000);
    // Told seconds; the first offset learnt is 5 ms short, as that stamp was 5 ms old.
    expect(clock.at(stamp(1195), 1200)).toBe(1_200_000);
    // A stamp read 1 ms after it teaches the offset; later ones are timed by it.
    expect(clock.at(stamp(1299), 1300)).toBe(1_300_000);
    expect(clock.at(stamp(1390), 1400)).toBeCloseTo(1_391_000, -1);
  });

  it('never times a change after the poll that read it, nor by a stamp that is no time', () => {
    const clock = new GamepadClock();
    clock.at(1000, 1000);
    clock.at(1100, 1100);
    expect(clock.at(1250, 1200)).toBe(1_200_000);
    expect(clock.at(Number.NaN, 1300)).toBe(1_300_000);
    expect(clock.at(0, 1400)).toBe(1_400_000);
  });

  it('starts again from stamps that move as neither unit does', () => {
    const clock = new GamepadClock();
    // A stamp from long before the page could read moves ten times as fast as the polls to the
    // next: neither unit, so the next is where it starts again.
    expect(clock.at(10, 1000)).toBe(1_000_000);
    expect(clock.at(1098, 1100)).toBe(1_100_000);
    // From there, milliseconds.
    expect(clock.at(1198, 1200)).toBe(1_198_000);
  });
});

describe('the frame intervals', () => {
  it('give the median interval of each set of 32 frames, leaving out a stall', () => {
    const frames = new FrameIntervals();
    let time = 0;
    let measured: number | undefined;
    const run = (count: number, step: (i: number) => number) => {
      for (let i = 0; i < count; i++) {
        time += step(i);
        measured = frames.frame(time) ?? measured;
      }
    };
    // A 120 Hz screen, with one late frame and a hidden page between them, which is no frame:
    // the set is complete only at the 32nd frame after the first.
    run(1, () => 0);
    run(20, () => 8.33);
    run(1, () => 900);
    run(11, (i) => (i === 5 ? 25 : 8.33));
    expect(measured).toBeUndefined();
    run(1, () => 8.33);
    expect(measured).toBe(8330);
    run(32, () => 16.67);
    expect(measured).toBe(16670);
  });

  it('measures nothing while every frame comes late, as on a page throttled to a crawl', () => {
    const frames = new FrameIntervals();
    let measured: number | undefined;
    for (let i = 0; i < 70; i++) measured = frames.frame(i * 250) ?? measured;
    expect(measured).toBeUndefined();
  });
});
