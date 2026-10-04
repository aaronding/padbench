import { describe, expect, it } from 'vitest';
import { lightsText } from './lights';

describe('player lights in words', () => {
  it('names those lit and those flashing by their numbers, from player 1', () => {
    expect(lightsText({ lit: 0b0001, flashing: 0 }, 4, 'en')).toBe('1 lit');
    expect(lightsText({ lit: 0b0011, flashing: 0b1000 }, 4, 'en')).toBe('1 and 2 lit, 4 flashing');
    expect(lightsText({ lit: 0, flashing: 0b1111 }, 4, 'en')).toBe('1, 2, 3, and 4 flashing');
  });

  it('says when all are out, and when the pad has not said', () => {
    expect(lightsText({ lit: 0, flashing: 0 }, 4, 'en')).toBe('All out');
    expect(lightsText(undefined, 4, 'en')).toBe('Not reported by this pad');
  });
});
