import { describe, expect, it } from 'vitest';
import { INPUT_TRAVEL } from '$lib/input/controllers.svelte';
import { START } from './arena';
import { BOT_HEALTH, BOT_RADIUS, wave, WAVES } from './bots';
import {
  BEGIN_PAST,
  BODY_DAMAGE,
  COME_AWAY,
  COME_US,
  DOWN_US,
  FIRST_WAVE_US,
  HEAD_DAMAGE,
  HEALTH,
  NEXT_WAVE_US,
  noControls,
  REGEN_AFTER_US,
  ShooterGame,
  type Controls
} from './game';
import { DEFAULT_LOOK, EYE } from './player';

const FRAME_US = 1_000_000 / 60;

/** Takes the bots' aim off the player, so a test sees what it means to. */
function harmless(game: ShooterGame): void {
  for (const bot of game.bots) bot.wait = Infinity;
}

/** Plays the game frame by frame for `us`, with what `controls` holds, presses taken by the first
 * frame; `safe`, with the bots never firing. */
function play(game: ShooterGame, us: number, controls: Partial<Controls> = {}, safe = false): void {
  const held: Controls = { ...noControls(), ...controls };
  for (let t = 0; t < us - 1e-6; t += FRAME_US) {
    if (safe) harmless(game);
    game.step(FRAME_US, held, DEFAULT_LOOK);
  }
}

