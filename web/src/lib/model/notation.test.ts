import { describe, expect, it } from 'vitest';
import { numpad } from './notation';

describe('numpad notation', () => {
  it('reads every direction as its numpad key', () => {
    // up, down, left, right
    expect(numpad(false, false, false, false)).toBe(5);
    expect(numpad(false, false, false, true)).toBe(6);
    expect(numpad(false, true, false, true)).toBe(3);
    expect(numpad(false, true, false, false)).toBe(2);
    expect(numpad(false, true, true, false)).toBe(1);
    expect(numpad(false, false, true, false)).toBe(4);
    expect(numpad(true, false, true, false)).toBe(7);
    expect(numpad(true, false, false, false)).toBe(8);
    expect(numpad(true, false, false, true)).toBe(9);
  });

  it('cancels opposite directions held together', () => {
    expect(numpad(false, false, true, true)).toBe(5);
    expect(numpad(true, true, false, true)).toBe(6);
    expect(numpad(true, true, true, true)).toBe(5);
  });
});
