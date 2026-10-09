// Known issues (docs/plan.md, Help center, Known issues): problems padbench's own tests found with
// a particular pad, each where it was seen, a system, the browsers or the Windows app, and the
// connections, with what it affects, which says where the tester shows it. The issues themselves
// are content, in content/issues.ts; this is their shape, and how one is found to hold for a pad
// where it is read. Help's Known issues article lists them all, by pad, and the tester shows those
// that hold for the pad it reads (ui/known-issues.ts).

import type { Bus, SourceKind } from '$lib/input/contract';
import { ISSUES } from './content/issues';
import type { Browser, System } from './where';

export { ISSUES };

/** A message, as Paraglide compiles one. */
type Message = () => string;

/** Where a pad is read: a browser on the website, by the tables' kinds, or the Windows app. */
export type Place = Browser | 'app';

/** What an issue affects, which says where the tester shows it: `input`, the pad's input as a
 * whole, as when it sends nothing or sends it late, in a notice on the stage; `source`, the source
 * reading it, as when WebHID cannot list it, under that source in its Controller tab; `features`,
 * what padbench can play or set on it, as when the browser cannot vibrate it, under those in its
 * Controller tab; `buttons`, the Buttons card, as for a control that never shows; `sticks`, the
 * Sticks card, as for a browser that scales them; `rate`, the Polling rate card; `motion`, the
 * Motion card; and `frequencies`, the motor test's line on them. `detection`, a pad the browser
 * never lists, and `recognition`, one it lists without saying which pad it is, the tester cannot
 * tell apart, so Help alone says them. */
export const AFFECTS = [
  'input',
  'source',
  'features',
  'buttons',
  'sticks',
  'rate',
  'motion',
  'frequencies',
  'detection',
  'recognition'
] as const;
export type Affects = (typeof AFFECTS)[number];

/** The browser's sources, one of which an issue may be seen through alone. */
export type BrowserSource = Extract<SourceKind, 'gamepad' | 'webhid'>;

export interface Issue {
  readonly id: string;
  /** The pads it was seen with, by their records' ids, the names of their files in web/models/.
   * It holds too for a pad that presents as one of them. */
  readonly models: readonly string[];
  readonly system: System;
  /** The browsers, or the app, it was seen in. */
  readonly places: readonly Place[];
  /** The connections it was seen on. */
  readonly buses: readonly Exclude<Bus, 'unknown'>[];
  /** The browser's source it was seen through, where it holds through that one alone. */
  readonly source?: BrowserSource;
  readonly affects: Affects;
  /** What happens, and what to do instead, in a sentence or two, worded for where it holds. */
  readonly says: Message;
  /** When it was last seen, as a date, `2026-10-09`. */
  readonly checked: string;
}

/** Where the tester reads a pad, each left out where it is none of the issues' kinds. */
export interface Here {
  system?: System;
  place?: Place;
}

/**
 * The issues affecting `affects` that hold for a pad of the model `model`, or presenting as it,
 * read here through `source` on `bus`. A bus the source cannot tell, as the Gamepad API's, may be
 * any, so an issue's words name its connection. None for a pad of no model, or where the system or
 * the place is none of theirs.
 */
export function issuesFor(
  model: string | undefined,
  { source, bus }: { source: SourceKind; bus: Bus },
  { system, place }: Here,
  affects: Affects
): Issue[] {
  if (model === undefined || system === undefined || place === undefined) return [];
  return ISSUES.filter(
    (issue) =>
      issue.affects === affects &&
      issue.models.includes(model) &&
      issue.system === system &&
      issue.places.includes(place) &&
      (issue.source === undefined || issue.source === source) &&
      (bus === 'unknown' || (issue.buses as readonly Bus[]).includes(bus))
  );
}

/** The issues seen with a model, in the list's order, as Help lists them under its heading. */
export function issuesOfModel(model: string): Issue[] {
  return ISSUES.filter((issue) => issue.models.includes(model));
}
