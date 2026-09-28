// Each motion's common name, as the Motions list, the note on the drawing and screen readers say
// it (docs/plan.md, Hidden things). The notation itself is never translated.

import type { Motion } from '$lib/model/motions';
import { m } from '$lib/paraglide/messages.js';

export const MOTION_NAMES: Record<Motion, () => string> = {
  '236': m.motion_name_236,
  '214': m.motion_name_214,
  '623': m.motion_name_623,
  '421': m.motion_name_421,
  '41236': m.motion_name_41236,
  '63214': m.motion_name_63214,
  '236236': m.motion_name_236236,
  '214214': m.motion_name_214214,
  '360': m.motion_name_360,
  '22': m.motion_name_22,
  '[4]6': m.motion_name_charge_back,
  '[2]8': m.motion_name_charge_down
};
