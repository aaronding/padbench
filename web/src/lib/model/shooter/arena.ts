// The first-person shooter test's arena (docs/plan.md, The first-person shooter test): one walled
// square of boxes, and what moves in it needs of them: bodies kept out of the boxes, sliding along
// them, standing on them and bumping their heads under them; rays, for shots and for what a bot
// can see; and the grid the bots find their way over, with the paths they take on it. Plain data
// in metres, y up and the player first facing -z, as the 3D view draws it; nothing here draws.

/** What a box is, which says how it is drawn. */
export type BlockKind = 'wall' | 'platform' | 'step' | 'pillar' | 'cover' | 'crate';

/** A box standing in the arena, by its least and greatest corners. */
export interface Block {
  kind: BlockKind;
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
}

/** Half the arena's side: the floor runs from -HALF to HALF in x and in z. */
export const HALF = 20;
/** How high the arena's walls stand. */
export const WALL_HEIGHT = 4;

/** Smaller differences than this, in metres, are the same place. */
const EPSILON = 1e-6;

function block(
  kind: BlockKind,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  y1: number,
  y0 = 0
): Block {
  return { kind, x0, y0, z0, x1, y1, z1 };
}

/** The arena: four walls round a square of 40 m, two raised platforms in opposite corners, each
 * with a step up to it, pillars, low walls to take cover behind, and crates, some of them stacked. */
export const BLOCKS: readonly Block[] = [
  block('wall', -HALF - 1, HALF + 1, -HALF - 1, -HALF, WALL_HEIGHT),
  block('wall', -HALF - 1, HALF + 1, HALF, HALF + 1, WALL_HEIGHT),
  block('wall', -HALF - 1, -HALF, -HALF, HALF, WALL_HEIGHT),
  block('wall', HALF, HALF + 1, -HALF, HALF, WALL_HEIGHT),
  block('platform', 11, 17, -17, -11, 1),
  block('platform', -17, -11, 11, 17, 1),
  block('step', 10, 11, -12, -11, 0.5),
  block('step', -11, -10, 11, 12, 0.5),
  block('pillar', -9, -7, -9, -7, WALL_HEIGHT),
  block('pillar', 7, 9, 7, 9, WALL_HEIGHT),
  block('pillar', -15, -13, -7, -5, WALL_HEIGHT),
  block('pillar', 13, 15, 5, 7, WALL_HEIGHT),
  block('cover', -6, -1, 2, 2.5, 1.2),
  block('cover', 1, 6, -2.5, -2, 1.2),
  block('cover', -14, -13.5, -13, -8, 1.2),
  block('cover', 13.5, 14, 8, 13, 1.2),
  block('cover', -4, 4, -14.5, -14, 1.2),
  block('crate', 2, 3, 4, 5, 1),
  block('crate', 3, 4, 4, 5, 1),
  block('crate', 2, 3, 4, 5, 2, 1),
  block('crate', -4, -3, -6, -5, 1),
  block('crate', -4, -3, -5, -4, 1),
  block('crate', 16, 17, 14, 15, 1),
  block('crate', -17, -16, -15, -14, 1),
  block('crate', -2, -1, 8, 9, 1),
  block('crate', 5, 6, -10, -9, 1),
  block('crate', 5, 6, -10, -9, 2, 1),
  block('crate', 9, 10, -4, -3, 1)
];

/** Where the player starts, its feet, facing -z. */
export const START = { x: 0, z: 16 } as const;

/** Where bots come in, along the arena's edge. */
export const SPAWNS: readonly { x: number; z: number }[] = [
  { x: -6, z: -18 },
  { x: 6, z: -18 },
  { x: 18, z: -5 },
  { x: 18, z: 4 },
  { x: -8, z: 18 },
  { x: 8, z: 18 },
  { x: -18, z: -2 },
  { x: -18, z: 6 }
];

/** Where bots walk on patrol, one after another at random. */
export const PATROL: readonly { x: number; z: number }[] = [
  { x: -12, z: -16 },
  { x: 0, z: -9 },
  { x: 10, z: -7 },
  { x: 17, z: 0 },
  { x: 11, z: 12 },
  { x: 0, z: 11 },
  { x: -9, z: 6 },
  { x: -17, z: 0 },
  { x: -10, z: -2 },
  { x: 4, z: 1 }
];

/** Something upright that moves in the arena: its feet's middle, and how wide and tall it is. */
export interface Body {
  x: number;
  y: number;
  z: number;
  /** Half its width, the same across and deep. */
  radius: number;
  height: number;
}

/** Whether the body overlaps the block, with its feet on the block's top or its head at its
 * underside counting as clear of it. */
