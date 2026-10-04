// A rectangle with small cut corners, the drawings' shape for every flat part. With `narrow`,
// its bottom edge is that much shorter at each end, making a trapezoid.
export function cutRect(
  x: number,
  y: number,
  width: number,
  height: number,
  cut: number,
  narrow = 0
): string {
  const right = x + width;
  const bottom = y + height;
  return (
    `M ${x + cut} ${y} H ${right - cut} L ${right} ${y + cut} L ${right - narrow} ${bottom - cut} ` +
    `L ${right - narrow - cut} ${bottom} H ${x + narrow + cut} L ${x + narrow} ${bottom - cut} ` +
    `L ${x} ${y + cut} Z`
  );
}

export type Point = readonly [x: number, y: number];

// A right half, or a right part: points along it, which the left mirrors about x = 300, the middle
// of every drawing's box. The pads drawn as themselves list their outlines and parts so.
export type Half = readonly Point[];

// The left counterpart of a point on the right.
export function mirror([x, y]: Point): Point {
  return [600 - x, y];
}

// A whole outline from its right half, the left mirrored after it, from the bottom centre back up
// to the top.
export function whole(right: Half): Point[] {
  return [...right, ...right.slice(1, -1).map(mirror).reverse()];
}

// A curve through points, with no corners: each point is joined to the next by a cubic Bézier
// whose handles follow the line between its neighbours (a Catmull-Rom spline). Closed, the last
// point joins the first; open, the ends take themselves as their missing neighbours.
export function smooth(points: readonly Point[], closed = true): string {
  const at = (i: number) =>
    closed
      ? points[(i + points.length) % points.length]
      : points[Math.max(0, Math.min(points.length - 1, i))];
  const n = (v: number) => +v.toFixed(1);
  let d = `M ${points[0][0]} ${points[0][1]}`;
  for (let i = 0; i < (closed ? points.length : points.length - 1); i++) {
    const [before, from, to, after] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const first = [n(from[0] + (to[0] - before[0]) / 6), n(from[1] + (to[1] - before[1]) / 6)];
    const second = [n(to[0] - (after[0] - from[0]) / 6), n(to[1] - (after[1] - from[1]) / 6)];
    d += ` C ${first.join(' ')} ${second.join(' ')} ${to[0]} ${to[1]}`;
  }
  return closed ? `${d} Z` : d;
}

// A band of a ring, from angle `from` to `to` in degrees (0 pointing right, turning clockwise),
// between two radii round the origin: the shape of a button curving round a larger one.
export function sector(inner: number, outer: number, from: number, to: number): string {
  const at = (r: number, degrees: number) => {
    const a = (degrees * Math.PI) / 180;
    return `${(r * Math.cos(a)).toFixed(1)} ${(r * Math.sin(a)).toFixed(1)}`;
  };
  const large = to - from > 180 ? 1 : 0;
  return (
    `M ${at(outer, from)} A ${outer} ${outer} 0 ${large} 1 ${at(outer, to)} ` +
    `L ${at(inner, to)} A ${inner} ${inner} 0 ${large} 0 ${at(inner, from)} Z`
  );
}
