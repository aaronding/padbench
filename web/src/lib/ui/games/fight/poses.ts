// The fighting-game test's key poses (docs/plan.md, The fighting-game test): how the fighter and
// the dummy stand, walk, crouch, jump, strike, block, reel and fall, as key poses on the frames of
// each action, eased between. The pose is picked from the game's state alone, what each body is
// doing and how many frames into it, so the art can change without the game. Poses are authored
// facing right from the point on the floor between the feet, in the stage's units (see rig.ts);
// a body in the air is posed from where its feet would be.

import type { Dummy } from '$lib/model/fight/dummy';
import {
  GETUP_FRAMES,
  JUMP_UP as DUMMY_UP,
  LANDING as DUMMY_LANDING
} from '$lib/model/fight/dummy';
import type { Fighter } from '$lib/model/fight/fighter';
import { JUMP_UP, LANDING, PREJUMP } from '$lib/model/fight/fighter';
import { GRAVITY, THROWS, type Move, type MoveId } from '$lib/model/fight/moves';
import {
  copyPose,
  easePose,
  pose,
  smooth,
  snap,
  type ArmSpec,
  type LegSpec,
  type Pose,
  type PoseSpec
} from './rig';

type Ease = (k: number) => number;
type Key = readonly [frame: number, pose: Pose, ease?: Ease];

interface Side {
  arm: ArmSpec;
  leg: LegSpec;
}

/** `base` with some of its parts changed. */
function over(
  base: PoseSpec,
  change: Partial<Omit<PoseSpec, 'near' | 'far'>> & { near?: Partial<Side>; far?: Partial<Side> }
): PoseSpec {
  return {
    ...base,
    ...change,
    near: { ...base.near, ...change.near },
    far: { ...base.far, ...change.far }
  };
}

/** The pose `t` frames along keys on their frames, eased between each two, into `out`. */
function along(keys: readonly Key[], t: number, out: Pose): Pose {
  if (t <= keys[0][0]) return copyPose(keys[0][1], out);
  for (let i = 1; i < keys.length; i++) {
    const [to, pose, ease = smooth] = keys[i];
    if (t > to) continue;
    const [from, before] = keys[i - 1];
    return easePose(before, pose, ease(to === from ? 1 : (t - from) / (to - from)), out);
  }
  return copyPose(keys[keys.length - 1][1], out);
}

// The fighter's stance: side on, its weight low, its fists up.
const STANCE_S: PoseSpec = {
  y: 88,
  waist: 86,
  chest: 82,
  neck: 84,
  head: 88,
  near: { arm: { fist: [36, 158] }, leg: { ankle: [24, 6] } },
  far: { arm: { fist: [22, 148] }, leg: { ankle: [-30, 6] } }
};
const STANCE = pose(STANCE_S);
const BREATHE = pose(
  over(STANCE_S, {
    y: 86.5,
    waist: 85,
    chest: 80,
    near: { arm: { fist: [36, 155] } },
    far: { arm: { fist: [22, 145] } }
  })
);

const CROUCH_S: PoseSpec = {
  y: 54,
  waist: 72,
  chest: 68,
  neck: 74,
  head: 86,
  near: { arm: { fist: [46, 112] }, leg: { ankle: [32, 6] } },
  far: { arm: { fist: [32, 104] }, leg: { ankle: [-30, 6] } }
};
const CROUCH = pose(CROUCH_S);
const SQUAT_S = over(STANCE_S, {
  y: 70,
  waist: 80,
  chest: 76,
  neck: 80,
  near: { arm: { fist: [40, 130] }, leg: { ankle: [26, 6] } },
  far: { arm: { fist: [26, 122] }, leg: { ankle: [-28, 6] } }
});
const SQUAT = pose(SQUAT_S);
const LOW = pose(over(SQUAT_S, { y: 62 }));

// A walk is a shuffle: the front foot steps, the back foot follows, never passing it.
const WALK = [
  pose(
    over(STANCE_S, { y: 88, near: { leg: { ankle: [12, 6] } }, far: { leg: { ankle: [-20, 6] } } })
  ),
  pose(
    over(STANCE_S, { y: 90, near: { leg: { ankle: [26, 18] } }, far: { leg: { ankle: [-32, 6] } } })
  ),
  pose(
    over(STANCE_S, { y: 87, near: { leg: { ankle: [36, 6] } }, far: { leg: { ankle: [-44, 6] } } })
  ),
  pose(
    over(STANCE_S, { y: 90, near: { leg: { ankle: [24, 6] } }, far: { leg: { ankle: [-30, 16] } } })
  )
] as const;
/** Frames a walk's shuffle takes forward, a stride the walking speed carries the body. */
const WALK_CYCLE = 14;

// A jump: loaded low on the floor, pushed off with the legs straight, the toes pointed and the
// fists up, tucked over the top, reaching down to land, and landed low, the knees taking the fall.
const LOAD = pose(
  over(STANCE_S, {
    y: 60,
    waist: 76,
    chest: 70,
    neck: 76,
    near: { arm: { fist: [44, 108] }, leg: { ankle: [24, 6] } },
    far: { arm: { fist: [30, 100] }, leg: { ankle: [-28, 6] } }
  })
);
const PUSH = pose({
  y: 96,
  waist: 94,
  chest: 92,
  neck: 90,
  head: 90,
  near: { arm: { fist: [38, 182] }, leg: [-88, -96, -64] },
  far: { arm: { fist: [22, 172] }, leg: [-100, -106, -80] }
});
const LANDED = pose(
  over(STANCE_S, {
    y: 58,
    waist: 74,
    chest: 70,
    neck: 76,
    near: { arm: { fist: [46, 110] }, leg: { ankle: [28, 6] } },
    far: { arm: { fist: [32, 102] }, leg: { ankle: [-32, 6] } }
  })
);
const TUCK_S: PoseSpec = {
  y: 72,
  waist: 78,
  chest: 72,
  neck: 76,
  head: 84,
  near: { arm: { fist: [40, 128] }, leg: [20, -100, -50] },
  far: { arm: { fist: [30, 120] }, leg: [-10, -115, -70] }
};
const TUCK = pose(TUCK_S);
const FALL = pose({
  y: 86,
  waist: 86,
  chest: 84,
  neck: 84,
  head: 88,
  near: { arm: { fist: [40, 150] }, leg: [-60, -100, -30] },
  far: { arm: { fist: [26, 140] }, leg: [-110, -85, -20] }
});