function overlaps(body: Body, b: Block): boolean {
  const r = body.radius;
  return (
    body.x + r > b.x0 + EPSILON &&
    body.x - r < b.x1 - EPSILON &&
    body.z + r > b.z0 + EPSILON &&
    body.z - r < b.z1 - EPSILON &&
    body.y + body.height > b.y0 + EPSILON &&
    body.y < b.y1 - EPSILON
  );
}

/** Moves a body across the floor by `dx` and `dz`, one axis and then the other, so one that runs
 * into a block stops at its face and slides along it. Says whether it ran into one. */
export function slide(body: Body, dx: number, dz: number, blocks = BLOCKS): boolean {
  let blocked = false;
  if (dx !== 0) {
    body.x += dx;
    for (const b of blocks) {
      if (!overlaps(body, b)) continue;
      body.x = dx > 0 ? b.x0 - body.radius : b.x1 + body.radius;
      blocked = true;
    }
  }
  if (dz !== 0) {
    body.z += dz;
    for (const b of blocks) {
      if (!overlaps(body, b)) continue;
      body.z = dz > 0 ? b.z0 - body.radius : b.z1 + body.radius;
      blocked = true;
    }
  }
  return blocked;
}

/** Moves a body up or down by `dy`: one coming down lands on the floor or the top of a block, and
 * one going up stops under one. Says which it met: 'ground', 'head' or nothing. */
export function rise(body: Body, dy: number, blocks = BLOCKS): 'ground' | 'head' | undefined {
  body.y += dy;
  if (dy < 0 && body.y <= 0) {
    body.y = 0;
    return 'ground';
  }
  let met: 'ground' | 'head' | undefined;
  for (const b of blocks) {
    if (!overlaps(body, b)) continue;
    if (dy < 0) {
      body.y = b.y1;
      met = 'ground';
    } else {
      body.y = b.y0 - body.height;
      met = 'head';
    }
  }
  return met;
}

/** Whether a body stands on something: the floor, or a block's top just under its feet. */
export function grounded(body: Body, blocks = BLOCKS): boolean {
  if (body.y <= EPSILON) return true;
  const r = body.radius;
  for (const b of blocks) {
    if (Math.abs(body.y - b.y1) > 0.01) continue;
    if (body.x + r > b.x0 && body.x - r < b.x1 && body.z + r > b.z0 && body.z - r < b.z1) {
      return true;
    }
  }
  return false;
}

/** How far along a ray from `o` in direction `d` it enters the box, or Infinity where it misses
 * it or the box is behind the ray. A ray starting inside the box enters it at 0. */
export function rayBox(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number
): number {
  let near = 0;
  let far = Infinity;
  // The slabs, one axis at a time.
  for (let axis = 0; axis < 3; axis++) {
    const o = axis === 0 ? ox : axis === 1 ? oy : oz;
    const d = axis === 0 ? dx : axis === 1 ? dy : dz;
    const lo = axis === 0 ? x0 : axis === 1 ? y0 : z0;
    const hi = axis === 0 ? x1 : axis === 1 ? y1 : z1;
    if (Math.abs(d) < 1e-12) {
      if (o < lo || o > hi) return Infinity;
      continue;
    }
    const ta = (lo - o) / d;
    const tb = (hi - o) / d;
    const t0 = ta < tb ? ta : tb;
    const t1 = ta < tb ? tb : ta;
    if (t0 > near) near = t0;
    if (t1 < far) far = t1;
    if (near > far) return Infinity;
  }
  return near;
}

/** Where a ray from `o` along the unit direction `d` first meets a block, within `reach`, as its
 * distance, or Infinity where it meets none; `hit`, where given, takes the block. The floor counts
 * as a block too, of kind 'floor'. */
export function castRay(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  reach: number,
  hit?: { block: Block | 'floor' | undefined },
  blocks = BLOCKS
): number {
  let nearest = Infinity;
  let what: Block | 'floor' | undefined;
  if (dy < 0) {
    const t = -oy / dy;
    if (t >= 0 && t < nearest) {
      nearest = t;
      what = 'floor';
    }
  }
  for (const b of blocks) {
    const t = rayBox(ox, oy, oz, dx, dy, dz, b.x0, b.y0, b.z0, b.x1, b.y1, b.z1);
    if (t < nearest) {
      nearest = t;
      what = b;
    }
  }
  if (nearest > reach) return Infinity;
  if (hit) hit.block = what;
  return nearest;
}

/** Whether nothing stands between two points. */
export function clearLine(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  blocks = BLOCKS
): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (length < EPSILON) return true;
  return (
    castRay(ax, ay, az, dx / length, dy / length, dz / length, length, undefined, blocks) ===
    Infinity
  );
}

// ---- The bots' grid ----------------------------------------------------------------------------

