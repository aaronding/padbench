// Each motion's common name and its arrows, and each attack's name, as the motion test shows them
// (docs/plan.md, The motion test). The notation itself is never translated. A motion's digits are
// read for the way the player faces, so for a player facing left its arrows turn: forward, 6,
// points left.

import { MIRROR, type Motion, type Role } from '$lib/model/motions';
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

export const ROLE_NAMES: Record<Role, () => string> = {
  LP: m.motion_role_lp,
  MP: m.motion_role_mp,
  HP: m.motion_role_hp,
  LK: m.motion_role_lk,
  MK: m.motion_role_mk,
  HK: m.motion_role_hk
};

/** Each numpad digit's arrow, for a player facing right; neutral is a dot. */
const ARROWS: Record<number, string> = {
  1: '↙',
  2: '↓',
  3: '↘',
  4: '←',
  5: '·',
  6: '→',
  7: '↖',
  8: '↑',
  9: '↗'
};

/** Each motion's directions as its arrows draw it; a charge's held direction is in brackets. */
const PATHS: Record<Motion, (number | [held: number])[]> = {
  '236': [2, 3, 6],
  '214': [2, 1, 4],
  '623': [6, 2, 3],
  '421': [4, 2, 1],
  '41236': [4, 1, 2, 3, 6],
  '63214': [6, 3, 2, 1, 4],
  '236236': [2, 3, 6, 2, 3, 6],
  '214214': [2, 1, 4, 2, 1, 4],
  '360': [6, 3, 2, 1, 4, 7, 8],
  '22': [2, 5, 2],
  '[4]6': [[4], 6],
  '[2]8': [[2], 8]
};

/** A digit's arrow, turned for a player facing left. */
export function arrow(d: number, facingLeft: boolean): string {
  return ARROWS[facingLeft ? (MIRROR[d] ?? d) : d] ?? '';
}

/** A motion as arrows. */
export function motionArrows(motion: Motion, facingLeft: boolean): string {
  return PATHS[motion]
    .map((step) =>
      Array.isArray(step) ? `[${arrow(step[0], facingLeft)}]` : arrow(step, facingLeft)
    )
    .join(' ');
}
