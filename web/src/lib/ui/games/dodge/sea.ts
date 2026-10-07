// The shoot 'em up test's backdrop (docs/plan.md, The shoot 'em up test): a sea in the sun, seen
// from straight above as the planes fly over it, with islands in it: a large one along the east
// edge, with a hill and a village on its bay, one in the south-west corner, an atoll, two islets
// and two rocks, each ringed by its shallows, its surf and its beach, and wooded; and two clouds,
// their shadows on the water. It never moves, as no 2D test's view does, so its shapes are made
// once, in the field's own units, from seeded curves, as the dojo's mountains are. The sun is in
// the north-west, so every shadow falls to the south-east. Its colours are its own in either mode,
// the water deep and calm where the planes fly, so their bullets stand out over all of it.

import { FIELD } from '$lib/model/field';
import { seeded } from '$lib/model/seeded';

/** A shape of the backdrop: its outline as SVG path data, and how it is painted. */
export interface Shape {
  d: string;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  opacity?: number;
}

/** A cloud, high over the water: its body, in the shade of its own tops; its tops, in the sun;
 * and the shadow it casts on the sea, each as one path. */
export interface Cloud {
  body: string;
  tops: string;
  shadow: string;
}

/** The backdrop's colours: the water, deepest where the planes fly, the shores, the land up to
 * the hill's peak, the woods, the village, the boat and the clouds. */
export const SEA = {
  deep: '#0d3a66',
  open: '#14588c',
  reef: '#1f7aa8',
  shoal: '#2f9fbd',
  lagoon: '#55c7c9',
  surf: '#e9fbff',
  wet: '#d9c48c',
  sand: '#f1dca6',
  grass: '#5fae54',
  meadow: '#7cc062',
  slope: '#a3c776',
  rock: '#bdb38c',
  peak: '#ddd6b8',
  stone: '#6f6758',
  lichen: '#9b9282',
  canopy: ['#3b8c43', '#327c3c'],
  leaf: '#69b75c',
  shade: '#1d4f2a',
  wall: '#f4ead4',
  roof: '#c8573f',
  ridge: '#a2412f',
  pier: '#8d6b49',
  hull: '#ffffff',
  sail: '#f6f2e6',
  cloud: '#d3e1ed',
  cloudTop: '#ffffff',
  cloudShade: '#06243f'
} as const;

/** An island: where its middle is, the ellipse it fills, turned by `turn`, how far its shallows
 * reach past its beach, and the seed its coast's unevenness comes from. */
interface Island {
  x: number;
  y: number;
  rx: number;
  ry: number;
  turn: number;
  reef: number;
  seed: number;
}

interface Circle {
  x: number;
  y: number;
  r: number;
}

/** A tree seen from above: its canopy, in one of two greens. */
interface Tree extends Circle {
  tone: 0 | 1;
}

