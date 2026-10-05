// The racing test's circuit (docs/plan.md, The racing test): one closed circuit, laid as roads
// are, its straights and corners joined by spirals whose curvature grows from none to the
// corner's and back, worked out a metre at a time. Across it, from its middle out: the road, a
// kerb through every corner, grass, and a barrier, each side's as far out as its piece says; a
// corner's camber or banking tilts the road and its kerbs, the grass beyond each side lying level
// at the height its edge reaches. Where a body is on the circuit, and on what, comes from the
// nearest point of its middle, looked for from where it was last, so a read costs a few
// comparisons and allocates nothing.
//
// Directions are the 3D games' (docs/plan.md, The first-person shooter test): metres, y up, a
// heading of 0 facing -z and growing to the left, and across the circuit, left positive.

/** A piece of the circuit, as it is driven: a straight, `fit` for the two whose lengths close
 * the circuit, or a corner turning `turn` degrees, left positive, at `radius` metres between two
 * spirals `spiral` metres long. `bank` tilts a corner's road towards its inside, in degrees, or
 * away from it, negative; `runoff` is the grass's width to the barrier on each side, left first. */
export type Piece =
  | { straight: number | 'fit'; runoff?: readonly [number, number] }
  | {
      turn: number;
      radius: number;
      spiral: number;
      bank?: number;
      runoff?: readonly [number, number];
    };

/** The road's half-width, and the kerbs' width past it, in metres. */
export const ROAD_HALF = 6;
export const KERB = 1.2;
/** The grass's width to the barrier where a piece says none. */
const RUNOFF = 10;

/** The circuit, from the start of its main straight: a hairpin at its end; a left-hander whose
 * camber falls away; fast esses; a tight right-hander; a chicane; a right-hander banked at 10°; a
 * flat-out kink; and a quick right onto the main straight. */
export const PIECES: readonly Piece[] = [
  { straight: 583.5, runoff: [12, 12] },
  { turn: -160, radius: 16, spiral: 14, bank: 3, runoff: [30, 4] },
  { straight: 84.6, runoff: [10, 8] },
  { turn: 80, radius: 50, spiral: 25, bank: -2, runoff: [6, 14] },
  { straight: 24.3 },
  { turn: -50, radius: 130, spiral: 40, bank: 2, runoff: [16, 6] },
  { straight: 34.8 },
  { turn: 50, radius: 130, spiral: 40, bank: 2, runoff: [6, 16] },
  { straight: 86.7 },
  { turn: -90, radius: 35, spiral: 20, bank: 3, runoff: [22, 5] },
  { straight: 136.7, runoff: [10, 8] },
  { turn: 36, radius: 18, spiral: 8, runoff: [4, 10] },
  { straight: 16.1, runoff: [6, 6] },
  { turn: -34, radius: 18, spiral: 8, runoff: [10, 4] },
  { straight: 'fit' },
  { turn: -102, radius: 80, spiral: 45, bank: 10, runoff: [14, 8] },
  { straight: 55.4 },
  { turn: 15, radius: 400, spiral: 40, bank: 1, runoff: [8, 8] },
  { straight: 10.4, runoff: [8, 8] },
  { turn: -15, radius: 400, spiral: 40, bank: 1, runoff: [8, 8] },
  { straight: 'fit' },
  { turn: -90, radius: 60, spiral: 30, bank: 3, runoff: [20, 6] }
];

/** Where the car starts: this far along the main straight. */
export const START_AT = 120;

/** A kerb runs this far past each end of its corner. */
const KERB_PAST = 8;
/** The tilt and the run-off change from one piece's to the next's over this distance each way, in
 * metres. */
const EASE = 20;
/** A barrier on a corner's inside stays within this share of its radius, so it never folds. */
const INSIDE = 0.85;
/** The step the circuit is worked out in, before its points are spaced a metre apart. */
const FINE = 0.05;

/** What a point of the circuit is: the road, a kerb or the grass. */
export type Surface = 'road' | 'kerb' | 'grass';

