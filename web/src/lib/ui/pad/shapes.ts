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
