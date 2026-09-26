// Numpad notation, the fighting-game way of writing a direction: the digit a numpad key sits on,
// for a player facing right. 5 is neutral, 6 is forward, 2 is down, 3 is down-forward.
//
//   7 8 9
//   4 5 6
//   1 2 3
//
// Opposite directions held together cancel, so left and right read as neither. The drawing shows
// what was actually held beside it.
export function numpad(up: boolean, down: boolean, left: boolean, right: boolean): number {
  const x = Number(right) - Number(left);
  const y = Number(up) - Number(down);
  return 5 + x + 3 * y;
}
