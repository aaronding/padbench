// The fighting-game test's fighters' frame (docs/plan.md, The fighting-game test): the bones both
// the fighter and the dummy are drawn on, a pose as the angle of each, and the joints a pose puts
// where. A pose is given for a body facing right, from the point on the floor between its feet, x
// forward and y up, in the stage's units, each bone's angle its own, in degrees, 0 pointing forward
// and 90 straight up, so two poses ease into each other angle by angle. A pose can be authored with
// a foot or a fist placed where it should be, which the bones are bent to reach.

/** The bones' lengths. */
export const BONES = {
  waist: 30,
  chest: 38,
  neck: 10,
  /** From the top of the neck to the middle of the head. */
  head: 15,
  upperArm: 30,
  forearm: 28,
  thigh: 46,
  shin: 45,
  foot: 20
} as const;

/** Where the shoulders sit, back from the chest's top and to either side of it, and the hips to
 * either side of the pelvis; the near side's limbs are drawn over the body, the far side's
 * behind it. */
const SHOULDER_DOWN = 5;
const SHOULDER_SIDE = { near: 3, far: -4 } as const;
const HIP_SIDE = { near: 4, far: -4 } as const;

export interface Limb {
  /** The upper bone's angle and the lower's: a thigh and a shin, or an upper arm and a forearm. */
  upper: number;
  lower: number;
  /** The foot's or the fist's own angle. */
  end: number;
}

export interface Pose {
  /** Where the hips are from the point on the floor between the feet. */
  x: number;
  y: number;
  /** The angles of the spine's bones, upwards. */
  waist: number;
  chest: number;
  neck: number;
  head: number;
  nearArm: Limb;
  farArm: Limb;
  nearLeg: Limb;
  farLeg: Limb;
  /** The whole body turned about its hips, for a flip or a roll, in degrees, anticlockwise. */
  turn: number;
  /** How far round the body has spun about its height, from 0 to 1, as a spinning kick does: a
   * quarter of the way it is seen side on, and half way it faces back. */
  spin: number;
  /** Whether the hands are open, palms out, rather than fists: 1 open, 0 fists. */
  palms: number;
}

/** A point, written into in place. */
export interface Point {
  x: number;
  y: number;
}

/** Where a pose puts each joint, for a body facing right. */
export interface Joints {
  hip: Point;
  waist: Point;
  chest: Point;
  neck: Point;
  head: Point;
  nearShoulder: Point;
  nearElbow: Point;
  nearWrist: Point;
  nearFist: Point;
  farShoulder: Point;
  farElbow: Point;
  farWrist: Point;
  farFist: Point;
  nearHip: Point;
  nearKnee: Point;
  nearAnkle: Point;
  nearToe: Point;
  farHip: Point;
  farKnee: Point;
  farAnkle: Point;
  farToe: Point;
}

const RADIANS = Math.PI / 180;

export function limb(upper: number, lower: number, end: number): Limb {
  return { upper, lower, end };
}

export function newPose(): Pose {
  return {
    x: 0,
    y: 0,
    waist: 90,
    chest: 90,
    neck: 90,
    head: 90,
    nearArm: limb(-90, -90, -90),
    farArm: limb(-90, -90, -90),
    nearLeg: limb(-90, -90, 0),
    farLeg: limb(-90, -90, 0),
    turn: 0,
    spin: 0,
    palms: 0
  };
}

export function newJoints(): Joints {
  const p = (): Point => ({ x: 0, y: 0 });
  return {
    hip: p(),
    waist: p(),
    chest: p(),
    neck: p(),
    head: p(),
    nearShoulder: p(),
    nearElbow: p(),
    nearWrist: p(),
    nearFist: p(),
    farShoulder: p(),
    farElbow: p(),
    farWrist: p(),
    farFist: p(),
    nearHip: p(),
    nearKnee: p(),
    nearAnkle: p(),
    nearToe: p(),
    farHip: p(),
    farKnee: p(),
    farAnkle: p(),
    farToe: p()
  };
}

/** `from` moved `length` along `angle`, into `out`. */
function along(from: Point, angle: number, length: number, out: Point): Point {
  out.x = from.x + Math.cos(angle * RADIANS) * length;
  out.y = from.y + Math.sin(angle * RADIANS) * length;
  return out;
}

