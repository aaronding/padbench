// The first-person shooter test's world as Three.js draws it (docs/plan.md, The first-person
// shooter test): the arena's boxes under daylight and a sky, the bots, low-poly figures that walk,
// fire and fall, where shots landed, and the rifle, held at the hip or up to the eye, kicking back
// with each shot, lowered to reload and to sprint. Built once from the game's arena, then each frame
// set from the game's state: nothing is made or let go while it plays, but a model for a bot that
// comes in.

import {
  AdditiveBlending,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  OctahedronGeometry,
  PlaneGeometry,
  type MeshLambertMaterial
} from 'three';
import { BLOCKS, HALF, type BlockKind } from '$lib/model/shooter/arena';
import { BODY_HEIGHT, BOT_HEIGHT, HEAD_HALF, type Bot } from '$lib/model/shooter/bots';
import { BOT_GONE_US, IMPACTS, type ShooterGame } from '$lib/model/shooter/game';
import { EYE } from '$lib/model/shooter/player';
import { RELOAD_US } from '$lib/model/shooter/weapon';
import type { View } from '../3d/view';
import { addDaylight, addSky, box, boxBetween, flat, tiles, type Daylight } from '../3d/world';

/** The view's field of view, top to bottom, from the hip and down the sights, in degrees. */
export const HIP_FOV = 55;
export const AIMED_FOV = 40;

/** The field of view `aim` of the way down the sights, from 0 to 1, as the sights ease up. */
export function fovAt(aim: number): number {
  return HIP_FOV + (AIMED_FOV - HIP_FOV) * smooth(aim);
}

/** Where the player's view is, between two steps of the game. */
export interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
}

const DAYLIGHT: Daylight = { top: 0x4f8fd0, horizon: 0xd9e6ef, ground: 0x8a8274 };

/** Each kind of box's colour, and the floor's. */
const BLOCK_COLOURS: Record<BlockKind, number> = {
  wall: 0xb8c0c8,
  platform: 0x4fb3a9,
  step: 0x6cc4ba,
  pillar: 0x9ea8b2,
  cover: 0xd2bf96,
  crate: 0xc0874d
};
const FLOOR = 0xd6d0c2;

/** How long a mark where a shot landed stays, and its spark. */
const MARK_US = 8_000_000;
const SPARK_US = 90_000;
/** How long a bot shows it was hit, and falls once down. */
const HIT_US = 90_000;
const FALL_US = 400_000;
/** The rifle's muzzle flash. */
const FLASH_US = 45_000;

/** A bot as drawn: its body, its legs to swing, its gun's flash, and what it was last drawn as:
 * its health, when it was last hit, and the frame it was last drawn in. */
interface BotModel {
  root: Group;
  legs: [Group, Group];
  flash: Mesh;
  skin: Mesh[];
  health: number;
  hitAt: number;
  drawn: number;
}

