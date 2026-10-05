// The racing test's world as Three.js draws it (docs/plan.md, The racing test): the circuit laid
// as strips along it, the road with its edge lines, the kerbs, the grass out to the barriers and
// the barriers, with the ground beyond, trees and a grandstand, under daylight and a sky that go
// with the view; and the car, its body pitched and rolled as its weight moves, its front wheels
// steering and every wheel turning, seen from the chase camera or the bumper camera. Built once
// from the circuit, then each frame set from the game's state: nothing is made or let go while
// it plays.

import {
  ConeGeometry,
  CylinderGeometry,
  DataTexture,
  DoubleSide,
  Group,
  InstancedMesh,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Quaternion,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  Vector3,
  type DirectionalLight,
  type Material,
  type Texture
} from 'three';
import { AXLE_WIDTH, FRONT, LENGTH, REAR, WHEEL_RADIUS } from '$lib/model/racing/car';
import type { Camera, RacingGame } from '$lib/model/racing/game';
import { KERB, ROAD_HALF, type Track } from '$lib/model/racing/track';
import { seeded } from '$lib/model/seeded';
import { ChaseCamera } from '../3d/chase';
import type { View } from '../3d/view';
import {
  addDaylight,
  addSky,
  box,
  boxBetween,
  flat,
  strip,
  stripes,
  tiles,
  type Daylight
} from '../3d/world';

/** The view's field of view from each camera, top to bottom, in degrees. */
export const FOV: Readonly<Record<Camera, number>> = { chase: 60, bumper: 72 };

/** How far the view sees, in metres; the sky is a little nearer. */
export const FAR = 1200;
const SKY = 1000;
/** The fog starts this far away, so the far side of the circuit fades into the haze. */
const FOG_FROM = 320;
/** The sun's shadows fall over a square this wide about the car, which they follow. */
const SHADOWS = 140;

const DAYLIGHT: Daylight = { top: 0x4c8bd0, horizon: 0xdbe7ef, ground: 0x7d8c5c };

/** Each part's colour. */
const COLOURS = {
  road: 0x4b5056,
  line: 0xf1f0ea,
  kerb: [0xc7372d, 0xf3f1ea],
  grass: [0x5c9a43, 0x66a64c],
  ground: 0x6b9f4f,
  wall: 0xc4cad0,
  band: [0xc7372d, 0xf3f1ea],
  trunk: 0x7a5b3c,
  leaves: 0x356f3c,
  stand: 0x8d97a1,
  roof: 0xe6eaee,
  body: 0xd23b2f,
  glass: 0x26323b,
  dark: 0x1d2226,
  hub: 0xb5bdc5,
  front: 0xfff3cf,
  rear: 0xff3b2f
} as const;

/** The edge lines' width, and how high above the road the lines and kerbs are laid, so neither
 * flickers into what is under it. */
const LINE = 0.22;
const LIFT = 0.012;
/** The barrier: its height above the ground at its foot, its painted band at the top, and its
 * thickness. */
const WALL = 1.05;
const BAND = 0.3;
const WALL_THICK = 0.4;

/** Where the car is drawn, between two of the game's steps. */
export interface Pose {
  x: number;
  y: number;
  z: number;
  heading: number;
  pitch: number;
  roll: number;
  steer: number;
  wheelTurn: number;
  /** Its velocity across the ground, which the chase camera looks along. */
  vx: number;
  vz: number;
}

export function pose(): Pose {
  return { x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0, steer: 0, wheelTurn: 0, vx: 0, vz: 0 };
}

/** Where `game`'s car is now, into `out`. */
export function poseOf(game: RacingGame, out: Pose): void {
  const { car } = game;
  out.x = car.x;
  out.y = car.y;
  out.z = car.z;
  out.heading = car.heading;
  out.pitch = car.pitch;
  out.roll = car.roll;
  out.steer = car.steer;
  out.wheelTurn = car.wheelTurn;
  const sin = Math.sin(car.heading);
  const cos = Math.cos(car.heading);
  out.vx = -car.u * sin - car.v * cos;
  out.vz = -car.u * cos + car.v * sin;
}

