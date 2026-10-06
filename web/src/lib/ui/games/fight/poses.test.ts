import { describe, expect, it } from 'vitest';
import { DEFAULT_DUMMY, type DummySettings } from '$lib/model/fight/dummy';
import { FightGame, noControls } from '$lib/model/fight/game';
import { MOVE_LIST } from '$lib/model/fight/move-list';
import { NORMAL_IDS } from '$lib/model/fight/moves';
import { attackKind, type Press } from '$lib/model/motions';
import { dummyPose, fighterPose, STRIKERS } from './poses';
import { BONES, nearest, newJoints, newPose, solve, type Joints } from './rig';

const pose = newPose();
const joints = newJoints();

/** Every joint, finite and within reach of where the body stands. */
function drawable(at: Joints): boolean {
  return Object.values(at).every(
    ({ x, y }) => Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) < 260 && Math.abs(y) < 300
  );
}

/** Plays a game from close by with `press` on its first frame, until the fighter is free again,
 * checking the fighter's pose, and the dummy's, on every frame. */
function playThrough(press: Press | undefined, direction = 5, settings = DEFAULT_DUMMY): void {
  const game = new FightGame(settings);
  game.fighter.place(game.dummy.x - 80, 1);
  const controls = noControls();
  for (let f = 1; f <= 160; f++) {
    controls.direction = f < 3 ? direction : 5;
    controls.presses = f === 1 && press ? [press] : [];
    game.step(controls, settings);
    for (const between of [0, 0.5, 1]) {
      fighterPose(game.fighter, game.fighter.frame - 1 + between, pose);
      expect(drawable(solve(pose, joints)), `fighter ${game.fighter.action} ${f}`).toBe(true);
      dummyPose(game.dummy, game.dummy.frame - 1 + between, pose);
      expect(drawable(solve(pose, joints)), `dummy ${game.dummy.action} ${f}`).toBe(true);
    }
  }
}