export class ShooterScene {
  readonly #view: View;
  readonly #rifle = new Group();
  /** The rifle's own parts, which move within it as it is aimed, kicked and lowered. */
  readonly #held = new Group();
  readonly #muzzle: Mesh;
  readonly #bots = new Map<number, BotModel>();
  readonly #marks: Mesh[] = [];
  readonly #sparks: Mesh[] = [];
  readonly #botMaterials: {
    body: MeshLambertMaterial;
    head: MeshLambertMaterial;
    dark: MeshLambertMaterial;
    hit: MeshLambertMaterial;
  };
  readonly #flashMaterial = new MeshBasicMaterial({
    color: 0xffe2a0,
    transparent: true,
    opacity: 0.9,
    blending: AdditiveBlending,
    depthWrite: false
  });
  /** The rifle's shots when last drawn, and when the latest went, in page milliseconds. */
  #shots = 0;
  #shotAt = -Infinity;
  /** The field of view last set. */
  #fov = HIP_FOV;
  /** Frames drawn, by which a bot no longer in the game is known. */
  #frames = 0;

  constructor(view: View) {
    this.#view = view;
    const { scene, overlay } = view;
    addDaylight(scene, DAYLIGHT, { reach: 2 * HALF + 6 });
    addSky(scene, DAYLIGHT, 200, 45);

    // The floor, a little past the walls, and every box of the arena, each kind in its colour
    // under the same tile lines.
    const lines = tiles();
    const floor = boxBetween(
      -HALF - 1,
      -0.5,
      -HALF - 1,
      HALF + 1,
      0,
      HALF + 1,
      flat(FLOOR, lines),
      2
    );
    floor.castShadow = false;
    scene.add(floor);
    const materials = new Map<BlockKind, MeshLambertMaterial>();
    for (const b of BLOCKS) {
      let material = materials.get(b.kind);
      if (!material) {
        material = flat(BLOCK_COLOURS[b.kind], lines);
        materials.set(b.kind, material);
      }
      scene.add(
        boxBetween(b.x0, b.y0, b.z0, b.x1, b.y1, b.z1, material, b.kind === 'wall' ? 2 : 1)
      );
    }

    this.#botMaterials = {
      body: flat(0xd4572f),
      head: flat(0xe9a47c),
      dark: flat(0x252b30),
      hit: flat(0xfff3e6)
    };

    // Where shots land: a dark mark on a block, and a spark as it lands.
    const markGeometry = new PlaneGeometry(0.09, 0.09);
    const markMaterial = new MeshBasicMaterial({
      color: 0x24282c,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2
    });
    const sparkGeometry = new OctahedronGeometry(0.05);
    for (let k = 0; k < IMPACTS; k++) {
      const mark = new Mesh(markGeometry, markMaterial);
      mark.visible = false;
      this.#marks.push(mark);
      const spark = new Mesh(sparkGeometry, this.#flashMaterial);
      spark.visible = false;
      this.#sparks.push(spark);
      scene.add(mark, spark);
    }

    // The rifle, in the overlay, under the sky's light and a light that turns with the view, so
    // it is lit alike whichever way the player faces.
    overlay.add(new HemisphereLight(0xdde7f0, DAYLIGHT.ground, 1.9));
    const lamp = new DirectionalLight(0xfff4e0, 1.8);
    // From above, behind and to the left, onto the side of the rifle the player sees.
    lamp.position.set(-0.8, 1, 0.6);
    lamp.target.position.set(0, 0, -1);
    this.#rifle.add(lamp, lamp.target);
    const metal = flat(0x626b72);
    const grip = flat(0x737c83);
    const accent = flat(0x3fa39a);
    const part = (
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      material: MeshLambertMaterial
    ) => {
      const mesh = box(w, h, d, material);
      mesh.castShadow = mesh.receiveShadow = false;
      mesh.position.set(x, y, z);
      this.#held.add(mesh);
      return mesh;
    };
    // Laid along -z with its rear sight's notch at the origin, so held up to the eye, the front
    // sight's post stands in the notch on the middle of the view: the receiver, the rear sight's
    // two ears, the handguard with the front sight's post, the barrel, the magazine, the grip
    // and a short stock.
    part(0.04, 0.055, 0.3, 0, -0.04, -0.11, metal);
    part(0.007, 0.018, 0.018, -0.0095, -0.006, 0, metal);
    part(0.007, 0.018, 0.018, 0.0095, -0.006, 0, metal);
    part(0.042, 0.05, 0.2, 0, -0.045, -0.36, grip);
    part(0.004, 0.026, 0.006, 0, -0.013, -0.42, metal);
    part(0.018, 0.018, 0.24, 0, -0.05, -0.58, metal);
    part(0.03, 0.11, 0.05, 0, -0.12, -0.17, accent).rotation.x = 0.2;
    part(0.032, 0.09, 0.04, 0, -0.1, -0.02, grip).rotation.x = -0.35;
    part(0.038, 0.055, 0.1, 0, -0.06, 0.09, grip);
    this.#muzzle = new Mesh(new OctahedronGeometry(0.03), this.#flashMaterial);
    this.#muzzle.position.set(0, -0.05, -0.72);
    this.#muzzle.scale.set(0.8, 0.8, 2);
    this.#muzzle.visible = false;
    this.#held.add(this.#muzzle);
    this.#rifle.add(this.#held);
    overlay.add(this.#rifle);
  }

  /** Draws the game as it is now, the view at `pose`, at page time `ms`. */
  draw(game: ShooterGame, pose: Pose, ms: number): void {
    const camera = this.#view.camera;
    camera.position.set(pose.x, pose.y + EYE, pose.z);
    camera.rotation.set(pose.pitch, pose.yaw, 0, 'YXZ');
    const { rifle } = game;
    const aimed = smooth(rifle.aim);
    const fov = fovAt(rifle.aim);
    if (Math.abs(fov - this.#fov) > 1e-3) {
      this.#fov = fov;
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();

    this.#drawRifle(game, ms, aimed);
    this.#drawBots(game, ms);
    this.#drawImpacts(game);
  }

  /** The rifle, where the eye is: at the hip or up to the eye as it is aimed, kicked back by the
   * latest shot, lowered while it reloads, the player sprints or is down, and swaying a little
   * as the player walks. */
  #drawRifle(game: ShooterGame, ms: number, aimed: number): void {
    const { rifle, player } = game;
    const camera = this.#view.camera;
    this.#rifle.position.copy(camera.position);
    this.#rifle.quaternion.copy(camera.quaternion);

    if (rifle.shots !== this.#shots) {
      this.#shots = rifle.shots;
      this.#shotAt = ms;
    }
    const since = ms - this.#shotAt;
    const kick = Math.exp(-since / 60);
    const reload = rifle.reloading > 0 ? Math.sin((1 - rifle.reloading / RELOAD_US) * Math.PI) : 0;
    const lowered = Math.max(reload, player.sprinting ? 0.7 : 0, game.down ? 1 : 0);
    const sway = Math.min(1, player.pace) * (1 - 0.8 * aimed) * (player.onGround ? 1 : 0);
    const step = ms / 1000;

    // From the hip, down and to the right; up to the eye, the sights on the view's middle.
    const held = this.#held;
    held.position.set(
      0.16 * (1 - aimed) + Math.sin(step * 6) * 0.008 * sway,
      -0.15 * (1 - aimed) - Math.abs(Math.cos(step * 6)) * 0.008 * sway - 0.12 * lowered,
      -0.36 + 0.1 * aimed + 0.03 * kick * (1 - 0.4 * aimed)
    );
    held.rotation.set(
      0.05 * kick - 0.5 * lowered,
      0.05 * (1 - aimed) + 0.35 * lowered,
      -0.4 * reload
    );
    this.#muzzle.visible = since < FLASH_US / 1000 && rifle.shots > 0;
    if (this.#muzzle.visible) this.#muzzle.rotation.z = ms;
  }

  /** The bots: each where it is, facing where it does, its legs swinging as it walks, its gun
   * flashing as it fires, white for a moment once hit, and falling once down. */
  #drawBots(game: ShooterGame, ms: number): void {
    const scene = this.#view.scene;
    const frame = ++this.#frames;
    for (const bot of game.bots) {
      let model = this.#bots.get(bot.id);
      if (!model) {
        model = this.#botModel(bot);
        this.#bots.set(bot.id, model);
        scene.add(model.root);
      }
      model.drawn = frame;
      const { root, legs, flash } = model;
      if (bot.health < model.health) model.hitAt = ms;
      model.health = bot.health;
      root.position.set(bot.x, bot.y, bot.z);
      root.rotation.set(0, bot.yaw, 0);
      const swing = bot.alive ? Math.sin((bot.walked / 0.7) * Math.PI) * 0.5 : 0;
      legs[0].rotation.x = swing;
      legs[1].rotation.x = -swing;
      flash.visible = bot.flash > 0;
      const hit = ms - model.hitAt < HIT_US / 1000;
      for (const mesh of model.skin) {
        mesh.material = hit
          ? this.#botMaterials.hit
          : (mesh.userData.material as MeshLambertMaterial);
      }
      if (!bot.alive) {
        // Falling back, then sinking out of sight before it goes.
        const fallen = Math.min(1, bot.for / FALL_US);
        root.rotation.x = (Math.PI / 2) * fallen * fallen;
        const sinking = Math.max(0, bot.for - (BOT_GONE_US - 600_000)) / 600_000;
        root.position.y = bot.y - 0.5 * sinking;
      }
    }
    // A bot gone from the game goes from the scene, its meshes let go.
    for (const [id, model] of this.#bots) {
      if (model.drawn === frame) continue;
      scene.remove(model.root);
      disposeGeometries(model.root);
      this.#bots.delete(id);
    }
  }

  #botModel(bot: Bot): BotModel {
    const { body, head, dark } = this.#botMaterials;
    const root = new Group();
    // Turned by its yaw, then fallen back about its own side to side.
    root.rotation.order = 'YXZ';
    const skin: Mesh[] = [];
    const add = (parent: Group, mesh: Mesh, x: number, y: number, z: number, keepSkin = true) => {
      mesh.position.set(x, y, z);
      mesh.userData.material = mesh.material;
      parent.add(mesh);
      if (keepSkin) skin.push(mesh);
      return mesh;
    };
    const hips = 0.78;
    const legs: [Group, Group] = [new Group(), new Group()];
    for (const [k, leg] of legs.entries()) {
      leg.position.set(k === 0 ? -0.11 : 0.11, hips, 0);
      add(leg, box(0.15, hips, 0.17, body), 0, -hips / 2, 0);
      root.add(leg);
    }
    const torso = BODY_HEIGHT - hips - 0.06;
    add(root, box(0.48, torso, 0.28, body), 0, hips + torso / 2, 0);
    const size = 2 * HEAD_HALF;
    add(
      root,
      box(size, BOT_HEIGHT - BODY_HEIGHT, size, head),
      0,
      (BODY_HEIGHT + BOT_HEIGHT) / 2,
      0
    );
    add(root, box(size * 0.8, 0.07, 0.02, dark), 0, BODY_HEIGHT + 0.19, -HEAD_HALF - 0.005, false);
    // Arms held forward, and the gun in them.
    for (const x of [-0.27, 0.27]) {
      const arm = add(root, box(0.11, 0.11, 0.42, body), x, 1.2, -0.17);
      arm.rotation.y = x < 0 ? -0.35 : 0.35;
    }
    add(root, box(0.07, 0.09, 0.55, dark), 0.04, 1.2, -0.42, false);
    const flash = new Mesh(new OctahedronGeometry(0.07), this.#flashMaterial);
    flash.position.set(0.04, 1.2, -0.75);
    flash.visible = false;
    root.add(flash);
    return { root, legs, flash, skin, health: bot.health, hitAt: -Infinity, drawn: 0 };
  }

  /** Where shots landed: a mark on a block for a while, and a spark as each lands. */
  #drawImpacts(game: ShooterGame): void {
    for (let k = 0; k < IMPACTS; k++) {
      const impact = game.impacts[k];
      const mark = this.#marks[k];
      const spark = this.#sparks[k];
      mark.visible = !impact.bot && impact.age < MARK_US;
      spark.visible = impact.age < SPARK_US;
      if (mark.visible) {
        mark.position.set(
          impact.x + impact.nx * 0.004,
          impact.y + impact.ny * 0.004,
          impact.z + impact.nz * 0.004
        );
        mark.lookAt(impact.x + impact.nx, impact.y + impact.ny, impact.z + impact.nz);
      }
      if (spark.visible) {
        spark.position.set(impact.x, impact.y, impact.z);
        spark.scale.setScalar(1 - impact.age / SPARK_US + 0.3);
      }
    }
  }
}

/** Lets go of the geometries under `root`, whose materials the scene shares and keeps. */
function disposeGeometries(root: Group): void {
  root.traverse((object) => (object as Partial<Mesh>).geometry?.dispose());
}

/** Eases a share from 0 to 1, slow at both ends. */
function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}
