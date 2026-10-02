import { describe, expect, it } from 'vitest';
import { BAR_US, BEAT_US, MARKS_KEPT, RhythmReadings, barPhase, offsetFromBeat } from './rhythm';

describe('the beat', () => {
  it('says how far a tap is from the nearest beat, before or after it', () => {
    expect(offsetFromBeat(BEAT_US * 3 + 20_000, 0)).toBeCloseTo(20_000);
    expect(offsetFromBeat(BEAT_US * 3 - 15_000, 0)).toBeCloseTo(-15_000);
    // Before the first bar began, by its beats all the same.
    expect(offsetFromBeat(-10_000, 0)).toBeCloseTo(-10_000);
  });

  it('says how far through its bar a time is', () => {
    expect(barPhase(BAR_US / 4, 0)).toBeCloseTo(0.25);
    expect(barPhase(BAR_US * 2 + BAR_US / 2, 0)).toBeCloseTo(0.5);
  });
});

describe('the rhythm readings', () => {
  it('take taps of face buttons, shoulders, triggers and the d-pad, and nothing else', () => {
    const rhythm = new RhythmReadings(0);
    rhythm.press('south', BEAT_US + 10_000);
    rhythm.press('dpad_left', BEAT_US * 2 - 30_000);
    rhythm.press('start', BEAT_US * 3);
    expect(rhythm.taps).toBe(2);
    expect([...rhythm.controls]).toEqual(['south', 'dpad_left']);
    expect(rhythm.spread).toBeCloseTo(20_000);
  });

  it('keep a mark for the latest taps where the hand was', () => {
    const rhythm = new RhythmReadings(0);
    for (let i = 0; i < MARKS_KEPT + 4; i++) rhythm.press('east', i * BEAT_US);
    expect(rhythm.marks).toHaveLength(MARKS_KEPT);
    expect(rhythm.marks.at(-1)?.phase).toBeCloseTo(0.75);
    expect(rhythm.marks.at(-1)?.id).toBe(MARKS_KEPT + 3);
  });
});