/** Where a point is on the circuit, as `place` finds it. */
export interface Where {
  /** The nearest point of the middle, and how far round from the start, in metres. */
  index: number;
  s: number;
  /** How far left of the middle, in metres. */
  d: number;
  /** The circuit's heading there, and its tilt, left side up, both in radians. */
  heading: number;
  roll: number;
  /** The ground's height there. */
  height: number;
  /** How far the barriers are, left and right of the middle. */
  left: number;
  right: number;
  surface: Surface;
}

export function nowhere(): Where {
  return {
    index: 0,
    s: 0,
    d: 0,
    heading: 0,
    roll: 0,
    height: 0,
    left: 0,
    right: 0,
    surface: 'road'
  };
}

export class Track {
  /** How many points it is worked out at, a metre or so apart, and how far apart. */
  readonly count: number;
  readonly spacing: number;
  readonly length: number;
  /** Each point's position, heading, curvature (left positive, per metre) and tilt (left side
   * up, in radians); the middle's height, and the barriers' distances left and right. */
  readonly x: Float64Array;
  readonly z: Float64Array;
  readonly heading: Float64Array;
  readonly curvature: Float64Array;
  readonly roll: Float64Array;
  readonly middle: Float64Array;
  readonly barrierLeft: Float64Array;
  readonly barrierRight: Float64Array;
  /** Whether a kerb runs along each side. */
  readonly kerbLeft: Uint8Array;
  readonly kerbRight: Uint8Array;
  /** The circuit's extent, barriers included. */
  readonly bounds: { minX: number; maxX: number; minZ: number; maxZ: number };

  constructor(pieces: readonly Piece[] = PIECES) {
    const laid = lay(fitted(pieces));
    const count = Math.round(laid.length);
    const spacing = laid.length / count;
    this.count = count;
    this.spacing = spacing;
    this.length = laid.length;
    this.x = new Float64Array(count);
    this.z = new Float64Array(count);
    this.heading = new Float64Array(count);
    this.curvature = new Float64Array(count);
    this.roll = new Float64Array(count);
    this.middle = new Float64Array(count);
    this.barrierLeft = new Float64Array(count);
    this.barrierRight = new Float64Array(count);
    this.kerbLeft = new Uint8Array(count);
    this.kerbRight = new Uint8Array(count);

    // Each point takes the finely laid point nearest its distance round, and its piece's tilt,
    // run-off and kerbs, which then ease from one piece's to the next's.
    const pieceOf = new Int32Array(count);
    let k = 0;
    for (let i = 0; i < count; i++) {
      const s = i * spacing;
      while (k + 1 < laid.along.length && laid.along[k + 1] <= s) k++;
      const near =
        k + 1 < laid.along.length && laid.along[k + 1] - s < s - laid.along[k] ? k + 1 : k;
      this.x[i] = laid.x[near];
      this.z[i] = laid.z[near];
      this.heading[i] = laid.heading[near];
      this.curvature[i] = laid.curvature[near];
      pieceOf[i] = laid.piece[near];
    }
    const rawRoll = new Float64Array(count);
    const rawLeft = new Float64Array(count);
    const rawRight = new Float64Array(count);
    for (let i = 0; i < count; i++) {
      const piece = pieces[pieceOf[i]];
      const [left, right] = piece.runoff ?? [RUNOFF, RUNOFF];
      rawLeft[i] = left;
      rawRight[i] = right;
      if ('turn' in piece) {
        // Banked into a corner raises its outside: the left for a right-hander.
        rawRoll[i] = ((piece.bank ?? 0) * Math.PI) / 180 / (piece.turn < 0 ? 1 : -1);
      }
    }
    const ease = Math.max(1, Math.round(EASE / spacing));
    this.roll.set(smoothed(rawRoll, ease));
    const runLeft = smoothed(rawLeft, ease);
    const runRight = smoothed(rawRight, ease);
    const kerbs = Math.round(KERB_PAST / spacing);
    for (let i = 0; i < count; i++) {
      const tilt = Math.abs(Math.tan(this.roll[i]));
      // The lower edge of the kerbs stays at the ground's height, the rest raised.
      this.middle[i] = (ROAD_HALF + KERB) * tilt;
      let left = ROAD_HALF + KERB + runLeft[i];
      let right = ROAD_HALF + KERB + runRight[i];
      const k = this.curvature[i];
      if (k > 0) left = Math.min(left, INSIDE / k);
      if (k < 0) right = Math.min(right, INSIDE / -k);
      this.barrierLeft[i] = left;
      this.barrierRight[i] = right;
      if ('turn' in pieces[pieceOf[i]]) {
        for (let j = i - kerbs; j <= i + kerbs; j++) {
          const w = (j + count) % count;
          this.kerbLeft[w] = this.kerbRight[w] = 1;
        }
      }
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < count; i++) {
      const reach = Math.max(this.barrierLeft[i], this.barrierRight[i]);
      minX = Math.min(minX, this.x[i] - reach);
      maxX = Math.max(maxX, this.x[i] + reach);
      minZ = Math.min(minZ, this.z[i] - reach);
      maxZ = Math.max(maxZ, this.z[i] + reach);
    }
    this.bounds = { minX, maxX, minZ, maxZ };
  }

