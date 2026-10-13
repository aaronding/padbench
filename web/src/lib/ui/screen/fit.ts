// How the stage's drawing and the cards share it (docs/plan.md, The cards): which way the cards
// stand, and how large the drawing and the cards are, from the stage's size, what the chosen pad's
// drawing is and which cards it has, and what the stage measures of what it lays out
// (Stage.svelte). One of the later parts (later-parts.ts), since only a pad's stage needs it, so
// the stage imports nothing of it but its types.

import type { Controller } from '$lib/input/controllers.svelte';
import { marginOf, viewBoxOf } from '../pad/layouts';
import { stageMeters } from '../stage-meters';
import type { Screen } from './screen-state.svelte';

/** Which way a pad's cards stand: in one row under the drawing, beside it, two to a row under it,
 * or one under another. */
export type Arrangement = 'lined' | 'beside' | 'paired' | 'column';

/** What the stage knows of the chosen pad: its id; its drawing's width over its height, the room
 * kept at each side of it for its trigger meters, in rem, or 0 where it has none, the share of its
 * width its shape leaves empty at each side, and the least height it keeps, in rem; and the cards
 * it has past Sticks and Buttons: Polling rate, with the intervals' histogram, where the source
 * times every report, or without it, and Motion. */
export interface Fitted {
  id: string;
  aspect: number;
  side: number;
  inset: number;
  least: number;
  rated: boolean;
  charted: boolean;
  motion: boolean;
}

/** The stage: as wide as its content spans and as tall as it is, in pixels, the root's font size,
 * which the rem constants are in, and whether it keeps to the window. */
export interface Room {
  width: number;
  height: number;
  rem: number;
  roomy: boolean;
}

/** What the stage measures of what it lays out, in pixels: the heading's height; the cards' block
 * under the drawing, its height and its width, at their full size, whatever they are scaled to;
 * and beside the drawing, at their full size too, how tall the cards beside it stand, for a pad
 * with Motion Sticks over Buttons and `rest` the row under them, or else the whole column (see
 * Cards.svelte); with how the cards stand, the panels' cards that show among them, as their keys,
 * and whether those stand together with Polling rate and Motion (see together). */
export interface Measured {
  arrangement: Arrangement;
  panels: string[];
  together: boolean;
  head: number;
  cards: number;
  span: number;
  top: number;
  rest: number;
}

/** The cards' block under the drawing, as Cards.svelte lays it out: two to a row, in one row, or
 * one under another, in a column as wide as the Sticks card, `column`, or 0 where it has none or
 * stands across the stage; how many cards Sticks, or Opposite directions, and Buttons come to; the
 * panels' cards that show, and whether they stand in a row of their own, together with Polling
 * rate and Motion; and whether those two show, and whether the pad has Motion's place. */
export interface Block {
  paired: boolean;
  lined: boolean;
  column: number;
  side: number;
  panels: readonly { wide: boolean }[];
  together: boolean;
  rated: boolean;
  moved: boolean;
  motionPlace: boolean;
}

/** How the drawing and the cards share the stage (see fitStage). */
export interface Fit {
  scale: number;
  drawn: number;
  before: number;
  under: number;
  left: number;
  right: number;
  tall: number;
}

/** What the stage remembers from one fit to the next, which it keeps for as long as it shows: the
 * stage as last laid out without the panels' cards, the cards' height among it; the scale last
 * worked out, and the least the cards were made smaller from since; and whether the panels' cards
 * were tried together with Polling rate and Motion, and given up: each under a key that says what
 * it was worked out for, and none until there is one. */
export interface FitMemory {
  laidOut?: { key: string; scale: number; drawn: number; before: number; cards: number };
  settled?: { key: string; scale: number; ceiling: number };
  together?: { key: string; dropped: boolean };
}

/** The cards' column beside the drawing, the least room the drawing keeps beside that column, and
 * for a pad with Motion, which stands under the drawing there, the least room its column keeps;
 * the width of a card two to a row, the least a card is in one row, and a panel's first card's
 * width there (Cards.svelte), in rem; the stage's padding over and under,
 * and under beside the drawing, the gap between its columns and the gap between its rows, in
 * pixels, as the styles set them (Stage.svelte); and the least the cards scale to where they need
 * to, rather than the stage scrolling, and the most they grow to where it has room to spare. */
