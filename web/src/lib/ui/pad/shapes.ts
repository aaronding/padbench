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
