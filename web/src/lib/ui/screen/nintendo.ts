// Nintendo's stage (docs/plan.md, The stage): for a pad that presents as a Switch Pro Controller,
// the stage lays itself out round what that pad does: the drawing, and under it the stick circles
// with the light panel between them, or the motor test in the circles' place, which Light and
// Vibrate in the pad tools open. Its panels show as the PlayStation stage's do (playstation.ts,
// `panelsShow`). Here: which pad gets it.

import { deviceKey, type DeviceInfo } from '$lib/input/contract';
import type { Controller, Controllers } from '$lib/input/controllers.svelte';
import type { Recognition } from '$lib/model/models';
import type { Screen } from './screen-state.svelte';

/** The pads Nintendo's stage is for: the Switch Pro Controller, and the Switch 2 Pro Controller
 * once padbench reads it. */
export type NintendoPad = 'switch-pro';

/** Each pad by the ids it reports, and by the model it is recognised as. */
const BY_IDS: Readonly<Record<string, NintendoPad>> = { '057e:2009': 'switch-pro' };
const BY_MODEL: Readonly<Record<string, NintendoPad>> = {
  'nintendo-switch-pro-controller': 'switch-pro'
};

/**
 * The pad a device presents as, for Nintendo's stage: by its ids, whoever made it, since a pad with
 * those ids sends that pad's reports and takes its subcommands, so GameSir's G7 Pro 8K and
 * GP2040-CE in their Switch modes are among them; or, for a pad that reports no ids, as in Safari,
 * the model it is recognised as, or its name presents it as.
 */
export function presentsAsSwitch(
  device: Pick<DeviceInfo, 'vendor' | 'product'>,
  known: Pick<Recognition, 'model' | 'presenting'>
): NintendoPad | undefined {
  const { vendor, product } = device;
  if (vendor !== undefined && product !== undefined) return BY_IDS[deviceKey(vendor, product)];
  const model = known.model ?? known.presenting;
  return model ? BY_MODEL[model.id] : undefined;
}

/** Nintendo's stage the chosen pad gets, as what it presents as: only while one pad is drawn,
 * read one way, so not in All, nor while Compare draws its two readings. */
export function nintendoStage(
  chosen: Controller | undefined,
  screen: Pick<Screen, 'all' | 'compare' | 'recognise'>,
  controllers: Pick<Controllers, 'details' | 'twinOf'>
): NintendoPad | undefined {
  if (!chosen || screen.all || chosen.info.keyboard) return undefined;
  if (screen.compare && controllers.details && controllers.twinOf(chosen)) return undefined;
  return presentsAsSwitch(chosen.info, screen.recognise(chosen.info));
}