/** The grid's cells are this wide, in metres, and it has this many a side. */
export const CELL = 1;
export const CELLS = (2 * HALF) / CELL;

/** The bots' width, half of it, which the grid keeps clear of the blocks, with a little room. */
export const BOT_RADIUS = 0.3;
const GRID_ROOM = 0.05;

/** The cell a point is in, or -1 outside the arena. */
export function cellOf(x: number, z: number): number {
  const i = Math.floor((x + HALF) / CELL);
  const j = Math.floor((z + HALF) / CELL);
  if (i < 0 || j < 0 || i >= CELLS || j >= CELLS) return -1;
  return j * CELLS + i;
}

/** A cell's middle. */
export function cellX(cell: number): number {
  return ((cell % CELLS) + 0.5) * CELL - HALF;
}

export function cellZ(cell: number): number {
  return (Math.floor(cell / CELLS) + 0.5) * CELL - HALF;
}

/** Which cells a bot can stand in the middle of, walking on the floor, since bots never jump: any
 * block on the floor, a platform's included, keeps it out. */
export function walkable(blocks = BLOCKS): Uint8Array {
  const open = new Uint8Array(CELLS * CELLS).fill(1);
  const room = BOT_RADIUS + GRID_ROOM;
  for (let cell = 0; cell < open.length; cell++) {
    const x = cellX(cell);
    const z = cellZ(cell);
    for (const b of blocks) {
      if (b.y0 > 1.8) continue;
      if (x > b.x0 - room && x < b.x1 + room && z > b.z0 - room && z < b.z1 + room) {
        open[cell] = 0;
        break;
      }
    }
  }
  return open;
}

const DIAGONAL = Math.SQRT2;

/** A straight line is checked down its middle and along both of a bot's sides. */
const SIDES = [-BOT_RADIUS, 0, BOT_RADIUS] as const;

/** Paths over the grid, found with A*, from the cell a bot stands in to the open cell nearest the
 * one it heads for, and pulled straight wherever nothing stands in the way. Its arrays are made
 * once, so finding a path allocates nothing. */
export class Grid {
  readonly open: Uint8Array;
  /** For each cell, the open cell nearest it, itself where it is open. */
  readonly nearest: Int32Array;
  readonly #cost = new Float64Array(CELLS * CELLS);
  readonly #from = new Int32Array(CELLS * CELLS);
  /** When each cell was last reached or closed, by the search's number, so nothing is cleared
   * between searches. */
  readonly #seen = new Uint32Array(CELLS * CELLS);
  readonly #closed = new Uint32Array(CELLS * CELLS);
  /** The open set, a binary heap of cells by their estimated cost. */
  readonly #heap = new Int32Array(CELLS * CELLS);
  readonly #score = new Float64Array(CELLS * CELLS);
  /** The path as found, cell by cell, before it is pulled straight. */
  readonly #cells = new Int32Array(CELLS * CELLS);
  #size = 0;
  #search = 0;

  constructor(blocks = BLOCKS) {
    this.open = walkable(blocks);
    this.nearest = nearestOpen(this.open);
  }

  /** Finds a path from (`fx`, `fz`) to the open cell nearest (`tx`, `tz`), into `path` as cells,
   * the start's left out, pulled straight; returns how many it holds, 0 where it is already there
   * or nothing leads there. */
  find(fx: number, fz: number, tx: number, tz: number, path: Int32Array): number {
    const start = this.#openNear(fx, fz);
    const goal = this.#openNear(tx, tz);
    if (start < 0 || goal < 0 || start === goal) return 0;
    const search = ++this.#search;
    this.#size = 0;
    this.#cost[start] = 0;
    this.#from[start] = -1;
    this.#seen[start] = search;
    this.#push(start, this.#estimate(start, goal));
    while (this.#size > 0) {
      const cell = this.#pop();
      if (cell === goal) return this.#trace(start, goal, path);
      if (this.#closed[cell] === search) continue;
      this.#closed[cell] = search;
      const i = cell % CELLS;
      const j = Math.floor(cell / CELLS);
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          if (di === 0 && dj === 0) continue;
          const ni = i + di;
          const nj = j + dj;
          if (ni < 0 || nj < 0 || ni >= CELLS || nj >= CELLS) continue;
          const next = nj * CELLS + ni;
          if (!this.open[next] || this.#closed[next] === search) continue;
          // No cutting a corner: both cells beside a diagonal step must be open.
          if (di !== 0 && dj !== 0 && (!this.open[j * CELLS + ni] || !this.open[nj * CELLS + i])) {
            continue;
          }
          const cost = this.#cost[cell] + (di !== 0 && dj !== 0 ? DIAGONAL : 1);
          if (this.#seen[next] === search && cost >= this.#cost[next]) continue;
          this.#seen[next] = search;
          this.#cost[next] = cost;
          this.#from[next] = cell;
          this.#push(next, cost + this.#estimate(next, goal));
        }
      }
    }
    return 0;
  }

  /** Whether a bot can walk straight between two points, every cell under the line open. */
  straight(ax: number, az: number, bx: number, bz: number): boolean {
    const dx = bx - ax;
    const dz = bz - az;
    const length = Math.sqrt(dx * dx + dz * dz);
    const steps = Math.ceil(length / (CELL / 4));
    // Square to the line, to its sides, so a bot walking it never clips a corner.
    const sx = length > 0 ? -dz / length : 0;
    const sz = length > 0 ? dx / length : 0;
    for (let k = 0; k <= steps; k++) {
      const t = steps === 0 ? 0 : k / steps;
      for (const side of SIDES) {
        const cell = cellOf(ax + dx * t + sx * side, az + dz * t + sz * side);
        if (cell < 0 || !this.open[cell]) return false;
      }
    }
    return true;
  }

  #openNear(x: number, z: number): number {
    const cell = cellOf(
      Math.min(HALF - EPSILON, Math.max(-HALF, x)),
      Math.min(HALF - EPSILON, Math.max(-HALF, z))
    );
    return cell < 0 ? -1 : this.nearest[cell];
  }

