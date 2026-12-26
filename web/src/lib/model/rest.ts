// Where a stick rests once it is let go, and so its drift (docs/plan.md, The stage): measured
// from releases, the moments a stick springs back from a push and comes to rest, never from a
// thumb holding it still near centre or from the way out of a push.
//
// The stick is judged every hundredth of a second, over the quarter of a second before. It counts
// as still while, over that window, it has stayed within a quarter of its travel of centre, within
// 6% of its travel on each axis, and without creeping: the window's two halves rest within 1.2% of
// each other, and its latest half within 1.2% of where the still stretch began. A still stretch is
// a release when it began within a fifth of a second of the stick being past 30% of its travel, as
// a stick that springs back is, and before any release, a still stretch of a stick that has not
// been pushed since it connected, or since the Sticks card's Reset, counts too. A stretch leaves
// out its latest eighth of a second, since the stick may already have begun to move without leaving
// the tests, and counts only once it keeps 150 ms after that.
//
// Each release gives where the stick rested, the length of its average position, and how much it
// wandered there, the standard deviation of both axes together; one push makes one release, even
// if the stretch after it breaks and opens again. Every reading counts for as long as it held,
// since every source sends a row only when a value changes, and a release still going on counts
// as far as it would be kept. The drift is the furthest release, or the second furthest once
// there are three, so one release onto a resting thumb stops deciding it once two others
// disagree. So it can fall: when a first release takes over from an untouched stick, when a third
// sets the furthest aside, and while the release going on settles. Once two releases agree on it,
// resting within 2% of it or past it, a drift past 10% reads as high. The stick reads as at rest
// within its drift and three times its typical wander of centre, the median over its releases,
// and never past the quarter of its travel a still stick keeps within.
//
// Readings are kept in time buckets rather than one by one, so a pad sending 8,000 rows a second
// costs no more memory than one sending 60, and nothing is allocated for a row. Judging on the
// buckets' edges makes the answer the same whenever it is asked for.

import type { Micros } from '$lib/input/contract';

/** The window over which a stick must be still. */
export const STILL_US = 250_000;
/** A still stick is within this of centre, the dashed ring on a stick circle. */
export const STILL_WITHIN = 0.25;
/** How far a still stick's readings may spread on each axis, and how far the two halves of the
 * window may rest apart before the stick counts as creeping. */
const STILL_SPAN = 0.06;
const STILL_SHIFT = 0.012;
/** A still stretch is a release when it began within this of the stick being past `SPRUNG_FROM`. */
const SPRUNG_US = 200_000;
const SPRUNG_FROM = 0.3;
/** What a stretch drops from its end, and the least it must keep after that. */
const LAG_US = 125_000;
const LEAST_US = 150_000;
/** How close two releases must rest for the drift to be agreed, and past what an agreed drift
 * reads as high: a resting stick there reaches past the dead zone many games leave it. */
export const DRIFT_AGREE = 0.02;
export const DRIFT_HIGH = 0.1;

/** Whether a stick's drift reads as high: agreed, and past `DRIFT_HIGH` as the screen shows it,
 * to a tenth of a percent, so a drift marked High never reads as 10% itself. */
export function driftHigh(rest: RestMeasure): boolean {
  return rest.agreed && Math.round(rest.drift * 1000) > Math.round(DRIFT_HIGH * 1000);
}

/** The releases whose wander is remembered, for the typical wander. */
const WANDER_KEPT = 32;

/** The latest completed releases kept for per-release drift inspection. */
export const RELEASES_KEPT = 40;

/** Readings are summed in buckets of this long, enough of them for the window and a little. */
const BUCKET_US = 10_000;
const BUCKETS = 32;

/** Where a stick rested after one release: its average position (up negative), how far from centre
 * on average, and how much it wandered there. */
export interface Rest {
  x: number;
  y: number;
  offset: number;
  wander: number;
}

