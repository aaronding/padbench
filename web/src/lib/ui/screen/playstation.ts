// The PlayStation stage (docs/plan.md, The stage): for a pad that presents as a DualSense or a
// DualShock 4, the stage lays itself out round what those pads do, with the stick circles under
// the drawing and the light panel between them, or the trigger test in the circles' place, which
// Light and Triggers in the pad tools open. Here: which pad gets it, and whether its panels can
// show.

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
