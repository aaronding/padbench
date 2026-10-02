// The PlayStation stage (docs/plan.md, The stage): for a pad that presents as a DualSense or a
// DualShock 4, the stage lays itself out round what those pads do, with a trigger column on each
// side of the drawing and the light panel between the stick circles, which Light and Triggers in
// the pad tools open. Here: which pad gets it, and whether its columns fit beside the drawing.

import type { Controller, Controllers } from '$lib/input/controllers.svelte';
import { presentsAs, type Skin } from '../pad/sony';
import type { Screen } from './screen-state.svelte';

/** The PlayStation stage the chosen pad gets, as what it presents as: only while one pad is
 * drawn, read one way, so not in All, nor while Compare draws its two readings. */
export function playstationStage(
  chosen: Controller | undefined,
  screen: Pick<Screen, 'all' | 'compare' | 'recognise'>,
  controllers: Pick<Controllers, 'details' | 'twinOf'>
): Skin | undefined {
  if (!chosen || screen.all || chosen.info.keyboard) return undefined;
  if (screen.compare && controllers.details && controllers.twinOf(chosen)) return undefined;
  return presentsAs(chosen.info, screen.recognise(chosen.info));
}

/** What the PlayStation stage's arrangement is worked out from, as the stick circles' is (see
 * circles.ts). */
export interface PlayStationSpace {
  /** The stage's inside, without its padding, and the heading's row. */
  width: number;
  height: number;
  columnGap: number;
  rowGap: number;
  /** The rows under the drawing: the stick circles' with the light panel, and the tiles'. */
  below: number;
  /** A trigger column's width beside the drawing, and its height under it, lying down. */
  column: { width: number; under: number };
  /** The drawing's width over its height, and the widest it is ever drawn. */
  aspect: number;
  widest: number;
}

/** How wide the drawing is with the trigger columns beside it, and with them under it. */
export function drawingWidthsWithColumns(space: PlayStationSpace): {
  beside: number;
  under: number;
} {
  const { width, height, columnGap, rowGap, below, column, aspect, widest } = space;
  const tall = height - below;
  return {
    beside: Math.max(0, Math.min(width - 2 * (column.width + columnGap), tall * aspect, widest)),
    under: Math.max(0, Math.min(width, (tall - column.under - rowGap) * aspect, widest))
  };
}

/** Whether the trigger columns stand beside the drawing: unless it is larger with them under it,
 * by more than a pixel, as on a narrow stage. */
export function columnsBeside(space: PlayStationSpace): boolean {
  const { beside, under } = drawingWidthsWithColumns(space);
  return beside + 1 >= under;
}
