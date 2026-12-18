// What `just seen` makes of the controllers seen (docs/plan.md, Privacy): the rows grouped into the
// visitors (or with --devices, the devices) that sent them, how many count each system, browser,
// country, referrer, controller and source, what each day or week saw, the pads the page could
// not name, and the maps players' checks made of them, which are unverified. A visitor is told from another by the network its address is in, an IPv4 address or an
// IPv6 /64, so one person reloading the page, coming back, or trying another browser is one
// visitor, and so are the addresses an IPv6 home's device moves between. A device also splits by
// browser and system. People behind one IPv4 address count as one visitor, and someone whose relay
// or VPN changes its address as several.

/** A controller seen, as `just seen` reads it. */
export type SeenRow = {
  received: string;
  source: 'gamepad' | 'webhid';
  ids: string | null;
  name: string | null;
  xinput: 0 | 1;
  /** How the page read it, each null in rows kept before they were sent (worker/src/seen.ts). */
  mapping: string | null;
  buttons: number | null;
  axes: number | null;
  named: string | null;
  /** The map a player's check made, as JSON, where the row sends one, and whose numbering it is
   * in, `hid` or `firefox-mac`, or null for the browser's own; both null in every other row. */
  map: string | null;
  numbering: string | null;
  /** The host of the site that led to padbench, empty where the browser named none, and null in
   * rows kept before it was sent. */
  referrer: string | null;
  ip: string | null;
  browser: string | null;
  system: string | null;
  country: string | null;
  city: string | null;
  network: string | null;
};

/** The rows one visitor or device sent, oldest first, numbered by when it was first seen. */
export type Group = {
  number: number;
  /** The network its address is in: an IPv4 address, or an IPv6 /64. */
  address: string | null;
  /** When it was first seen, which its rows no longer say once `since` has narrowed them. */
  first: string;
  /** First known referral across all retained rows, even in a narrower date window. */
  referrer: string | null;
  rows: SeenRow[];
};

/** The network an address is in, as far as telling devices apart goes: an IPv4 address itself,
 * since a home shares one, and an IPv6 address's first four groups, its /64, which a home keeps
 * while its devices change their own addresses. */
export function networkOf(ip: string): string {
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.toLowerCase().split('::');
  const front = head ? head.split(':') : [];
  const back = tail ? tail.split(':') : [];
  const groups =
    tail === undefined
      ? front
      : [...front, ...Array(8 - front.length - back.length).fill('0'), ...back];
  return `${groups
    .slice(0, 4)
    .map((group) => parseInt(group, 16).toString(16))
    .join(':')}::/64`;
}

function groupBy(
  rows: readonly SeenRow[],
  keyOf: (row: SeenRow, address: string) => string
): Group[] {
  const oldestFirst = [...rows].sort((a, b) => a.received.localeCompare(b.received));
  const byKey = new Map<string, Group>();
  const groups: Group[] = [];
  for (const row of oldestFirst) {
    const address = row.ip === null ? null : networkOf(row.ip);
    const key = address === null ? undefined : keyOf(row, address);
    let group = key === undefined ? undefined : byKey.get(key);
    if (!group) {
      group = {
        number: groups.length + 1,
        address,
        first: row.received,
        referrer: null,
        rows: []
      };
      groups.push(group);
      if (key !== undefined) byKey.set(key, group);
    }
    if (!group.referrer && row.referrer !== null) group.referrer = row.referrer;
    group.rows.push(row);
  }
  return groups;
}

/** The rows grouped into visitors, by the network their address is in (an IPv4 address or an IPv6
 * /64), numbered from the first seen; a row without an address is a visitor of its own. */
export function visitorsOf(rows: readonly SeenRow[]): Group[] {
  return groupBy(rows, (_, address) => address);
}

/** The rows grouped into devices, by the network their address is in and their browser and
 * system, numbered from the first seen; a row without an address is a device of its own. */
export function devicesOf(rows: readonly SeenRow[]): Group[] {
  return groupBy(rows, (row, address) => `${address} ${row.browser} ${row.system}`);
}

/** Whether a visitor or device is returning rather than new: within a window (`from`, as
 * 2026-12-01), one first seen before the window; across all kept rows, one seen on more than one
 * UTC day. */
export function isReturned(group: Group, from?: string): boolean {
  if (from !== undefined) return group.first < from;
  const last = group.rows.at(-1)?.received;
  return last !== undefined && group.first.slice(0, 10) !== last.slice(0, 10);
}

/**
 * What tells controllers apart, learnt from all the rows: a pad's ids where it has them, and for a
 * pad whose browser gives its name but no ids, as Safari, the ids the other rows give that name,
 * where they give it only one; and what to call each kind, the first name any of its rows gives,
 * since a kind's first row may give none.
 */