const EAST: Island = { x: 157, y: 47, rx: 25, ry: 36, turn: -0.28, reef: 9, seed: 3 };
const SOUTH_WEST: Island = { x: 10, y: 99, rx: 30, ry: 15, turn: 0.22, reef: 8, seed: 8 };
const ATOLL: Island = { x: 37, y: 22, rx: 9.5, ry: 6.5, turn: 0.45, reef: 5, seed: 12 };
/** The atoll's lagoon, inside its ring, whose coast it follows. */
const ATOLL_LAGOON: Island = { ...ATOLL, rx: ATOLL.rx * 0.6, ry: ATOLL.ry * 0.5 };
const ISLET: Island = { x: 101, y: 74, rx: 3.6, ry: 2.6, turn: 0.6, reef: 4, seed: 21 };
const SANDBANK: Island = { x: 62, y: 6, rx: 2.4, ry: 1.8, turn: -0.4, reef: 3, seed: 22 };
const ISLANDS = [EAST, SOUTH_WEST, ATOLL, ISLET, SANDBANK];
/** Bare rocks off the east island, each with a little foam about it. */
const ROCKS: Island[] = [
  { x: 115, y: 16, rx: 1.3, ry: 1, turn: 0.3, reef: 1.2, seed: 31 },
  { x: 118.2, y: 19.2, rx: 0.9, ry: 0.7, turn: 0, reef: 1, seed: 32 }
];
/** The east island's hill, which rises from its west side. */
const HILL: Island = { x: 147, y: 38, rx: 9, ry: 12, turn: -0.4, reef: 0, seed: 41 };
/** The hill's contours, from its meadow up to its peak: each one's size against the hill's. */
const CONTOURS = [
  [1.3, SEA.meadow],
  [0.86, SEA.slope],
  [0.54, SEA.rock],
  [0.28, SEA.peak]
] as const;
/** The village's houses, on the east island's bay: where each one's middle is, and its turn. */
const HOUSES = [
  [135.6, 63.2, 0.3],
  [138.4, 61.4, 0.25],
  [136.6, 66.6, 0.4],
  [139.8, 65, 0.3],
  [141.2, 61.8, 0.1],
  [142.4, 67.6, 0.5]
] as const;
/** Which way from the east island's middle its pier runs out, from the beach below the houses. */
const PIER_ANGLE = 2.42;
/** How far below a cloud its shadow falls. */
const CLOUD_SHADOW = { x: 6, y: 8 } as const;

/** An outline's points: one every few units round it, however large it is, within these. */
const SPACING = 3;
const FEWEST = 16;
const MOST = 72;

const at = (v: number) => String(Math.round(v * 10) / 10);

/** A sum of a few waves round a circle, the lowest the strongest, with phases from `seed`: a
 * closed outline's unevenness. */
function waves(seed: number, sizes: readonly number[]): (angle: number) => number {
  const random = seeded(seed);
  const phases = sizes.map(() => random() * 2 * Math.PI);
  return (angle) =>
    sizes.reduce((sum, size, i) => sum + size * Math.sin((i + 2) * angle + phases[i]), 0);
}

/** Each island's coast, made once. */
const coasts = new WeakMap<Island, (angle: number) => number>();

/** How far an island's coast is from its middle towards `angle`, from its own turn. */
function coast(island: Island): (angle: number) => number {
  let reach = coasts.get(island);
  if (!reach) {
    const uneven = waves(island.seed, [0.16, 0.1, 0.06, 0.035, 0.02]);
    reach = (angle) =>
      (1 + uneven(angle)) / Math.hypot(Math.cos(angle) / island.rx, Math.sin(angle) / island.ry);
    coasts.set(island, reach);
  }
  return reach;
}

/** Whether a point is on an island, at least `margin` in from its coast. */
function onIsland(island: Island, x: number, y: number, margin = 0): boolean {
  const dx = x - island.x;
  const dy = y - island.y;
  return Math.hypot(dx, dy) < coast(island)(Math.atan2(dy, dx) - island.turn) - margin;
}

/** The outline `grow` past an island's coast, or inside it where negative, wavering by up to
 * `waver` of its own, as a reef reaches further out on one side than another. */
function band(island: Island, grow: number, waver = 0, seed = 0): string {
  const reach = coast(island);
  const own = waves(island.seed * 97 + seed, [0.5, 0.3, 0.2]);
  const round = Math.PI * (island.rx + island.ry + 2 * grow);
  const steps = Math.min(MOST, Math.max(FEWEST, Math.round(round / SPACING)));
  const points: [number, number][] = [];
  for (let i = 0; i < steps; i++) {
    const angle = (2 * Math.PI * i) / steps;
    const r = Math.max(0.3, reach(angle) + grow + waver * own(angle));
    points.push([
      island.x + r * Math.cos(angle + island.turn),
      island.y + r * Math.sin(angle + island.turn)
    ]);
  }
  return smooth(points);
}

/** A smooth closed curve about `points`, through the middle of each side between them, each one
 * pulling the curve towards it (a quadratic B-spline). */
