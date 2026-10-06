// The fighting-game test's moves (docs/plan.md, The fighting-game test): every normal and special
// the fighter has, with its frame data as fighting games give it, in whole frames at 60 a second.
// A move's frames count from 1, its first; its startup is the frame its first hit strikes on,
// counting that frame, and it can act again after its last. Each hit says where it strikes, a
// hitbox given for a fighter facing right from where it stands (see boxes.ts), on which frames,
// and what it does: the damage, the frames of hitstun or blockstun, how far it pushes the dummy
// back, where it must be blocked, and the frames both hold still. A special's strength, from the
// heaviest button that ended its motion, changes how fast, how high or how far it goes.
//
// Distances are in the stage's units, which the fighter stands about 195 of tall, and speeds in
// units a frame. A move moves the fighter one of three ways: along the floor by a speed for each
// frame (`run`), through a height for each frame (`lift`), or in a leap that gravity brings down
// (`leap`), after which it recovers for `landing` frames.

import { box, type Box } from './boxes';

/** How fast a leap or a jump comes down, in units a frame, each frame. */
export const GRAVITY = 0.9;

export type Strength = 'L' | 'M' | 'H';
export const STRENGTHS: readonly Strength[] = ['L', 'M', 'H'];

/** A punch or a kick. */
export type Button = 'P' | 'K';

/** Where an attack must be blocked: a mid either way, an overhead standing, a low crouching. */
export type Level = 'mid' | 'overhead' | 'low';

/** A normal, by where it is done, standing (5), crouching (2) or jumping (j), its strength and its
 * button, as players write them: 5LP, 2MK, jHP. */
export type NormalId = `${'5' | '2' | 'j'}${Strength}${Button}`;

/** The specials, the supers among them; the move list (move-list.ts) says which command does
 * each. */
export const SPECIAL_IDS = [
  'palm-flare',
  'updraft-fist',
  'pinwheel-kick',
  'recoil-kick',
  'shoulder-ram',
  'hammer-heel',
  'grand-flare',
  'pinwheel-storm',
  'turnstile-slam',
  'quake-fist',
  'comet-roll',
  'crescent-flip'
] as const;
export type SpecialId = (typeof SPECIAL_IDS)[number];

export type MoveId = NormalId | SpecialId | 'dash' | 'backdash' | 'throw' | 'back-throw';

/** What a hit does to the dummy, and when it strikes. */
export interface Hit {
  /** The move's frames it strikes on, first and last. */
  from: number;
  to: number;
  box: Box;
  damage: number;
  /** Frames the dummy is held, hit and blocked. */
  hitstun: number;
  blockstun: number;
  /** How far the dummy slides back, hit or blocked. */
  push: number;
  level: Level;
  /** Frames both hold still on a hit, two fewer on a block. */
  stop: number;
  /** Throws the dummy up, at these speeds up and away, to be knocked down where it lands. */
  launch?: { up: number; away: number };
  /** Takes the dummy's feet from under it, to be knocked down. */
  sweep?: boolean;
}

/** A leap: on frame `at` the fighter leaves the ground at these speeds, up and forward, and
 * gravity brings it down. */
export interface Leap {
  at: number;
  up: number;
  forward: number;
}

/** Something a move throws out on frame `at`, from `x` ahead of the fighter and `y` up, which
 * goes `speed` a frame for `frames` frames, or until it strikes. */
export interface Shot {
  at: number;
  kind: 'flare' | 'wave';
  x: number;
  y: number;
  speed: number;
  frames: number;
  /** Its hit, with its box given around where the shot is. */
  hit: Hit;
}

/** How a grab throws the dummy it takes: swung round and slammed down ahead, the Turnstile Slam's;
 * tossed ahead, a throw's; or swung over the fighter's head to land behind it, a back throw's. */
export type ThrowPath = 'slam' | 'ahead' | 'behind';

/** A grab: on frames `from` to `to` it takes the dummy within `reach` ahead of the fighter's
 * front, standing or crouching free, and throws it along `path` for `damage`. */
export interface Grab {
  from: number;
  to: number;
  reach: number;
  damage: number;
  path: ThrowPath;
}

