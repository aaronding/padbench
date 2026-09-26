// The outline every pad shares: one neutral silhouette, so a pad's family shows in its layout
// alone and no family's shape is copied. Straight edges and sharp corners, to match the rest of
// the UI, on a 600 × 420 box. The right half is listed once and mirrored about x = 300.
const RIGHT: readonly (readonly [number, number])[] = [
  [300, 82],
  [424, 70],
  [516, 70],
  [556, 104],
  [584, 206],
  [598, 330],
  [580, 390],
  [524, 404],
  [474, 356],
  [430, 318],
  [300, 314]
];

const LEFT = RIGHT.slice(1, -1)
  .map(([x, y]) => [600 - x, y] as const)
  .reverse();

export const PAD_BODY = `M ${[...RIGHT, ...LEFT].map(([x, y]) => `${x} ${y}`).join(' L ')} Z`;