  /** The ground's height at point `i`, `d` metres left of the middle: the road and its kerbs
   * tilted as the point is, and the grass beyond each side level at its edge's height. */
  heightAt(i: number, d: number): number {
    const edge = ROAD_HALF + KERB;
    const across = Math.max(-edge, Math.min(edge, d));
    return this.middle[i] + across * Math.tan(this.roll[i]);
  }

  /** What the ground is at point `i`, `d` metres left of the middle. */
  surfaceAt(i: number, d: number): Surface {
    const across = Math.abs(d);
    if (across <= ROAD_HALF) return 'road';
    if (across <= ROAD_HALF + KERB && (d > 0 ? this.kerbLeft[i] : this.kerbRight[i])) return 'kerb';
    return 'grass';
  }

  /** The point `d` metres left of point `i`'s middle, on the ground, into `out`. */
  pointAt(i: number, d: number, out: { x: number; y: number; z: number }): void {
    const heading = this.heading[i];
    out.x = this.x[i] - Math.cos(heading) * d;
    out.z = this.z[i] + Math.sin(heading) * d;
    out.y = this.heightAt(i, d);
  }

  /** Finds where `x`, `z` is on the circuit, into `out`, starting from the point `out.index`
   * names, as the last read of the same thing left it: the nearest point of the middle, how far
   * left of it, and what is there. */
  place(x: number, z: number, out: Where): void {
    const { count } = this;
    let best = ((out.index % count) + count) % count;
    let bestDistance = this.#distance(best, x, z);
    // Downhill from where it was, either way round; far off, as after a jump, from everywhere.
    for (const way of [1, -1]) {
      for (;;) {
        const next = (best + way + count) % count;
        const distance = this.#distance(next, x, z);
        if (distance >= bestDistance) break;
        best = next;
        bestDistance = distance;
      }
    }
    const far = Math.max(this.barrierLeft[best], this.barrierRight[best]) + 30;
    if (bestDistance > far * far) {
      for (let i = 0; i < count; i++) {
        const distance = this.#distance(i, x, z);
        if (distance < bestDistance) {
          best = i;
          bestDistance = distance;
        }
      }
    }
    // Along the middle from the nearest point, towards the next or the one before, by how far
    // ahead of it the point is.
    const heading = this.heading[best];
    const ax = -Math.sin(heading);
    const az = -Math.cos(heading);
    const dx = x - this.x[best];
    const dz = z - this.z[best];
    const ahead = Math.max(-this.spacing / 2, Math.min(this.spacing / 2, dx * ax + dz * az));
    out.index = best;
    out.s = (best * this.spacing + ahead + this.length) % this.length;
    out.d = dx * -Math.cos(heading) + dz * Math.sin(heading);
    out.heading = heading;
    out.roll = this.roll[best];
    out.height = this.heightAt(best, out.d);
    out.left = this.barrierLeft[best];
    out.right = this.barrierRight[best];
    out.surface = this.surfaceAt(best, out.d);
  }

  /** The point nearest `s` metres round. */
  indexAt(s: number): number {
    const i = Math.round(s / this.spacing);
    return ((i % this.count) + this.count) % this.count;
  }

  #distance(i: number, x: number, z: number): number {
    const dx = x - this.x[i];
    const dz = z - this.z[i];
    return dx * dx + dz * dz;
  }
}

/** The pieces with each `fit` straight given the length that closes the circuit: the end, laid
 * with both at none, comes back to the start once they take it up, since a straight only moves
 * what comes after it along its own heading. */