export interface Move {
  id: MoveId;
  kind: 'normal' | 'special' | 'super' | 'dash' | 'throw';
  strength: Strength;
  /** How long it lasts, its last frame; a move that leaps lasts until it lands, then `landing`
   * frames. */
  frames: number;
  /** Its first and last striking frames, which its smear follows. */
  active: readonly [number, number];
  hits: readonly Hit[];
  /** A special cancels it up to this frame, from its first active one: a normal's only. */
  cancel?: number;
  /** Speed forward along the floor on each frame, from the first. */
  run?: readonly number[];
  /** Height above the floor on each frame, from the first. */
  lift?: readonly number[];
  leap?: Leap;
  /** Frames it recovers for once it lands from its leap. */
  landing?: number;
  shot?: Shot;
  grab?: Grab;
  /** Bounces back off what it strikes, blocked or not, in a leap of these speeds. */
  bounce?: { up: number; back: number };
  /** Stops moving where it strikes. */
  stops?: boolean;
  /** A jumping normal, done in a jump, which goes on once it ends. */
  air?: boolean;
}

/** How long a throw lasts once the fighter has the dummy, by its path, and the frame it lets go
 * on: slams it down, or tosses it, ahead or behind. */
export const THROWS: Readonly<Record<ThrowPath, { frames: number; release: number }>> = {
  slam: { frames: 58, release: 40 },
  ahead: { frames: 34, release: 16 },
  behind: { frames: 40, release: 22 }
};
/** How far ahead the fighter holds the dummy it swings round in the Turnstile Slam. */
export const HELD_AHEAD = 54;

/** Frames a jumping normal goes on recovering after it strikes, still in the air. */
const AIR_RECOVERY = 6;

/** A normal's hit, striking from its startup for `active` frames. */
interface NormalData {
  startup: number;
  active: number;
  recovery: number;
  box: Box;
  damage: number;
  hitstun: number;
  blockstun: number;
  push: number;
  stop: number;
  level?: Level;
  launch?: Hit['launch'];
  sweep?: boolean;
}

/** The normals: standing, crouching and jumping, each light, medium and heavy, punch and kick.
 * The standing ones reach far enough down to strike a crouching dummy; the crouching kicks are
 * lows, and every jumping normal an overhead. */
const NORMALS: Record<NormalId, NormalData> = {
  '5LP': n(4, 3, 7, box(26, 90, 104, 140), 30, 14, 11, 14, 7),
  '5MP': n(6, 3, 11, box(26, 104, 100, 136), 60, 18, 15, 18, 9),
  '5HP': n(9, 4, 18, box(30, 116, 96, 140), 90, 22, 18, 26, 11),
  '5LK': n(5, 3, 9, box(24, 92, 52, 92), 30, 14, 11, 14, 7),
  '5MK': n(8, 3, 15, box(28, 112, 84, 122), 70, 19, 15, 20, 9),
  '5HK': n(11, 4, 20, box(30, 122, 104, 166), 100, 23, 19, 28, 11),
  '2LP': n(4, 2, 8, box(26, 88, 72, 100), 30, 13, 10, 12, 7),
  '2MP': n(6, 3, 12, box(26, 100, 74, 104), 60, 17, 14, 16, 9),
  '2HP': n(7, 5, 22, box(14, 74, 96, 200), 90, 22, 18, 18, 11),
  '2LK': n(5, 2, 9, box(26, 96, 2, 30), 25, 13, 10, 12, 7, { level: 'low' }),
  '2MK': n(8, 3, 16, box(30, 120, 2, 28), 60, 18, 14, 18, 9, { level: 'low' }),
  '2HK': n(9, 3, 24, box(30, 132, 0, 26), 90, 24, 16, 24, 11, { level: 'low', sweep: true }),
  jLP: n(4, 8, 0, box(18, 74, 30, 76), 40, 14, 11, 10, 7, { level: 'overhead' }),
  jMP: n(6, 6, 0, box(20, 84, 24, 72), 70, 18, 15, 12, 9, { level: 'overhead' }),
  jHP: n(8, 6, 0, box(16, 90, 4, 62), 100, 22, 18, 14, 11, { level: 'overhead' }),
  jLK: n(4, 10, 0, box(12, 66, 18, 58), 40, 14, 11, 10, 7, { level: 'overhead' }),
  jMK: n(6, 7, 0, box(18, 90, 0, 44), 70, 18, 15, 12, 9, { level: 'overhead' }),
  jHK: n(9, 6, 0, box(14, 100, -12, 40), 100, 22, 18, 14, 11, { level: 'overhead' })
};

function n(
  startup: number,
  active: number,
  recovery: number,
  shape: Box,
  damage: number,
  hitstun: number,
  blockstun: number,
  push: number,
  stop: number,
  extra: Pick<NormalData, 'level' | 'launch' | 'sweep'> = {}
): NormalData {
  return {
    startup,
    active,
    recovery,
    box: shape,
    damage,
    hitstun,
    blockstun,
    push,
    stop,
    ...extra
  };
}

