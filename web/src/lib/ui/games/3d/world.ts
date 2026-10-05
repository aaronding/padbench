// What the 3D games' worlds are made of (docs/plan.md, The first-person shooter test): daylight,
// a sky, flat-shaded materials in one colour each, tile lines and stripes drawn as textures the
// game makes itself, boxes and other low-poly shapes measured in metres, and strips laid along a
// path, as a road is. No models or images are loaded.

import {
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DataTexture,
  DirectionalLight,
  Fog,
  HemisphereLight,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NearestFilter,
  RepeatWrapping,
  RGBAFormat,
  SphereGeometry,
  SRGBColorSpace,
  type ColorRepresentation,
  type Material,
  type Object3D,
  type Scene,
  type Texture
} from 'three';

/** Daylight's colours: the sky overhead and at the horizon, and the ground's bounce. */
export interface Daylight {
  top: ColorRepresentation;
  horizon: ColorRepresentation;
  ground: ColorRepresentation;
}

/** Lights a world as daylight does: the sky from above, the ground's bounce from below, and a sun
 * from `sun`'s direction casting shadows over a square `reach` across about the middle. Gives the
 * sun. */
export function addDaylight(
  scene: Scene,
  daylight: Daylight,
  { reach, sun = [0.45, 1, 0.3] }: { reach: number; sun?: [number, number, number] }
): DirectionalLight {
  // The sky's light is paler than the sky looks, so what faces away from the sun is not blue.
  const skylight = new Color(daylight.top).lerp(new Color(0xffffff), 0.55);
  scene.add(new HemisphereLight(skylight, daylight.ground, 1.8));
  const light = new DirectionalLight(0xfff4e0, 2.1);
  const length = Math.hypot(...sun);
  light.position.set(
    (sun[0] / length) * reach,
    (sun[1] / length) * reach,
    (sun[2] / length) * reach
  );
  light.castShadow = true;
  const shadow = light.shadow;
  shadow.mapSize.set(2048, 2048);
  shadow.camera.left = shadow.camera.bottom = -reach / 2;
  shadow.camera.right = shadow.camera.top = reach / 2;
  shadow.camera.near = 1;
  shadow.camera.far = reach * 2.5;
  shadow.bias = -0.0005;
  shadow.normalBias = 0.02;
  scene.add(light, light.target);
  return light;
}

/** A sky round the world: a low-poly dome shaded from the horizon's colour to the top's, with fog
 * the horizon's colour from `fogFrom` metres away, so the far side of the world fades into it. */
export function addSky(scene: Scene, daylight: Daylight, radius: number, fogFrom: number): Mesh {
  const geometry = new SphereGeometry(radius, 24, 12);
  const top = new Color(daylight.top);
  const horizon = new Color(daylight.horizon);
  const colours = new Float32Array(geometry.attributes.position.count * 3);
  const position = geometry.attributes.position;
  const colour = new Color();
  for (let i = 0; i < position.count; i++) {
    const up = Math.max(0, position.getY(i) / radius);
    colour.copy(horizon).lerp(top, Math.sqrt(up));
    colours.set([colour.r, colour.g, colour.b], i * 3);
  }
  geometry.setAttribute('color', new BufferAttribute(colours, 3));
  const sky = new Mesh(
    geometry,
    new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: false, depthWrite: false })
  );
  sky.renderOrder = -1;
  scene.add(sky);
  scene.fog = new Fog(horizon, fogFrom, radius);
  return sky;
}

/** A material in one colour, its faces flat-shaded, as low-poly shapes are, with `map` drawn
 * over it where given. */
export function flat(colour: ColorRepresentation, map?: Texture): MeshLambertMaterial {
  return new MeshLambertMaterial({ color: colour, flatShading: true, map: map ?? null });
}

/** A texture of tile lines: white, lined along two of its edges at `shade` of white, so a
 * material it is drawn over keeps its own colour, with lines a little darker. Repeated, each tile
 * is a tile of a box measured by `boxBetween`. Its bytes are sRGB, as it is marked. */
export function tiles(shade = 0.86, size = 64): Texture {
  const data = new Uint8Array(size * size * 4).fill(255);
  const line = Math.round(255 * shade);
  const width = Math.max(1, Math.round(size / 32));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (x >= width && y >= width) continue;
      const k = (y * size + x) * 4;
      data[k] = data[k + 1] = data[k + 2] = line;
    }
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

/** A texture of stripes, one of each colour in turn, which repeated along a strip lays a stripe of
 * each a tile long, as a kerb's red and white. Its bytes are sRGB, as it is marked. */