describe('the game', () => {
  it('brings nothing until the player first moves or looks past a quarter, as padbench counts input', () => {
    expect(BEGIN_PAST).toBe(INPUT_TRAVEL);
    const game = new ShooterGame();
    // A drifting stick begins nothing.
    play(game, 10_000_000, { moveX: 0.1, lookY: -0.2 });
    expect(game.phase).toBe('waiting');
    expect(game.bots).toEqual([]);
    play(game, FRAME_US, { lookX: 0.5 });
    expect(game.phase).toBe('coming');
    play(game, FIRST_WAVE_US - 2 * FRAME_US);
    expect(game.bots).toEqual([]);
    play(game, 2 * FRAME_US);
    expect(game.phase).toBe('fighting');
  });

  it("brings the first wave's three bots one after another, away from the player", () => {
    const game = new ShooterGame();
    play(game, FIRST_WAVE_US + FRAME_US, { jump: true }, true);
    expect(game.bots).toHaveLength(1);
    play(game, COME_US, {}, true);
    expect(game.bots).toHaveLength(2);
    play(game, COME_US, {}, true);
    expect(game.bots).toHaveLength(wave(0).count);
    for (const bot of game.bots) {
      expect(Math.hypot(bot.x - START.x, bot.z - START.z)).toBeGreaterThanOrEqual(COME_AWAY - 2);
    }
    play(game, COME_US * 3, {}, true);
    expect(game.bots).toHaveLength(wave(0).count);
  });

  it('downs a bot with two shots to its head or four to its body', () => {
    const game = new ShooterGame();
    play(game, FIRST_WAVE_US + FRAME_US, { jump: true }, true);
    const bot = game.bots[0];
    // The bot held still right in front of the player, who aims down the sights at its head.
    const pinned = (us: number, controls: Partial<Controls>) => {
      const held: Controls = { ...noControls(), ...controls };
      for (let t = 0; t < us - 1e-6; t += FRAME_US) {
        harmless(game);
        bot.x = game.player.x;
        bot.z = game.player.z - 6;
        game.step(FRAME_US, held, DEFAULT_LOOK);
      }
    };
    game.player.yaw = 0;
    game.player.pitch = Math.atan2(1.61 - EYE, 6);
    pinned(300_000, { aim: true });
    expect(game.rifle.aim).toBe(1);
    const before = game.hits;
    pinned(120_000, { aim: true, fire: true });
    expect(game.hits - before).toBe(2);
    expect(game.headshot).toBe(true);
    expect(BOT_HEALTH / HEAD_DAMAGE).toBe(2);
    expect(BOT_HEALTH / BODY_DAMAGE).toBe(4);
    expect(bot.alive).toBe(false);
    expect(game.downed).toBe(1);
  });

  it('brings the next wave four seconds after the last bot is down, one bot more, up to the eighth', () => {
    const game = new ShooterGame();
    play(game, FIRST_WAVE_US + 2 * COME_US + FRAME_US, { jump: true }, true);
    for (let k = 0; k < WAVES + 2; k++) {
      expect(game.level).toBe(Math.min(k, WAVES - 1));
      // Every bot of the wave, as it comes, is downed.
      for (let tries = 0; tries < 100 && game.phase === 'fighting'; tries++) {
        for (const bot of game.bots) bot.hit(BOT_HEALTH);
        play(game, COME_US, {}, true);
      }
      expect(game.phase).toBe('coming');
      play(game, NEXT_WAVE_US - COME_US - FRAME_US, {}, true);
      expect(game.phase).toBe('coming');
      play(game, 2 * FRAME_US, {}, true);
      expect(game.phase).toBe('fighting');
      play(game, COME_US * 20, {}, true);
      expect(game.bots.filter((bot) => bot.alive)).toHaveLength(
        wave(Math.min(k + 1, WAVES - 1)).count
      );
    }
  });

  it('brings health back once the player goes four seconds unhit', () => {
    const game = new ShooterGame();
    game.health = 40;
    game.hurt = 0;
    play(game, REGEN_AFTER_US - FRAME_US);
    expect(game.health).toBe(40);
    play(game, 2_000_000);
    expect(game.health).toBe(HEALTH);
  });

  it('starts over from the first wave two seconds after the player is down', () => {
    const game = new ShooterGame();
    play(game, FIRST_WAVE_US + 2 * COME_US + FRAME_US, { jump: true, moveY: -1 });
    expect(game.bots.length).toBeGreaterThan(0);
    game.health = 1;
    // Wait for a bot to land a hit.
    for (let k = 0; k < 600 && game.phase !== 'down'; k++) play(game, FRAME_US);
    expect(game.phase).toBe('down');
    expect(game.health).toBe(0);
    play(game, DOWN_US - FRAME_US);
    expect(game.phase).toBe('down');
    play(game, 2 * FRAME_US);
    expect(game.phase).toBe('waiting');
    expect(game.starts).toBe(1);
    expect(game.level).toBe(0);
    expect(game.bots).toEqual([]);
    expect(game.health).toBe(HEALTH);
    expect(game.rifle.rounds).toBe(30);
    expect([game.player.x, game.player.z]).toEqual([START.x, START.z]);
    // The bots come once the player moves again.
    play(game, 5_000_000);
    expect(game.bots).toEqual([]);
  });

  it('marks where shots land, on blocks and on bots', () => {
    const game = new ShooterGame();
    // Straight ahead down the sights, the far wall; looking down, the floor.
    play(game, 300_000, { aim: true });
    play(game, FRAME_US, { aim: true, fire: true });
    const wall = game.impacts.find((impact) => impact.age < 1_000_000)!;
    expect(wall.z).toBeCloseTo(-20, 0);
    expect(wall.nz).toBe(1);
    game.player.pitch = -Math.PI / 3;
    play(game, 200_000);
    play(game, FRAME_US, { fire: true });
    const floor = game.impacts.reduce((a, b) => (a.age < b.age ? a : b));
    expect(floor.y).toBeCloseTo(0);
    expect(floor.ny).toBe(1);
  });

  it('keeps bots and the player from standing in one another', () => {
    const game = new ShooterGame();
    play(game, FIRST_WAVE_US + 2 * COME_US + FRAME_US, { jump: true }, true);
    const [a, b] = game.bots;
    a.x = b.x = game.player.x;
    a.z = game.player.z - 0.2;
    b.z = game.player.z - 0.3;
    a.state = b.state = 'patrol';
    play(game, 100_000, {}, true);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(2 * BOT_RADIUS - 1e-6);
    expect(Math.hypot(a.x - game.player.x, a.z - game.player.z)).toBeGreaterThan(0.5);
  });
});
