import { describe, expect, it } from 'vitest';
import { LABEL_MARK, between, labelGlyph } from './control-glyph';

describe('labelGlyph', () => {
  it('draws PlayStation symbols, arrows and signs', () => {
    expect(labelGlyph('south', '✕', 'playstation')).toEqual({ name: 'cross', turn: 0 });
    expect(labelGlyph('north', '△', 'playstation')?.name).toBe('triangle');
    expect(labelGlyph('dpad_left', '←', 'xbox')).toEqual({ name: 'arrow', turn: 270 });
    expect(labelGlyph('start', '+', 'nintendo')).toEqual({ name: 'plus', turn: 0 });
  });

  it("draws a function button's icon as the drawing has it", () => {
    expect(labelGlyph('back', 'Create', 'playstation')).toEqual({ name: 'create', turn: 0 });
    expect(labelGlyph('start', 'Options', 'playstation')?.name).toBe('menu');
    expect(labelGlyph('misc1', 'Mute', 'playstation')?.name).toBe('mute');
    expect(labelGlyph('guide', 'Xbox', 'xbox')?.name).toBe('home');
  });

  it('draws PS as its letters', () => {
    expect(labelGlyph('guide', 'PS', 'playstation')).toEqual({ name: 'ps', turn: 0 });
  });

  it('draws Share as its arrow wherever a pad prints it', () => {
    // A DualShock 4's, in the PlayStation set, whose own icon there is Create's.
    expect(labelGlyph('back', 'Share', 'playstation')).toEqual({ name: 'share', turn: 0 });
    expect(labelGlyph('misc1', 'Share', 'xbox')?.name).toBe('share');
  });

  it('draws the touchpad as its outline, in every set', () => {
    expect(labelGlyph('touchpad', 'Touchpad', 'playstation')).toEqual({
      name: 'touchpad',
      turn: 0
    });
    expect(labelGlyph('touchpad', 'Touchpad', 'xbox')?.name).toBe('touchpad');
  });

  it('draws a Steam pad’s Steam button as the house and its Quick Access button as three dots', () => {
    expect(labelGlyph('guide', 'Steam', 'xbox')).toEqual({ name: 'home', turn: 0 });
    expect(labelGlyph('misc1', 'Quick Access', 'xbox')).toEqual({ name: 'more', turn: 0 });
  });

  it("gives no icon to another word the set's own icon does not stand for", () => {
    // A DualShock 3's Select and Start.
    expect(labelGlyph('back', 'Select', 'playstation')).toBeUndefined();
    expect(labelGlyph('start', 'Start', 'playstation')).toBeUndefined();
    // A Steam pad's trackpads, which keep their words.
    expect(labelGlyph('touchpad', 'Left trackpad', 'xbox')).toBeUndefined();
    expect(labelGlyph('misc2', 'Right trackpad', 'xbox')).toBeUndefined();
  });

  it('leaves letters as text', () => {
    expect(labelGlyph('south', 'A', 'xbox')).toBeUndefined();
    expect(labelGlyph('left_shoulder', 'L1', 'playstation')).toBeUndefined();
  });
});

describe('between', () => {
  it('splits a message around its labels', () => {
    expect(between(`${LABEL_MARK} released for 3 ms`)).toEqual(['', ' released for 3 ms']);
    expect(between(`Next: ${LABEL_MARK} · ${LABEL_MARK}`)).toEqual(['Next: ', ' · ', '']);
  });
});