function fitted(pieces: readonly Piece[]): Piece[] {
  const open = lay(pieces);
  const fits = open.fits;
  if (fits.length !== 2) throw new Error('A circuit closes by two fitted straights.');
  const turn = pieces.reduce((sum, p) => sum + ('turn' in p ? p.turn : 0), 0);
  if (Math.abs(Math.abs(turn) - 360) > 1e-9) throw new Error('A circuit turns once round.');
  const [a, b] = fits.map((h) => [-Math.sin(h), -Math.cos(h)]);
  const det = a[0] * b[1] - a[1] * b[0];
  if (Math.abs(det) < 0.1) throw new Error('The fitted straights must not run side by side.');
  const ex = -open.endX;
  const ez = -open.endZ;
  const lengths = [(ex * b[1] - ez * b[0]) / det, (a[0] * ez - a[1] * ex) / det];
  if (lengths.some((l) => !(l > 0))) throw new Error('The fitted straights cannot close it.');
  let k = 0;
  return pieces.map((p) =>
    'straight' in p && p.straight === 'fit' ? { ...p, straight: lengths[k++] } : p
  );
}

/** The pieces laid end to end every FINE metres or so, from the origin facing -z: each point's
 * distance round, position, heading, curvature and piece, the origin first; the headings of the
 * `fit` straights, laid as none; and where it ends. */
function lay(pieces: readonly Piece[]) {
  // A circuit starts on a straight, or a spiral from one.
  const along: number[] = [0];
  const x: number[] = [0];
  const z: number[] = [0];
  const heading: number[] = [0];
  const curvature: number[] = [0];
  const piece: number[] = [0];
  const fits: number[] = [];
  let px = 0;
  let pz = 0;
  let h = 0;
  let length = 0;
  // A step of `ds` metres along which the curvature goes from `k0` to `k1`, its heading at its
  // middle the mean of the two ends', which is exact for curvature that changes evenly.
  const step = (ds: number, k0: number, k1: number, p: number) => {
    const turn = ((k0 + k1) / 2) * ds;
    const mid = h + ((3 * k0 + k1) / 8) * ds;
    px += -Math.sin(mid) * ds;
    pz += -Math.cos(mid) * ds;
    h += turn;
    length += ds;
    along.push(length);
    x.push(px);
    z.push(pz);
    heading.push(h);
    curvature.push(k1);
    piece.push(p);
  };
  // `steps` steps over `span` metres, the curvature going from `k0` to `k1`.
  const run = (span: number, k0: number, k1: number, p: number) => {
    const steps = Math.max(1, Math.round(span / FINE));
    for (let i = 0; i < steps; i++) {
      step(span / steps, k0 + ((k1 - k0) * i) / steps, k0 + ((k1 - k0) * (i + 1)) / steps, p);
    }
  };
  for (const [p, piece] of pieces.entries()) {
    if ('straight' in piece) {
      if (piece.straight === 'fit') {
        fits.push(h);
        continue;
      }
      run(piece.straight, 0, 0, p);
      continue;
    }
    const angle = (Math.abs(piece.turn) * Math.PI) / 180;
    const k = Math.sign(piece.turn) / piece.radius;
    // The spirals turn half as much as an arc of their length would.
    const arc = angle * piece.radius - piece.spiral;
    if (arc < 0) throw new Error('A spiral longer than its corner.');
    run(piece.spiral, 0, k, p);
    run(arc, k, k, p);
    run(piece.spiral, k, 0, p);
  }
  return { along, x, z, heading, curvature, piece, fits, length, endX: px, endZ: pz };
}

/** `values` smoothed round the circuit by a moving mean `half` points either side, twice, so its
 * steps become even slopes with rounded ends. */
function smoothed(values: Float64Array, half: number): Float64Array {
  let from = values;
  for (let pass = 0; pass < 2; pass++) {
    const n = from.length;
    const to = new Float64Array(n);
    let sum = 0;
    for (let j = -half; j <= half; j++) sum += from[(j + n) % n];
    for (let i = 0; i < n; i++) {
      to[i] = sum / (2 * half + 1);
      sum += from[(i + half + 1) % n] - from[(i - half + n) % n];
    }
    from = to;
  }
  return from;
}
