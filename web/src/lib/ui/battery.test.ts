import { describe, expect, it } from 'vitest';
import { hasLevel, levelShare, levelText } from './battery';

const percent = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 0 });

describe('a battery level in words', () => {
  it('gives the share of its most, and the lowest step as under the first', () => {
    const text = (level: number) => levelText({ level, status: 'discharging' }, 10, percent);
    expect([10, 9, 1].map(text)).toEqual(['100%', '90%', '10%']);
    // 0 of 10 is 0 to 9%, never an empty battery.
    expect(text(0)).toBe('<10%');
    expect(levelShare({ level: 12, status: 'charging' }, 10)).toBe(1);
  });

  it('has no level while the battery reports a fault, or a status padbench cannot read', () => {
    expect(hasLevel({ level: 0, status: 'error' })).toBe(false);
    expect(hasLevel({ level: 0, status: 'unknown' })).toBe(false);
    expect(hasLevel({ level: 10, status: 'full' })).toBe(true);
  });
});
