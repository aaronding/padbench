// What a pad's player lights show, in words, for the Controller tab and Nintendo's light panel
// (docs/plan.md, Light test): those lit and those flashing, by their numbers from player 1's, as
// the pad reports them; all out; or that it does not report them.

import type { PlayerLightsState } from '$lib/input/contract';
import { m } from '$lib/paraglide/messages.js';

/** The numbers of the lights a mask holds, from 1 for its lowest bit. */
function numbers(mask: number, count: number): number[] {
  return Array.from({ length: count }, (_, i) => i + 1).filter((n) => (mask >> (n - 1)) & 1);
}

/** What the player lights show, in words in `locale`: "1 lit", "1 and 2 lit, 4 flashing", "All
 * out", or, before the pad has said, that it does not report them. */
export function lightsText(
  state: PlayerLightsState | undefined,
  count: number,
  locale: string
): string {
  if (!state) return m.lights_unreported();
  const list = new Intl.ListFormat(locale, { type: 'conjunction' });
  const say = (mask: number) => list.format(numbers(mask, count).map(String));
  if (state.lit && state.flashing) {
    return m.lights_lit_flashing({ lit: say(state.lit), flashing: say(state.flashing) });
  }
  if (state.lit) return m.lights_lit({ lights: say(state.lit) });
  if (state.flashing) return m.lights_flashing({ lights: say(state.flashing) });
  return m.lights_out();
}