function smooth(points: [number, number][]): string {
  const n = points.length;
  const middle = (i: number) => {
    const [x0, y0] = points[i % n];
    const [x1, y1] = points[(i + 1) % n];
    return `${at((x0 + x1) / 2)} ${at((y0 + y1) / 2)}`;
  };
  let d = `M${middle(n - 1)}`;
  for (let i = 0; i < n; i++) d += `Q${at(points[i][0])} ${at(points[i][1])} ${middle(i)}`;
  return d + 'Z';
}

/** Circles as one path, so overlapping ones fill as one. */
function circles(list: readonly Circle[]): string {
  return list
    .map(({ x, y, r }) => {
      const arc = `a${at(r)} ${at(r)} 0 1 0`;
      return `M${at(x - r)} ${at(y)}${arc} ${at(2 * r)} 0${arc} ${at(-2 * r)} 0`;
    })
    .join('');
}

/** A rectangle `w` by `h` about `x`, `y`, turned by `turn`, from `v0` to `v1` of its height. */
function rect(x: number, y: number, turn: number, w: number, v0: number, v1: number): string {
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const corner = (u: number, v: number) =>
    `${at(x + u * cos - v * sin)} ${at(y + u * sin + v * cos)}`;
  return `M${corner(-w / 2, v0)}L${corner(w / 2, v0)}L${corner(w / 2, v1)}L${corner(-w / 2, v1)}Z`;
}

/** An island's water and shore: its shallows, deepest first, the surf along their edge and along
 * its beach, the wet sand and the dry. */
function shore(island: Island, shapes: Shape[]): void {
  const { reef } = island;
  if (reef > 3) {
    shapes.push({ d: band(island, reef, reef * 0.25, 1), fill: SEA.reef, opacity: 0.55 });
    shapes.push({ d: band(island, reef * 0.62, reef * 0.18, 2), fill: SEA.shoal });
  }
  shapes.push({ d: band(island, reef * 0.3, reef * 0.08, 3), fill: SEA.lagoon });
  if (reef > 3) {
    const edge = band(island, reef * 0.62, reef * 0.18, 2);
    shapes.push({ d: edge, stroke: SEA.surf, strokeWidth: 0.3, opacity: 0.35 });
  }
  shapes.push({ d: band(island, 0.7), fill: SEA.surf, opacity: 0.85 });
  shapes.push({ d: band(island, 0.25), fill: SEA.wet });
  shapes.push({ d: band(island, -0.2), fill: SEA.sand });
}

/** Up to `count` trees in groves on an island, where the field shows it, none nearer its beach
 * than `margin`, nor where `bare` says, each about `size` across; the ones further south drawn
 * over the ones north of them, as seen from above. */
function trees(
  island: Island,
  {
    count,
    margin,
    size,
    seed,
    bare
  }: {
    count: number;
    margin: number;
    size: number;
    seed: number;
    bare?: (x: number, y: number) => boolean;
  }
): Tree[] {
  const random = seeded(seed);
  const spot = () => ({
    x: island.x + (random() - 0.5) * 2 * island.rx,
    y: island.y + (random() - 0.5) * 2 * island.ry
  });
  const shown = (x: number, y: number) =>
    x > -2 && x < FIELD.width + 2 && y > -2 && y < FIELD.height + 2;
  const groves: { x: number; y: number }[] = [];
  for (let tries = 0; groves.length < Math.ceil(count / 9) && tries < 200; tries++) {
    const grove = spot();
    if (shown(grove.x, grove.y) && onIsland(island, grove.x, grove.y, margin + 1)) {
      groves.push(grove);
    }
  }
  const spread = Math.min(island.rx, island.ry) * 0.7;
  const placed: Tree[] = [];
  for (let tries = 0; groves.length > 0 && placed.length < count && tries < count * 40; tries++) {
    const grove = groves[Math.floor(random() * groves.length)];
    const x = grove.x + (random() + random() - 1) * spread;
    const y = grove.y + (random() + random() - 1) * spread;
    const r = (size / 2) * (0.7 + 0.5 * random());
    const tone = random() < 0.5 ? 0 : 1;
    if (!shown(x, y) || !onIsland(island, x, y, margin) || bare?.(x, y)) continue;
    if (placed.some((t) => Math.hypot(t.x - x, t.y - y) < (t.r + r) * 0.62)) continue;
    placed.push({ x, y, r, tone });
  }
  return placed.sort((a, b) => a.y - b.y);
}