/** `share` of the way from `from` to `to`, into `out`, each angle the shorter way round. */
export function poseBetween(from: Pose, to: Pose, share: number, out: Pose): void {
  const mix = (a: number, b: number) => a + (b - a) * share;
  const turn = (a: number, b: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * share;
  out.x = mix(from.x, to.x);
  out.y = mix(from.y, to.y);
  out.z = mix(from.z, to.z);
  out.heading = turn(from.heading, to.heading);
  out.pitch = mix(from.pitch, to.pitch);
  out.roll = mix(from.roll, to.roll);
  out.steer = mix(from.steer, to.steer);
  out.wheelTurn = turn(from.wheelTurn, to.wheelTurn);
  out.vx = mix(from.vx, to.vx);
  out.vz = mix(from.vz, to.vz);
}

/** The car as drawn: all of it, turned as the car is, and its wheels, each steered by its group
 * and turning by its spinner. */
interface CarModel {
  root: Group;
  steered: [Group, Group];
  spinners: Group[];
}

export class RacingScene {
  readonly #view: View;
  readonly #car: CarModel;
  readonly #sun: DirectionalLight;
  readonly #sunFrom: Vector3;
  readonly #sky: Mesh;
  readonly #chase = new ChaseCamera();
  /** What the chase camera follows, set each frame. */
  readonly #followed = { x: 0, y: 0, z: 0, heading: 0, vx: 0, vz: 0 };
  /** The camera last drawn from, and when, in page milliseconds. */
  #camera: Camera | undefined;
  #drawnAt: number | undefined;

  constructor(view: View, track: Track) {
    this.#view = view;
    const { scene } = view;
    this.#sun = addDaylight(scene, DAYLIGHT, { reach: SHADOWS });
    this.#sunFrom = this.#sun.position.clone().normalize();
    this.#sky = addSky(scene, DAYLIGHT, SKY, FOG_FROM);
    this.#lay(track);
    this.#scenery(track);
    this.#car = carModel();
    scene.add(this.#car.root);
  }

  /** Draws the game as it is now, the car at `at`, at page time `ms`. */
  draw(game: RacingGame, at: Pose, ms: number): void {
    const { camera } = this.#view;
    const seconds = this.#drawnAt === undefined ? 0 : (ms - this.#drawnAt) / 1000;
    this.#drawnAt = ms;

    const { root, steered, spinners } = this.#car;
    root.position.set(at.x, at.y, at.z);
    root.rotation.set(at.pitch, at.heading, -at.roll, 'YXZ');
    steered[0].rotation.y = steered[1].rotation.y = at.steer;
    for (const spinner of spinners) spinner.rotation.x = -at.wheelTurn;
    root.updateMatrixWorld();

    const which = game.camera;
    if (which !== this.#camera) {
      camera.fov = FOV[which];
      camera.updateProjectionMatrix();
    }
    if (which === 'chase') {
      const followed = this.#followed;
      followed.x = at.x;
      followed.y = at.y;
      followed.z = at.z;
      followed.heading = at.heading;
      followed.vx = at.vx;
      followed.vz = at.vz;
      if (this.#camera !== 'chase') this.#chase.snap(camera, followed);
      else this.#chase.follow(camera, followed, seconds);
    } else {
      // Low at the nose, turned as the body is.
      camera.position.set(0, 0.72, -(LENGTH / 2 - 0.2)).applyMatrix4(root.matrixWorld);
      camera.rotation.set(at.pitch, at.heading, -at.roll, 'YXZ');
      camera.updateMatrixWorld();
    }
    this.#camera = which;

    // The sky goes with the view, and the sun's shadows with the car.
    this.#sky.position.copy(camera.position);
    const sun = this.#sun;
    sun.target.position.set(at.x, at.y, at.z);
    sun.position.copy(this.#sunFrom).multiplyScalar(SHADOWS).add(sun.target.position);
    sun.target.updateMatrixWorld();
  }

  /** The circuit, as strips along it: the road and its edge lines, the kerbs, the grass to the
   * barriers, and the barriers. */
  #lay(track: Track): void {
    const { scene } = this.#view;
    const n = track.count;
    const along = new Float32Array(n);
    for (let i = 0; i < n; i++) along[i] = i * track.spacing;
    const point = { x: 0, y: 0, z: 0 };
    /** A strip across `across(i)`, a list of distances left of the middle, from left to right,
     * raised by `lift`, at the points from `from` to `to`, round the whole circuit unless given. */
    const lay = (
      across: (i: number) => readonly (readonly [d: number, rise: number])[],
      material: Material,
      tile: number,
      from = 0,
      to = n
    ): Mesh => {
      const closed = from === 0 && to === n;
      const count = to - from;
      const width = across(from).length;
      const points = new Float32Array(count * width * 3);
      const lengths = new Float32Array(count);
      for (let k = 0; k < count; k++) {
        const i = (from + k) % n;
        lengths[k] = (from + k) * track.spacing;
        for (const [a, [d, rise]] of across(i).entries()) {
          track.pointAt(i, d, point);
          points.set([point.x, point.y + rise, point.z], (k * width + a) * 3);
        }
      }
      const mesh = strip(points, width, closed ? along : lengths, material, {
        closed,
        tile,
        length: track.length
      });
      mesh.castShadow = false;
      scene.add(mesh);
      return mesh;
    };

    lay(
      () => [
        [ROAD_HALF, 0],
        [-ROAD_HALF, 0]
      ],
      flat(COLOURS.road, asphalt()),
      3
    );
    const line = lifted(flat(COLOURS.line));
    lay(
      () => [
        [ROAD_HALF, LIFT],
        [ROAD_HALF - LINE, LIFT]
      ],
      line,
      4
    );
    lay(
      () => [
        [-(ROAD_HALF - LINE), LIFT],
        [-ROAD_HALF, LIFT]
      ],
      line,
      4
    );
    const edge = ROAD_HALF + KERB;
    const grass = flat(0xffffff, stripes(COLOURS.grass));
    lay(
      (i) => [
        [track.barrierLeft[i], 0],
        [edge, 0],
        [ROAD_HALF, 0]
      ],
      grass,
      24
    );
    lay(
      (i) => [
        [-ROAD_HALF, 0],
        [-edge, 0],
        [-track.barrierRight[i], 0]
      ],
      grass,
      24
    );

    // The kerbs, in runs where a corner has them.
    const kerb = lifted(flat(0xffffff, stripes(COLOURS.kerb)));
    for (const [flags, side] of [
      [track.kerbLeft, 1],
      [track.kerbRight, -1]
    ] as const) {
      for (const [from, to] of runs(flags)) {
        lay(
          () =>
            side > 0
              ? [
                  [edge, LIFT],
                  [ROAD_HALF, LIFT]
                ]
              : [
                  [-ROAD_HALF, LIFT],
                  [-edge, LIFT]
                ],
          kerb,
          2,
          from,
          to
        );
      }
    }

    // The barriers: a concrete wall with a painted band along its top, and its far side down to
    // the ground beyond.
    const wall = flat(COLOURS.wall, tiles(0.9));
    wall.side = DoubleSide;
    const band = lifted(flat(0xffffff, stripes(COLOURS.band)));
    band.side = DoubleSide;
    for (const side of [1, -1]) {
      const at = (i: number) => side * (side > 0 ? track.barrierLeft[i] : track.barrierRight[i]);
      const out = (i: number) => at(i) + side * WALL_THICK;
      const ground = (i: number) => -track.heightAt(i, at(i));
      lay(
        (i) => [
          [at(i), -0.4],
          [at(i), WALL],
          [out(i), WALL],
          [out(i), ground(i) - 0.5]
        ],
        wall,
        4
      );
      lay(
        (i) => [
          [at(i) - side * 0.01, WALL - BAND],
          [at(i) - side * 0.01, WALL]
        ],
        band,
        6
      );
    }
  }

  /** The ground beyond the barriers, trees placed about the circuit, and a grandstand beside the
   * main straight. */
  #scenery(track: Track): void {
    const { scene } = this.#view;
    const { minX, maxX, minZ, maxZ } = track.bounds;
    const ground = boxBetween(
      minX - 500,
      -1,
      minZ - 500,
      maxX + 500,
      -0.05,
      maxZ + 500,
      flat(COLOURS.ground, tiles(0.95)),
      12
    );
    ground.castShadow = false;
    scene.add(ground);

    // Trees, clear of every barrier by a few metres, none on another.
    const random = seeded(31);
    const placed: [number, number][] = [];
    const margin = 150;
    const clear = (x: number, z: number) => {
      for (let i = 0; i < track.count; i += 2) {
        const reach = Math.max(track.barrierLeft[i], track.barrierRight[i]) + 6;
        if ((track.x[i] - x) ** 2 + (track.z[i] - z) ** 2 < reach * reach) return false;
      }
      return true;
    };
    for (let tries = 0; placed.length < 140 && tries < 4000; tries++) {
      const x = minX - margin + random() * (maxX - minX + 2 * margin);
      const z = minZ - margin + random() * (maxZ - minZ + 2 * margin);
      if (placed.some(([px, pz]) => (px - x) ** 2 + (pz - z) ** 2 < 36) || !clear(x, z)) continue;
      placed.push([x, z]);
    }
    const trunks = new InstancedMesh(
      new CylinderGeometry(0.22, 0.3, 2.4, 6),
      flat(COLOURS.trunk),
      placed.length
    );
    const leaves = new InstancedMesh(
      new ConeGeometry(2.2, 6, 7),
      flat(COLOURS.leaves),
      placed.length
    );
    const matrix = new Matrix4();
    const turn = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const scale = new Vector3();
    const at = new Vector3();
    for (const [k, [x, z]] of placed.entries()) {
      const size = 0.75 + random() * 0.6;
      turn.setFromAxisAngle(up, random() * Math.PI);
      scale.set(size, size, size);
      trunks.setMatrixAt(k, matrix.compose(at.set(x, 1.2 * size, z), turn, scale));
      leaves.setMatrixAt(k, matrix.compose(at.set(x, (2.4 + 3) * size, z), turn, scale));
    }
    trunks.castShadow = leaves.castShadow = true;
    scene.add(trunks, leaves);

    // A grandstand beside the main straight, outside its left barrier, rising in three steps under
    // a roof.
    const i = track.indexAt(260);
    const x = track.x[i] - track.barrierLeft[i] - 5;
    const z = track.z[i];
    const stand = flat(COLOURS.stand, tiles(0.88));
    for (let step = 0; step < 3; step++) {
      scene.add(
        boxBetween(x - 4 * (step + 1), 0, z - 70, x - 4 * step, 1.6 * (step + 1), z + 70, stand)
      );
    }
    scene.add(boxBetween(x - 13, 8, z - 72, x + 1, 8.4, z + 72, flat(COLOURS.roof)));
    for (const post of [-60, 0, 60]) {
      scene.add(
        boxBetween(x - 12.6, 0, z + post - 0.3, x - 12, 8, z + post + 0.3, flat(COLOURS.stand))
      );
    }
  }
}

/** The car: a low-poly sports car facing -z, its ground under the middle of its wheels. */
function carModel(): CarModel {
  const root = new Group();
  root.rotation.order = 'YXZ';
  const body = flat(COLOURS.body);
  const glass = flat(COLOURS.glass);
  const dark = flat(COLOURS.dark);
  const part = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    material: Material
  ) => {
    const mesh = box(w, h, d, material);
    mesh.position.set(x, y, z);
    root.add(mesh);
    return mesh;
  };
  // The body, its nose lower, the cabin set back, the roof, and a wing on the tail.
  part(1.86, 0.42, 3.7, 0, 0.5, 0.25, body);
  part(1.8, 0.3, 0.75, 0, 0.42, -1.85, body);
  part(1.5, 0.42, 1.9, 0, 0.92, 0.3, glass);
  part(1.42, 0.06, 1.5, 0, 1.15, 0.4, body);
  part(0.06, 0.24, 0.06, -0.6, 0.83, 1.95, dark);
  part(0.06, 0.24, 0.06, 0.6, 0.83, 1.95, dark);
  part(1.75, 0.05, 0.34, 0, 0.97, 2.0, dark);
  // The lights, which shine whatever lights them.
  const front = new MeshBasicMaterial({ color: COLOURS.front });
  const rear = new MeshBasicMaterial({ color: COLOURS.rear });
  for (const x of [-0.62, 0.62]) {
    part(0.38, 0.1, 0.05, x, 0.5, -2.23, front).castShadow = false;
    part(0.42, 0.1, 0.05, x, 0.6, 2.11, rear).castShadow = false;
  }
  // The wheels, the front pair steering, each turning about its axle.
  const tyre = new CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, 0.26, 14);
  tyre.rotateZ(Math.PI / 2);
  const rim = new CylinderGeometry(WHEEL_RADIUS * 0.55, WHEEL_RADIUS * 0.55, 0.28, 8);
  rim.rotateZ(Math.PI / 2);
  const hub = flat(COLOURS.hub);
  const spinners: Group[] = [];
  const steered: Group[] = [];
  for (const [x, z, steers] of [
    [-AXLE_WIDTH / 2, -FRONT, true],
    [AXLE_WIDTH / 2, -FRONT, true],
    [-AXLE_WIDTH / 2, REAR, false],
    [AXLE_WIDTH / 2, REAR, false]
  ] as const) {
    const wheel = new Group();
    wheel.position.set(x, WHEEL_RADIUS, z);
    const spinner = new Group();
    const tread = new Mesh(tyre, dark);
    const centre = new Mesh(rim, hub);
    tread.castShadow = centre.castShadow = true;
    spinner.add(tread, centre);
    wheel.add(spinner);
    root.add(wheel);
    spinners.push(spinner);
    if (steers) steered.push(wheel);
  }
  return { root, steered: [steered[0], steered[1]], spinners };
}

