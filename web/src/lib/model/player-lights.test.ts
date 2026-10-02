import { describe, expect, it } from 'vitest';
import { PLAYER_GROUPS, PLAYER_STEPS } from './player-lights';

/** A mask read from the other side: bit i as bit 4 - i. */
function reversed(mask: number): number {
  let out = 0;
  for (let i = 0; i < 5; i++) if ((mask >> i) & 1) out |= 1 << (4 - i);
  return out;
}

/** What a DualSense from its fourth hardware generation shows for a mask: each light set lit with
 * its mirror, the first with the fifth and the second with the fourth. */
function shown(mask: number): number {
  return mask | reversed(mask);
}

/** Every mask the groups make, from none to all three. */
function combinations(): number[] {
  return Array.from({ length: 1 << PLAYER_GROUPS.length }, (_, chosen) =>
    PLAYER_GROUPS.reduce((mask, group, i) => ((chosen >> i) & 1 ? mask | group.mask : mask), 0)
  );
}

/** A group's mask, by its name. */
const group = (name: (typeof PLAYER_GROUPS)[number]['name']) =>
  PLAYER_GROUPS.find((g) => g.name === name)!.mask;

describe('player lights', () => {
  it('reads a mask from the other side', () => {
    expect(reversed(0b00001)).toBe(0b10000);
    expect(reversed(0b00010)).toBe(0b01000);
    expect(reversed(0b00100)).toBe(0b00100);
    expect(reversed(0b00011)).toBe(0b11000);
  });

  it('shows a mask as a later DualSense does, each light lit with its mirror', () => {
    expect(shown(0b00001)).toBe(0b10001);
    expect(shown(0b00010)).toBe(0b01010);
    expect(shown(0b00100)).toBe(0b00100);
    expect(shown(0b00011)).toBe(0b11011);
  });

  it('sets only patterns a later DualSense shows as written, as every DualSense does', () => {
    for (const step of PLAYER_STEPS) expect(shown(step)).toBe(step);
    for (const mask of combinations()) expect(shown(mask)).toBe(mask);
  });

  it('reaches every such pattern with the groups, each once', () => {
    const asWritten = Array.from({ length: 32 }, (_, mask) => mask).filter(
      (mask) => shown(mask) === mask
    );
    expect(combinations().sort((a, b) => a - b)).toEqual(asWritten);
  });

  it('groups the five lights without overlap, the middle, the inner pair, then the outer pair', () => {
    expect(PLAYER_GROUPS.map((g) => g.name)).toEqual(['middle', 'inner', 'outer']);
    expect(PLAYER_GROUPS.map((g) => g.mask)).toEqual([0b00100, 0b01010, 0b10001]);
    expect(PLAYER_GROUPS.reduce((all, g) => all | g.mask, 0)).toBe(0b11111);
    expect(PLAYER_GROUPS.reduce((sum, g) => sum + g.mask, 0)).toBe(0b11111);
  });

  it('steps through players one to five as a PS5 numbers them, from the middle out', () => {
    // The middle light, the inner pair, the outer pair with the middle, both pairs, then all five.
    expect(PLAYER_STEPS).toEqual([0b00100, 0b01010, 0b10101, 0b11011, 0b11111]);
    const [middle, inner, outer] = [group('middle'), group('inner'), group('outer')];
    expect(PLAYER_STEPS).toEqual([
      middle,
      inner,
      outer | middle,
      outer | inner,
      outer | inner | middle
    ]);
  });
});