const BESIDE_REM = 26;
const LEFT_REM = 30;
const PAIR_REM = 19;
const LINED_REM = 18;
const UNDER_REM = 32;
const PANEL_REM = 32;
const PADDING_START_PX = 12;
const PADDING_END_PX = 14;
const PADDING_BESIDE_PX = 10;
const GAP_PX = 14;
const ROW_GAP_PX = 10;
const LEAST_SCALE = 0.85;
const MOST_SCALE = 1.4;
/** The gap between the cards, and their column one under another for a pad without sticks, as
 * Cards.svelte's and the stage's styles set them, in pixels and rem. */
const CARD_GAP_PX = 14;
const COLUMN_REM = 36;
/** About how tall the heading is, Sticks over Buttons beside the drawing and, for a pad with
 * Motion, the row under them, and the cards at the stage's foot, in one row, and two to a row with
 * Motion or without it, with Polling rate's histogram or without one, in rem: what the stage weighs
 * where the cards go, before they are laid out. */
const HEAD_REM = 2.625;
const TOP_REM = 24;
const ROW_REM = 14;
const LINED_TALL_REM = 17.25;
const PAIRED_TALL_REM = 31.25;
const PAIRED_SHORT_REM = 27;
const PAIRED_PLAIN_REM = 20;
/** About how tall a panel's card stands, in rem, as most of them do at their full size: what the
 * stage weighs a row of them by before it is laid out. */
const PANELS_TALL_REM = 11;

/** What the stage knows of a pad, shown as `screen` draws it, whose drawing keeps at least `least`
 * rem of height and, where it has trigger meters beside it, `side` rem of room at each side for
 * them. */
export function fittedOf(
  c: Controller,
  screen: Pick<Screen, 'all' | 'recognise' | 'drawn'>,
  least: number,
  side: number
): Fitted {
  const { info } = c;
  const { layout, skin } = screen.drawn(info);
  const [, , w, h] = viewBoxOf(layout, skin);
  const rate = info.capabilities.reportRate;
  return {
    id: info.id,
    aspect: w / h,
    side: stageMeters(c, screen).length > 0 ? side : 0,
    inset: marginOf(layout, skin),
    least,
    rated: rate !== 'none',
    charted: rate === 'reports' || rate === 'capped',
    motion: info.motion !== undefined
  };
}

/** A pad's drawing's width in a box of this size, as the drawing sizes itself (Stage.svelte's
 * .frame): as large as its shape fits, leaving its meters their room beside it, and never more
 * than 62.5rem across. */
function drawingWidth(pad: Fitted, width: number, height: number, rem: number): number {
  const room = pad.side > 0 ? (width - 2 * pad.side * rem) / (1 - 2 * pad.inset) : width;
  return Math.max(0, Math.min(width, room, height * pad.aspect, 62.5 * rem));
}

/** How wide a box a pad's drawing of this width needs, with its meters' room. */
function cellWidth(pad: Fitted, drawn: number, rem: number): number {
  if (pad.side === 0) return drawn;
  return Math.max(drawn, drawn * (1 - 2 * pad.inset) + 2 * pad.side * rem);
}

/** The drawing's height beside the cards for a pad without Motion: about 55% of the stage's, as
 * large as the stage keeps it there, never more than 30rem nor less than its least. A pad with
 * Motion has it as tall as Sticks over Buttons, level with Polling rate under them. */
const besideTall = (pad: Fitted, height: number, rem: number) =>
  Math.max(pad.least * rem, Math.min(0.55 * height, 30 * rem));

/** A scale for the cards: as large as fits, to a thousandth, never more than 1 nor less than
 * LEAST_SCALE. */
const scaled = (scale: number) =>
  Math.min(1, Math.max(LEAST_SCALE, Math.floor(scale * 1000) / 1000));