/** Puts each joint where `pose` has it, into `out`, turned about the hips by the pose's turn. */
export function solve(pose: Pose, out: Joints): Joints {
  const j = out;
  j.hip.x = pose.x;
  j.hip.y = pose.y;
  along(j.hip, pose.waist, BONES.waist, j.waist);
  along(j.waist, pose.chest, BONES.chest, j.chest);
  along(j.chest, pose.neck, BONES.neck, j.neck);
  along(j.neck, pose.head, BONES.head, j.head);
  // The shoulders sit a little down the chest, one to each side of it.
  for (const side of ['near', 'far'] as const) {
    const shoulder = side === 'near' ? j.nearShoulder : j.farShoulder;
    along(j.chest, pose.chest + 180, SHOULDER_DOWN, shoulder);
    along(shoulder, pose.chest - 90, SHOULDER_SIDE[side], shoulder);
    const arm = side === 'near' ? pose.nearArm : pose.farArm;
    const elbow = along(
      shoulder,
      arm.upper,
      BONES.upperArm,
      side === 'near' ? j.nearElbow : j.farElbow
    );
    const wrist = along(
      elbow,
      arm.lower,
      BONES.forearm,
      side === 'near' ? j.nearWrist : j.farWrist
    );
    along(wrist, arm.end, 6, side === 'near' ? j.nearFist : j.farFist);
    const hip = along(
      j.hip,
      pose.waist - 90,
      HIP_SIDE[side],
      side === 'near' ? j.nearHip : j.farHip
    );
    const leg = side === 'near' ? pose.nearLeg : pose.farLeg;
    const knee = along(hip, leg.upper, BONES.thigh, side === 'near' ? j.nearKnee : j.farKnee);
    const ankle = along(knee, leg.lower, BONES.shin, side === 'near' ? j.nearAnkle : j.farAnkle);
    along(ankle, leg.end, BONES.foot, side === 'near' ? j.nearToe : j.farToe);
  }
  if (pose.turn !== 0) {
    const cos = Math.cos(pose.turn * RADIANS);
    const sin = Math.sin(pose.turn * RADIANS);
    const { x: cx, y: cy } = j.hip;
    for (const key in j) {
      const point = j[key as keyof Joints];
      const dx = point.x - cx;
      const dy = point.y - cy;
      point.x = cx + dx * cos - dy * sin;
      point.y = cy + dx * sin + dy * cos;
    }
  }
  return j;
}

/** The two angles that bend a limb of `upper` and `lower` from `from` to reach `to`, its middle
 * joint bent towards `bend`, 1 forward or up, -1 back or down; one out of reach points straight at
 * it. */
export function reach(
  from: Point,
  to: Point,
  upper: number,
  lower: number,
  bend: 1 | -1
): [number, number] {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.min(Math.hypot(dx, dy), upper + lower - 0.001);
  const toward = Math.atan2(dy, dx) / RADIANS;
  const cosine = (upper * upper + distance * distance - lower * lower) / (2 * upper * distance);
  const open = Math.acos(Math.max(-1, Math.min(1, cosine))) / RADIANS;
  const first = toward + bend * open;
  const knee = along(from, first, upper, { x: 0, y: 0 });
  const second = Math.atan2(to.y - knee.y, to.x - knee.x) / RADIANS;
  return [first, second];
}

/** `d`, less any whole turns `whole` long, the nearest to none: a turn's or a spin's difference
 * the shorter way round. */
export function nearest(d: number, whole: number): number {
  const rest = ((d % whole) + whole) % whole;
  return rest > whole / 2 ? rest - whole : rest;
}

/** The angle from `a` to `b`, eased by `k` the shorter way round. */
export function easeAngle(a: number, b: number, k: number): number {
  let d = (b - a) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return a + d * k;
}

function easeLimb(a: Limb, b: Limb, k: number, out: Limb): void {
  out.upper = easeAngle(a.upper, b.upper, k);
  out.lower = easeAngle(a.lower, b.lower, k);
  out.end = easeAngle(a.end, b.end, k);
}