function normalMove(id: NormalId): Move {
  const data = NORMALS[id];
  const air = id[0] === 'j';
  const last = data.startup + data.active - 1;
  const hit: Hit = {
    from: data.startup,
    to: last,
    box: data.box,
    damage: data.damage,
    hitstun: data.hitstun,
    blockstun: data.blockstun,
    push: data.push,
    level: data.level ?? 'mid',
    stop: data.stop,
    ...(data.launch ? { launch: data.launch } : {}),
    ...(data.sweep ? { sweep: true } : {})
  };
  return {
    id,
    kind: 'normal',
    strength: id[1] as Strength,
    frames: last + (air ? AIR_RECOVERY : data.recovery),
    active: [data.startup, last],
    hits: [hit],
    ...(air ? { air: true } : { cancel: last + 4 })
  };
}

/** By strength, light, medium and heavy. */
type ByStrength<T> = Record<Strength, T>;

const by = <T>(l: T, m: T, h: T): ByStrength<T> => ({ L: l, M: m, H: h });

/** Frames of speed `speed`, `count` of them. */
const steady = (count: number, speed: number): number[] => new Array<number>(count).fill(speed);

/** A height that rises to `top` over `rise` frames, holds for `hold` and comes down over `fall`,
 * eased in and out, after `before` frames on the floor. */
function arc(before: number, rise: number, hold: number, fall: number, top: number): number[] {
  const ease = (k: number) => (1 - Math.cos(Math.PI * k)) / 2;
  return [
    ...steady(before, 0),
    ...Array.from({ length: rise }, (_, i) => top * ease((i + 1) / rise)),
    ...steady(hold, top),
    ...Array.from({ length: fall }, (_, i) => top * ease(1 - (i + 1) / fall))
  ];
}

/** A run of hits, one every `every` frames from `first`, each striking for `length` frames. */
function hitsEvery(
  count: number,
  first: number,
  every: number,
  length: number,
  hit: Omit<Hit, 'from' | 'to'>
): Hit[] {
  return Array.from({ length: count }, (_, i) => ({
    ...hit,
    from: first + i * every,
    to: first + i * every + length - 1
  }));
}