export function controllersOf(rows: readonly SeenRow[]): {
  kindOf(row: SeenRow): string;
  labelOf(kind: string): string;
} {
  const idsByName = new Map<string, Set<string>>();
  for (const { ids, name } of rows) {
    if (ids !== null && name !== null)
      idsByName.set(name, (idsByName.get(name) ?? new Set()).add(ids));
  }
  const kindOf = (row: SeenRow) => {
    if (row.ids !== null) return row.ids;
    const ids = row.name === null ? undefined : idsByName.get(row.name);
    if (ids?.size === 1) return [...ids][0];
    return row.name ?? (row.xinput ? 'xinput' : 'unknown');
  };
  const names = new Map<string, string>();
  const unnamed = new Map<string, string>();
  for (const row of [...rows].sort((a, b) => a.received.localeCompare(b.received))) {
    const kind = kindOf(row);
    if (row.name !== null) {
      if (!names.has(kind)) names.set(kind, row.name);
    } else if (!unnamed.has(kind)) unnamed.set(kind, row.xinput ? 'an XInput pad' : kind);
  }
  return { kindOf, labelOf: (kind) => names.get(kind) ?? unnamed.get(kind) ?? kind };
}

/** What named the pad's controls, in words, for `named` as the page sends it: the map, or where
 * none did, that the page could only number them, with how many. `source`, where the source named
 * them itself and nothing follows, and a row kept before it was sent, which says nothing. */
export const NAMED_BY: Readonly<Record<string, string>> = {
  record: 'its record',
  ids: 'its ids',
  capture: 'a capture',
  sdl: 'SDL_GameControllerDB',
  recording: 'its recording',
  guess: 'a guess'
};

/** The site that led a visitor or device to padbench: the first its rows name, `none` where they
 * say the browser named none, and nothing where they were all kept before it was sent. */
export function referrerOf(group: Group): string | undefined {
  if (group.referrer === null) return undefined;
  return group.referrer || 'none';
}

export function readingOf(row: SeenRow): string | undefined {
  if (row.named === null || row.named === 'source') return undefined;
  if (row.named === 'none') {
    const counts = `${row.buttons ?? '?'} buttons and ${row.axes ?? '?'} axes`;
    return row.mapping === 'standard' ? `numbered, ${counts}` : `unmapped, ${counts}`;
  }
  // What the page set aside as no controller, and shows no tab for.
  if (row.named === 'headset') return 'a headset';
  // A player's map, which nothing has checked.
  if (row.map !== null) return "sent a player's map, unverified";
  return `named by ${NAMED_BY[row.named] ?? row.named}`;
}

/** How many groups count each of what `of` gives for a group, most first, each counted once for
 * each different one it gives. */
