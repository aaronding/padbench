// The PlayStation stage (docs/plan.md, The stage): for a pad that presents as a DualSense or a
// DualShock 4, the stage lays itself out round what those pads do, with a trigger column on each
// side of the drawing, and under it the stick circles with the light panel between them, or the
// trigger test in the circles' place, which Light and Triggers in the pad tools open. Here: which
// pad gets it, whether its panels can show, and whether its columns fit beside the drawing.

import type { DeviceInfo } from '$lib/input/contract';
import type { Controller, Controllers } from '$lib/input/controllers.svelte';
import { presentsAs, type SonySkin } from '../pad/sony';
import type { Screen } from './screen-state.svelte';

/** The PlayStation stage the chosen pad gets, as what it presents as: only while one pad is
 * drawn, read one way, so not in All, nor while Compare draws its two readings. */
export function playstationStage(
  chosen: Controller | undefined,
  screen: Pick<Screen, 'all' | 'compare' | 'recognise'>,
  controllers: Pick<Controllers, 'details' | 'twinOf'>
): SonySkin | undefined {
  if (!chosen || screen.all || chosen.info.keyboard) return undefined;
  if (screen.compare && controllers.details && controllers.twinOf(chosen)) return undefined;
  return presentsAs(chosen.info, screen.recognise(chosen.info));
}

/** Whether the PlayStation stage's light panel and trigger test can show for a pad, as Light and
 * Triggers open them: not while the Gamepad API reads it, which sets neither, where Light and
 * Triggers choose WebHID on the pad instead (docs/plan.md, Pad tools), nor where it plays from a
 * recording, which takes no writes. */
export function panelsShow(info: Pick<DeviceInfo, 'source' | 'recording'>): boolean {
  return info.source !== 'gamepad' && info.recording === undefined;
}

/** What the PlayStation stage's arrangement is worked out from, as the stick circles' is (see
 * circles.ts). */
export interface PlayStationSpace {
  /** The stage's inside, without its padding, and the heading's row. */
  width: number;
  height: number;
  columnGap: number;
  rowGap: number;
  /** The rows under the drawing: the stick circles' with the light panel, or the trigger test in
   * the circles' place, and the tiles'. */
  below: number;
  /** A trigger column's width beside the drawing, its height under it, lying down, and the least
   * height its meter needs standing beside it: its track and its head. */
  column: { width: number; under: number; least: number };
  /** The drawing's width over its height, and the widest it is ever drawn. */
  aspect: number;
  widest: number;
}

/** How wide the drawing is with the trigger columns beside it, and with them under it. Beside it,
 * a column is as tall as the drawing's row, so a row too short for its meter leaves it no room. */
export function drawingWidthsWithColumns(space: PlayStationSpace): {
  beside: number;
  under: number;
} {
  const { width, height, columnGap, rowGap, below, column, aspect, widest } = space;
  const tall = height - below;
  return {
    beside:
      tall < column.least
        ? 0
        : Math.max(0, Math.min(width - 2 * (column.width + columnGap), tall * aspect, widest)),
    under: Math.max(0, Math.min(width, (tall - column.under - rowGap) * aspect, widest))
  };
}

/** Whether the trigger columns stand beside the drawing: where they have room there, unless the
 * drawing is larger with them under it, by more than a pixel, as on a narrow stage, and its row
 * there still keeps a meter's height. Where it would not, the stage's grid would hold the row at
 * that height all the same and scroll, which it does only as its last resort. */
export function columnsBeside(space: PlayStationSpace): boolean {
  const { beside, under } = drawingWidthsWithColumns(space);
  if (beside <= 0) return false;
  const { height, below, column, rowGap } = space;
  const underScrolls = height - below - column.under - rowGap < column.least;
  return underScrolls || beside + 1 >= under;
}
