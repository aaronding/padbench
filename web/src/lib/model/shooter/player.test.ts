import { describe, expect, it } from 'vitest';
import { START } from './arena';
import {
  AIMING_WALK,
  DEFAULT_LOOK,
  JUMP_SPEED,
  GRAVITY,
  MOST_PITCH,
  Player,
  response,
  SPRINT,
  TURN_PER_STEP,
  VERTICAL,
  WALK,
  type LookSettings,
  type Moves
} from './player';

const DEGREES = 180 / Math.PI;
const STEP = 1 / 120;

/** Turns the player's view by the right stick for `seconds`, and gives the turn in degrees,
 * left and up. */
function turned(
  rx: number,
  ry: number,
  seconds: number,
  settings: LookSettings = DEFAULT_LOOK,
  aiming = 0
): { yaw: number; pitch: number } {
  const player = new Player();
  for (let t = 0; t < seconds - 1e-9; t += STEP) player.look(rx, ry, STEP, settings, aiming);
  return { yaw: player.yaw * DEGREES, pitch: player.pitch * DEGREES };
}

/** Moves the player as `moves` asks for `seconds`. */
function walk(player: Player, moves: Partial<Moves>, seconds: number): void {
  const asked: Moves = { x: 0, y: 0, sprint: false, jump: false, aiming: 0, busy: false, ...moves };
  for (let t = 0; t < seconds - 1e-9; t += STEP) {
    player.move(asked, STEP);
    asked.sprint = false;
    asked.jump = false;
  }
}

describe('the response curves', () => {
  it('turn a push into a share of full speed, all from none to full', () => {
    for (const curve of ['linear', 'exponential', 'dynamic'] as const) {
      expect(response(0, curve)).toBe(0);
      expect(response(1, curve)).toBe(1);
    }
    expect(response(0.5, 'linear')).toBe(0.5);
    expect(response(0.5, 'exponential')).toBe(0.25);
    // Slow near the centre, quick through the middle, level near the edge.
    expect(response(0.2, 'dynamic')).toBeLessThan(0.2);
    expect(response(0.5, 'dynamic')).toBeCloseTo(0.5);
    expect(response(0.8, 'dynamic')).toBeGreaterThan(0.8);
    expect(response(0.95, 'dynamic') - response(0.9, 'dynamic')).toBeLessThan(0.05);
  });
});

describe('looking', () => {
  it('turns 40° a second for each step of sensitivity at full push, up and down at three quarters', () => {
    expect(turned(1, 0, 1).yaw).toBeCloseTo(-5 * TURN_PER_STEP);
    expect(turned(-1, 0, 0.5, { ...DEFAULT_LOOK, sensitivity: 2 }).yaw).toBeCloseTo(TURN_PER_STEP);
    expect(turned(0, -1, 0.1).pitch).toBeCloseTo(5 * TURN_PER_STEP * VERTICAL * 0.1);
    // Aiming down sights turns slower.
    expect(turned(1, 0, 1, DEFAULT_LOOK, 1).yaw).toBeGreaterThan(-5 * TURN_PER_STEP * 0.7);
  });

  it('turns at whatever push the stick reports, with no dead zone of its own', () => {
    expect(turned(0.02, 0, 1).yaw).toBeCloseTo(-0.02 * 5 * TURN_PER_STEP);
    expect(turned(0.02, 0, 1, { ...DEFAULT_LOOK, curve: 'exponential' }).yaw).toBeCloseTo(
      -0.0004 * 5 * TURN_PER_STEP
    );
    expect(turned(0, 0, 1).yaw).toBe(0);
  });

  it("is never faster than full speed, past a square gate's edge", () => {
    const corner = turned(1, -1, 0.5);
    const speed = Math.hypot(corner.yaw, corner.pitch / VERTICAL) / 0.5;
    expect(speed).toBeCloseTo(5 * TURN_PER_STEP);
  });

  it('never looks past straight up or down', () => {
    expect(turned(0, -1, 3).pitch).toBeCloseTo(MOST_PITCH);
    expect(turned(0, 1, 3).pitch).toBeCloseTo(-MOST_PITCH);
  });

  it('faces -z at first, and turns left as yaw grows', () => {
    const player = new Player();
    const out = { x: 0, y: 0, z: 0 };
    player.facing(out);
    expect(out.z).toBeCloseTo(-1);
    player.turn(Math.PI / 2, 0);
    player.facing(out);
    expect(out.x).toBeCloseTo(-1);
  });
});