/**
 * How the cards stand, on a stage wider than a phone's. For a pad with Polling rate or Motion too:
 * at the stage's foot, under the drawing in its middle, all in one row where they fit side by
 * side, or else two to a row, wherever the stage is tall enough that the drawing keeps at least
 * the size it would have beside them; otherwise beside the drawing, in a column of their own,
 * where the drawing and Motion under it keep their room beside the column, on a stage that keeps
 * to the window: the cards at their full size, or, where at the foot they would leave the drawing
 * less than its least, scaled as far as they may be. For any other pad, under the drawing, two to
 * a row where two fit side by side. Elsewhere one under another. Only from the stage's size, as
 * far as the content spans, and which cards the pad has, so nothing a pad sends changes it.
 */
export function arrange(pad: Fitted, room: Room): Arrangement {
  const { width, rem } = room;
  const pairs = width >= 2 * PAIR_REM * rem + GAP_PX;
  if (!pad.rated && !pad.motion) return pairs ? 'paired' : 'column';
  // In one row, Sticks or what stands in its place, Buttons, Polling rate and Motion, each 18rem
  // at least and 19rem at most.
  const cards = 2 + (pad.rated ? 1 : 0) + (pad.motion ? 1 : 0);
  const gaps = (cards - 1) * GAP_PX;
  const foot = width >= cards * LINED_REM * rem + gaps ? 'lined' : pairs ? 'paired' : 'column';
  if (!room.roomy) return foot;
  const keep = (pad.motion ? UNDER_REM : LEFT_REM) * rem;
  const across = Math.min(1, (width - GAP_PX) / (keep + BESIDE_REM * rem));
  if (across < LEAST_SCALE) return foot;
  const height = room.height - PADDING_START_PX - PADDING_END_PX;
  const tall =
    foot === 'lined'
      ? LINED_TALL_REM
      : pad.motion
        ? PAIRED_TALL_REM
        : pad.charted
          ? PAIRED_SHORT_REM
          : PAIRED_PLAIN_REM;
  const under = height - (HEAD_REM + tall) * rem - 2 * ROW_GAP_PX;
  // The cards scale to stand beside the drawing only where they need to: where at the foot,
  // at their full size, they would leave it less than its least.
  if (across < 1 && under >= pad.least * rem) return foot;
  // At the foot, the drawing no wider than the cards under it; beside them, for a pad with
  // Motion, as tall as Sticks over Buttons, scaled with them to leave the row under them room.
  const besideRoom =
    room.height - PADDING_START_PX - PADDING_BESIDE_PX - HEAD_REM * rem - 4 * ROW_GAP_PX;
  const scale = pad.motion
    ? Math.max(LEAST_SCALE, Math.min(across, besideRoom / ((TOP_REM + ROW_REM) * rem)))
    : across;
  const block = foot === 'lined' ? cards * PAIR_REM * rem + gaps : 2 * PAIR_REM * rem + GAP_PX;
  const atFoot = drawingWidth(pad, Math.min(width, block), under, rem);
  const left = width - GAP_PX - BESIDE_REM * rem * scale;
  const tallBeside = pad.motion ? TOP_REM * rem * scale : besideTall(pad, height, rem);
  return atFoot >= drawingWidth(pad, left, tallBeside, rem) ? foot : 'beside';
}

/** How wide the cards' block under the drawing is, at their full size, in a room this wide: two
 * to a row, two columns of 19rem, or half the room each; in one row, a panel's first card as wide
 * as it is, where the pad has Motion's place or the card needs it, and each other card 19rem, or
 * as little as 18rem where the row needs it; and one under another, the cards' column, or the room
 * where it has less. */
