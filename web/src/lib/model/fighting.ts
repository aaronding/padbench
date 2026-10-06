// What the fighting-game test knows of fighting games, apart from its matcher (motions.ts): the
// commands it finds, and which buttons punch and kick. The input layer needs these from the page's
// start, for the SOCD check's marker and the test's count, while the matcher loads with the test's
// dialog (docs/plan.md, Performance).

/** The commands, by their notation, in the order the test lists them: the twelve motions an
 * attack ends, then the dashes, which need none. */
export const MOTIONS = [
  '236',
  '214',
  '623',
  '421',
  '41236',
  '63214',
  '236236',
  '214214',
  '360',
  '22',
  '[4]6',
  '[2]8',
  '66',
  '44'
] as const;
export type Motion = (typeof MOTIONS)[number];

/** An attack's strength and kind, in fighting-game notation. */
export type Role = 'LP' | 'MP' | 'HP' | 'LK' | 'MK' | 'HK';

/** The attack each control is, by position, in the six-button layout fighting games share by
 * default (Street Fighter 6's classic one): the left face buttons and the right shoulder punch,
 * light to heavy, and the lower face buttons and the right trigger kick. The left shoulder and
 * trigger are two at once, as the game's macros are. The order is the history's. */
export const ROLES: Record<string, readonly Role[]> = {
  west: ['LP'],
  north: ['MP'],
  right_shoulder: ['HP'],
  south: ['LK'],
  east: ['MK'],
  right_trigger: ['HK'],
  left_shoulder: ['HP', 'HK'],
  left_trigger: ['MP', 'MK']
};

/** The controls that count as an attack. */
export const ATTACKS = new Set(Object.keys(ROLES));
