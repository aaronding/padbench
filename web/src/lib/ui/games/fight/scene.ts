// The fighting-game test's scene (docs/plan.md, The fighting-game test): each frame as drawn, from
// the game's state alone. The stage is copied under it; then, in the stage's units with y up from
// the floor, the shadows and the dust, the dummy and the fighter, each posed for what it is doing
// and how far into it, eased from its last pose for a few frames as it starts something new; the
// smear a fast strike leaves, the shots, the Grand Flare's blast, and the sparks over everything.
// Bodies and shots are drawn between the game's last two steps, and held where a hit holds them.

import type { Dummy } from '$lib/model/fight/dummy';
import type { Fighter } from '$lib/model/fight/fighter';
import type { FightGame } from '$lib/model/fight/game';
import type { Move } from '$lib/model/fight/moves';
import { drawDummy } from './dummy-art';
import {
  drawAura,
  drawBlast,
  drawBurst,
  drawDust,
  drawShadow,
  drawShot,
  drawSmear,
  drawSpin
} from './effects';
import { drawFighter } from './fighter-art';
import { dummyPose, fighterPose, STRIKERS } from './poses';
import {
  copyPose,
  easePose,
  nearest,
  newJoints,
  newPose,
  smooth,
  solve,
  type Joints,
  type Pose
} from './rig';
import { FLOOR_Y, VIEW, WORLD_SCALE } from './stage';
import type { FightView } from './view';

/** Frames a body eases from what it was doing into what it starts; into a landing, none, since a
 * landing's weight comes at once. */
const BLEND = 3;
/** Where the light comes from, in the stage: above, from the left. */
const LIGHT = { x: -1.6, y: 1.9 } as const;
/** How far ahead of the fighter and up the Grand Flare leaves its palms. */
const BLAST = { x: 104, y: 118 } as const;
const TAU = 2 * Math.PI;

/** A body's pose as drawn, and what it eases from when it starts something new. */
class Posed {
  readonly drawn = newPose();
  readonly target = newPose();
  readonly from = newPose();
  readonly joints: Joints = newJoints();
  #since = -Infinity;
  #action: string | undefined;
  #move: Move | undefined;

  /** Eases from the last pose drawn into `target` over BLEND frames from when the action or the
   * move changed, at `now` frames. A turn or a spin eases the shorter way round, so a body a whole
   * somersault round, upright again, is not turned back. */
  settle(action: string, move: Move | undefined, now: number): void {
    if (action !== this.#action || move !== this.#move) {
      copyPose(this.drawn, this.from);
      this.#since = this.#action === undefined ? -Infinity : now;
      this.#action = action;
      this.#move = move;
    }
    const k = action === 'land' ? 1 : (now - this.#since) / BLEND;
    if (k < 1) {
      this.from.turn = this.target.turn + nearest(this.from.turn - this.target.turn, 360);
      this.from.spin = this.target.spin + nearest(this.from.spin - this.target.spin, 1);
      easePose(this.from, this.target, smooth(k), this.drawn);
    } else {
      copyPose(this.target, this.drawn);
    }
    solve(this.drawn, this.joints);
  }
}

/** How wide a body is drawn across, from how far round it has spun: side on at the start, edge
 * on a quarter round, and facing back half round. */
function across(pose: Pose): number {
  if (pose.spin === 0) return 1;
  const turn = Math.cos(pose.spin * TAU);
  return Math.sign(turn || 1) * Math.max(0.14, Math.abs(turn));
}

export class FightScene {
  readonly #view: FightView;
  readonly #fighter = new Posed();
  readonly #dummy = new Posed();
  /** The fighter's pose a frame and two before, for its smear, and the points the smear runs
   * through, oldest first. */
  readonly #earlier = newPose();
  readonly #earlierJoints = newJoints();
  readonly #smear = [
    { x: 0, y: 0 },
    { x: 0, y: 0 },
    { x: 0, y: 0 }
  ];
  readonly #light = { x: 0, y: 0 };

  constructor(view: FightView) {
    this.#view = view;
  }

