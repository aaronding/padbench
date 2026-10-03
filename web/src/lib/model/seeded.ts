// A small, seeded random number generator (mulberry32), for the tests' games: where enemies come
// in and what kind they are needs no more than this, and the same seed gives the same game, so a
// test of a game sees the same field every time.

/** Numbers from 0 to below 1, the same for the same `seed`. */
export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
}