describe("the fighting-game test's key poses", () => {
  it('stand the fighter with its feet on the floor', () => {
    const game = new FightGame();
    fighterPose(game.fighter, 0, pose);
    solve(pose, joints);
    expect(joints.nearAnkle.y).toBeCloseTo(6, 0);
    expect(joints.farAnkle.y).toBeCloseTo(6, 0);
    expect(joints.head.y).toBeGreaterThan(170);
  });

  it('pose the fighter through every normal and the dummy as it is struck', () => {
    for (const id of NORMAL_IDS) {
      const button = id[2] === 'P' ? 'west' : 'south';
      const where = id[0] === '2' ? 2 : id[0] === 'j' ? 8 : 5;
      playThrough({ t: 0, controls: [button] }, where);
    }
  });

  it('pose the fighter through every special, the dummy blocking or not', () => {
    const settings: DummySettings[] = [DEFAULT_DUMMY, { stance: 'crouch', block: 'all' }];
    for (const { motion, button } of MOVE_LIST) {
      if (!button) continue;
      for (const controls of [['west'], ['right_trigger']]) {
        const found = { motion, attack: attackKind(controls), controls, t: 0, frames: 8 };
        for (const dummy of settings) playThrough({ t: 0, controls, found }, 5, dummy);
      }
    }
  });

  it('pose the throws, ahead and behind, and the dummy thrown', () => {
    playThrough({ t: 0, controls: ['west', 'south'] });
    playThrough({ t: 0, controls: ['west', 'south'] }, 4);
  });

  it('pose the dashes, and the jumps with their somersaults', () => {
    for (const motion of ['66', '44'] as const) {
      playThrough({ t: 0, controls: [], found: { motion, controls: [], t: 0, frames: 6 } });
    }
    for (const direction of [7, 8, 9]) playThrough(undefined, direction);
  });

  it('push a jump off straight, tuck it over the top, and land it low, upright again', () => {
    for (const direction of [7, 8, 9]) {
      const game = new FightGame();
      const controls = noControls();
      let tucked = false;
      for (let f = 1; game.fighter.action !== 'land'; f++) {
        controls.direction = f < 3 ? direction : 5;
        game.step(controls, DEFAULT_DUMMY);
        const { action, frame, vy } = game.fighter;
        if (action !== 'jump') continue;
        fighterPose(game.fighter, frame, pose);
        const body = solve(pose, joints);
        // How far its feet are from its hips, however it is turned.
        const legs = Math.hypot(body.nearAnkle.x - body.hip.x, body.nearAnkle.y - body.hip.y);
        // Its legs straight as it leaves the floor and as it comes down to it.
        if (frame === 4 || vy < -15) expect(legs, `${direction} at ${frame}`).toBeGreaterThan(75);
        // Folded over the top.
        if (Math.abs(vy) < 1 && legs < 60) tucked = true;
        // Upright again before it lands, from any somersault.
        if (vy < -15) expect(Math.abs(nearest(pose.turn, 360)), `${direction}`).toBeLessThan(1);
      }
      expect(tucked, `${direction}`).toBe(true);
      // The landing taken low at once.
      fighterPose(game.fighter, 0, pose);
      expect(solve(pose, joints).hip.y).toBeLessThan(70);
    }
  });

  it("swing the Updraft Fist's fist down by the knee, then up over the head, never out first", () => {
    for (const control of ['west', 'north', 'right_shoulder']) {
      const game = new FightGame();
      fighterPose(game.fighter, 0, pose);
      const guard = solve(pose, joints).nearFist.x;
      const controls = noControls();
      const found = {
        motion: '623' as const,
        attack: 'P' as const,
        controls: [control],
        t: 0,
        frames: 8
      };
      controls.presses = [{ t: 0, controls: [control], found }];
      game.step(controls, DEFAULT_DUMMY);
      const at = game.fighter.move!.leap!.at;
      // Down, a quarter of a frame at a time, as the drawing eases between steps.
      let lowest = Infinity;
      for (let t = 0; t <= at - 1; t += 0.25) {
        const { nearFist } = solve(fighterPose(game.fighter, t, pose), joints);
        expect(nearFist.x, `${control} at ${t}`).toBeLessThanOrEqual(guard + 4);
        lowest = Math.min(lowest, nearFist.y);
      }
      expect(lowest, control).toBeLessThan(80);
      // Up, over the head, two frames after it leaves the floor.
      controls.presses = [];
      while (game.fighter.frame < at + 2) game.step(controls, DEFAULT_DUMMY);
      const { nearFist, head } = solve(fighterPose(game.fighter, at + 2, pose), joints);
      expect(nearFist.y, control).toBeGreaterThan(head.y);
    }
  });

  it('push the flares out on straight arms, level with the shoulders', () => {
    for (const [motion, frame] of [
      ['236', 14],
      ['236236', 20]
    ] as const) {
      const game = new FightGame();
      game.fighter.place(-300, 1);
      const controls = noControls();
      const found = { motion, attack: 'P' as const, controls: ['west'], t: 0, frames: 8 };
      controls.presses = [{ t: 0, controls: ['west'], found }];
      while (game.fighter.frame < frame) {
        game.step(controls, DEFAULT_DUMMY);
        controls.presses = [];
      }
      const { nearShoulder, nearWrist } = solve(fighterPose(game.fighter, frame, pose), joints);
      const arm = Math.hypot(nearWrist.x - nearShoulder.x, nearWrist.y - nearShoulder.y);
      expect(arm, motion).toBeCloseTo(BONES.upperArm + BONES.forearm, 0);
      expect(Math.abs(nearWrist.y - nearShoulder.y), motion).toBeLessThan(6);
      expect(nearWrist.x, motion).toBeGreaterThan(nearShoulder.x);
    }
  });

  it('pose the Updraft Fist at the top of its rise as the uppercut is drawn: one arm straight up, the other bent, its fist by the chest, the front knee high, the back leg straight, its toes pointed', () => {
    const game = new FightGame();
    game.fighter.place(-300, 1);
    const controls = noControls();
    const found = {
      motion: '623' as const,
      attack: 'P' as const,
      controls: ['west'],
      t: 0,
      frames: 8
    };
    controls.presses = [{ t: 0, controls: ['west'], found }];
    game.step(controls, DEFAULT_DUMMY);
    controls.presses = [];
    while (game.fighter.vy > 0 || !game.fighter.airborne) game.step(controls, DEFAULT_DUMMY);
    const j = solve(fighterPose(game.fighter, game.fighter.frame, pose), joints);
    const apart = (a: { x: number; y: number }, b: { x: number; y: number }) =>
      Math.hypot(a.x - b.x, a.y - b.y);
    // The striking arm straight up.
    expect(apart(j.nearWrist, j.nearShoulder)).toBeCloseTo(BONES.upperArm + BONES.forearm, 0);
    expect(j.nearWrist.y - j.nearShoulder.y).toBeGreaterThan(50);
    // The other bent, its fist held up by the chest, above its elbow.
    expect(apart(j.farFist, j.farShoulder)).toBeLessThan(BONES.upperArm + BONES.forearm - 15);
    expect(j.farFist.y).toBeGreaterThan(j.farElbow.y + 10);
    expect(j.farFist.y).toBeGreaterThan(j.waist.y + 15);
    // The front knee above the hips, its foot hanging under it with the toes down.
    expect(j.nearKnee.y).toBeGreaterThan(j.hip.y);
    expect(j.nearToe.y).toBeLessThan(j.nearAnkle.y - 10);
    // The back leg straight down, its toes pointed.
    expect(apart(j.farAnkle, j.farHip)).toBeGreaterThan(BONES.thigh + BONES.shin - 2);
    expect(j.farAnkle.y).toBeLessThan(j.farKnee.y);
    expect(j.farToe.y).toBeLessThan(j.farAnkle.y - 10);
  });

  it('give a smear to every normal', () => {
    for (const id of NORMAL_IDS) expect(STRIKERS[id], id).toBeDefined();
  });
});