describe('moving', () => {
  it('walks at full push, sprints from a click while pushed forward, and aims down sights slower', () => {
    const player = new Player();
    walk(player, { y: -1 }, 1);
    expect(player.vz).toBeCloseTo(-WALK);
    walk(player, { y: -1, sprint: true }, 0.5);
    expect(player.sprinting).toBe(true);
    expect(player.vz).toBeCloseTo(-SPRINT);
    // Aiming ends the sprint.
    walk(player, { y: -1, aiming: 1 }, 0.5);
    expect(player.sprinting).toBe(false);
    expect(player.vz).toBeCloseTo(-AIMING_WALK);
  });

  it('sprints only forward, and stops sprinting once the stick comes back or the rifle fires', () => {
    const player = new Player();
    walk(player, { x: 1, sprint: true }, 0.2);
    expect(player.sprinting).toBe(false);
    walk(player, { y: -1, sprint: true }, 0.2);
    expect(player.sprinting).toBe(true);
    walk(player, { y: -0.2 }, 0.1);
    expect(player.sprinting).toBe(false);
    walk(player, { y: -1, sprint: true }, 0.2);
    walk(player, { y: -1, busy: true }, 0.1);
    expect(player.sprinting).toBe(false);
  });

  it('moves the way the view faces: forward after a quarter turn left is -x', () => {
    const player = new Player();
    player.turn(Math.PI / 2, 0);
    walk(player, { y: -1 }, 0.5);
    expect(player.vx).toBeCloseTo(-WALK);
    expect(player.vz).toBeCloseTo(0);
    // Right on the stick is to the view's right.
    const strafing = new Player();
    walk(strafing, { x: 1 }, 0.5);
    expect(strafing.vx).toBeCloseTo(WALK);
  });

  it('is never faster than full speed, past a square gate', () => {
    const player = new Player();
    walk(player, { x: 1, y: -1 }, 1);
    expect(Math.hypot(player.vx, player.vz)).toBeCloseTo(WALK);
  });

  it('jumps over a metre high and lands again', () => {
    expect((JUMP_SPEED * JUMP_SPEED) / (2 * GRAVITY)).toBeGreaterThan(1.1);
    const player = new Player();
    walk(player, { jump: true }, 0.01);
    let highest = 0;
    for (let k = 0; k < 120; k++) {
      walk(player, {}, STEP);
      highest = Math.max(highest, player.y);
    }
    expect(highest).toBeGreaterThan(1.1);
    expect(player.y).toBe(0);
    expect(player.onGround).toBe(true);
  });

  it('jumps onto a platform, but cannot walk onto one', () => {
    // Beside the north-east platform's south side, facing it.
    const player = new Player();
    player.x = 14;
    player.z = -9;
    walk(player, { y: -1 }, 1);
    expect(player.z).toBeCloseTo(-11 + 0.3);
    expect(player.y).toBe(0);
    walk(player, { y: -1, jump: true }, 1);
    expect(player.y).toBe(1);
    expect(player.z).toBeLessThan(-11.5);
  });

  it('starts at the start, facing -z, and goes back there', () => {
    const player = new Player();
    walk(player, { x: 1, y: 1 }, 1);
    player.turn(1, 0.5);
    player.reset();
    expect([player.x, player.y, player.z, player.yaw, player.pitch]).toEqual([
      START.x,
      0,
      START.z,
      0,
      0
    ]);
  });
});