  /** Draws `game`, `between` of the way from its last step to its next, with smears and dust
   * left out and the sparks small where `reduced`. */
  draw(game: FightGame, between: number, reduced: boolean): void {
    const { ctx, scale, stage } = this.#view;
    const k = game.still ? 1 : between;
    const now = game.frame - 1 + k;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(stage, 0, 0);
    const world = scale * WORLD_SCALE;
    ctx.setTransform(world, 0, 0, -world, (VIEW.width / 2) * scale, FLOOR_Y * scale);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const { fighter, dummy } = game;
    const fx = fighter.px + (fighter.x - fighter.px) * k;
    const fy = fighter.py + (fighter.y - fighter.py) * k;
    const dx = dummy.px + (dummy.x - dummy.px) * k;
    const dy = dummy.py + (dummy.y - dummy.py) * k;
    drawShadow(ctx, fx, fy);
    drawShadow(ctx, dx, dy);
    for (const effect of game.effects) if (effect.alive) drawDust(ctx, effect, reduced);

    // Each body's frame drawn: held where a hit holds it, otherwise between its last two.
    const ft = game.still ? fighter.frame : fighter.frame - 1 + between;
    const dt = game.still ? dummy.frame : dummy.frame - 1 + between;
    fighterPose(fighter, ft, this.#fighter.target);
    this.#fighter.settle(fighter.action, fighter.move, now);
    dummyPose(dummy, dt, this.#dummy.target);
    this.#dummy.settle(dummy.action, undefined, now);

    // A held dummy passes in front of the fighter as the throw swings it round.
    const front = dummy.action === 'held' && dummy.turn > 0.1 && dummy.turn < 0.5;
    if (!front) this.#drawDummy(ctx, game, dummy, dx, dy);
    this.#drawFighter(ctx, fighter, fx, fy, ft, now, reduced);
    if (front) this.#drawDummy(ctx, game, dummy, dx, dy);

    for (const shot of game.shots) {
      if (shot.alive) drawShot(ctx, shot, shot.px + (shot.x - shot.px) * k, shot.age + k, reduced);
    }
    const move = fighter.move;
    if (fighter.action === 'move' && move?.id === 'grand-flare') {
      const [first, last] = move.active;
      if (ft >= first && ft <= last + 1) {
        const x = fx + fighter.facing * BLAST.x;
        drawBlast(ctx, x, fy + BLAST.y, fighter.facing, ft - first, last - first + 1, reduced);
      }
    }
    for (const effect of game.effects) if (effect.alive) drawBurst(ctx, effect, reduced);
  }

  #drawDummy(
    ctx: CanvasRenderingContext2D,
    game: FightGame,
    dummy: Dummy,
    x: number,
    y: number
  ): void {
    const posed = this.#dummy;
    // Struck and held still by the hit, it shakes.
    const reeling = dummy.action === 'hit' || dummy.action === 'block' || dummy.action === 'air';
    const shake =
      game.still && reeling ? (game.frame % 2 === 0 ? 1 : -1) * (1.5 + dummy.weight) : 0;
    const wide = across(posed.drawn);
    ctx.save();
    ctx.translate(x + shake, y);
    ctx.scale(dummy.facing * wide, 1);
    this.#light.x = LIGHT.x * dummy.facing * Math.sign(wide);
    this.#light.y = LIGHT.y;
    drawDummy(ctx, posed.drawn, posed.joints, this.#light);
    ctx.restore();
  }

  #drawFighter(
    ctx: CanvasRenderingContext2D,
    fighter: Fighter,
    x: number,
    y: number,
    t: number,
    now: number,
    reduced: boolean
  ): void {
    const posed = this.#fighter;
    const wide = across(posed.drawn);
    const facing = fighter.facing * Math.sign(wide);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(fighter.facing * wide, 1);
    this.#light.x = LIGHT.x * facing;
    this.#light.y = LIGHT.y;
    const move = fighter.action === 'move' ? fighter.move : undefined;
    if (move?.kind === 'super' && t < move.active[0]) {
      drawAura(ctx, smooth(t / move.active[0]), now);
    }
    drawFighter(ctx, posed.drawn, posed.joints, this.#light);
    if (move && !reduced && t >= move.active[0] && t <= move.active[1] + 1) {
      this.#drawSmear(ctx, fighter, move, t, now);
    }
    ctx.restore();
  }

  /** The smear behind what strikes: its path over the last two frames. */
  #drawSmear(
    ctx: CanvasRenderingContext2D,
    fighter: Fighter,
    move: Move,
    t: number,
    now: number
  ): void {
    const striker = STRIKERS[move.id];
    if (!striker) return;
    if (striker === 'spin') {
      drawSpin(ctx, 92, now);
      return;
    }
    const points = this.#smear;
    for (let i = 0; i < 3; i++) {
      const joints =
        i === 2
          ? this.#fighter.joints
          : solve(fighterPose(fighter, t - (2 - i), this.#earlier), this.#earlierJoints);
      const at =
        striker === 'nearFist'
          ? joints.nearFist
          : striker === 'farFist'
            ? joints.farFist
            : joints.nearToe;
      points[i].x = at.x;
      points[i].y = at.y;
    }
    // Only a strike that moves fast enough leaves one.
    if (Math.hypot(points[2].x - points[0].x, points[2].y - points[0].y) < 14) return;
    drawSmear(ctx, points, striker === 'nearToe' ? 6 : 7.5);
  }
}