/** What is known of a stick's rest at a moment, from its releases so far. */
export interface RestMeasure {
  /** The latest release, the one still going on included. */
  latest: Rest;
  /** The release governing `drift`: untouched rest before any release, the furthest for 1–2
   * releases, or the second furthest from 3 onward. */
  settled: Rest;
  /** How far from centre it reads once let go: the furthest release, or the second furthest once
   * there are three. */
  drift: number;
  /** Within this of centre it reads as at rest: its drift and three times its typical wander. */
  radius: number;
  /** Whether two releases rest within `DRIFT_AGREE` of the drift or past it, so that one release
   * alone does not decide it; always so from three, where the drift is the second furthest. */
  agreed: boolean;
  /** How many releases it has made. */
  releases: number;
  /** Whether `latest` is a release stretch still in progress and not yet committed to history. */
  ongoing: boolean;
}

/** Time-weighted sums of readings: how long they held, and the sums of x, y, x² and y². */
class Sums {
  w = 0;
  x = 0;
  y = 0;
  xx = 0;
  yy = 0;

  add(x: number, y: number, dt: number): void {
    this.w += dt;
    this.x += x * dt;
    this.y += y * dt;
    this.xx += x * x * dt;
    this.yy += y * y * dt;
  }

  addAll(other: Sums, sign: 1 | -1): void {
    this.w += sign * other.w;
    this.x += sign * other.x;
    this.y += sign * other.y;
    this.xx += sign * other.xx;
    this.yy += sign * other.yy;
  }

  clear(): void {
    this.w = this.x = this.y = this.xx = this.yy = 0;
  }

  /** Writes into `rest` where the readings rest on average, as a position and distance from
   * centre, and how much they wander. */
  rest(rest: Rest): Rest {
    const mx = this.x / this.w;
    const my = this.y / this.w;
    const vx = Math.max(0, this.xx / this.w - mx * mx);
    const vy = Math.max(0, this.yy / this.w - my * my);
    rest.x = mx;
    rest.y = my;
    rest.offset = Math.sqrt(mx * mx + my * my);
    rest.wander = Math.sqrt(vx + vy);
    return rest;
  }
}

/** One bucket of time: the readings that held in it, their spread, and their sums. */
class Bucket {
  /** Which bucket of time this is, counted from the clock's zero; -1 while unused. */
  index = -1;
  minX = Infinity;
  maxX = -Infinity;
  minY = Infinity;
  maxY = -Infinity;
  /** The furthest from centre any reading in it was. */
  far = 0;
  readonly sums = new Sums();

  reset(index: number): void {
    this.index = index;
    this.minX = this.minY = Infinity;
    this.maxX = this.maxY = -Infinity;
    this.far = 0;
    this.sums.clear();
  }

  see(x: number, y: number, r: number): void {
    if (x < this.minX) this.minX = x;
    if (x > this.maxX) this.maxX = x;
    if (y < this.minY) this.minY = y;
    if (y > this.maxY) this.maxY = y;
    if (r > this.far) this.far = r;
  }
}

/** A still stretch while it lasts. */
interface Stretch {
  /** Whether it counts: a release, or a stick untouched since it connected. */
  kind: 'release' | 'untouched' | 'still';
  /** When its first window began. */
  readonly began: Micros;
  readonly sums: Sums;
  /** Where it rested on average over its first window, which it must not creep away from. */
  x: number;
  y: number;
}

const zero = (): Rest => ({ x: 0, y: 0, offset: 0, wander: 0 });

/** One stick's rest, from its releases. Feed it every reading in order with `sample`; ask it with
 * `measure`. Not reactive. */