  #estimate(cell: number, goal: number): number {
    const di = Math.abs((cell % CELLS) - (goal % CELLS));
    const dj = Math.abs(Math.floor(cell / CELLS) - Math.floor(goal / CELLS));
    return Math.max(di, dj) + (DIAGONAL - 1) * Math.min(di, dj);
  }

  /** Writes the path from `start` to `goal` into `path`, from its first step, keeping only the
   * cells a bot cannot walk straight past, as many as `path` holds. */
  #trace(start: number, goal: number, path: Int32Array): number {
    const cells = this.#cells;
    let length = 0;
    for (let cell = goal; cell !== start; cell = this.#from[cell]) cells[length++] = cell;
    for (let a = 0, b = length - 1; a < b; a++, b--) {
      const cell = cells[a];
      cells[a] = cells[b];
      cells[b] = cell;
    }
    // Pulled straight: from each kept cell, on to the furthest one it can walk to in a line.
    let kept = 0;
    let from = start;
    let k = 0;
    while (k < length && kept < path.length) {
      let furthest = k;
      for (let n = length - 1; n > k; n--) {
        if (this.straight(cellX(from), cellZ(from), cellX(cells[n]), cellZ(cells[n]))) {
          furthest = n;
          break;
        }
      }
      path[kept++] = cells[furthest];
      from = cells[furthest];
      k = furthest + 1;
    }
    return kept;
  }

  #push(cell: number, score: number): void {
    let k = this.#size++;
    this.#heap[k] = cell;
    this.#score[k] = score;
    while (k > 0) {
      const parent = (k - 1) >> 1;
      if (this.#score[parent] <= this.#score[k]) break;
      this.#swap(k, parent);
      k = parent;
    }
  }

  #pop(): number {
    const top = this.#heap[0];
    this.#size--;
    if (this.#size > 0) {
      this.#heap[0] = this.#heap[this.#size];
      this.#score[0] = this.#score[this.#size];
      let k = 0;
      for (;;) {
        const left = 2 * k + 1;
        const right = left + 1;
        let least = k;
        if (left < this.#size && this.#score[left] < this.#score[least]) least = left;
        if (right < this.#size && this.#score[right] < this.#score[least]) least = right;
        if (least === k) break;
        this.#swap(k, least);
        k = least;
      }
    }
    return top;
  }

  #swap(a: number, b: number): void {
    const cell = this.#heap[a];
    const score = this.#score[a];
    this.#heap[a] = this.#heap[b];
    this.#score[a] = this.#score[b];
    this.#heap[b] = cell;
    this.#score[b] = score;
  }
}

/** For each cell, the open cell nearest it, by a search out from every open cell at once. */
function nearestOpen(open: Uint8Array): Int32Array {
  const nearest = new Int32Array(open.length).fill(-1);
  const queue = new Int32Array(open.length);
  let head = 0;
  let tail = 0;
  for (let cell = 0; cell < open.length; cell++) {
    if (!open[cell]) continue;
    nearest[cell] = cell;
    queue[tail++] = cell;
  }
  while (head < tail) {
    const cell = queue[head++];
    const i = cell % CELLS;
    const j = Math.floor(cell / CELLS);
    for (const [di, dj] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ]) {
      const ni = i + di;
      const nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= CELLS || nj >= CELLS) continue;
      const next = nj * CELLS + ni;
      if (nearest[next] !== -1) continue;
      nearest[next] = nearest[cell];
      queue[tail++] = next;
    }
  }
  return nearest;
}
