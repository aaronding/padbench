import { describe, expect, it } from 'vitest';
import { seeded } from '../seeded';
import { BLOCKS, Grid } from './arena';
import {
  Bot,
  BODY_HEIGHT,
  BOT_HEALTH,
  BURST,
  FIRE_RANGE,
  PATROL_US,
  SIGHT,
  stepBot,
  wave,
  WAVES,
  type Around
} from './bots';
import { Player } from './player';

const STEP_US = 1_000_000 / 120;
const grid = new Grid();

/** A player standing at (`x`, `z`), a bot at (`bx`, `bz`) of the first wave facing `yaw`, and
 * what the bot needs round it, which counts the hits it lands. */
function scene(x: number, z: number, bx: number, bz: number, yaw = 0, k = 0) {
  const player = new Player();
  player.x = x;
  player.z = z;
  const bot = new Bot(0, bx, bz, wave(k));
  bot.yaw = yaw;
  const hits: number[] = [];
  const around: Around = {
    player,
    grid,
    random: seeded(5),
    hurt: (damage) => hits.push(damage)
  };
  const run = (us: number) => {
    for (let t = 0; t < us - 1e-6; t += STEP_US) stepBot(bot, STEP_US, around);
  };
  return { player, bot, hits, run };
}

describe('the waves', () => {
  it('grow harder up to the eighth, and stay there', () => {
    expect(wave(0)).toMatchObject({ count: 3, error: 6 });
    expect(wave(WAVES - 1)).toMatchObject({ count: 10, error: 2.5 });
    expect(wave(WAVES + 3)).toEqual(wave(WAVES - 1));
    for (let k = 1; k < WAVES; k++) {
      const [before, now] = [wave(k - 1), wave(k)];
      expect(now.count).toBe(before.count + 1);
      expect(now.speed).toBeGreaterThan(before.speed);
      expect(now.reaction).toBeLessThan(before.reaction);
      expect(now.interval).toBeLessThan(before.interval);
      expect(now.error).toBeLessThan(before.error);
      expect(now.damage).toBeGreaterThanOrEqual(before.damage);
    }
  });
});

describe('a bot', () => {
  it('sees the player in front of it, not behind, and not through a pillar', () => {
    // Facing -z, the player ahead of it.
    const ahead = scene(0, -6, 0, 4);
    ahead.run(STEP_US);
    expect(ahead.bot.sees).toBe(true);
    expect(ahead.bot.state).toBe('chase');
    // Facing +z, the player behind it.
    const behind = scene(0, -6, 0, 4, Math.PI);
    behind.run(STEP_US);
    expect(behind.bot.sees).toBe(false);
    expect(behind.bot.state).toBe('patrol');
    // A pillar between them.
    const hidden = scene(-10, -10, -6, -6, Math.atan2(4, 4));
    hidden.run(STEP_US);
    expect(hidden.bot.sees).toBe(false);
    // Too far away.
    const far = scene(0, -18, 0, 18);
    far.run(STEP_US);
    expect(SIGHT).toBeLessThan(36);
    expect(far.bot.sees).toBe(false);
  });

  it('chases once shot, seeing the player whichever way it faces', () => {
    const { bot, run } = scene(0, -6, 0, 4, Math.PI);
    expect(bot.hit(25)).toBe(false);
    expect(bot.state).toBe('chase');
    run(STEP_US);
    expect(bot.sees).toBe(true);
  });

  it('hunts the player once it has patrolled long enough', () => {
    // The player out of its sight wherever it patrols.
    const { bot, run } = scene(0, 100, -16, -16, Math.PI);
    run(PATROL_US - 100_000);
    expect(bot.state).toBe('patrol');
    run(200_000);
    expect(bot.state).toBe('chase');
  });

  it('walks round the blocks to the player, and stops to shoot once it sees it', () => {
    // Behind the north-west pillar, the player on the far side of the middle.
    const { player, bot, run } = scene(6, 10, -12, -12, 0);
    bot.alert();
    let closest = Infinity;
    for (let k = 0; k < 30 && !bot.sees; k++) {
      run(250_000);
      closest = Math.min(closest, Math.hypot(player.x - bot.x, player.z - bot.z));
    }
    expect(bot.sees).toBe(true);
    expect(closest).toBeLessThanOrEqual(FIRE_RANGE);
    // Never inside a block on the way.
    for (const b of BLOCKS) {
      const inside =
        bot.x + bot.radius > b.x0 + 1e-6 &&
        bot.x - bot.radius < b.x1 - 1e-6 &&
        bot.z + bot.radius > b.z0 + 1e-6 &&
        bot.z - bot.radius < b.z1 - 1e-6;
      expect(inside).toBe(false);
    }
  });

  it('fires in bursts of three once it has seen the player long enough, some of them hitting', () => {
    const { bot, hits, run } = scene(0, 6, 0, 16);
    run(bot.wave.reaction - STEP_US);
    expect(bot.flash).toBe(0);
    expect(hits).toEqual([]);
    run(10_000_000);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((damage) => damage === bot.wave.damage)).toBe(true);
    // Three shots a burst, a burst each interval, minus its wait before the first.
    const bursts = Math.ceil((10_000_000 - BURST * 100_000) / bot.wave.interval);
    expect(hits.length).toBeLessThanOrEqual(bursts * BURST + BURST);
  });

  it('misses more of a player who moves', () => {
    const landed = (pace: number) => {
      const { player, hits, run } = scene(0, -4, 0, 18, 0, WAVES - 1);
      // Moving across, as the test holds it still.
      player.vx = pace * 4.5;
      run(30_000_000);
      return hits.length;
    };
    expect(landed(1.5)).toBeLessThan(landed(0));
  });

  it('goes down once its health is gone, a head shot taking half', () => {
    const bot = new Bot(0, 0, 0, wave(0));
    expect(bot.hit(50)).toBe(false);
    expect(bot.health).toBe(BOT_HEALTH - 50);
    expect(bot.hit(50)).toBe(true);
    expect(bot.alive).toBe(false);
    expect(bot.hit(50)).toBe(false);
  });

  it('is struck in the head above its body, and in the body below', () => {
    const bot = new Bot(0, 0, -10, wave(0));
    const out = { head: 0, body: 0 };
    bot.struck(0, BODY_HEIGHT + 0.1, 0, 0, 0, -1, out);
    expect(out.head).toBeCloseTo(10 - 0.16);
    expect(out.body).toBe(Infinity);
    bot.struck(0, 1, 0, 0, 0, -1, out);
    expect(out.body).toBeCloseTo(10 - 0.3);
    expect(out.head).toBe(Infinity);
  });
});