const DASH = pose({
  y: 80,
  waist: 70,
  chest: 66,
  neck: 72,
  head: 84,
  near: { arm: { fist: [52, 128] }, leg: { ankle: [46, 10] } },
  far: { arm: { fist: [20, 116] }, leg: { ankle: [-50, 18] } }
});
const BACKDASH = pose({
  y: 86,
  waist: 100,
  chest: 104,
  neck: 100,
  head: 92,
  near: { arm: [-30, 40], leg: { ankle: [16, 20] } },
  far: { arm: [-60, 30], leg: { ankle: [-12, 12] } }
});

/** A normal's keys: from the stance or the crouch, wound up, struck on its startup, held while it
 * strikes, and back by its last frame. */
function strike(
  base: Pose,
  wind: Pose,
  hit: Pose,
  move: Pick<Move, 'active' | 'frames'>,
  back?: Pose
): Key[] {
  const [first, last] = move.active;
  return [
    [0, base],
    [Math.max(1, first - 2), wind],
    [first, hit, snap],
    [last, hit],
    ...(back ? ([[Math.min(move.frames - 1, last + 6), back]] as Key[]) : []),
    [move.frames, base]
  ];
}

const frames = (startup: number, active: number, recovery: number) => ({
  active: [startup, startup + active - 1] as const,
  frames: startup + active + recovery - 1
});

/** Each normal's keys, by its id. The kicks lean the body away; the heavy ones step in. */
const NORMALS: Partial<Record<MoveId, Key[]>> = {
  '5LP': strike(
    STANCE,
    pose(over(STANCE_S, { near: { arm: { fist: [26, 150] } } })),
    pose(over(STANCE_S, { x: 4, waist: 84, chest: 78, near: { arm: { fist: [92, 134] } } })),
    frames(4, 3, 7)
  ),
  '5MP': strike(
    STANCE,
    pose(over(STANCE_S, { waist: 88, chest: 90, far: { arm: { fist: [4, 142] } } })),
    pose(
      over(STANCE_S, {
        x: 8,
        waist: 80,
        chest: 72,
        neck: 76,
        near: { arm: { fist: [30, 146] }, leg: { ankle: [30, 6] } },
        far: { arm: { fist: [104, 128] } }
      })
    ),
    frames(6, 3, 11)
  ),
  '5HP': strike(
    STANCE,
    pose(
      over(STANCE_S, {
        waist: 92,
        chest: 98,
        neck: 92,
        near: { arm: { fist: [-4, 146] } },
        far: { arm: { fist: [26, 150] } }
      })
    ),
    pose(
      over(STANCE_S, {
        x: 16,
        y: 84,
        waist: 72,
        chest: 62,
        neck: 68,
        head: 84,
        near: { arm: { fist: [126, 118] }, leg: { ankle: [48, 6] } },
        far: { arm: { fist: [36, 136] } }
      })
    ),
    frames(9, 4, 18),
    pose(over(STANCE_S, { x: 8, y: 84, near: { leg: { ankle: [40, 6] } } }))
  ),
  '5LK': strike(
    STANCE,
    pose(
      over(STANCE_S, {
        waist: 92,
        chest: 92,
        near: { leg: { ankle: [36, 40] } },
        far: { leg: { ankle: [-18, 6] } }
      })
    ),
    pose(
      over(STANCE_S, {
        waist: 96,
        chest: 98,
        neck: 92,
        near: { leg: [-18, -18, -10] },
        far: { leg: { ankle: [-16, 6] } }
      })
    ),
    frames(5, 3, 9)
  ),
  '5MK': strike(
    STANCE,
    pose(
      over(STANCE_S, {
        waist: 100,
        chest: 104,
        near: { leg: { ankle: [30, 70] } },
        far: { leg: { ankle: [-10, 6] } }
      })
    ),
    pose(
      over(STANCE_S, {
        waist: 108,
        chest: 114,
        neck: 104,
        head: 96,
        near: { arm: { fist: [20, 150] }, leg: [2, 6, 10] },
        far: { arm: { fist: [-6, 140] }, leg: { ankle: [-8, 6] } }
      })
    ),
    frames(8, 3, 15)
  ),
  '5HK': strike(
    STANCE,
    pose(
      over(STANCE_S, {
        waist: 104,
        chest: 110,
        near: { leg: { ankle: [24, 96] } },
        far: { leg: { ankle: [-8, 6] } }
      })
    ),
    pose(
      over(STANCE_S, {
        waist: 114,
        chest: 122,
        neck: 112,
        head: 100,
        near: { arm: { fist: [6, 150] }, leg: [32, 36, 40] },
        far: { arm: { fist: [-20, 136] }, leg: { ankle: [-6, 6] } }
      })
    ),
    frames(11, 4, 20)
  ),
  '2LP': strike(
    CROUCH,
    pose(over(CROUCH_S, { near: { arm: { fist: [34, 106] } } })),
    pose(over(CROUCH_S, { chest: 64, near: { arm: { fist: [90, 92] } } })),
    frames(4, 2, 8)
  ),
  '2MP': strike(
    CROUCH,
    pose(over(CROUCH_S, { chest: 76, far: { arm: { fist: [10, 100] } } })),
    pose(
      over(CROUCH_S, {
        x: 6,
        chest: 60,
        near: { arm: { fist: [30, 104] } },
        far: { arm: { fist: [100, 96] } }
      })
    ),
    frames(6, 3, 12)
  ),
  '2HP': strike(
    CROUCH,
    pose(over(CROUCH_S, { y: 46, near: { arm: { fist: [36, 64] } } })),
    pose(
      over(CROUCH_S, {
        y: 76,
        waist: 86,
        chest: 88,
        neck: 88,
        head: 92,
        near: { arm: { fist: [44, 206], up: true } },
        far: { arm: { fist: [20, 122] } }
      })
    ),
    frames(7, 5, 22)
  ),
  '2LK': strike(
    CROUCH,
    pose(over(CROUCH_S, { near: { leg: { ankle: [50, 16] } } })),
    pose(over(CROUCH_S, { waist: 80, chest: 78, near: { leg: { ankle: [94, 12] } } })),
    frames(5, 2, 9)
  ),
  '2MK': strike(
    CROUCH,
    pose(over(CROUCH_S, { y: 48, near: { leg: { ankle: [52, 12] } } })),
    pose(
      over(CROUCH_S, {
        y: 46,
        waist: 96,
        chest: 100,
        neck: 96,
        near: { leg: { ankle: [106, 8] } },
        far: { leg: { ankle: [-26, 6] } }
      })
    ),
    frames(8, 3, 16)
  ),
  '2HK': strike(
    CROUCH,
    pose(
      over(CROUCH_S, {
        y: 38,
        waist: 62,
        chest: 54,
        near: { arm: { fist: [24, 10] }, leg: { ankle: [40, 20] } },
        far: { arm: { fist: [-6, 10] } }
      })
    ),
    pose({
      y: 34,
      waist: 58,
      chest: 46,
      neck: 56,
      head: 80,
      near: { arm: { fist: [26, 8] }, leg: { ankle: [120, 8] } },
      far: { arm: { fist: [-8, 8] }, leg: { ankle: [-24, 4] } }
    }),
    frames(9, 3, 24)
  )
};