/** Palms along the atoll's ring, between its beach and its lagoon, round its northern side. */
function palms(): Tree[] {
  const { x, y, turn } = ATOLL;
  const u = (ATOLL.rx + ATOLL_LAGOON.rx) / 2;
  const v = (ATOLL.ry + ATOLL_LAGOON.ry) / 2;
  return Array.from({ length: 9 }, (_, i) => {
    const t = Math.PI * (0.95 + i * 0.13);
    const [a, b] = [u * Math.cos(t), v * Math.sin(t)];
    return {
      x: x + a * Math.cos(turn) - b * Math.sin(turn),
      y: y + a * Math.sin(turn) + b * Math.cos(turn),
      r: 0.9,
      tone: i % 2 === 0 ? 0 : 1
    };
  });
}

/** Woods, as four paths: the trees' shadows, their canopies in each green, and the sun on their
 * tops. */
function woods(list: Tree[], shapes: Shape[]): void {
  const shadows = list.map(({ x, y, r }) => ({ x: x + r * 0.35, y: y + r * 0.45, r }));
  shapes.push({ d: circles(shadows), fill: SEA.shade, opacity: 0.55 });
  for (const tone of [0, 1] as const) {
    shapes.push({ d: circles(list.filter((t) => t.tone === tone)), fill: SEA.canopy[tone] });
  }
  const tops = list.map(({ x, y, r }) => ({ x: x - r * 0.3, y: y - r * 0.32, r: r * 0.45 }));
  shapes.push({ d: circles(tops), fill: SEA.leaf, opacity: 0.8 });
}

/** Thin arcs of swell across the open water, kept off the islands' shallows. */
function swell(): string {
  const random = seeded(51);
  let d = '';
  for (let i = 0; i < 70; i++) {
    const x = random() * FIELD.width;
    const y = random() * FIELD.height;
    const w = 1.6 + random() * 2.4;
    if (ISLANDS.some((island) => onIsland(island, x, y, -island.reef - 2))) continue;
    d += `M${at(x - w)} ${at(y)}q${at(w)} -0.9 ${at(2 * w)} 0`;
  }
  return d;
}

/** The village: its houses seen from above, each roof's north side in the sun and its south side
 * in shade, and its pier, from the beach out across the lagoon. */
function village(shapes: Shape[]): void {
  const walls = HOUSES.map(([x, y, turn]) => rect(x, y, turn, 2.3, -0.85, 0.85));
  const lit = HOUSES.map(([x, y, turn]) => rect(x, y, turn, 2, -0.7, 0));
  const shaded = HOUSES.map(([x, y, turn]) => rect(x, y, turn, 2, 0, 0.7));
  shapes.push({ d: walls.join(''), fill: SEA.wall });
  shapes.push({ d: lit.join(''), fill: SEA.roof });
  shapes.push({ d: shaded.join(''), fill: SEA.ridge });
  const beach = coast(EAST)(PIER_ANGLE - EAST.turn) - 1;
  const [x, y] = [EAST.x + beach * Math.cos(PIER_ANGLE), EAST.y + beach * Math.sin(PIER_ANGLE)];
  // Along its length from the beach, which a rectangle's height is.
  shapes.push({ d: rect(x, y, PIER_ANGLE - Math.PI / 2, 0.8, 0, 5.5), fill: SEA.pier });
}

/** A sailing boat out past the east island's reef, its wake behind it. */
function boat(shapes: Shape[]): void {
  const wake = 'M118.5 70.8l-3.4 2.9M118.5 70.8l-1.3 4';
  shapes.push({ d: wake, stroke: SEA.surf, strokeWidth: 0.3, opacity: 0.45 });
  shapes.push({ d: 'M119.6 68.4c.9.6.9 2 .1 2.8l-1.5-.6c-.2-1 .3-1.9 1.4-2.2z', fill: SEA.hull });
  shapes.push({ d: 'M119.2 68.9l.3 2.2-1.4-.5z', fill: SEA.sail, opacity: 0.9 });
}

