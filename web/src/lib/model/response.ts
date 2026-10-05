// How a push of a stick, or a turn of the pad, becomes what a game does with it (docs/plan.md, The
// first-person shooter test and The racing test): as pushed, squared for finer control near the
// centre, or an S-curve.

/** How a push from 0 to 1 becomes a share of what full push does. */
export type Curve = 'linear' | 'exponential' | 'dynamic';
export const CURVES = ['linear', 'exponential', 'dynamic'] as const satisfies readonly Curve[];

/** A push from 0 to 1 as a share of what full push does, by `curve`. */
export function response(push: number, curve: Curve): number {
  switch (curve) {
    case 'linear':
      return push;
    case 'exponential':
      return push * push;
    case 'dynamic':
      // An S-curve: slow near the centre, quick through the middle, level near the edge.
      return push * push * (3 - 2 * push);
  }
}
