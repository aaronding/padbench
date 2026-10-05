// The racing test's speed as the view shows it (docs/plan.md, The racing test): in kilometres or
// miles an hour, as the settings choose, at first by the browser's language: miles an hour for US
// and UK English, whose roads are signed in miles, and kilometres an hour for every other,
// Canadian English among them.

/** The units the speed can be shown in. */
export type SpeedUnit = 'kmh' | 'mph';

export const SPEED_UNITS: readonly SpeedUnit[] = ['kmh', 'mph'];

/** How many of each unit a metre a second is. */
const PER_METRE_A_SECOND: Readonly<Record<SpeedUnit, number>> = {
  kmh: 3.6,
  mph: 3600 / 1609.344
};

/** A speed in metres a second, in `unit`. */
export function speedIn(metresPerSecond: number, unit: SpeedUnit): number {
  return metresPerSecond * PER_METRE_A_SECOND[unit];
}

/** The regions whose English starts the speed in mph: the United States and the United Kingdom,
 * as en-US and en-GB name them. */
const MILES = new Set(['US', 'GB']);

/** The unit the speed starts in for a browser whose language is `language`, as en-US: mph for US
 * and UK English, and km/h for every other language, or none. */
export function speedUnitFor(language: string | undefined): SpeedUnit {
  if (language === undefined) return 'kmh';
  try {
    const locale = new Intl.Locale(language);
    return locale.language === 'en' && MILES.has(locale.region ?? '') ? 'mph' : 'kmh';
  } catch {
    // A language the browser could not have meant: km/h.
    return 'kmh';
  }
}

/** The unit the speed starts in, in this browser, by its language. */
export function browserSpeedUnit(): SpeedUnit {
  return speedUnitFor(typeof navigator === 'undefined' ? undefined : navigator.language);
}