/** A jumping normal's keys, from the tuck. */
function air(
  spec: Partial<Omit<PoseSpec, 'near' | 'far'>> & { near?: Partial<Side>; far?: Partial<Side> },
  startup: number,
  active: number
): Key[] {
  const hit = pose(over(TUCK_S, spec));
  return [
    [0, TUCK],
    [startup, hit, snap],
    [startup + active - 1, hit],
    [startup + active + 5, TUCK]
  ];
}

const AIR_NORMALS: Partial<Record<MoveId, Key[]>> = {
  jLP: air({ near: { arm: { fist: [74, 66] } } }, 4, 8),
  jMP: air({ chest: 64, far: { arm: { fist: [84, 58] } } }, 6, 6),
  jHP: air({ waist: 66, chest: 56, near: { arm: { fist: [90, 34] } } }, 8, 6),
  jLK: air({ near: { leg: [24, -60, -40] } }, 4, 10),
  jMK: air({ waist: 92, chest: 96, near: { leg: [-14, -22, -10] } }, 6, 7),
  jHK: air(
    { waist: 104, chest: 108, near: { leg: [-34, -38, -30] }, far: { leg: [10, -130, -70] } },
    9,
    6
  )
};

// The specials' own poses.
// The flares are thrown from a half crouch: the feet wide, the palms gathered at the back hip, then
// driven forward together as the weight goes onto the front foot.
const PALM_GATHER = pose({
  y: 70,
  waist: 92,
  chest: 98,
  neck: 94,
  head: 88,
  near: { arm: { fist: [-16, 102] }, leg: { ankle: [40, 6] } },
  far: { arm: { fist: [-20, 96] }, leg: { ankle: [-44, 6] } },
  palms: true
});
const PALM_PUSH = pose({
  x: 12,
  y: 66,
  waist: 74,
  chest: 70,
  neck: 76,
  head: 86,
  near: { arm: { fist: [160, 124] }, leg: { ankle: [44, 6] } },
  far: { arm: { fist: [160, 118] }, leg: { ankle: [-46, 6] } },
  palms: true
});
const FLARE_GATHER = pose({
  y: 64,
  waist: 94,
  chest: 102,
  neck: 96,
  head: 88,
  near: { arm: { fist: [-22, 96] }, leg: { ankle: [46, 6] } },
  far: { arm: { fist: [-26, 90] }, leg: { ankle: [-50, 6] } },
  palms: true
});
const FLARE_PUSH = pose({
  x: 14,
  y: 60,
  waist: 72,
  chest: 68,
  neck: 74,
  head: 86,
  near: { arm: { fist: [160, 118] }, leg: { ankle: [50, 6] } },
  far: { arm: { fist: [160, 112] }, leg: { ankle: [-52, 6] } },
  palms: true
});
// The Updraft Fist: the fist pulled in to the stomach and down by the front knee as the fighter
// crouches, so it never goes out first; swung up past the chin as the fighter leaves the floor,
// the other fist pulled to the waist; and straight up over the head, the other arm bent with its
// fist held up by the chest, the front knee tucked high with its foot hanging under it, and the
// back leg trailing straight down, its toes pointed.
const DP_DROP = pose({
  y: 76,
  waist: 78,
  chest: 76,
  neck: 80,
  head: 86,
  near: { arm: { fist: [22, 104] }, leg: { ankle: [28, 6] } },
  far: { arm: { fist: [34, 132] }, leg: { ankle: [-30, 6] } }
});
const DP_COCK = pose({
  y: 62,
  waist: 72,
  chest: 70,
  neck: 76,
  head: 84,
  near: { arm: { fist: [18, 60] }, leg: { ankle: [30, 6] } },
  far: { arm: { fist: [34, 116] }, leg: { ankle: [-30, 6] } }
});
const DP_SWING = pose({
  y: 84,
  waist: 84,
  chest: 86,
  neck: 88,
  head: 90,
  near: { arm: { fist: [44, 150] }, leg: [-70, -100, -60] },
  far: { arm: { fist: [12, 116] }, leg: [-96, -94, -70] }
});
const UPPERCUT = pose({
  y: 86,
  waist: 88,
  chest: 90,
  neck: 90,
  head: 94,
  near: { arm: { fist: [26, 300], up: true }, leg: [16, -108, -125] },
  far: { arm: { fist: [32, 142] }, leg: [-98, -100, -125] }
});
const SPIN = pose({
  y: 82,
  waist: 92,
  chest: 94,
  neck: 92,
  head: 90,
  near: { arm: [150, 170], leg: [2, 4, 10] },
  far: { arm: [30, 10], leg: [-70, -150, -90] }
});
const SPIN_RISE = pose({
  y: 86,
  waist: 92,
  chest: 94,
  neck: 92,
  head: 92,
  near: { arm: [100, 100], leg: [60, 70, 80] },
  far: { arm: [80, 80], leg: [-100, -95, -40] }
});
const KICK_UP = pose({
  y: 84,
  waist: 108,
  chest: 116,
  neck: 108,
  head: 96,
  near: { arm: [170, 150], leg: [62, 70, 80] },
  far: { arm: [-150, -170], leg: [-112, -100, -40] }
});
const RAM_COIL = pose({
  y: 84,
  waist: 100,
  chest: 106,
  neck: 98,
  head: 92,
  near: { arm: { fist: [14, 128] }, leg: { ankle: [36, 6] } },
  far: { arm: { fist: [-22, 120] }, leg: { ankle: [-38, 6] } }
});
const RAM = pose({
  x: 6,
  y: 78,
  waist: 64,
  chest: 56,
  neck: 62,
  head: 80,
  near: { arm: { fist: [36, 120] }, leg: { ankle: [48, 10] } },
  far: { arm: { fist: [-30, 112] }, leg: { ankle: [-54, 18] } }
});
const HEEL_UP = pose({
  y: 86,
  waist: 104,
  chest: 110,
  neck: 104,
  head: 94,
  near: { arm: [160, 150], leg: [84, 86, 70] },
  far: { arm: [-160, -150], leg: [-84, -120, -60] }
});
const HEEL_DOWN = pose({
  y: 86,
  waist: 78,
  chest: 70,
  neck: 74,
  head: 86,
  near: { arm: { fist: [30, 120] }, leg: [-14, -50, -20] },
  far: { arm: { fist: [10, 112] }, leg: { ankle: [-30, 6] } }
});
const GRAB_REACH = pose({
  x: 6,
  y: 84,
  waist: 80,
  chest: 72,
  neck: 76,
  head: 86,
  near: { arm: { fist: [72, 132] }, leg: { ankle: [34, 6] } },
  far: { arm: { fist: [68, 124] }, leg: { ankle: [-32, 6] } },
  palms: true
});
const THROW_LIFT = pose({
  y: 88,
  waist: 96,
  chest: 100,
  neck: 96,
  head: 92,
  near: { arm: { fist: [44, 172] }, leg: { ankle: [24, 6] } },
  far: { arm: { fist: [40, 166] }, leg: { ankle: [-30, 6] } },
  palms: true
});
const THROW_SLAM = pose({
  x: 8,
  y: 66,
  waist: 50,
  chest: 36,
  neck: 46,
  head: 76,
  near: { arm: { fist: [76, 40] }, leg: { ankle: [36, 6] } },
  far: { arm: { fist: [70, 34] }, leg: { ankle: [-36, 6] } },
  palms: true
});
// A throw: the dummy pulled in to the chest, then heaved ahead with a lunge; a back throw's lifted
// overhead and carried over, the fighter arching back.
const THROW_PULL = pose({
  x: -4,
  y: 82,
  waist: 98,
  chest: 100,
  neck: 96,
  head: 90,
  near: { arm: { fist: [36, 128] }, leg: { ankle: [30, 6] } },
  far: { arm: { fist: [30, 122] }, leg: { ankle: [-34, 6] } },
  palms: true
});
const THROW_HEAVE = pose({
  x: 12,
  y: 72,
  waist: 70,
  chest: 64,
  neck: 72,
  head: 84,
  near: { arm: { fist: [88, 150] }, leg: { ankle: [48, 6] } },
  far: { arm: { fist: [82, 142] }, leg: { ankle: [-44, 6] } },
  palms: true
});
const THROW_OVER = pose({
  x: -6,
  y: 80,
  waist: 106,
  chest: 118,
  neck: 120,
  head: 108,
  near: { arm: { fist: [-28, 196] }, leg: { ankle: [32, 6] } },
  far: { arm: { fist: [-34, 190] }, leg: { ankle: [-28, 6] } },
  palms: true
});
const QUAKE_UP = pose({
  y: 90,
  waist: 96,
  chest: 100,
  neck: 96,
  head: 96,
  near: { arm: { fist: [8, 216], up: true }, leg: { ankle: [24, 6] } },
  far: { arm: [-120, -100], leg: { ankle: [-30, 6] } }
});
const QUAKE_HIT = pose({
  x: 6,
  y: 46,
  waist: 52,
  chest: 38,
  neck: 48,
  head: 76,
  near: { arm: { fist: [52, 8] }, leg: { ankle: [40, 6] } },
  far: { arm: { fist: [14, 44] }, leg: { ankle: [-30, 6] } }
});
/** Tucked into a ball about its hips, to roll. */
const BALL = pose({
  y: 34,
  waist: 64,
  chest: 4,
  neck: -40,
  head: -60,
  near: { arm: { fist: [30, 14] }, leg: [30, -150, -100] },
  far: { arm: { fist: [24, 10] }, leg: [20, -160, -110] }
});
const FLIP_KICK = pose({
  y: 84,
  waist: 104,
  chest: 112,
  neck: 106,
  head: 98,
  near: { arm: [-150, -160], leg: [70, 84, 90] },
  far: { arm: [-130, -150], leg: [-104, -96, -40] }
});