/** The pose `k` of the way from `a` to `b`, into `out`. The spin goes straight, not round. */
export function easePose(a: Pose, b: Pose, k: number, out: Pose): Pose {
  out.x = a.x + (b.x - a.x) * k;
  out.y = a.y + (b.y - a.y) * k;
  out.waist = easeAngle(a.waist, b.waist, k);
  out.chest = easeAngle(a.chest, b.chest, k);
  out.neck = easeAngle(a.neck, b.neck, k);
  out.head = easeAngle(a.head, b.head, k);
  easeLimb(a.nearArm, b.nearArm, k, out.nearArm);
  easeLimb(a.farArm, b.farArm, k, out.farArm);
  easeLimb(a.nearLeg, b.nearLeg, k, out.nearLeg);
  easeLimb(a.farLeg, b.farLeg, k, out.farLeg);
  out.turn = a.turn + (b.turn - a.turn) * k;
  out.spin = a.spin + (b.spin - a.spin) * k;
  out.palms = a.palms + (b.palms - a.palms) * k;
  return out;
}

export function copyPose(from: Pose, out: Pose): Pose {
  return easePose(from, from, 0, out);
}

/** Eased in and out: slow from a key pose and slow into the next. */
export function smooth(k: number): number {
  const t = Math.max(0, Math.min(1, k));
  return t * t * (3 - 2 * t);
}

/** Eased out: quick from a key pose and settling into the next, as a strike snaps out. */
export function snap(k: number): number {
  const t = Math.max(0, Math.min(1, k));
  return 1 - (1 - t) * (1 - t) * (1 - t);
}

/** What a pose is authored from: its hips and spine, each arm by its angles or by where its fist
 * goes, each leg by its angles or by where its ankle goes, its knee bent forward unless said. */
export interface PoseSpec {
  x?: number;
  y: number;
  waist: number;
  chest: number;
  neck?: number;
  head?: number;
  near: { arm: ArmSpec; leg: LegSpec };
  far: { arm: ArmSpec; leg: LegSpec };
  turn?: number;
  spin?: number;
  palms?: boolean;
}

/** An arm by its angles, upper and lower, or by where its fist goes, its elbow bent down unless
 * said, with the fist's own angle. */
export type ArmSpec =
  [upper: number, lower: number] | { fist: [number, number]; up?: boolean; end?: number };

/** A leg by its angles, thigh and shin, with the foot's, or by where its ankle goes, its knee bent
 * forward unless said. */
export type LegSpec =
  | [thigh: number, shin: number, foot?: number]
  | { ankle: [number, number]; back?: boolean; foot?: number };

/** Builds a pose from how it is authored, bending the limbs given by where they reach. */
export function pose(spec: PoseSpec): Pose {
  const made = newPose();
  made.x = spec.x ?? 0;
  made.y = spec.y;
  made.waist = spec.waist;
  made.chest = spec.chest;
  made.neck = spec.neck ?? spec.chest;
  made.head = spec.head ?? 90;
  made.turn = spec.turn ?? 0;
  made.spin = spec.spin ?? 0;
  made.palms = spec.palms ? 1 : 0;
  // The joints the limbs hang from, before they are bent.
  const joints = solve({ ...made, turn: 0 }, newJoints());
  for (const side of ['near', 'far'] as const) {
    const arm = spec[side].arm;
    const out = side === 'near' ? made.nearArm : made.farArm;
    if (Array.isArray(arm)) {
      [out.upper, out.lower] = arm;
      out.end = arm[1];
    } else {
      const shoulder = side === 'near' ? joints.nearShoulder : joints.farShoulder;
      const fist = { x: arm.fist[0], y: arm.fist[1] };
      [out.upper, out.lower] = reach(
        shoulder,
        fist,
        BONES.upperArm,
        BONES.forearm + 6,
        arm.up ? 1 : -1
      );
      out.end = arm.end ?? out.lower;
    }
    const leg = spec[side].leg;
    const legOut = side === 'near' ? made.nearLeg : made.farLeg;
    if (Array.isArray(leg)) {
      legOut.upper = leg[0];
      legOut.lower = leg[1];
      legOut.end = leg[2] ?? 0;
    } else {
      const hip = side === 'near' ? joints.nearHip : joints.farHip;
      const ankle = { x: leg.ankle[0], y: leg.ankle[1] };
      // A knee bent forward bends anticlockwise from the hip's line to the ankle.
      [legOut.upper, legOut.lower] = reach(hip, ankle, BONES.thigh, BONES.shin, leg.back ? -1 : 1);
      legOut.end = leg.foot ?? 0;
    }
  }
  return made;
}
