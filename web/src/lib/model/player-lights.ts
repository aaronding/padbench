// A DualSense's five player lights (docs/plan.md, Light test), as a mask with a bit each from the
// left, bit 0 the leftmost, as its output report takes them. From its fourth hardware generation
// the pad lights each bit with its mirror, the first light with the fifth and the second with the
// fourth, so it shows only patterns that read the same from either side. Every DualSense shows
// those as written, so they are the only ones padbench sets: the groups the light panel toggles,
// and the light test's steps.

/** The groups the pad lights together, in the order the light test first lights them: the middle
 * light, the inner pair and the outer pair. Together they make every pattern it shows as written. */
export const PLAYER_GROUPS = [
  { name: 'middle', mask: 0b00100 },
  { name: 'inner', mask: 0b01010 },
  { name: 'outer', mask: 0b10001 }
] as const;
export type PlayerGroup = (typeof PLAYER_GROUPS)[number];

/** The light test's steps: players one to five as a PS5 numbers them, from the middle out. */
export const PLAYER_STEPS = [0b00100, 0b01010, 0b10101, 0b11011, 0b11111] as const;