/** The circuit's points with a flag set, as runs from the first to the one past the last, the
 * runs round the end joined to those from the start. */
function runs(flags: Uint8Array): [number, number][] {
  const n = flags.length;
  const found: [number, number][] = [];
  if (flags.every((flag) => flag)) return [[0, n]];
  // Start where a run cannot be going on.
  const start = flags.indexOf(0);
  let from: number | undefined;
  for (let k = 1; k <= n; k++) {
    const i = (start + k) % n;
    if (flags[i] && from === undefined) from = start + k;
    if (!flags[i] && from !== undefined) {
      found.push([from % n, (from % n) + (start + k - from)]);
      from = undefined;
    }
  }
  return found;
}

/** A material drawn a hair nearer the camera than what it lies on, so the two never flicker. */
function lifted<M extends MeshLambertMaterial>(material: M): M {
  material.polygonOffset = true;
  material.polygonOffsetFactor = -1;
  material.polygonOffsetUnits = -2;
  return material;
}

/** Asphalt: white speckled with grey, a little darker here and there, which a road's colour is
 * drawn through. Its bytes are sRGB, as it is marked. */
function asphalt(size = 64): Texture {
  const random = seeded(7);
  const data = new Uint8Array(size * size * 4);
  for (let k = 0; k < size * size; k++) {
    const v = 226 + Math.floor(random() * 30) - (random() < 0.05 ? 50 : 0);
    data.set([v, v, v, 255], k * 4);
  }
  const texture = new DataTexture(data, size, size, RGBAFormat);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.anisotropy = 8;
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.needsUpdate = true;
  return texture;
}
