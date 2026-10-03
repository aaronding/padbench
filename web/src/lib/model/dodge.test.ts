import { describe, expect, it } from 'vitest';
import { INPUT_TRAVEL } from '$lib/input/controllers.svelte';
import {
  BULLET_R,
  CALM_PACE,
  CALM_SPAWN_US,
  DodgeGame,
  DodgeReadings,
  FIRST_US,
  MOST_BULLETS,
  MOST_ENEMIES,
  PLANE_CROSS_US,
  PLANE_HIT,
  PLANE_MARGIN,
  PLANE_START,
  SPAWN_US,
  STEER_PAST
} from './dodge';
import { FIELD } from './shooter';

const FRAME_US = 1_000_000 / 60;
/** The plane's full speed, in field units a second. */
const PLANE_SPEED = FIELD.width / (PLANE_CROSS_US / 1_000_000);

describe('readings', () => {
  it('steers with whichever moved last: a d-pad press, or a stick pushed past a quarter', () => {
    const readings = new DodgeReadings();
    expect(readings.steering).toBeUndefined();
    expect(readings.push()).toEqual({ x: 0, y: 0 });
    readings.dpad('left', true);
    expect(readings.steering).toBe('dpad');
    expect(readings.push()).toEqual({ x: -1, y: 0 });
    // A stick resting off centre, as one that drifts does, steals nothing.
    readings.sample(0.1, 0.05, 0, 0, 1000);
    expect(readings.steering).toBe('dpad');
    readings.sample(0.6, 0, 0, 0, 2000);
    expect(readings.steering).toBe('left');
    expect(readings.push()).toEqual({ x: 0.6, y: 0 });
    readings.sample(0.6, 0, 0, -0.8, 3000);
    expect(readings.steering).toBe('right');
    expect(readings.push()).toEqual({ x: 0, y: -0.8 });
    // The left stick still out does not take it back; pushed out again, it does.
    readings.sample(0.7, 0, 0, -0.8, 4000);
    expect(readings.steering).toBe('right');
    readings.sample(0, 0, 0, -0.8, 5000);
    readings.sample(-0.5, 0, 0, -0.8, 6000);
    expect(readings.steering).toBe('left');
    readings.dpad('left', false);
    expect(readings.steering).toBe('left');
    readings.dpad('up', true);
    expect(readings.steering).toBe('dpad');
  });

  it('counts a stick as steering past the push padbench counts as input', () => {
    expect(STEER_PAST).toBe(INPUT_TRAVEL);
  });

  it('flies the d-pad at the same speed diagonally as straight, opposites cancelling', () => {
    const readings = new DodgeReadings();
    readings.dpad('up', true);
    readings.dpad('right', true);
    const { x, y } = readings.push();
    expect(Math.hypot(x, y)).toBeCloseTo(1);
    expect(x).toBeGreaterThan(0);
    expect(y).toBeLessThan(0);
    readings.dpad('left', true);
    expect(readings.push()).toEqual({ x: 0, y: -1 });
  });

  it('counts a diagonal only for two directions held together', () => {
    const readings = new DodgeReadings();
    readings.dpad('up', true);
    readings.dpad('left', true);
    expect([...readings.diagonals]).toEqual([7]);
    // A third direction, or opposites, is no diagonal.
    readings.dpad('right', true);
    readings.dpad('left', false);
    readings.dpad('right', false);
    readings.dpad('down', true);
    expect([...readings.diagonals]).toEqual([7]);
    readings.dpad('up', false);
    readings.dpad('right', true);
    expect([...readings.diagonals].sort()).toEqual([3, 7]);
    readings.dpad('right', false);
    readings.dpad('left', true);
    readings.dpad('down', false);
    readings.dpad('down', true);
    readings.dpad('left', false);
    readings.dpad('up', true);
    readings.dpad('down', false);
    readings.dpad('right', true);
    expect([...readings.diagonals].sort()).toEqual([1, 3, 7, 9]);
  });

  it('measures each stick as the shooter test does', () => {
    const readings = new DodgeReadings();
    readings.sample(0.08, 0, undefined, undefined, 1000);
    readings.sample(0.081, 0, undefined, undefined, 2000);
    readings.sample(1, 0, undefined, undefined, 3000);
    expect(readings.left.deadZone).toBeCloseTo(0.08);
    expect(readings.left.angles).toBe(1);
    expect(readings.right.angles).toBe(0);
    expect(readings.steering).toBe('left');
  });
});

/** Steps `game` frame by frame for `us`, with the push `sx`, `sy`, first taking away anything
 * about to touch the plane, so it is never hit unless a test means it to be. */
function fly(game: DodgeGame, us: number, sx = 0, sy = 0, calm = false): void {
  for (let t = 0; t < us; t += FRAME_US) {
    const { x, y } = game.plane;
    const away = (o: { x: number; y: number }) => Math.hypot(o.x - x, o.y - y) > 12;
    game.bullets = game.bullets.filter(away);
    game.enemies = game.enemies.filter(away);
    game.step(sx, sy, FRAME_US, calm);
  }
}

