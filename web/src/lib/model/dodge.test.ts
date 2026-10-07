import { describe, expect, it } from 'vitest';
import { INPUT_TRAVEL } from '$lib/input/controllers.svelte';
import {
  BULLET_R,
  CALM_BULLETS,
  CALM_PACE,
  CALM_SPAWN_US,
  DodgeGame,
  DodgeReadings,
  FIRE_LINE,
  FIRST_US,
  MOST_BULLETS,
  MOST_ENEMIES,
  PLANE_CROSS_US,
  PLANE_HIT,
  PLANE_MARGIN,
  PLANE_START,
  SPAWN_US,
  STAGES,
  STAGE_US,
  STEER_PAST,
  stage
} from './dodge';
import { FIELD } from './field';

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
    readings.sample(0.1, 0.05, 0, 0);
    expect(readings.steering).toBe('dpad');
    readings.sample(0.6, 0, 0, 0);
    expect(readings.steering).toBe('left');
    expect(readings.push()).toEqual({ x: 0.6, y: 0 });
    readings.sample(0.6, 0, 0, -0.8);
    expect(readings.steering).toBe('right');
    expect(readings.push()).toEqual({ x: 0, y: -0.8 });
    // The left stick still out does not take it back; pushed out again, it does.
    readings.sample(0.7, 0, 0, -0.8);
    expect(readings.steering).toBe('right');
    readings.sample(0, 0, 0, -0.8);
    readings.sample(-0.5, 0, 0, -0.8);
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

  it('measures each stick it has, and only those', () => {
    const readings = new DodgeReadings();
    readings.sample(0.08, 0, undefined, undefined);
    readings.sample(0.081, 0, undefined, undefined);
    readings.sample(1, 0, undefined, undefined);
    expect(readings.left.deadZone).toBeCloseTo(0.08);
    expect(readings.left.angles).toBe(1);
    expect(readings.right.smallest).toBeUndefined();
    expect(readings.right.angles).toBe(0);
    expect(readings.steering).toBe('left');
  });
});