export function spanOf(room: number, rem: number, block: Block): number {
  if (block.paired) return 2 * Math.min(PAIR_REM * rem, (room - CARD_GAP_PX) / 2) + CARD_GAP_PX;
  if (!block.lined) return Math.min(room, block.column || COLUMN_REM * rem);
  // In one row, a panel's first card keeps its width, and the others share what the row has left,
  // each between 18rem and 19rem; the panels' cards in a row of their own over the others where
  // they stand together with Polling rate and Motion, the block as wide as the wider row.
  const row = (fixed: number, flexible: number) => {
    const gaps = (fixed + flexible - 1) * CARD_GAP_PX;
    const width = fixed * PANEL_REM * rem;
    const each = Math.max(
      LINED_REM * rem,
      Math.min(PAIR_REM * rem, (room - width - gaps) / flexible)
    );
    return width + flexible * each + gaps;
  };
  const panelled = block.panels.length > 0;
  const fixed = panelled && (block.motionPlace || block.panels[0].wide) ? 1 : 0;
  const shown = (block.rated ? 1 : 0) + (block.moved ? 1 : 0);
  if (panelled && block.together) {
    return Math.max(row(fixed, block.panels.length - fixed), row(0, block.side + shown));
  }
  return row(fixed, block.side + (panelled ? block.panels.length - fixed : shown));
}

/**
 * Whether the panels' cards stand together with Polling rate and Motion, in a row of their own
 * right under the drawing, over the other cards, rather than in those two's places: wherever the
 * cards stand under the drawing and the stage has room for that row, the cards at their full size
 * and the drawing at its least, as on a large monitor. It is tried on how tall the cards stood
 * without the panels, at this size, or about how tall they stand where the stage has not laid them
 * out so, and about how tall a row of the panels' cards is; once laid out so, it is kept as long as
 * the cards, as they measure, fit the stage scaled down as far as they go, so a panel's card
 * growing a little as it is used moves nothing, and where they no longer do, given up, not to be
 * tried again while the stage keeps its size, its pad and its panels' cards.
 */
export function together(pad: Fitted, room: Room, measured: Measured, memory: FitMemory): boolean {
  const { arrangement, panels } = measured;
  if (arrangement === 'beside' || panels.length === 0 || (!pad.rated && !pad.motion)) return false;
  const { rem } = room;
  const laid = `${arrangement} ${room.width} ${room.height} ${pad.id}`;
  const key = `${laid} ${panels.join()}`;
  const space =
    room.height -
    PADDING_START_PX -
    PADDING_END_PX -
    Math.round(measured.head) -
    2 * ROW_GAP_PX -
    1;
  const least = pad.least * rem;
  const tried = memory.together;
  if (tried?.key === key) {
    if (tried.dropped) return false;
    if (Math.round(measured.cards) * LEAST_SCALE + least <= space) return true;
    memory.together = { key, dropped: true };
    return false;
  }
  // How tall the cards stood without the panels at this size, or about how tall they stand.
  const about =
    arrangement === 'lined'
      ? LINED_TALL_REM
      : arrangement === 'paired'
        ? pad.motion
          ? PAIRED_TALL_REM
          : pad.charted
            ? PAIRED_SHORT_REM
            : PAIRED_PLAIN_REM
        : 0;
  const without = memory.laidOut?.key === laid ? memory.laidOut.cards : about * rem;
  if (without === 0 || without + CARD_GAP_PX + PANELS_TALL_REM * rem + least > space) return false;
  memory.together = { key, dropped: false };
  return true;
}

/** How the drawing and the cards share the stage (see fitStage), as the custom properties the
 * stage's styles read (Stage.svelte): the cards' scale, where it is not 1; beside the drawing, its
 * column, the cards' and the drawing's height; under it, the drawing's height and how wide the
 * cards' block is; and what is left to spare over them. */
export function fitStyle(pad: Fitted, room: Room, measured: Measured, memory: FitMemory): string {
  const fit = fitStage(pad, room, measured, memory);
  const beside = measured.arrangement === 'beside';
  const px = (name: string, value: number) => `${name}: ${value}px; `;
  let style = fit.scale !== 1 ? `--scale: ${fit.scale}; ` : '';
  if (beside) style += px('--left', fit.left) + px('--right', fit.right) + px('--tall', fit.tall);
  if (fit.drawn > 0) style += px('--drawn', fit.drawn);
  if (fit.drawn > 0 || beside) style += px('--before', fit.before);
  if (fit.under > 0) style += px('--under', fit.under);
  return style;
}