function special(id: SpecialId, s: Strength): Move {
  const kind = id === 'grand-flare' || id === 'pinwheel-storm' ? 'super' : 'special';
  const base = { id, kind, strength: s } as const;
  switch (id) {
    case 'palm-flare': {
      // Energy from both palms, thrown on frame 12; the move recovers while it flies.
      const hit: Hit = {
        from: 1,
        to: 1,
        box: box(-22, 22, -20, 20),
        damage: 60,
        hitstun: 20,
        blockstun: 18,
        push: 18,
        level: 'mid',
        stop: 9
      };
      return {
        ...base,
        frames: 44,
        active: [12, 12],
        hits: [],
        shot: { at: 12, kind: 'flare', x: 100, y: 122, speed: by(4.4, 6, 7.6)[s], frames: 240, hit }
      };
    }
    case 'updraft-fist': {
      // A lunge, then rising from the floor, fist first, to a little higher than a jump, higher
      // the heavier, its fist reaching well ahead of the fighter as it goes up.
      const startup = by(3, 4, 5)[s];
      const reach = by(6, 8, 10)[s];
      return {
        ...base,
        frames: startup + 40,
        active: [startup, startup + reach],
        run: steady(startup - 1, by(5, 5.5, 6)[s]),
        hits: [
          {
            from: startup,
            to: startup + reach,
            box: box(0, 92, 20, 232),
            damage: by(100, 120, 140)[s],
            hitstun: 30,
            blockstun: 20,
            push: 10,
            level: 'mid',
            stop: 11,
            launch: { up: by(12, 13, 14)[s], away: 2 }
          }
        ],
        leap: { at: startup, up: by(18.15, 18.4, 18.65)[s], forward: by(1.8, 2.1, 2.4)[s] },
        landing: 14
      };
    }
    case 'pinwheel-kick': {
      // A hop, then a spin carried forward a little off the floor, a hit every 6 frames, the last
      // pushing hardest; then down, and a moment to recover.
      const spin = by(14, 20, 26)[s];
      const hits = by(2, 3, 4)[s];
      const speed = by(4.4, 4.8, 5.4)[s];
      const lift = arc(3, 6, spin, 6, 34);
      const each: Omit<Hit, 'from' | 'to'> = {
        box: box(-44, 56, 56, 112),
        damage: 40,
        hitstun: 18,
        blockstun: 14,
        push: 6,
        level: 'mid',
        stop: 7
      };
      const strikes = hitsEvery(hits, 10, 6, 4, each);
      strikes[strikes.length - 1] = { ...strikes[strikes.length - 1], hitstun: 22, push: 28 };
      return {
        ...base,
        frames: lift.length + 12,
        active: [10, 9 + spin],
        hits: strikes,
        run: [...steady(3, 0), ...steady(lift.length - 3, speed)],
        lift
      };
    }
    case 'recoil-kick':
      // A hop back with a kick rising in front, against a jump or a dummy too close.
      return {
        ...base,
        frames: 40,
        active: [6, 16],
        hits: [
          {
            from: 6,
            to: 16,
            box: box(16, 90, 92, 196),
            damage: 90,
            hitstun: 26,
            blockstun: 18,
            push: 12,
            level: 'mid',
            stop: 10,
            launch: { up: 11, away: 2 }
          }
        ],
        leap: { at: 5, up: by(10, 11.5, 13)[s], forward: by(-2, -2.7, -3.4)[s] },
        landing: 10
      };
    case 'shoulder-ram': {
      // Wound back for 11 frames, then a lunge of 12, stopping where it strikes.
      const speed = by(9, 12.5, 16)[s];
      return {
        ...base,
        frames: 41,
        active: [12, 23],
        hits: [
          {
            from: 12,
            to: 23,
            box: box(6, 58, 60, 150),
            damage: 110,
            hitstun: 24,
            blockstun: 18,
            push: 40,
            level: 'mid',
            stop: 11
          }
        ],
        run: [...steady(3, 0), ...steady(6, -0.6), ...steady(2, 0), ...steady(12, speed), 3, 2, 1],
        stops: true
      };
    }
    case 'hammer-heel': {
      // A hop forward, the heel brought down at its end: an overhead, later the heavier.
      const startup = by(18, 20, 22)[s];
      const hop = arc(startup - 12, 7, 0, 7, 40);
      return {
        ...base,
        frames: startup + 20,
        active: [startup, startup + 3],
        hits: [
          {
            from: startup,
            to: startup + 3,
            box: box(24, 94, 70, 190),
            damage: 100,
            hitstun: 22,
            blockstun: 16,
            push: 16,
            level: 'overhead',
            stop: 11
          }
        ],
        run: [...steady(startup - 12, 0), ...steady(14, by(2.8, 4.6, 6.4)[s])],
        lift: hop
      };
    }
    case 'grand-flare':
      // A super: gathered for 13 frames, then a blast to the wall, striking every 5 frames, its
      // last hit throwing the dummy up.
      return {
        ...base,
        frames: 77,
        active: [14, 47],
        hits: hitsEvery(7, 14, 5, 2, {
          box: box(56, 1000, 90, 146),
          damage: 30,
          hitstun: 16,
          blockstun: 12,
          push: 3,
          level: 'mid',
          stop: 4
        }).map((hit, i) =>
          i === 6 ? { ...hit, push: 30, stop: 14, launch: { up: 12, away: 3 } } : hit
        )
      };
    case 'pinwheel-storm':
      // A super: a spin carried forward with a hit every 6 frames, then a rising spin that throws
      // the dummy up.
      return {
        ...base,
        frames: 90,
        active: [10, 48],
        hits: [
          ...hitsEvery(5, 10, 6, 3, {
            box: box(-48, 60, 48, 120),
            damage: 30,
            hitstun: 16,
            blockstun: 12,
            push: 3,
            level: 'mid',
            stop: 4
          }),
          {
            from: 41,
            to: 48,
            box: box(0, 64, 70, 200),
            damage: 80,
            hitstun: 30,
            blockstun: 18,
            push: 20,
            level: 'mid',
            stop: 14,
            launch: { up: 14, away: 3 }
          }
        ],
        run: [...steady(9, 0), ...steady(30, 7)],
        lift: arc(9, 4, 26, 0, 30),
        leap: { at: 40, up: 15, forward: 1.2 },
        landing: 18
      };
    case 'turnstile-slam':
      // A grab: the light one reaches furthest, the heavy one slams hardest.
      return {
        ...base,
        frames: 34,
        active: [5, 6],
        hits: [],
        grab: {
          from: 5,
          to: 6,
          reach: by(72, 62, 54)[s],
          damage: by(120, 140, 160)[s],
          path: 'slam'
        }
      };
    case 'quake-fist': {
      // A punch to the floor on frame 16, whose shockwave runs out along it: a low.
      const hit: Hit = {
        from: 1,
        to: 1,
        box: box(-24, 24, 0, 36),
        damage: 70,
        hitstun: 22,
        blockstun: 16,
        push: 16,
        level: 'low',
        stop: 9
      };
      return {
        ...base,
        frames: 40,
        active: [16, 16],
        hits: [],
        shot: { at: 16, kind: 'wave', x: 44, y: 0, speed: 7, frames: by(30, 43, 56)[s], hit }
      };
    }
    case 'comet-roll': {
      // Tucked for 7 frames, then a roll along the floor, which bounces off what it strikes.
      const roll = by(20, 22, 24)[s];
      return {
        ...base,
        frames: 7 + roll + 14,
        active: [8, 7 + roll],
        hits: [
          {
            from: 8,
            to: 7 + roll,
            box: box(-28, 32, 2, 66),
            damage: 90,
            hitstun: 20,
            blockstun: 16,
            push: 22,
            level: 'mid',
            stop: 10
          }
        ],
        run: [...steady(7, 0), ...steady(roll, by(8.5, 10.5, 12.5)[s]), 4, 2, 1],
        bounce: { up: 9, back: 3.2 },
        landing: 10
      };
    }
    case 'crescent-flip': {
      // A backflip kick against jumps, higher the heavier.
      const startup = by(3, 4, 5)[s];
      return {
        ...base,
        frames: startup + 50,
        active: [startup + 1, startup + 9],
        hits: [
          {
            from: startup + 1,
            to: startup + 9,
            box: box(0, 72, 70, 206),
            damage: by(100, 120, 140)[s],
            hitstun: 30,
            blockstun: 20,
            push: 10,
            level: 'mid',
            stop: 11,
            launch: { up: 14, away: 2.5 }
          }
        ],
        leap: { at: startup, up: by(13, 14.6, 16.2)[s], forward: -0.8 },
        landing: 16
      };
    }
  }
}