/** A reading of an 8-bit axis, as a pad sends 0 to 255 about 128. */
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
    fly(game, FIRST_US - 3 * FRAME_US);
    expect(game.enemies).toEqual([]);
    fly(game, 3 * FRAME_US);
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

  it("keeps to each stage's enemies and bullets, all slower than the plane", () => {
    const game = new DodgeGame(7);
    game.step(0.0001, 0, FRAME_US);
    const enemies = new Array<number>(STAGES).fill(0);
    const bullets = new Array<number>(STAGES).fill(0);
    let fastest = 0;
    let slowest = Infinity;
    let lowestVolley = -Infinity;
    const kinds = new Set<string>();
    const seen = new Map<number, { x: number; y: number; fired: number }>();
    for (let t = 0; t < (STAGES + 1) * STAGE_US; t += FRAME_US) {
      fly(game, FRAME_US);
      const { level } = game;
      enemies[level] = Math.max(enemies[level], game.enemies.length);
      bullets[level] = Math.max(bullets[level], game.bullets.length);
      for (const b of game.bullets) fastest = Math.max(fastest, Math.hypot(b.vx, b.vy));
      for (const e of game.enemies) {
        kinds.add(e.kind);
        const last = seen.get(e.id);
        if (last) {
          const speed = Math.hypot(e.x - last.x, e.y - last.y) * 60;
          fastest = Math.max(fastest, speed);
          slowest = Math.min(slowest, speed);
          if (e.fired > last.fired) lowestVolley = Math.max(lowestVolley, e.y);
        }
        seen.set(e.id, { x: e.x, y: e.y, fired: e.fired });
      }
    }
    expect(game.resets).toBe(0);
    expect(enemies[0]).toBe(MOST_ENEMIES);
    expect(bullets[0]).toBeLessThanOrEqual(MOST_BULLETS);
    expect(bullets[0]).toBeGreaterThan(5);
    for (let level = 0; level < STAGES; level++) {
      expect(enemies[level]).toBeLessThanOrEqual(stage(level).enemies);
      expect(bullets[level]).toBeLessThanOrEqual(stage(level).bullets);
    }
    // The last stage is busier than the first, yet nothing in it is as fast as the plane.
    expect(enemies[STAGES - 1]).toBeGreaterThan(MOST_ENEMIES);
    expect(bullets[STAGES - 1]).toBeGreaterThan(MOST_BULLETS);
    expect(fastest).toBeGreaterThan(PLANE_SPEED / 2);
    expect(fastest).toBeLessThan(PLANE_SPEED);
    // Every enemy keeps flying, firing as it goes, and none fires from close by the plane.
    expect(slowest).toBeGreaterThan(10);
    expect(lowestVolley).toBeGreaterThan(0);
    expect(lowestVolley).toBeLessThanOrEqual(FIRE_LINE + 1);
    expect([...kinds].sort()).toEqual(['aimed', 'diver', 'fan', 'ring']);
  });

  it('fires as it flies, every volley a step on from the last, never stopping to fire', () => {
    const game = new DodgeGame();
    game.step(0.0001, 0, FRAME_US);
    let gunship: DodgeGame['enemies'][number] | undefined;
    const volleys: number[] = [];
    let last = -Infinity;
    for (let t = 0; t < 30_000_000 && (!gunship || game.enemies.includes(gunship)); t += FRAME_US) {
      gunship ??= game.enemies.find((e) => e.kind === 'aimed');
      game.enemies = gunship ? [gunship] : [];
      const fired = gunship?.fired ?? 0;
      game.bullets = [];
      game.step(0, 0, FRAME_US);
      if (!gunship) continue;
      expect(gunship.y).toBeGreaterThan(last);
      last = gunship.y;
      if (gunship.fired > fired) volleys.push(gunship.y);
    }
    expect(volleys.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < volleys.length; i++) {
      expect(volleys[i] - volleys[i - 1]).toBeGreaterThan(10);
    }
    // It flies on down and out of the field once it has fired.
    expect(last).toBeGreaterThan(FIELD.height);
  });

  /** Steps `game` until an aimed enemy of its stage fires its first volley at the plane, which
   * stays still; every other enemy is taken away first. */
  function aimedVolley(game: DodgeGame): DodgeGame['bullets'] {
    game.bullets = [];
    const wanted = stage(game.level).aimed;
    for (let t = 0; t < 60_000_000 && game.bullets.length === 0; t += FRAME_US) {
      const aimed = game.enemies.find((e) => e.kind === 'aimed' && e.stage.aimed === wanted);
      game.enemies = aimed ? [aimed] : [];
      game.step(0, 0, FRAME_US);
    }
    return game.bullets;
  }

  it('aims a single shot at the plane, three from the third stage and five from the sixth', () => {
    const game = new DodgeGame();
    game.step(0.0001, 0, FRAME_US);
    const [shot] = aimedVolley(game);
    expect(game.bullets).toHaveLength(1);
    const toward = (b: { x: number; y: number }) =>
      Math.atan2(game.plane.y - b.y, game.plane.x - b.x);
    expect(Math.atan2(shot.vy, shot.vx)).toBeCloseTo(toward(shot), 1);

    for (const [level, shots] of [
      [2, 3],
      [5, 5]
    ]) {
      fly(game, (level - game.level) * STAGE_US);
      expect(game.level).toBe(level);
      const volley = aimedVolley(game);
      expect(volley).toHaveLength(shots);
      const angles = volley.map((b) => Math.atan2(b.vy, b.vx));
      const middle = (shots - 1) / 2;
      expect(angles[middle]).toBeCloseTo(toward(volley[middle]), 1);
      expect(angles[1] - angles[0]).toBeGreaterThan(0);
      expect(angles[shots - 1] - angles[middle]).toBeCloseTo(angles[middle] - angles[0]);
    }
  });

  it('sends divers from the fourth stage, which fire nothing and fly at the plane', () => {
    expect(stage(2).divers).toBe(false);
    expect(stage(3).divers).toBe(true);
    const game = new DodgeGame();
    game.step(0.0001, 0, FRAME_US);
    fly(game, 3 * STAGE_US);
    game.bullets = [];
    let diver: DodgeGame['enemies'][number] | undefined;
    for (let t = 0; t < 60_000_000 && !diver?.diving; t += FRAME_US) {
      diver = game.enemies.find((e) => e.kind === 'diver');
      game.enemies = diver ? [diver] : [];
      const before = diver && { ...diver };
      game.step(0, 0, FRAME_US);
      // It never stops on its way in.
      if (diver && before) expect(diver.y).toBeGreaterThan(before.y);
    }
    expect(diver?.diving).toBe(true);
    expect(game.bullets).toEqual([]);
    const { x, y, vx, vy } = diver!;
    expect(Math.atan2(vy, vx)).toBeCloseTo(Math.atan2(game.plane.y - y, game.plane.x - x), 1);
    expect(Math.hypot(vx, vy)).toBeLessThan(PLANE_SPEED);
  });

  it('grows harder a stage each 10 seconds unhit, and goes back to the first when hit', () => {
    const game = new DodgeGame();
    game.step(0.0001, 0, FRAME_US);
    expect(game.level).toBe(0);
    fly(game, STAGE_US);
    expect(game.level).toBe(1);
    fly(game, 10 * STAGE_US);
    expect(game.level).toBe(STAGES - 1);
    game.bullets.push({ id: 999, x: game.plane.x, y: game.plane.y, vx: 0, vy: 0 });
    expect(game.step(0, 0, FRAME_US)).toBe(true);
    expect(game.level).toBe(0);
  });

  it('brings enemies sooner, faster and fuller at each stage, never as fast as the plane', () => {
    for (let level = 1; level < STAGES; level++) {
      const easier = stage(level - 1);
      const harder = stage(level);
      expect(harder.spawn).toBeLessThan(easier.spawn);
      expect(harder.pace).toBeGreaterThan(easier.pace);
      expect(harder.ring).toBeGreaterThan(easier.ring);
      expect(harder.enemies).toBeGreaterThanOrEqual(easier.enemies);
      expect(harder.bullets).toBeGreaterThan(easier.bullets);
      expect(harder.fan).toBeGreaterThanOrEqual(easier.fan);
      expect(harder.fire).toBeGreaterThan(easier.fire);
      expect(harder.aimed).toBeGreaterThanOrEqual(easier.aimed);
      // Where the system asks for less motion, the bullets stay few, and come slower and less often.
      expect(stage(level, true).bullets).toBe(CALM_BULLETS);
      expect(stage(level, true).pace).toBeLessThan(harder.pace);
      expect(stage(level, true).spawn).toBeGreaterThan(harder.spawn);
    }
    // The fastest bullet, an aimed one at 44 a second at first, at the last stage's pace.
    expect(44 * stage(STAGES - 1).pace).toBeLessThan(PLANE_SPEED);
    expect(stage(STAGES + 3)).toEqual(stage(STAGES - 1));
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
    expect(calm.enemies[0].stage.pace).toBe(CALM_PACE);
    expect(brisk.enemies[0].stage.pace).toBe(1);
    expect(calm.enemies[0].y).toBeLessThan(brisk.enemies[0].y);
    fly(calm, SPAWN_US, 0, 0, true);
    fly(brisk, SPAWN_US);
    expect(calm.enemies).toHaveLength(1);
    expect(brisk.enemies).toHaveLength(2);
    fly(calm, CALM_SPAWN_US - SPAWN_US, 0, 0, true);
    expect(calm.enemies).toHaveLength(2);
  });
});
