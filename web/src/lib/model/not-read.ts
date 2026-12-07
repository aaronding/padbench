// The pads padbench names but cannot read (docs/plan.md, Known limits to design around, "Old pads
// are named, not read"): each needs more than padbench's readers, so when one is connected the
// stage says it is not supported, and why, rather than staying silent, which would read as a
// broken pad. Of them a browser sees only the DualShock 3, which the Gamepad API lists by its name
// and ids, with 19 buttons and 6 axes under no standard layout, and which sends nothing until it
// is asked to.

import type { Recognition } from './models';

/** The models named but not read, by their ids in web/models/. */
export const NOT_READ = ['sony-dualshock-3'] as const;
export type NotRead = (typeof NOT_READ)[number];

/** The pad named but not read that a device is recognised as, if it is one: by the model its ids
 * and name, or the player's answer, settle, so a board or a clone that only presents such a pad's
 * ids, as GP2040-CE's PS3 mode does, is read as the pad it is. */
export function notRead(recognition: Pick<Recognition, 'model'>): NotRead | undefined {
  const id = recognition.model?.id;
  return (NOT_READ as readonly string[]).includes(id ?? '') ? (id as NotRead) : undefined;
}
