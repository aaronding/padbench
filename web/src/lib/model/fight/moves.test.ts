import { describe, expect, it } from 'vitest';
import { moveOf, NORMAL_IDS, SPECIAL_IDS, STRENGTHS, type Move } from './moves';

/** How far a move carries the fighter along the floor. */
const runs = (move: Move) => (move.run ?? []).reduce((sum, speed) => sum + speed, 0);

describe("the fighting-game test's moves", () => {
  it('give each of the twelve specials a move at each strength', () => {
    expect(SPECIAL_IDS).toHaveLength(12);
    for (const id of SPECIAL_IDS) {
      for (const strength of STRENGTHS) expect(moveOf(id, strength).id).toBe(id);
    }
  });

  it('give every normal its startup, active and recovery frames, and a special a window to cancel', () => {
    expect(NORMAL_IDS).toHaveLength(18);
    const jab = moveOf('5LP');
    expect(jab.active).toEqual([4, 6]);
    expect(jab.frames).toBe(13);
    expect(jab.cancel).toBe(10);
    expect(jab.hits[0]).toMatchObject({ from: 4, to: 6, level: 'mid' });
    expect(moveOf('2HK').hits[0]).toMatchObject({ level: 'low', sweep: true });
    for (const id of NORMAL_IDS.filter((id) => id.startsWith('j'))) {
      expect(moveOf(id).air).toBe(true);
      expect(moveOf(id).hits[0].level).toBe('overhead');
      expect(moveOf(id).cancel).toBeUndefined();
    }
    for (const id of NORMAL_IDS) {
      const move = moveOf(id);
      expect(move.active[1], id).toBeLessThan(move.frames);
      expect(move.hits[0].hitstun, id).toBeGreaterThan(move.hits[0].blockstun);
    }
  });

  it('make each special faster, higher or further the heavier', () => {
    const [l, m, h] = STRENGTHS.map((s) => moveOf('palm-flare', s).shot!.speed);
    expect(l).toBeLessThan(m);
    expect(m).toBeLessThan(h);
    const rise = STRENGTHS.map((s) => moveOf('updraft-fist', s).leap!.up);
    expect(rise).toEqual([...rise].sort((a, b) => a - b));
    const spins = STRENGTHS.map((s) => moveOf('pinwheel-kick', s));
    expect(spins.map(runs)).toEqual([...spins.map(runs)].sort((a, b) => a - b));
    expect(spins.map((move) => move.hits.length)).toEqual([2, 3, 4]);
    const rams = STRENGTHS.map((s) => runs(moveOf('shoulder-ram', s)));
    expect(rams[0]).toBeLessThan(rams[2]);
    const reach = STRENGTHS.map((s) => moveOf('turnstile-slam', s).grab!);
    expect(reach[0].reach).toBeGreaterThan(reach[2].reach);
    expect(reach[0].damage).toBeLessThan(reach[2].damage);
    const waves = STRENGTHS.map((s) => moveOf('quake-fist', s).shot!.frames);
    expect(waves[0]).toBeLessThan(waves[2]);
    expect(moveOf('quake-fist').shot!.hit.level).toBe('low');
    expect(moveOf('hammer-heel').hits[0].level).toBe('overhead');
  });

  it('give the doubles several hits, the last throwing the dummy up', () => {
    for (const id of ['grand-flare', 'pinwheel-storm'] as const) {
      const move = moveOf(id, 'H');
      expect(move.kind).toBe('super');
      expect(move.hits.length).toBeGreaterThan(4);
      expect(move.hits.at(-1)?.launch).toBeDefined();
    }
  });

  it('carry the dash forward and the back-dash back', () => {
    expect(runs(moveOf('dash'))).toBeGreaterThan(90);
    expect(runs(moveOf('backdash'))).toBeLessThan(-80);
  });
});