/** The backdrop's shapes, in the order they are drawn, from the water up to the boat; the clouds
 * go over them. */
export function backdrop(): Shape[] {
  const shapes: Shape[] = [{ d: swell(), stroke: SEA.surf, strokeWidth: 0.28, opacity: 0.16 }];
  for (const rock of ROCKS) {
    shapes.push({ d: band(rock, rock.reef), fill: SEA.surf, opacity: 0.55 });
    shapes.push({ d: band(rock, 0), fill: SEA.stone });
    shapes.push({
      d: band({ ...rock, x: rock.x - 0.25, y: rock.y - 0.3 }, -0.4),
      fill: SEA.lichen
    });
  }
  for (const island of ISLANDS) shore(island, shapes);
  // The atoll's ring of sand holds its lagoon.
  shapes.push({ d: band(ATOLL_LAGOON, 0.6), fill: SEA.surf, opacity: 0.6 });
  shapes.push({ d: band(ATOLL_LAGOON, 0), fill: SEA.lagoon });
  for (const island of [EAST, SOUTH_WEST, ISLET, SANDBANK]) {
    shapes.push({ d: band(island, -1.4, 0.5, 4), fill: SEA.grass });
  }
  // Each contour smaller than the last and further north-west, towards the sun, with a little
  // shade on its far side.
  for (const [size, fill] of CONTOURS) {
    const shift = (1 - size) * 2.6;
    const contour = {
      ...HILL,
      x: HILL.x - shift,
      y: HILL.y - shift * 1.2,
      rx: HILL.rx * size,
      ry: HILL.ry * size
    };
    const shade = { ...contour, x: contour.x + 0.7, y: contour.y + 0.9 };
    shapes.push({ d: band(shade, 0), fill: SEA.shade, opacity: 0.16 });
    shapes.push({ d: band(contour, 0), fill });
  }
  village(shapes);
  const woodland = { ...HILL, rx: HILL.rx * 1.1, ry: HILL.ry * 1.1 };
  const clearing = (x: number, y: number) =>
    onIsland(woodland, x, y) || HOUSES.some(([hx, hy]) => Math.hypot(hx - x, hy - y) < 2.6);
  woods(trees(EAST, { count: 80, margin: 2.2, size: 3.4, seed: 61, bare: clearing }), shapes);
  woods(trees(SOUTH_WEST, { count: 40, margin: 2.2, size: 3.2, seed: 62 }), shapes);
  woods(trees(ISLET, { count: 4, margin: 1, size: 2.2, seed: 64 }), shapes);
  woods(palms(), shapes);
  boat(shapes);
  return shapes;
}

/** A cloud about `x`, `y`, `size` across, its puffs set by `seed` and largest in its middle. */
export function cloud(x: number, y: number, size: number, seed: number): Cloud {
  const random = seeded(seed);
  const puffs: Circle[] = Array.from({ length: 16 }, () => {
    const along = (random() - 0.5) * size;
    const middle = 1 - (2 * Math.abs(along)) / size;
    return {
      x: x + along,
      y: y + along * 0.18 + (random() - 0.5) * size * 0.22 * middle,
      r: size * (0.07 + 0.13 * middle) * (0.75 + 0.5 * random())
    };
  });
  const tops = puffs.map(({ x, y, r }) => ({ x: x - r * 0.2, y: y - r * 0.26, r: r * 0.76 }));
  const shadow = puffs.map(({ x, y, r }) => ({ x: x + CLOUD_SHADOW.x, y: y + CLOUD_SHADOW.y, r }));
  return { body: circles(puffs), tops: circles(tops), shadow: circles(shadow) };
}

export const SHAPES: readonly Shape[] = backdrop();
export const CLOUDS: readonly Cloud[] = [cloud(127, 3, 30, 71), cloud(8, 56, 20, 72)];