/** Frames a whole turn of a spinning kick takes. */
const SPIN_FRAMES = 12;
/** A Comet Roll's ball rolls this far for each whole turn. */
const ROLL_ROUND = 2 * Math.PI * 34;

/** The fighter's pose `t` frames into what it is doing, its frame eased between steps, into
 * `out`. */
export function fighterPose(fighter: Fighter, t: number, out: Pose): Pose {
  switch (fighter.action) {
    case 'stand':
      return easePose(STANCE, BREATHE, (1 - Math.cos((t / 48) * 2 * Math.PI)) / 2, out);
    case 'walk': {
      // Forward, the shuffle plays as it is; back, the other way, a stride a step.
      const cycle = fighter.walking === 1 ? WALK_CYCLE : (WALK_CYCLE * 3.4) / 2.6;
      const phase = ((((fighter.walking === 1 ? t : -t) / cycle) % 1) + 1) % 1;
      const at = phase * 4;
      const i = Math.floor(at);
      return easePose(WALK[i % 4], WALK[(i + 1) % 4], smooth(at - i), out);
    }
    case 'crouch':
      return copyPose(CROUCH, out);
    case 'prejump':
      return along(
        [
          [0, STANCE],
          [PREJUMP, LOAD]
        ],
        t,
        out
      );
    case 'jump':
      return jumping(fighter, t, out);
    case 'land':
      // Low at once, held a moment, and rising, to stand as the landing ends.
      return along(
        [
          [0, LANDED],
          [1, LANDED],
          [LANDING, SQUAT]
        ],
        t,
        out
      );
    case 'throw':
      return thrown(fighter, t, out);
    case 'move':
      return moving(fighter, t, out);
  }
}

