import { describe, expect, it } from 'vitest';
import { stackSide, type Box } from './press-times';

/** A button 32 pixels across, centred at `x`, `y`. */
const button = (x: number, y: number): Box => ({
  left: x - 16,
  top: y - 16,
  right: x + 16,
  bottom: y + 16
});

const DRAWING: Box = { left: 0, top: 0, right: 600, bottom: 400 };

describe('stackSide', () => {
  it('stands a lone button’s press times above it', () => {
    expect(stackSide(button(300, 200), [], DRAWING)).toBe('above');
  });

  it('stands the bottom face button’s below it, clear of the others', () => {
    // The face buttons' diamond, 39 pixels from its middle.
    const [top, left, right, bottom] = [
      button(470, 193),
      button(431, 232),
      button(509, 232),
      button(470, 271)
    ];
    expect(stackSide(bottom, [top, left, right], DRAWING)).toBe('below');
    expect(stackSide(top, [left, right, bottom], DRAWING)).toBe('above');
  });

  it('stands one on the side it is asked to first where that covers no more', () => {
    // A lone down direction's below it, the way it points.
    expect(stackSide(button(300, 200), [], DRAWING, 'below')).toBe('below');
    // But not where that would cover the button under it.
    expect(stackSide(button(300, 200), [button(300, 260)], DRAWING, 'below')).toBe('above');
  });

  it('stands one boxed in above and below on its side away from the middle, inside the drawing', () => {
    const shoulder = button(470, 40);
    const under = button(470, 100);
    expect(stackSide(shoulder, [under], DRAWING)).toBe('right');
    // Near the drawing's own right edge, its left side is the room it has.
    expect(stackSide(button(570, 40), [button(570, 100)], DRAWING)).toBe('left');
  });
});