export function tally(
  groups: readonly Group[],
  of: (group: Group) => string[]
): [string, number][] {
  const counts = new Map<string, number>();
  for (const group of groups) {
    for (const value of new Set(of(group))) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** The groups with only their rows received at `from` or later, as 2026-12-01, without those it
 * leaves none: each keeps its number and when it was first seen. */
export function since(groups: readonly Group[], from: string): Group[] {
  return groups
    .map((group) => ({ ...group, rows: group.rows.filter((row) => row.received >= from) }))
    .filter((group) => group.rows.length > 0);
}

/** One UTC day or week of what was seen, a week named by its Monday: how many visitors (or devices
 * with --devices), how many of them were first seen in it, how many of the other grouping, how many
 * rows, and where the trend is split, how many count each value. Rows are kept 90 days, so one back
 * after longer counts as new. */
export type Span = {
  start: string;
  count: number;
  newcomers: number;
  other: number;
  rows: number;
  by: Map<string, number>;
};

/** The day a time is on, or the Monday of its week, in UTC, as 2026-12-07. */
export function startOf(received: string, every: 'day' | 'week'): string {
  const day = received.slice(0, 10);
  if (every === 'day') return day;
  const at = new Date(`${day}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() - ((at.getUTCDay() + 6) % 7));
  return at.toISOString().slice(0, 10);
}

/**
 * What each UTC day or week saw, oldest first, from the first with a row to the last and those
 * between that saw nothing: each group (and each group of `other`, where given) counted once in
 * each they sent a row in, and each group once for each different value `by` gives its rows there,
 * a row it gives none left out.
 */
export function trendOf(
  groups: readonly Group[],
  every: 'day' | 'week',
  options?: {
    by?: (group: Group, row: SeenRow) => string | undefined;
    other?: readonly Group[];
  }
): Span[] {
  type Seen = { groups: Set<Group>; other: Set<Group>; rows: number; by: Set<string> };
  const otherOf = options?.other
    ? new Map(options.other.flatMap((group) => group.rows.map((row) => [row, group])))
    : undefined;
  const seen = new Map<string, Seen>();
  for (const group of groups) {
    for (const row of group.rows) {
      const start = startOf(row.received, every);
      const on = seen.get(start) ?? {
        groups: new Set(),
        other: new Set(),
        rows: 0,
        by: new Set()
      };
      on.groups.add(group);
      const secondary = otherOf?.get(row);
      if (secondary !== undefined) on.other.add(secondary);
      on.rows += 1;
      const value = options?.by?.(group, row);
      // A group's number and a value, which no value's own text can be taken for.
      if (value !== undefined) on.by.add(JSON.stringify([group.number, value]));
      seen.set(start, on);
    }
  }
  const starts = [...seen.keys()].sort();
  const [first, last] = [starts[0], starts.at(-1)];
  if (first === undefined || last === undefined) return [];
  const spans: Span[] = [];
  const step = every === 'day' ? 1 : 7;
  for (let at = new Date(`${first}T00:00:00Z`); ; at.setUTCDate(at.getUTCDate() + step)) {
    const start = at.toISOString().slice(0, 10);
    const on = seen.get(start);
    const counts = new Map<string, number>();
    for (const pair of on?.by ?? []) {
      const [, value] = JSON.parse(pair) as [number, string];
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    spans.push({
      start,
      count: on?.groups.size ?? 0,
      newcomers: [...(on?.groups ?? [])].filter((group) => startOf(group.first, every) === start)
        .length,
      other: on?.other.size ?? 0,
      rows: on?.rows ?? 0,
      by: counts
    });
    if (start >= last) return spans;
  }
}

/** A kind of pad the page could not name: how many visitors (or devices) and rows showed it so,
 * when it last was, how the page read it, and how many count each browser and system it was on. */
export type Unmapped = {
  kind: string;
  count: number;
  rows: number;
  last: string;
  readings: string[];
  where: [string, number][];
};

/**
 * The pads the page could only number, or guessed at, by kind, those most visitors (or devices)
 * showed first and then the latest: what to map next. A row the purge kept past its 90 days has no
 * address left, so it is a group of its own, and such a pad's count is then its rows.
 */
export function unmappedOf(groups: readonly Group[], kindOf: (row: SeenRow) => string): Unmapped[] {
  const unnamed = (row: SeenRow) => row.named === 'none' || row.named === 'guess';
  const kinds = new Set(groups.flatMap((group) => group.rows.filter(unnamed).map(kindOf)));
  return [...kinds]
    .map((kind) => {
      const showed = groups
        .map((group) => group.rows.filter((row) => unnamed(row) && kindOf(row) === kind))
        .filter((rows) => rows.length > 0);
      const rows = showed.flat();
      const on = new Map<string, number>();
      for (const its of showed) {
        for (const where of new Set(
          its.map((row) => `${row.browser ?? '?'} on ${row.system ?? '?'}`)
        ))
          on.set(where, (on.get(where) ?? 0) + 1);
      }
      return {
        kind,
        count: showed.length,
        rows: rows.length,
        last: rows
          .map((row) => row.received)
          .sort()
          .at(-1)!,
        readings: [...new Set(rows.flatMap((row) => readingOf(row) ?? []))],
        where: [...on].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      };
    })
    .sort((a, b) => b.count - a.count || b.last.localeCompare(a.last));
}

/** One map players' checks made of a kind of pad, in one numbering: how many visitors (or devices)
 * and rows sent it, when it last was, and how many count each browser and system it came from. */
export type PlayersMap = {
  kind: string;
  map: string;
  numbering: string | null;
  count: number;
  rows: number;
  last: string;
  where: [string, number][];
};

/**
 * The maps players' checks made, each different one of a kind of pad, in its numbering, once: the
 * kinds most visitors (or devices) sent a map of first, and of a kind, the map most sent first, then
 * the latest. Every one is a player's, and unverified: one wrong press makes a wrong map, so maps
 * that agree, from more than one visitor, say more than one alone. A row the purge kept past its
 * 90 days has no address left, so it is a group of its own.
 */
export function mapsOf(groups: readonly Group[], kindOf: (row: SeenRow) => string): PlayersMap[] {
  const found = new Map<string, { kind: string; map: string; numbering: string | null }>();
  for (const row of groups.flatMap((group) => group.rows)) {
    if (row.map === null) continue;
    const kind = kindOf(row);
    found.set(JSON.stringify([kind, row.numbering, row.map]), {
      kind,
      map: row.map,
      numbering: row.numbering
    });
  }
  const maps = [...found.values()].map(({ kind, map, numbering }) => {
    const same = (row: SeenRow) =>
      row.map === map && row.numbering === numbering && kindOf(row) === kind;
    const sent = groups.map((group) => group.rows.filter(same)).filter((rows) => rows.length > 0);
    const rows = sent.flat();
    const on = new Map<string, number>();
    for (const its of sent) {
      for (const where of new Set(
        its.map((row) => `${row.browser ?? '?'} on ${row.system ?? '?'}`)
      ))
        on.set(where, (on.get(where) ?? 0) + 1);
    }
    return {
      kind,
      map,
      numbering,
      count: sent.length,
      rows: rows.length,
      last: rows
        .map((row) => row.received)
        .sort()
        .at(-1)!,
      where: [...on].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    };
  });
  const visitorsOfKind = new Map<string, number>();
  for (const { kind, count } of maps)
    visitorsOfKind.set(kind, (visitorsOfKind.get(kind) ?? 0) + count);
  return maps.sort(
    (a, b) =>
      visitorsOfKind.get(b.kind)! - visitorsOfKind.get(a.kind)! ||
      a.kind.localeCompare(b.kind) ||
      b.count - a.count ||
      b.last.localeCompare(a.last)
  );
}
