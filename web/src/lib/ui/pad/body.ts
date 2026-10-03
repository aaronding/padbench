// The drawings' outlines, straight edges and sharp corners to match the rest of the UI, on a
// 600 × 420 box. Each right half is listed once and mirrored about x = 300, from the top centre
// round to the bottom centre.
type Half = readonly (readonly [number, number])[];

function mirrored(right: Half): string {
  const left = right
    .slice(1, -1)
    .map(([x, y]) => [600 - x, y] as const)
    .reverse();
  return `M ${[...right, ...left].map(([x, y]) => `${x} ${y}`).join(' L ')} Z`;
}

// The outline every pad shares: one neutral silhouette, so a pad's family shows in its layout and
// no family's shape is copied. Along the top, the edge runs flat across the middle, steps up,
// then runs under each shoulder button parallel to it. Only the grips differ: slim, middle or
// broad, as the families' pads' grips do.
const PAD_TOP: Half = [
  [300, 82],
  [378, 82],
  [392, 70],
  [526, 79],
  [558, 106],
  [584, 206],
  [598, 330]
];

export type Grips = 'slim' | 'middle' | 'broad';

// Each right grip from its tip's outer corner, across the tip, and up its inner edge to where it
// meets the middle. The outer edge above is the same for all three.
export const GRIPS: Record<Grips, Half> = {
  slim: [
    [583, 386],
    [546, 398],
    [500, 352],
    [452, 318]
  ],
  middle: [
    [580, 390],
    [524, 404],
    [474, 356],
    [430, 318]
  ],
  broad: [
    [576, 396],
    [496, 410],
    [448, 364],
    [408, 322]
  ]
};

// Where the right motor sits, high in the right grip where every grip is wide, as pads hold
// theirs, which the drawing shows while Vibrate tests them; the left mirrors it.
export const GRIP_MOTOR = [526, 318] as const;

export function padBody(grips: Grips): string {
  return mirrored([...PAD_TOP, ...GRIPS[grips], [300, 314]]);
}

// A retro pad's: two lobes, the d-pad in one and the buttons in the other, each an octagon, joined
// across the middle, where the top dips a little and the bottom rises further, as on Saturn and
// Mega Drive-style pads. No grips.
export const RETRO_BODY = mirrored([
  [300, 136],
  [352, 136],
  [398, 118],
  [486, 118],
  [548, 180],
  [548, 268],
  [486, 330],
  [398, 330],
  [352, 300],
  [300, 300]
]);