/**
 * How the drawing and the cards share the stage. The cards, what the tester is for, take the room
 * they need first, and the drawing takes what they leave, down to its least; only then do the
 * cards scale down, as a whole, as little as keeps the stage from scrolling, never under
 * LEAST_SCALE, past which the stage scrolls. Where the stage has room to spare under the drawing,
 * they scale up instead, up to MOST_SCALE, as far as the drawing, as wide as they are, still fits
 * the height they leave it. `scale` is theirs.
 *   - Under the drawing, one under another, two to a row or in one row: `drawn`, the drawing's
 *     height, as large as the cards leave it room, up to 22rem one under another, and never wider
 *     than their block, `under`, so it never stands over them as a head too large for its body;
 *     and `before`, what that leaves to spare, half of it over the drawing, which stands right
 *     over the cards, and half under them. While a panel's card stands among them, the cards keep
 *     the scale and the drawing the size and place they had without it, unless the cards then
 *     need more room, where the drawing grows smaller, and then the cards, rather than have the
 *     stage scroll.
 *   - Beside it, where the cards' column, `right`, and the drawing's, `left`, stand together in
 *     the stage's middle: the drawing's column as wide as the drawing with its meters, or as
 *     Motion under it needs for its traces to stay beside its pad; and `tall`, the drawing's
 *     height, as tall as Sticks over Buttons where Motion stands under it, level with Polling
 *     rate, or else as tall as the stage keeps it there, or as its column's width allows.
 */