/** How far through a jump a body is, from leaving the floor, 0, over the top, 0.5, to coming back
 * down to the height it left, 1, by how fast it rises or falls at `t`, between its last two steps,
 * `frame` its latest. */
function through(vy: number, up: number, frame: number, t: number): number {
  const now = vy + GRAVITY * (frame - t);
  return Math.max(0, Math.min(1, (up - now) / (2 * up)));
}

/** In a jump: pushed off straight, the knees drawn up into a tuck over the top, and the legs
 * reaching down again to land; forward or back, a somersault, tucked sooner and for longer. */
function jumping(fighter: Fighter, t: number, out: Pose): Pose {
  const k = through(fighter.vy, JUMP_UP, fighter.frame, t);
  const flip = fighter.jumpWay !== 0;
  const tucked = flip ? 0.3 : 0.42;
  const opens = flip ? 0.76 : 0.6;
  if (k < tucked) easePose(PUSH, TUCK, smooth(k / tucked), out);
  else if (k < opens) copyPose(TUCK, out);
  else easePose(TUCK, FALL, smooth((k - opens) / (1 - opens)), out);
  if (flip) out.turn = -360 * fighter.jumpWay * smooth((k - 0.18) / (opens - 0.18));
  return out;
}

/** A grab's throw, along its path: the Turnstile Slam's lifted, swung once round and slammed down;
 * a throw's pulled in and heaved ahead; a back throw's lifted and carried over, behind. */
function thrown(fighter: Fighter, t: number, out: Pose): Pose {
  const path = fighter.move?.grab?.path ?? 'slam';
  const { frames, release } = THROWS[path];
  switch (path) {
    case 'slam':
      along(
        [
          [0, GRAB_REACH],
          [8, THROW_LIFT],
          [release - 6, THROW_LIFT],
          [release, THROW_SLAM, snap],
          [release + 6, THROW_SLAM],
          [frames, STANCE]
        ],
        t,
        out
      );
      out.spin = smooth((t - 8) / (release - 8));
      return out;
    case 'ahead':
      return along(
        [
          [0, GRAB_REACH],
          [5, THROW_PULL],
          [release - 3, THROW_PULL],
          [release, THROW_HEAVE, snap],
          [release + 6, THROW_HEAVE],
          [frames, STANCE]
        ],
        t,
        out
      );
    case 'behind':
      return along(
        [
          [0, GRAB_REACH],
          [4, THROW_LIFT],
          [release - 2, THROW_OVER],
          [release + 6, THROW_OVER],
          [frames, STANCE]
        ],
        t,
        out
      );
  }
}

