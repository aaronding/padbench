import { describe, expect, it } from 'vitest';
import {
  arrange,
  fitStage,
  fitStyle,
  spanOf,
  together,
  type Fitted,
  type FitMemory,
  type Measured,
  type Room
} from './fit';

/** A pad drawn half again as wide as it is tall, with trigger meters beside it, Polling rate with
 * its histogram and Motion, as a DualSense read through WebHID has. */
const PAD: Fitted = {
  id: 'pad',
  aspect: 1.5,
  side: 3,
  inset: 0.1,
  least: 12,
  rated: true,
  charted: true,
  motion: true
};
const PLAIN: Fitted = { ...PAD, rated: false, charted: false, motion: false };
const room = (width: number, height: number, roomy = true): Room => ({
  width,
  height,
  rem: 16,
  roomy
});
const measured = (given: Partial<Measured>): Measured => ({
  arrangement: 'paired',
  panels: [],
  together: false,
  head: 42,
  cards: 0,
  span: 0,
  top: 0,
  rest: 0,
  ...given
});

describe('how the cards stand', () => {
  it('is two to a row for a pad with Sticks and Buttons alone, where two fit side by side', () => {
    expect(arrange(PLAIN, room(952, 900))).toBe('paired');
    expect(arrange(PLAIN, room(600, 900))).toBe('column');
  });

  it('is in one row where the stage is tall enough, and beside the drawing where it is not', () => {
    expect(arrange(PAD, room(1600, 1000))).toBe('lined');
    expect(arrange(PAD, room(1600, 600))).toBe('beside');
    // A stage that scrolls with the window keeps them at its foot.
    expect(arrange(PAD, room(1600, 600, false))).toBe('lined');
  });
});

describe("the cards' block under the drawing", () => {
  it('is two columns of 19rem two to a row, or half the room each', () => {
    const block = {
      paired: true,
      lined: false,
      column: 0,
      side: 2,
      panels: [],
      together: false,
      rated: true,
      moved: true,
      motionPlace: true
    };
    expect(spanOf(952, 16, block)).toBe(622);
    expect(spanOf(500, 16, block)).toBe(500);
  });

  it('is 19rem for each card in one row, Motion too, or less where it needs', () => {
    const block = {
      paired: false,
      lined: true,
      column: 0,
      side: 2,
      panels: [],
      together: false,
      rated: true,
      moved: true,
      motionPlace: true
    };
    expect(spanOf(1600, 16, block)).toBe(4 * 304 + 3 * 14);
    expect(spanOf(1200, 16, block)).toBe(1200);
    // A panel's first card keeps its 32rem, Polling rate and Motion stepping aside.
    expect(
      spanOf(1600, 16, { ...block, panels: [{ wide: false }], rated: false, moved: false })
    ).toBe(512 + 2 * 304 + 2 * 14);
  });

  it("is the Sticks card's column one under another, or 36rem without one, or the room", () => {
    const block = {
      paired: false,
      lined: false,
      column: 400,
      side: 2,
      panels: [],
      together: false,
      rated: false,
      moved: false,
      motionPlace: false
    };
    expect(spanOf(952, 16, block)).toBe(400);
    expect(spanOf(952, 16, { ...block, column: 0 })).toBe(576);
    expect(spanOf(300, 16, block)).toBe(300);
  });
});

describe('the drawing and the cards under it', () => {
  it('gives the cards their room first, and the drawing what they leave, never wider', () => {
    const fit = fitStage(PAD, room(952, 900), measured({ cards: 400, span: 622 }), {});
    expect(fit.scale).toBe(1);
    expect(fit.under).toBe(622);
    // The drawing as tall as the cards leave room for, and no wider than their block.
    expect(fit.drawn).toBe(900 - 12 - 14 - 42 - 20 - 1 - 400);
    expect(fit.drawn * PAD.aspect).toBeLessThanOrEqual(fit.under);
  });

  it('grows the cards where the drawing, as wide as they are, still fits', () => {
    const fit = fitStage(PAD, room(1900, 1300), measured({ cards: 400, span: 622 }), {});
    expect(fit.scale).toBeGreaterThan(1);
    expect(fit.scale).toBeLessThanOrEqual(1.4);
    expect(fit.drawn * PAD.aspect).toBeLessThanOrEqual(fit.under + 0.001);
    expect(fit.before).toBeGreaterThan(0);
  });

  it('shrinks the drawing to its least, then the cards to 85%, and no further', () => {
    const short = fitStage(PAD, room(952, 600), measured({ cards: 380, span: 622 }), {});
    expect(short.drawn).toBe(12 * 16);
    expect(short.scale).toBeLessThan(1);
    const shorter = fitStage(PAD, room(952, 400), measured({ cards: 380, span: 622 }), {});
    expect(shorter.scale).toBe(0.85);
  });

  it("keeps the cards' scale and the drawing's size and place as a panel's card opens", () => {
    const memory: FitMemory = {};
    const open = (height: number, cards: number, panels: string[]) =>
      fitStage(PAD, room(952, height), measured({ cards, span: 622, panels }), memory);
    // Where what the stage had to spare under the cards takes the panel's card.
    const without = open(1300, 400, []);
    const opened = open(1300, 420, ['light']);
    expect(opened.scale).toBe(without.scale);
    expect(opened.drawn).toBe(without.drawn);
    expect(opened.before).toBe(without.before);
    // Where it had none to spare, the drawing grows smaller rather than the cards.
    const tight = open(900, 400, []);
    const tighter = open(900, 420, ['light']);
    expect(tighter.scale).toBe(tight.scale);
    expect(tighter.drawn).toBe(tight.drawn - 20);
  });

  it('grows the cards to what they stand at once measured, after they change arrangement', () => {
    const memory: FitMemory = {};
    const lined = (cards: number, given: FitMemory) =>
      fitStage(PAD, room(1600, 1300), measured({ arrangement: 'lined', cards, span: 1258 }), given);
    fitStage(PAD, room(1000, 1300), measured({ cards: 450, span: 622 }), memory);
    // Worked out first from how tall they stood two to a row, measured before they stood in one.
    const before = lined(450, memory).scale;
    const after = lined(222, memory).scale;
    expect(after).toBeGreaterThan(before);
    expect(after).toBe(lined(222, {}).scale);
  });
});

