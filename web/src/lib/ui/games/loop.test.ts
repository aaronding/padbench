import { afterEach, describe, expect, it, vi } from 'vitest';
import { FixedStep, LONGEST_FRAME_US, runLoop, STEP_US } from './loop';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('fixed steps', () => {
  it('step 120 times a second, whatever the frames', () => {
    for (const hz of [30, 60, 144, 240]) {
      const fixed = new FixedStep();
      let steps = 0;
      for (let k = 0; k < hz; k++) steps += fixed.advance(1_000_000 / hz);
      expect(steps).toBe(120);
    }
    expect(STEP_US).toBeCloseTo(8333.33, 1);
  });

  it('carry what is left of a frame, which says how far between two steps it is', () => {
    const fixed = new FixedStep();
    expect(fixed.advance(STEP_US * 1.25)).toBe(1);
    expect(fixed.between).toBeCloseTo(0.25);
    expect(fixed.advance(STEP_US * 0.5)).toBe(0);
    expect(fixed.between).toBeCloseTo(0.75);
    expect(fixed.advance(STEP_US * 0.25)).toBe(1);
    expect(fixed.between).toBeCloseTo(0);
  });

  it('step a tenth of a second at most after a stall, and nothing for a frame back in time', () => {
    const fixed = new FixedStep();
    expect(fixed.advance(5_000_000)).toBe(Math.floor(LONGEST_FRAME_US / STEP_US));
    const after = new FixedStep();
    expect(after.advance(-20_000)).toBe(0);
    expect(after.between).toBe(0);
  });
});

/** Animation frames and the page's visibility, faked, which a test drives. */
function fakePage() {
  const frames = new Map<number, (ms: number) => void>();
  let id = 0;
  const listeners = new Set<() => void>();
  const page = { visibilityState: 'visible' as DocumentVisibilityState };
  vi.stubGlobal('requestAnimationFrame', (callback: (ms: number) => void) => {
    frames.set(++id, callback);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (frame: number) => frames.delete(frame));
  vi.stubGlobal('document', {
    get visibilityState() {
      return page.visibilityState;
    },
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener)
  });
  return {
    /** Runs the frame waiting, at `ms`. */
    frame(ms: number) {
      const waiting = [...frames.values()];
      frames.clear();
      for (const callback of waiting) callback(ms);
    },
    waiting: () => frames.size,
    show(visible: boolean) {
      page.visibilityState = visible ? 'visible' : 'hidden';
      for (const listener of listeners) listener();
    },
    listening: () => listeners.size
  };
}

describe('the loop', () => {
  it('steps and draws each frame, stops while the page is hidden, and steps nothing for the time away', () => {
    const page = fakePage();
    const steps: number[] = [];
    const drawn: number[] = [];
    const stop = runLoop({ step: (dt) => steps.push(dt), draw: (between) => drawn.push(between) });
    page.frame(1000);
    page.frame(1000 + 1000 / 60);
    expect(steps).toHaveLength(2);
    expect(drawn).toHaveLength(2);

    page.show(false);
    expect(page.waiting()).toBe(0);
    page.show(true);
    // A minute away, and the first frame back steps nothing.
    page.frame(61_000);
    page.frame(61_000 + 1000 / 60);
    expect(steps).toHaveLength(4);

    stop();
    expect(page.waiting()).toBe(0);
    expect(page.listening()).toBe(0);
  });
});