/** A move under way. */
function moving(fighter: Fighter, t: number, out: Pose): Pose {
  const move = fighter.move;
  if (!move) return copyPose(STANCE, out);
  const normal = NORMALS[move.id] ?? AIR_NORMALS[move.id];
  if (normal) return along(normal, t, out);
  // A move that left the floor: once down, a crouch it rises from.
  if (fighter.landedAt !== undefined) {
    const landing = move.landing ?? LANDING;
    return along(
      [
        [0, LOW],
        [landing, STANCE]
      ],
      t - fighter.landedAt,
      out
    );
  }
  switch (move.id) {
    case 'dash':
      return along(
        [
          [0, STANCE],
          [2, SQUAT],
          [4, DASH, snap],
          [12, DASH],
          [18, STANCE]
        ],
        t,
        out
      );
    case 'backdash':
      return along(
        [
          [0, STANCE],
          [3, BACKDASH, snap],
          [10, BACKDASH],
          [22, STANCE]
        ],
        t,
        out
      );
    case 'palm-flare':
      return along(
        [
          [0, STANCE],
          [8, PALM_GATHER],
          [12, PALM_PUSH, snap],
          [26, PALM_PUSH],
          [44, STANCE]
        ],
        t,
        out
      );
    case 'grand-flare':
      return along(
        [
          [0, STANCE],
          [10, FLARE_GATHER],
          [14, FLARE_PUSH, snap],
          [47, FLARE_PUSH],
          [60, SQUAT],
          [77, STANCE]
        ],
        t,
        out
      );
    case 'updraft-fist':
      return uppercut(fighter, t, move, out);
    case 'recoil-kick':
      return leaping(
        fighter,
        t,
        [
          [0, STANCE],
          [4, SQUAT]
        ],
        KICK_UP,
        out
      );
    case 'crescent-flip':
      return flipping(fighter, t, move, out);
    case 'pinwheel-kick':
      return spinning(t, move, out);
    case 'pinwheel-storm':
      return storm(fighter, t, out);
    case 'shoulder-ram':
      return along(
        [
          [0, STANCE],
          [9, RAM_COIL],
          [12, RAM, snap],
          [23, RAM],
          [30, SQUAT],
          [41, STANCE]
        ],
        t,
        out
      );
    case 'hammer-heel': {
      const first = move.active[0];
      return along(
        [
          [0, STANCE],
          [first - 12, SQUAT],
          [first - 5, HEEL_UP],
          [first, HEEL_DOWN, snap],
          [first + 3, HEEL_DOWN],
          [first + 8, SQUAT],
          [move.frames, STANCE]
        ],
        t,
        out
      );
    }
    case 'turnstile-slam':
      return along(
        [
          [0, STANCE],
          [5, GRAB_REACH, snap],
          [9, GRAB_REACH],
          [34, STANCE]
        ],
        t,
        out
      );
    case 'throw':
    case 'back-throw':
      // Both hands out for the dummy, and back, slowly, where they took nothing.
      return along(
        [
          [0, STANCE],
          [4, GRAB_REACH, snap],
          [8, GRAB_REACH],
          [move.frames, STANCE]
        ],
        t,
        out
      );
    case 'quake-fist':
      return along(
        [
          [0, STANCE],
          [10, QUAKE_UP],
          [16, QUAKE_HIT, snap],
          [24, QUAKE_HIT],
          [40, STANCE]
        ],
        t,
        out
      );
    case 'comet-roll':
      return rolling(fighter, t, move, out);
    default:
      return copyPose(STANCE, out);
  }
}

/** A move that leaps: its keys on the floor, then its pose rising, and the tuck coming down. */
function leaping(fighter: Fighter, t: number, before: Key[], rising: Pose, out: Pose): Pose {
  const at = fighter.move!.leap!.at;
  if (t < at || !fighter.airborne) return along([...before, [at, rising, snap]], t, out);
  const k = Math.max(0, Math.min(1, (4 - fighter.vy) / 14));
  return easePose(rising, k < 0.5 ? TUCK : FALL, smooth(k), out);
}

/** An Updraft Fist: the fist drawn down by the knee in a crouch, then swung up past the chin as
 * the fighter leaves the floor, to straight up over its head by two frames later, so it goes down
 * and up and never out first; held straight up as it rises and over the top, then tucked as it
 * falls, and down. */
function uppercut(fighter: Fighter, t: number, move: Move, out: Pose): Pose {
  const at = move.leap!.at;
  if (t <= at + 2 || !fighter.airborne) {
    return along(
      [
        [0, STANCE],
        [1, DP_DROP],
        [Math.max(2, at - 1), DP_COCK],
        [at, DP_SWING, snap],
        [at + 2, UPPERCUT, snap]
      ],
      t,
      out
    );
  }
  const k = Math.max(0, Math.min(1, (-1 - fighter.vy) / 12));
  if (k < 0.5) return easePose(UPPERCUT, TUCK, smooth(k * 2), out);
  return easePose(TUCK, FALL, smooth(k * 2 - 1), out);
}

/** A Crescent Flip: the kick up and over, then the rest of a backflip before it lands. */
function flipping(fighter: Fighter, t: number, move: Move, out: Pose): Pose {
  const leap = move.leap!;
  if (t < leap.at || !fighter.airborne) {
    return along(
      [
        [0, STANCE],
        [leap.at - 1, LOW],
        [leap.at + 1, FLIP_KICK, snap]
      ],
      t,
      out
    );
  }
  const airtime = (2 * leap.up) / GRAVITY;
  const k = (t - leap.at) / airtime;
  easePose(FLIP_KICK, TUCK, smooth((k - 0.2) / 0.3), out);
  out.turn = 360 * smooth((k - 0.1) / 0.8);
  return out;
}