describe('game', () => {
  it('brings nothing until the plane first moves', () => {
    const game = new DodgeGame();
    fly(game, 10_000_000);
    expect(game.enemies).toEqual([]);
    expect(game.started).toBe(false);
    game.step(0.5, 0, FRAME_US);
    expect(game.started).toBe(true);
    fly(game, FIRST_US - 2 * FRAME_US);
    expect(game.enemies).toEqual([]);
    fly(game, 2 * FRAME_US);
    expect(game.enemies).toHaveLength(1);
  });

  it('flies the plane at its push, never faster than full speed, inside the field', () => {
    const game = new DodgeGame();
    game.step(-1, 0, 500_000);
    expect(game.plane.x).toBeCloseTo(PLANE_START.x - PLANE_SPEED / 2);
    // A square gate's corner reads past 1 on both axes, and flies no faster.
    const before = { ...game.plane };
    game.step(1, -1, 100_000);
    expect(Math.hypot(game.plane.x - before.x, game.plane.y - before.y)).toBeCloseTo(
      PLANE_SPEED / 10
    );
    game.step(0, 1, 2_000_000);
    expect(game.plane.y).toBe(FIELD.height - PLANE_MARGIN);
    game.step(-1, 0, 4_000_000);
    expect(game.plane.x).toBe(PLANE_MARGIN);
  });

  it('keeps to three enemies and 24 bullets, all slower than the plane', () => {
    const game = new DodgeGame(7);
    game.step(0.0001, 0, FRAME_US);
    let enemies = 0;
    let bullets = 0;
    let fastest = 0;
    const kinds = new Set<string>();
    for (let t = 0; t < 60_000_000; t += FRAME_US) {
      fly(game, FRAME_US);
      enemies = Math.max(enemies, game.enemies.length);
      bullets = Math.max(bullets, game.bullets.length);
      for (const b of game.bullets) fastest = Math.max(fastest, Math.hypot(b.vx, b.vy));
      for (const e of game.enemies) kinds.add(e.kind);
    }
    expect(game.resets).toBe(0);
    expect(enemies).toBe(MOST_ENEMIES);
    expect(bullets).toBeLessThanOrEqual(MOST_BULLETS);
    expect(bullets).toBeGreaterThan(5);
    expect(fastest).toBeGreaterThan(0);
    expect(fastest).toBeLessThan(PLANE_SPEED / 2);
    expect([...kinds].sort()).toEqual(['aimed', 'fan', 'ring']);
  });

  it('aims a single shot at the plane', () => {
    const game = new DodgeGame();
    game.step(0.0001, 0, FRAME_US);
    for (let t = 0; t < 60_000_000 && game.bullets.length === 0; t += FRAME_US) {
      game.enemies = game.enemies.filter((e) => e.kind === 'aimed');
      game.step(0, 0, FRAME_US);
    }
    const [shot] = game.bullets;
    const toward = Math.atan2(game.plane.y - shot.y, game.plane.x - shot.x);
    expect(Math.atan2(shot.vy, shot.vx)).toBeCloseTo(toward, 1);
  });

  it('starts over when the plane touches a bullet: the field clears and the plane goes back', () => {
    const game = new DodgeGame();
    fly(game, FIRST_US + 1_000_000, 0.0001, 0);
    expect(game.enemies.length).toBeGreaterThan(0);
    game.plane.x = 40;
    game.bullets.push({
      id: 999,
      x: 40 + PLANE_HIT + BULLET_R - 0.5,
      y: game.plane.y,
      vx: 0,
      vy: 0
    });
    expect(game.step(0, 0, FRAME_US)).toBe(true);
    expect(game.resets).toBe(1);
    expect(game.hit).toEqual({ x: 40, y: PLANE_START.y });
    expect(game.plane).toEqual({ x: PLANE_START.x, y: PLANE_START.y });
    expect(game.enemies).toEqual([]);
    expect(game.bullets).toEqual([]);
    // The enemies begin again a moment later, and the mark of the hit goes with the first.
    fly(game, FIRST_US - 2 * FRAME_US);
    expect(game.enemies).toEqual([]);
    expect(game.hit).toBeDefined();
    fly(game, 3 * FRAME_US);
    expect(game.enemies).toHaveLength(1);
    expect(game.hit).toBeUndefined();
  });

  it('starts over when the plane touches an enemy plane', () => {
    const game = new DodgeGame();
    fly(game, FIRST_US + FRAME_US, 0.0001, 0);
    const [enemy] = game.enemies;
    enemy.phase = 'out';
    enemy.x = game.plane.x;
    enemy.y = game.plane.y - 4;
    expect(game.step(0, 0, FRAME_US)).toBe(true);
  });

  it('lets nothing pass through the plane in a long frame', () => {
    const game = new DodgeGame();
    game.step(0.0001, 0, FRAME_US);
    // Flying up into a bullet coming down, the two close by more than the reach in one frame.
    const { x, y } = game.plane;
    game.bullets.push({ id: 999, x, y: y - 5, vx: 0, vy: 36 });
    expect(game.step(0, -1, 100_000)).toBe(true);
  });

  it('comes at two thirds of its pace, and less often, where the system asks for less motion', () => {
    const calm = new DodgeGame();
    const brisk = new DodgeGame();
    calm.step(0.0001, 0, FRAME_US, true);
    brisk.step(0.0001, 0, FRAME_US);
    fly(calm, FIRST_US + FRAME_US, 0, 0, true);
    fly(brisk, FIRST_US + FRAME_US);
    expect(calm.enemies[0].pace).toBe(CALM_PACE);
    expect(brisk.enemies[0].pace).toBe(1);
    expect(calm.enemies[0].y).toBeLessThan(brisk.enemies[0].y);
    fly(calm, SPAWN_US, 0, 0, true);
    fly(brisk, SPAWN_US);
    expect(calm.enemies).toHaveLength(1);
    expect(brisk.enemies).toHaveLength(2);
    fly(calm, CALM_SPAWN_US - SPAWN_US, 0, 0, true);
    expect(calm.enemies).toHaveLength(2);
  });
});