describe('the drawing and the cards beside it', () => {
  const beside = (rest: number) =>
    measured({ arrangement: 'beside', top: 420, rest, panels: ['triggers', 'light'] });

  it('scales the cards to the stage, and shares what is left over and under them', () => {
    const fit = fitStage(PAD, room(952, 689), beside(240), {});
    expect(fit.scale).toBe(0.886);
    expect(fit.right).toBeCloseTo(416 * 0.886);
    expect(fit.left).toBeLessThanOrEqual(952 - 14 - fit.right);
  });

  it('never scales the cards back up while nothing round them changes', () => {
    // A trigger test's words wrap differently at each scale, so its height at full size moves
    // between two values, which once had the scale move back and forth at every frame.
    const memory: FitMemory = {};
    const first = fitStage(PAD, room(952, 689), beside(240), memory).scale;
    const second = fitStage(PAD, room(952, 689), beside(255), memory).scale;
    expect(second).toBeLessThan(first);
    expect(fitStage(PAD, room(952, 689), beside(240), memory).scale).toBe(second);
    // A taller stage is laid out afresh.
    expect(fitStage(PAD, room(952, 720), beside(240), memory).scale).toBeGreaterThan(second);
  });
});

describe("the panels' cards together with Polling rate and Motion", () => {
  const lined = (cards: number, panels: string[] = ['light']) =>
    measured({ arrangement: 'lined', cards, span: 1258, panels });

  it('stand together where the stage has room for a row of them, the cards at full size', () => {
    const memory: FitMemory = {};
    // Laid out without the panels first, as the stage is before one opens.
    fitStage(PAD, room(1600, 1300), lined(275, []), memory);
    expect(together(PAD, room(1600, 1300), lined(275), memory)).toBe(true);
    // Not where the row would leave the drawing less than its least.
    expect(together(PAD, room(1600, 700), lined(275), {})).toBe(false);
  });

  it('are given up once the cards, laid out so, no longer fit even scaled down, and not tried again', () => {
    const memory: FitMemory = {};
    fitStage(PAD, room(1600, 900), lined(275, []), memory);
    expect(together(PAD, room(1600, 900), lined(275), memory)).toBe(true);
    // Laid out together, the cards fit as long as they do at 85%.
    expect(together(PAD, room(1600, 900), lined(560), memory)).toBe(true);
    expect(together(PAD, room(1600, 900), lined(800), memory)).toBe(false);
    expect(together(PAD, room(1600, 900), lined(275), memory)).toBe(false);
    // Another size tries again.
    fitStage(PAD, room(1600, 1000), lined(275, []), memory);
    expect(together(PAD, room(1600, 1000), lined(275), memory)).toBe(true);
  });

  it('never stand together beside the drawing, without a panel, or for a pad with neither card', () => {
    const big = room(1600, 1400);
    expect(together(PAD, big, measured({ arrangement: 'beside', panels: ['light'] }), {})).toBe(
      false
    );
    expect(together(PAD, big, lined(275, []), {})).toBe(false);
    expect(together(PLAIN, big, lined(275), {})).toBe(false);
  });
});

describe("the stage's style", () => {
  it('names only what applies: the scale where it is not 1, and the columns beside', () => {
    const under = fitStyle(PAD, room(952, 900), measured({ cards: 400, span: 622 }), {});
    expect(under).not.toContain('--scale');
    expect(under).not.toContain('--left');
    expect(under).toContain('--drawn: 411px;');
    expect(under).toContain('--under: 622px;');
    const besideStyle = fitStyle(
      PAD,
      room(952, 689),
      measured({ arrangement: 'beside', top: 420, rest: 240 }),
      {}
    );
    expect(besideStyle).toContain('--scale: 0.886;');
    expect(besideStyle).toMatch(/--left: [\d.]+px; --right: [\d.]+px; --tall: [\d.]+px;/);
    expect(besideStyle).not.toContain('--drawn');
  });
});