/** A Pinwheel Kick: a hop, the spin carried forward, and down. */
function spinning(t: number, move: Move, out: Pose): Pose {
  const [first, last] = move.active;
  if (t < first)
    return along(
      [
        [0, STANCE],
        [3, SQUAT],
        [first, SPIN, snap]
      ],
      t,
      out
    );
  if (t <= last + 2) {
    copyPose(SPIN, out);
    out.spin = ((t - first) / SPIN_FRAMES) % 1;
    return out;
  }
  return along(
    [
      [last + 2, TUCK],
      [last + 8, SQUAT],
      [move.frames, STANCE]
    ],
    t,
    out
  );
}

/** A Pinwheel Storm: a spin carried forward, then a rising spin. */
function storm(fighter: Fighter, t: number, out: Pose): Pose {
  if (t < 10)
    return along(
      [
        [0, STANCE],
        [6, FLARE_GATHER],
        [10, SPIN, snap]
      ],
      t,
      out
    );
  if (t < 40) {
    copyPose(SPIN, out);
    out.spin = ((t - 10) / 8) % 1;
    return out;
  }
  if (fighter.vy > -2) {
    copyPose(SPIN_RISE, out);
    out.spin = ((t - 40) / 8) % 1;
    return out;
  }
  return easePose(TUCK, FALL, smooth(-fighter.vy / 10), out);
}

/** A Comet Roll: tucked, then rolling as far as it goes, or bouncing back off what it struck. */
function rolling(fighter: Fighter, t: number, move: Move, out: Pose): Pose {
  const first = move.active[0];
  if (t < first)
    return along(
      [
        [0, STANCE],
        [first - 1, BALL]
      ],
      t,
      out
    );
  copyPose(BALL, out);
  if (fighter.airborne) {
    // Bouncing back off it: the ball turns back.
    out.turn = 40 * (t - first);
    return out;
  }
  const speed = move.run?.[first] ?? 0;
  const rolled = Math.min(t, move.active[1]) - first;
  out.turn = (-360 * rolled * speed) / ROLL_ROUND;
  if (t > move.active[1]) return easePose(BALL, STANCE, smooth((t - move.active[1]) / 14), out);
  return out;
}

/** Which part of the fighter strikes in each move, which its smear follows; a spin is a circle. */
export type Striker = 'nearFist' | 'farFist' | 'nearToe' | 'spin';

export const STRIKERS: Partial<Record<MoveId, Striker>> = {
  '5LP': 'nearFist',
  '5MP': 'farFist',
  '5HP': 'nearFist',
  '5LK': 'nearToe',
  '5MK': 'nearToe',
  '5HK': 'nearToe',
  '2LP': 'nearFist',
  '2MP': 'farFist',
  '2HP': 'nearFist',
  '2LK': 'nearToe',
  '2MK': 'nearToe',
  '2HK': 'nearToe',
  jLP: 'nearFist',
  jMP: 'farFist',
  jHP: 'nearFist',
  jLK: 'nearToe',
  jMK: 'nearToe',
  jHK: 'nearToe',
  'updraft-fist': 'nearFist',
  'recoil-kick': 'nearToe',
  'hammer-heel': 'nearToe',
  'crescent-flip': 'nearToe',
  'quake-fist': 'nearFist',
  'pinwheel-kick': 'spin',
  'pinwheel-storm': 'spin'
};