export function fitStage(pad: Fitted, room: Room, measured: Measured, memory: FitMemory): Fit {
  const fit = { scale: 1, drawn: 0, before: 0, under: 0, left: 0, right: 0, tall: 0 };
  const { width, rem } = room;
  const { arrangement, span } = measured;
  const panelled = measured.panels.length > 0;
  // As laid out, to the whole pixel, so a fraction of one, as a scale lays the cards out to, never
  // has the scale move again.
  const head = Math.round(measured.head);
  const cards = Math.round(measured.cards);
  const stack = Math.round(measured.top);
  const under = Math.round(measured.rest);
  // What the stage was without the panels' cards, kept while it keeps its size, its arrangement
  // and its pad, so a panel's card opening moves nothing that has room to stay.
  const key = `${arrangement} ${width} ${room.height} ${pad.id}`;
  const kept = panelled && memory.laidOut?.key === key ? memory.laidOut : undefined;
  /** The scale as worked out, but never back up to one the cards were made smaller from while the
   * stage keeps its size, its arrangement and its pad, its panels' cards and its heading, and the
   * cards' block its width: each scale lays the cards' words out a little differently, so how
   * tall they stand at their full size moves with it, and a scale that grew back to one they left
   * would move them back and forth. One they have not stood at they grow to, as from a height
   * measured before they changed arrangement to the height they stand at after. */
  const settle = (scale: number) => {
    const at = `${key} ${measured.panels.join()} ${measured.together} ${head} ${span}`;
    const settled = memory.settled;
    if (settled?.key !== at) {
      memory.settled = { key: at, scale, ceiling: Infinity };
      return scale;
    }
    if (scale < settled.scale) settled.ceiling = Math.min(settled.ceiling, settled.scale);
    else if (scale >= settled.ceiling) return settled.scale;
    settled.scale = scale;
    return scale;
  };
  if (arrangement === 'beside') {
    // Sticks over Buttons and the row under them, or the column, with the gaps round them, in
    // the stage's height the heading leaves; and beside the drawing's room, the column. For a
    // pad with Motion, the drawing's column is worked out at the cards' full size and scaled
    // with them, so Motion and a panel's card in its place are laid out the same whatever the
    // scale.
    const height = room.height - PADDING_START_PX - PADDING_BESIDE_PX;
    const gaps = (pad.motion ? 4 : 3) * ROW_GAP_PX;
    const space = height - (head || HEAD_REM * rem) - gaps;
    const full = pad.motion
      ? Math.max(
          UNDER_REM * rem,
          cellWidth(
            pad,
            drawingWidth(pad, width - GAP_PX - BESIDE_REM * rem, stack || TOP_REM * rem, rem),
            rem
          )
        )
      : LEFT_REM * rem;
    const across = (width - GAP_PX) / (full + BESIDE_REM * rem);
    const stand = pad.motion ? stack + under : stack;
    const down = stand > 0 ? space / stand : 1;
    fit.scale = settle(scaled(Math.min(across, down)));
    if (kept) fit.scale = Math.min(fit.scale, kept.scale);
    fit.right = BESIDE_REM * rem * fit.scale;
    const tall = pad.motion
      ? (stack || TOP_REM * rem) * fit.scale
      : besideTall(pad, room.height - PADDING_START_PX - PADDING_END_PX, rem);
    if (pad.motion) fit.left = Math.min(width - GAP_PX - fit.right, full * fit.scale);
    else fit.left = cellWidth(pad, drawingWidth(pad, width - GAP_PX - fit.right, tall, rem), rem);
    fit.tall = drawingWidth(pad, fit.left, tall, rem) / pad.aspect;
    // What is left to spare, half over them and half under them.
    const block = pad.motion
      ? Math.max(pad.least * rem, tall) + under * fit.scale
      : Math.max(fit.tall, stack * fit.scale);
    const spare = Math.max(0, space - block);
    fit.before = kept ? Math.min(spare, kept.before) : spare / 2;
    if (!panelled) {
      memory.laidOut = { key, scale: fit.scale, drawn: 0, before: fit.before, cards: 0 };
    }
    return fit;
  }
  if (head === 0 || cards === 0) return fit;
  // A pixel kept free, so rounding never has the stage scroll.
  const space = room.height - PADDING_START_PX - PADDING_END_PX - head - 2 * ROW_GAP_PX - 1;
  const least = pad.least * rem;
  const most = arrangement === 'column' ? 22 * rem : Infinity;
  /** The drawing's height in this much height, no wider than the cards' block at this scale. */
  const drawing = (scale: number, height: number) =>
    drawingWidth(pad, Math.min(width, span * scale), Math.min(height, most), rem) / pad.aspect;
  // The most the cards can be with the drawing at its least, never under LEAST_SCALE.
  const fitting = Math.max(LEAST_SCALE, Math.floor(((space - least) / cards) * 1000) / 1000);
  if (kept) fit.scale = Math.min(kept.scale, fitting);
  else if (cards + least > space) fit.scale = settle(Math.min(1, fitting));
  else fit.scale = settle(grown(width, space, cards, least, span, drawing));
  fit.under = span * fit.scale;
  const left = space - cards * fit.scale;
  fit.drawn = Math.max(least, Math.min(left, drawing(fit.scale, left)));
  if (kept) fit.drawn = Math.max(least, Math.min(fit.drawn, kept.drawn));
  // What is left to spare, half over the drawing and half under the cards, the gap over the
  // drawing and the stage's padding under the cards counted in.
  const spare = Math.max(0, left - fit.drawn);
  fit.before = Math.min(spare, Math.max(0, (spare + PADDING_END_PX - ROW_GAP_PX) / 2));
  if (kept) fit.before = Math.min(spare, kept.before);
  else if (!panelled) {
    memory.laidOut = { key, scale: fit.scale, drawn: fit.drawn, before: fit.before, cards };
  }
  return fit;
}

/** The scale the cards grow to under the drawing, where the stage has room to spare: as large as
 * still leaves the drawing, as wide as their block, the height it needs, never wider than the
 * stage nor larger than MOST_SCALE; 1 where even at their full size the drawing cannot be as
 * wide as they are. */
function grown(
  width: number,
  space: number,
  cards: number,
  least: number,
  span: number,
  drawing: (scale: number, height: number) => number
): number {
  const fits = (scale: number) =>
    cards * scale + Math.max(least, drawing(scale, Infinity)) <= space;
  const most = span > 0 ? Math.min(MOST_SCALE, width / span) : 1;
  if (most <= 1 || !fits(1)) return 1;
  if (fits(most)) return Math.floor(most * 1000) / 1000;
  let low = 1;
  let high = most;
  for (let i = 0; i < 16; i++) {
    const mid = (low + high) / 2;
    if (fits(mid)) low = mid;
    else high = mid;
  }
  return Math.floor(low * 1000) / 1000;
}