export class RestTrace {
  readonly #buckets = Array.from({ length: BUCKETS }, () => new Bucket());
  /** Whether it has read anything but centre: until then it may be a stick that is not reading. */
  #alive = false;
  /** The latest reading and how far it is from centre, which holds until the next, from when it
   * counts, and up to when its time is summed; and when the latest row came, which may be
   * earlier. */
  #x = 0;
  #y = 0;
  #r = 0;
  #t: Micros | undefined;
  #summed: Micros = -Infinity;
  #row = -Infinity;
  /** When the first reading came, since a window needs a reading from before it. */
  #first: Micros | undefined;
  /** Up to when the stick was last past `SPRUNG_FROM`, a reading counting until the next, unless
   * a release that began after it has been kept since; and whether it has been past
   * `STILL_WITHIN` since it connected or was reset. */
  #sprung: Micros | undefined;
  #touched = false;
  /** The still stretch going on, if any. */
  #stretch: Stretch | undefined;
  readonly #stretchSums = new Sums();
  /** The releases so far: how many, the two furthest, the latest, the latest wanders, and a
   * flat ring buffer (x, y, offset, wander) of the latest completed releases. */
  historyCount = 0;
  #furthest = zero();
  #second = zero();
  readonly #latest = zero();
  readonly #wanders = new Float64Array(WANDER_KEPT);
  /** Flat ring buffer of the latest `RELEASES_KEPT` completed releases (`[x, y, offset, wander]`). */
  readonly historyBuffer = new Float64Array(RELEASES_KEPT * 4);
  /** Moves on whenever a completed release is recorded or the history is cleared. */
  historyVersion = 0;
  /** Before any release, the latest untouched stretch stands in for one. */
  #untouched = false;
  readonly #untouchedRest = zero();
  /** Scratch for a window's halves, what a stretch leaves out, the stretch going on as it would
   * be kept, and the wanders' median, so that measuring allocates nothing. */
  readonly #early = new Sums();
  readonly #late = new Sums();
  readonly #lag = new Sums();
  readonly #kept = new Sums();
  readonly #going = zero();
  readonly #sorted = new Float64Array(WANDER_KEPT + 1);
  /** What `measure` answers, written afresh by each call. */
  readonly #measured: RestMeasure = {
    latest: zero(),
    settled: zero(),
    drift: 0,
    radius: 0,
    releases: 0,
    agreed: false,
    ongoing: false
  };

  /** Takes a reading at `t`, normalised, with up negative. A row that comes after a later time
   * was asked for, as a batch after a stall does, counts from that time. */
  sample(x: number, y: number, t: Micros): void {
    if (t < this.#row) return;
    this.#row = t;
    const at = Math.max(t, this.#summed);
    this.#advance(at);
    // Not Math.hypot, which allocates in V8.
    const r = Math.sqrt(x * x + y * y);
    if (x !== 0 || y !== 0) this.#alive = true;
    if (r >= STILL_WITHIN) this.#touched = true;
    // Past 30% it counts from now, even when it holds for no time, as a late row does.
    if (r > SPRUNG_FROM) this.#sprung = at;
    this.#x = x;
    this.#y = y;
    this.#r = r;
    this.#t = at;
    this.#first ??= at;
    this.#bucket(at).see(x, y, r);
  }

  /** What is known of the stick's rest at `now`, or undefined before its first release, and
   * before it has read anything but centre. Asked again for an earlier time, it answers for the
   * latest it was asked for. The answer is the same object each time, written afresh by each
   * call. */
  measure(now: Micros): RestMeasure | undefined {
    this.#advance(now);
    if (!this.#alive) return undefined;
    const stretch = this.#stretch;
    const going =
      stretch && stretch.kind !== 'still' && this.#keep(stretch, this.#summed, this.#kept)
        ? this.#kept.rest(this.#going)
        : undefined;
    const counted = stretch?.kind === 'release' && going !== undefined;
    const releases = this.historyCount + (counted ? 1 : 0);
    const measured = this.#measured;
    measured.releases = releases;
    measured.ongoing = counted;
    if (releases === 0) {
      const rest =
        stretch?.kind === 'untouched' && going
          ? going
          : this.#untouched
            ? this.#untouchedRest
            : undefined;
      if (!rest) return undefined;
      measured.latest = measured.settled = rest;
      measured.drift = rest.offset;
      measured.radius = Math.min(STILL_WITHIN, rest.offset + 3 * rest.wander);
      measured.agreed = false;
      return measured;
    }
    let furthest = this.#furthest;
    let second = this.#second;
    if (counted) {
      if (going.offset > furthest.offset) {
        second = furthest;
        furthest = going;
      } else if (going.offset > second.offset) second = going;
    }
    const settled = releases >= 3 ? second : furthest;
    measured.latest = counted ? going : this.#latest;
    measured.settled = settled;
    measured.drift = settled.offset;
    measured.agreed = releases >= 2 && second.offset >= measured.drift - DRIFT_AGREE;
    const wander = this.#typicalWander(counted ? going.wander : undefined);
    measured.radius = Math.min(STILL_WITHIN, measured.drift + 3 * wander);
    return measured;
  }

  /** Forgets the releases, so they are measured again; a stick still now starts a stretch that
   * counts as untouched, as at connection. */
  reset(): void {
    this.historyCount = 0;
    this.#furthest = zero();
    this.#second = zero();
    this.#untouched = false;
    this.#touched = false;
    this.#sprung = undefined;
    this.historyVersion++;
    if (this.#stretch) this.#stretch.kind = 'untouched';
  }

  /** The median wander of the latest releases, and of the one going on, if any. */
  #typicalWander(going: number | undefined): number {
    const sorted = this.#sorted;
    const kept = Math.min(this.historyCount, WANDER_KEPT);
    const n = kept + (going === undefined ? 0 : 1);
    // Sorted by insertion, in place, so that asking allocates nothing.
    for (let k = 0; k < n; k++) {
      const value = k < kept ? this.#wanders[k] : going!;
      let i = k;
      for (; i > 0 && sorted[i - 1] > value; i--) sorted[i] = sorted[i - 1];
      sorted[i] = value;
    }
    return n === 0 ? 0 : sorted[(n - 1) >> 1];
  }

  /** The bucket that holds bucket of time `index`, or held it last; times may be negative. */
  #at(index: number): Bucket {
    return this.#buckets[((index % BUCKETS) + BUCKETS) % BUCKETS];
  }

  #bucket(t: Micros): Bucket {
    const index = Math.floor(t / BUCKET_US);
    const bucket = this.#at(index);
    if (bucket.index !== index) bucket.reset(index);
    return bucket;
  }

  /** Sums the latest reading's time up to `to`, judging the stick at each bucket's end on the
   * way. Once the window holds nothing but the latest reading, judging again changes nothing,
   * so a long wait is summed into the stretch at once, and into the last buckets only. */
  #advance(to: Micros): void {
    if (this.#t === undefined) return;
    let at = Math.max(this.#summed, this.#t);
    if (to <= at) return;
    const x = this.#x;
    const y = this.#y;
    const r = this.#r;
    const alone = (Math.floor(this.#t / BUCKET_US) + 1) * BUCKET_US + STILL_US;
    while (at < to) {
      if (at > alone && to - at > 2 * BUCKETS * BUCKET_US) {
        const skip = (Math.floor(to / BUCKET_US) - BUCKETS) * BUCKET_US;
        this.#stretch?.sums.add(x, y, skip - at);
        at = skip;
      }
      const end = Math.min(to, (Math.floor(at / BUCKET_US) + 1) * BUCKET_US);
      const bucket = this.#bucket(at);
      bucket.see(x, y, r);
      bucket.sums.add(x, y, end - at);
      this.#stretch?.sums.add(x, y, end - at);
      if (r > SPRUNG_FROM) this.#sprung = end;
      if (r >= STILL_WITHIN) this.#touched = true;
      at = end;
      if (at % BUCKET_US === 0) this.#judge(at);
    }
    this.#summed = to;
  }

  /** Opens or closes a still stretch as the window ending at `t`, a bucket's end, is still or
   * not, and closes one the stick has crept away from, a window at a time too slowly for the
   * window to see. */
  #judge(t: Micros): void {
    const still = this.#still(t);
    const stretch = this.#stretch;
    if (!stretch) {
      if (still) this.#open(t);
      return;
    }
    const late = this.#late;
    const crept =
      still &&
      late.w > 0 &&
      (Math.abs(late.x / late.w - stretch.x) > STILL_SHIFT ||
        Math.abs(late.y / late.w - stretch.y) > STILL_SHIFT);
    if (!still || crept) this.#close(t);
  }

  /** Whether the stick has been still over the window ending at `t`, a bucket's end. */
  #still(t: Micros): boolean {
    if (this.#first === undefined || this.#first > t - STILL_US) return false;
    const from = Math.floor((t - STILL_US) / BUCKET_US);
    const to = t / BUCKET_US;
    const middle = Math.floor((t - STILL_US / 2) / BUCKET_US);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    this.#early.clear();
    this.#late.clear();
    for (let index = from; index < to; index++) {
      const bucket = this.#at(index);
      if (bucket.index !== index) continue;
      if (bucket.far >= STILL_WITHIN) return false;
      if (bucket.minX < minX) minX = bucket.minX;
      if (bucket.maxX > maxX) maxX = bucket.maxX;
      if (bucket.minY < minY) minY = bucket.minY;
      if (bucket.maxY > maxY) maxY = bucket.maxY;
      (index < middle ? this.#early : this.#late).addAll(bucket.sums, 1);
    }
    if (maxX - minX > STILL_SPAN || maxY - minY > STILL_SPAN) return false;
    const early = this.#early;
    const late = this.#late;
    if (early.w === 0 || late.w === 0) return true;
    return (
      Math.abs(early.x / early.w - late.x / late.w) <= STILL_SHIFT &&
      Math.abs(early.y / early.w - late.y / late.w) <= STILL_SHIFT
    );
  }

  /** Opens a still stretch over the window ending at `t`, whose sums it starts from. */
  #open(t: Micros): void {
    const began = t - STILL_US;
    const kind = !this.#touched
      ? 'untouched'
      : this.#sprung !== undefined && began - this.#sprung <= SPRUNG_US
        ? 'release'
        : 'still';
    const sums = this.#stretchSums;
    sums.clear();
    sums.addAll(this.#early, 1);
    sums.addAll(this.#late, 1);
    this.#stretch = { kind, began, sums, x: sums.x / sums.w || 0, y: sums.y / sums.w || 0 };
  }

  /** Writes into `into` what `stretch` keeps if it ends at `t`: all but its latest `LAG_US`, and
   * only if that is at least `LEAST_US`. */
  #keep(stretch: Stretch, t: Micros, into: Sums): boolean {
    const lag = this.#lag;
    lag.clear();
    const to = t / BUCKET_US;
    for (let index = Math.floor((t - LAG_US) / BUCKET_US); index < to; index++) {
      const bucket = this.#at(index);
      if (bucket.index === index) lag.addAll(bucket.sums, 1);
    }
    into.clear();
    into.addAll(stretch.sums, 1);
    into.addAll(lag, -1);
    return into.w >= LEAST_US;
  }

  /** Closes the still stretch at `t`, a bucket's end, and keeps it if it counts. */
  #close(t: Micros): void {
    const stretch = this.#stretch!;
    this.#stretch = undefined;
    if (stretch.kind === 'still') return;
    const kept = this.#kept;
    if (!this.#keep(stretch, t, kept)) return;
    if (stretch.kind === 'untouched') {
      kept.rest(this.#untouchedRest);
      this.#untouched = true;
      return;
    }
    const rest = kept.rest(this.#latest);
    const n = this.historyCount;
    this.#wanders[n % WANDER_KEPT] = rest.wander;
    const b = this.historyBuffer;
    const base = (n % RELEASES_KEPT) * 4;
    b[base] = rest.x;
    b[base + 1] = rest.y;
    b[base + 2] = rest.offset;
    b[base + 3] = rest.wander;
    this.historyCount = n + 1;
    this.historyVersion++;
    // One push makes one release: a stretch that opens again in the same rest is not another,
    // while a push since this stretch began still counts.
    if (this.#sprung !== undefined && this.#sprung <= stretch.began) this.#sprung = undefined;
    if (rest.offset > this.#furthest.offset) {
      this.#second = this.#furthest;
      this.#furthest = { ...rest };
    } else if (rest.offset > this.#second.offset) {
      this.#second = { ...rest };
    }
  }
}
