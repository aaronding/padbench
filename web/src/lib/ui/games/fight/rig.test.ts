import { describe, expect, it } from 'vitest';
import {
  BONES,
  easeAngle,
  easePose,
  nearest,
  newJoints,
  newPose,
  pose,
  reach,
  smooth,
  snap,
  solve
} from './rig';

describe("the fighters' frame", () => {
  it('puts the joints along the bones, each angle its own', () => {
    const upright = newPose();
    upright.y = 100;
    const joints = solve(upright, newJoints());
    expect(joints.waist.y).toBeCloseTo(100 + BONES.waist);
    expect(joints.head.y).toBeCloseTo(100 + BONES.waist + BONES.chest + BONES.neck + BONES.head);
    expect(joints.nearKnee.y).toBeCloseTo(100 - BONES.thigh);
    expect(joints.nearToe.x - joints.nearAnkle.x).toBeCloseTo(BONES.foot);
  });

  it('bends a limb to reach a point, its knee forward or back as asked', () => {
    const hip = { x: 0, y: 90 };
    const ankle = { x: 20, y: 6 };
    const [thigh, shin] = reach(hip, ankle, BONES.thigh, BONES.shin, 1);
    const knee = {
      x: Math.cos((thigh * Math.PI) / 180) * BONES.thigh,
      y: 90 + Math.sin((thigh * Math.PI) / 180) * BONES.thigh
    };
    expect(knee.x + Math.cos((shin * Math.PI) / 180) * BONES.shin).toBeCloseTo(20);
    expect(knee.y + Math.sin((shin * Math.PI) / 180) * BONES.shin).toBeCloseTo(6);
    // Bent forward, the knee is ahead of the line from the hip to the ankle.
    expect(knee.x).toBeGreaterThan(10);
    const [back] = reach(hip, ankle, BONES.thigh, BONES.shin, -1);
    expect(back).toBeLessThan(thigh);
  });

  it('builds a pose whose feet reach where they were put', () => {
    const stance = pose({
      y: 88,
      waist: 88,
      chest: 84,
      near: { arm: { fist: [30, 140] }, leg: { ankle: [26, 6] } },
      far: { arm: [-80, 80], leg: { ankle: [-30, 6] } }
    });
    const joints = solve(stance, newJoints());
    expect(joints.nearAnkle.x).toBeCloseTo(26);
    expect(joints.nearAnkle.y).toBeCloseTo(6);
    expect(joints.farAnkle.x).toBeCloseTo(-30);
    expect(joints.nearFist.x).toBeCloseTo(30, 0);
    expect(joints.nearFist.y).toBeCloseTo(140, 0);
  });

  it('eases one pose into another the shorter way round each angle', () => {
    expect(easeAngle(170, -170, 0.5)).toBeCloseTo(180);
    expect(easeAngle(10, 50, 0.25)).toBeCloseTo(20);
    const a = newPose();
    const b = newPose();
    b.y = 40;
    b.nearArm.upper = 0;
    const half = easePose(a, b, 0.5, newPose());
    expect(half.y).toBe(20);
    expect(half.nearArm.upper).toBeCloseTo(-45);
    expect(smooth(0.5)).toBe(0.5);
    expect(snap(0.5)).toBeGreaterThan(0.8);
  });

  it('measures a turn or a spin the shorter way round, whole turns left out', () => {
    // A somersault a whole turn round is upright again.
    expect(nearest(-360, 360)).toBe(0);
    expect(nearest(-200, 360)).toBe(160);
    expect(nearest(190, 360)).toBe(-170);
    // A spin counts turns.
    expect(nearest(0.98, 1)).toBeCloseTo(-0.02);
    expect(nearest(-1.25, 1)).toBeCloseTo(-0.25);
  });

  it('turns the whole body about its hips', () => {
    const flipped = newPose();
    flipped.y = 100;
    flipped.turn = 180;
    const joints = solve(flipped, newJoints());
    expect(joints.waist.y).toBeCloseTo(100 - BONES.waist);
  });
});