export function stripes(colours: readonly ColorRepresentation[]): Texture {
  const data = new Uint8Array(colours.length * 4);
  const colour = new Color();
  for (const [k, each] of colours.entries()) {
    colour.set(each).convertLinearToSRGB();
    data.set(
      [Math.round(colour.r * 255), Math.round(colour.g * 255), Math.round(colour.b * 255), 255],
      k * 4
    );
  }
  const texture = new DataTexture(data, 1, colours.length, RGBAFormat);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = texture.minFilter = NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

/** A strip laid along a path, as a road or a wall along it is. `points` holds each of its
 * cross-sections in turn, `across` points to a section from its one edge to its other, each as x,
 * y and z in metres; `along` is how far along the path each section is. Its texture runs a tile
 * every `tile` metres, along it and across it. Closed, its last section joins its first, `length`
 * along the path. Its faces face up where its sections run from left to right along the path. */
export function strip(
  points: ArrayLike<number>,
  across: number,
  along: ArrayLike<number>,
  material: Material,
  {
    closed = false,
    tile = 1,
    length = 0
  }: { closed?: boolean; tile?: number; length?: number } = {}
): Mesh {
  const sections = along.length;
  // Closed, the first section comes again at the end, so the texture runs on across the join.
  const rows = closed ? sections + 1 : sections;
  const position = new Float32Array(rows * across * 3);
  const uv = new Float32Array(rows * across * 2);
  for (let row = 0; row < rows; row++) {
    const section = row % sections;
    const v = (row === sections ? length : along[section]) / tile;
    // Across, by the distance from the section's first point.
    let u = 0;
    for (let a = 0; a < across; a++) {
      const from = (section * across + a) * 3;
      const to = (row * across + a) * 3;
      position[to] = points[from];
      position[to + 1] = points[from + 1];
      position[to + 2] = points[from + 2];
      if (a > 0) {
        u += Math.hypot(
          points[from] - points[from - 3],
          points[from + 1] - points[from - 2],
          points[from + 2] - points[from - 1]
        );
      }
      uv[(row * across + a) * 2] = u / tile;
      uv[(row * across + a) * 2 + 1] = v;
    }
  }
  const index: number[] = [];
  for (let row = 0; row + 1 < rows; row++) {
    for (let a = 0; a + 1 < across; a++) {
      const here = row * across + a;
      const next = here + across;
      index.push(here, here + 1, next + 1, here, next + 1, next);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const mesh = new Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}

/** A box from its least corner to its greatest, in metres, its textures tiled a tile every
 * `tile` metres whatever its size, casting and taking shadows. */
export function boxBetween(
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  material: Material,
  tile = 1
): Mesh {
  const w = x1 - x0;
  const h = y1 - y0;
  const d = z1 - z0;
  const geometry = new BoxGeometry(w, h, d);
  // Each face's texture spans its size in tiles, rather than once across it: the faces come in
  // pairs, across x, then y, then z, four corners each.
  const uv = geometry.attributes.uv;
  const spans = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h]
  ];
  for (let face = 0; face < 6; face++) {
    const [u, v] = spans[face];
    for (let corner = 0; corner < 4; corner++) {
      const i = face * 4 + corner;
      uv.setXY(i, (uv.getX(i) * u) / tile, (uv.getY(i) * v) / tile);
    }
  }
  const mesh = new Mesh(geometry, material);
  mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** A box `w` by `h` by `d` metres about its middle. */
export function box(w: number, h: number, d: number, material: Material): Mesh {
  const mesh = new Mesh(new BoxGeometry(w, h, d), material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** A low-poly cylinder, upright, `radius` across and `height` tall about its middle. */
export function cylinder(radius: number, height: number, material: Material, sides = 8): Mesh {
  const mesh = new Mesh(new CylinderGeometry(radius, radius, height, sides), material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** Lets go of every geometry, material and texture under `root`, each once. */
export function disposeAll(root: Object3D): void {
  const done = new Set<object>();
  const once = (thing: { dispose(): void } | null | undefined) => {
    if (!thing || done.has(thing)) return;
    done.add(thing);
    thing.dispose();
  };
  root.traverse((object) => {
    const mesh = object as Partial<Mesh>;
    once(mesh.geometry);
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      if (!material) continue;
      for (const value of Object.values(material)) {
        if (value && typeof value === 'object' && (value as Texture).isTexture)
          once(value as Texture);
      }
      once(material);
    }
  });
}