// The dummy: upright, arms hanging; its guard, crossed in front; reeling, thrown, down.
const D_STAND_S: PoseSpec = {
  y: 90,
  waist: 90,
  chest: 90,
  neck: 90,
  head: 90,
  near: { arm: [-80, -60], leg: { ankle: [12, 6] } },
  far: { arm: [-100, -70], leg: { ankle: [-14, 6] } }
};
const D_STAND = pose(D_STAND_S);
const D_SWAY = pose(over(D_STAND_S, { y: 89, chest: 88, near: { arm: [-78, -56] } }));
const D_CROUCH_S: PoseSpec = {
  y: 56,
  waist: 76,
  chest: 74,
  neck: 80,
  head: 88,
  near: { arm: [-40, -20], leg: { ankle: [24, 6] } },
  far: { arm: [-60, -30], leg: { ankle: [-22, 6] } }
};
const D_CROUCH = pose(D_CROUCH_S);
const D_SQUAT = pose(
  over(D_STAND_S, {
    y: 72,
    waist: 84,
    chest: 84,
    near: { leg: { ankle: [18, 6] } },
    far: { leg: { ankle: [-18, 6] } }
  })
);
const D_BLOCK = pose({
  x: -4,
  y: 86,
  waist: 96,
  chest: 100,
  neck: 96,
  head: 88,
  near: { arm: { fist: [26, 168], up: true }, leg: { ankle: [18, 6] } },
  far: { arm: { fist: [22, 152], up: true }, leg: { ankle: [-24, 6] } }
});
const D_BLOCK_LOW = pose({
  x: -4,
  y: 54,
  waist: 82,
  chest: 84,
  neck: 84,
  head: 88,
  near: { arm: { fist: [32, 118], up: true }, leg: { ankle: [26, 6] } },
  far: { arm: { fist: [26, 106], up: true }, leg: { ankle: [-22, 6] } }
});
const D_HIT = pose({
  x: -6,
  y: 88,
  waist: 104,
  chest: 112,
  neck: 116,
  head: 120,
  near: { arm: [-120, -100], leg: { ankle: [14, 6] } },
  far: { arm: [-140, -110], leg: { ankle: [-18, 6] } }
});
const D_HIT_GUT = pose({
  x: 4,
  y: 84,
  waist: 70,
  chest: 54,
  neck: 50,
  head: 60,
  near: { arm: [-60, -30], leg: { ankle: [16, 6] } },
  far: { arm: [-80, -40], leg: { ankle: [-20, 6] } }
});
const D_HIT_LOW = pose({
  x: -4,
  y: 54,
  waist: 96,
  chest: 104,
  neck: 110,
  head: 116,
  near: { arm: [-120, -100], leg: { ankle: [24, 6] } },
  far: { arm: [-140, -110], leg: { ankle: [-22, 6] } }
});
const D_AIR = pose({
  y: 40,
  waist: 122,
  chest: 130,
  neck: 136,
  head: 140,
  near: { arm: [100, 130], leg: [-40, -30, -10] },
  far: { arm: [120, 150], leg: [-60, -50, -20] }
});
// The dummy's jump, as the fighter's: loaded low, pushed off straight, its knees up over the top,
// its legs reaching down, and landed low.
const D_LOAD = pose(
  over(D_STAND_S, {
    y: 64,
    waist: 80,
    chest: 82,
    near: { arm: [-70, -40], leg: { ankle: [20, 6] } },
    far: { arm: [-90, -55], leg: { ankle: [-20, 6] } }
  })
);
const D_PUSH = pose({
  y: 98,
  waist: 92,
  chest: 92,
  neck: 90,
  head: 90,
  near: { arm: [-20, 20], leg: [-88, -95, -66] },
  far: { arm: [-40, 0], leg: [-98, -104, -80] }
});
const D_JUMP = pose({
  y: 74,
  waist: 86,
  chest: 86,
  neck: 88,
  head: 90,
  near: { arm: [-40, 0], leg: [0, -110, -40] },
  far: { arm: [-60, -10], leg: [-30, -120, -60] }
});
const D_FALL = pose({
  y: 90,
  waist: 90,
  chest: 90,
  neck: 90,
  head: 90,
  near: { arm: [-55, -30], leg: [-70, -98, -30] },
  far: { arm: [-75, -45], leg: [-108, -88, -24] }
});
const D_LANDED = pose(
  over(D_STAND_S, {
    y: 62,
    waist: 80,
    chest: 82,
    near: { arm: [-60, -30], leg: { ankle: [22, 6] } },
    far: { arm: [-80, -45], leg: { ankle: [-22, 6] } }
  })
);
const D_DOWN = pose({
  y: 10,
  waist: 176,
  chest: 178,
  neck: 180,
  head: 182,
  near: { arm: [150, 170], leg: [-4, -2, 60] },
  far: { arm: [170, 175], leg: [6, 2, 70] }
});
const D_HELD = pose({
  y: 80,
  waist: 120,
  chest: 130,
  neck: 140,
  head: 150,
  near: { arm: [170, 160], leg: [-60, -70, -20] },
  far: { arm: [160, 150], leg: [-80, -90, -30] }
});

/** The dummy's pose `t` frames into what it is doing, into `out`. */
export function dummyPose(dummy: Dummy, t: number, out: Pose): Pose {
  switch (dummy.action) {
    case 'stand':
      return easePose(D_STAND, D_SWAY, (1 - Math.cos((t / 64) * 2 * Math.PI)) / 2, out);
    case 'crouch':
      return copyPose(D_CROUCH, out);
    case 'prejump':
      return along(
        [
          [0, D_STAND],
          [4, D_LOAD]
        ],
        t,
        out
      );
    case 'jump': {
      const k = through(dummy.vy, DUMMY_UP, dummy.frame, t);
      if (k < 0.4) return easePose(D_PUSH, D_JUMP, smooth(k / 0.4), out);
      if (k < 0.62) return copyPose(D_JUMP, out);
      return easePose(D_JUMP, D_FALL, smooth((k - 0.62) / 0.38), out);
    }
    case 'land':
      return along(
        [
          [0, D_LANDED],
          [1, D_LANDED],
          [DUMMY_LANDING, D_SQUAT]
        ],
        t,
        out
      );
    case 'block':
      return copyPose(dummy.low ? D_BLOCK_LOW : D_BLOCK, out);
    case 'hit': {
      // Struck back, held there, and easing back up as the hitstun runs out.
      const reel = dummy.low ? D_HIT_LOW : dummy.weight >= 2 ? D_HIT_GUT : D_HIT;
      const back = dummy.low ? D_CROUCH : D_STAND;
      const all = Math.max(2, t + dummy.stun);
      return along(
        [
          [0, reel],
          [all * 0.45, reel],
          [all, back]
        ],
        t,
        out
      );
    }
    case 'air': {
      // Thrown back as it rises, and tipping onto its back as it comes down.
      copyPose(D_AIR, out);
      out.turn = Math.max(0, Math.min(60, (12 - dummy.vy) * 3));
      return out;
    }
    case 'down':
      return copyPose(D_DOWN, out);
    case 'getup':
      return along(
        [
          [0, D_DOWN],
          [GETUP_FRAMES * 0.6, D_CROUCH],
          [GETUP_FRAMES, D_STAND]
        ],
        t,
        out
      );
    case 'held': {
      // Held for a throw ahead, rocked back, about to be heaved; otherwise lifted, spun round in
      // the Turnstile Slam, or turned over as it is swung over the fighter's head in a back throw.
      if (dummy.heldBy === 'ahead') return copyPose(D_HIT, out);
      copyPose(D_HELD, out);
      out.spin = dummy.turn;
      out.turn = 180 * dummy.over;
      return out;
    }
  }
}