/** The dash, 66, and the back-dash, 44, a small hop. */
const DASH: Move = {
  id: 'dash',
  kind: 'dash',
  strength: 'L',
  frames: 18,
  active: [3, 14],
  hits: [],
  run: [0, 0, 8, 12, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 0, 0, 0]
};

const BACKDASH: Move = {
  id: 'backdash',
  kind: 'dash',
  strength: 'L',
  frames: 22,
  active: [2, 14],
  hits: [],
  run: [0, -8, -11, -11, -10, -9, -8, -7, -6, -5, -4, -3, -2, -1, 0, 0, 0, 0, 0, 0, 0, 0],
  lift: [0, 4, 8, 10, 11, 10, 8, 5, 2]
};

/** A throw, light punch and light kick together: a grab of 5 frames' startup and 3 active, close
 * in, which takes a dummy standing or crouching free and tosses it ahead, or held back, over the
 * fighter's head to land behind; one that takes nothing leaves the fighter open as it recovers.
 * The dummy cannot block it. */
const THROW_GRAB: Grab = { from: 5, to: 7, reach: 40, damage: 120, path: 'ahead' };
const THROW: Move = {
  id: 'throw',
  kind: 'throw',
  strength: 'L',
  frames: 30,
  active: [5, 7],
  hits: [],
  grab: THROW_GRAB
};

const BACK_THROW: Move = { ...THROW, id: 'back-throw', grab: { ...THROW_GRAB, path: 'behind' } };

const NORMAL_MOVES = Object.fromEntries(
  (Object.keys(NORMALS) as NormalId[]).map((id) => [id, normalMove(id)])
) as Record<NormalId, Move>;

const SPECIAL_MOVES = Object.fromEntries(
  SPECIAL_IDS.map((id) => [id, by(special(id, 'L'), special(id, 'M'), special(id, 'H'))])
) as Record<SpecialId, ByStrength<Move>>;

/** A move, by its id and, for a special, its strength. */
export function moveOf(id: MoveId, strength: Strength = 'L'): Move {
  if (id === 'dash') return DASH;
  if (id === 'backdash') return BACKDASH;
  if (id === 'throw') return THROW;
  if (id === 'back-throw') return BACK_THROW;
  if (id in NORMAL_MOVES) return NORMAL_MOVES[id as NormalId];
  return SPECIAL_MOVES[id as SpecialId][strength];
}

/** Whether a move is a special or a super. */
export function isSpecial(id: MoveId): id is SpecialId {
  return id in SPECIAL_MOVES;
}

/** Every normal's id. */
export const NORMAL_IDS = Object.keys(NORMALS) as NormalId[];
