// Grouping and aggregation for `just checks` (docs/plan.md, Sending a pad's details and Privacy):
// groups check rows into visitors (by IPv4 address or IPv6 /64) or devices (also split by browser
// and system), names controllers consistently, tallies usage, and aggregates unverified player maps.

import { networkOf } from './devices.ts';

/** A check result row as `just checks` reads it from D1. */
export type CheckRow = {
  received: string;
  source: 'gamepad' | 'webhid' | 'keyboard';
  ids: string | null;
  name: string | null;
  xinput: 0 | 1;
  mapping: string | null;
  buttons: number;
  axes: number;
  named: string;
  kind: 'check' | 'map' | 'capture';
  done: number;
  total: number;
  skipped: string;
  absent: string;
  map: string | null;
  numbering: string | null;
  details: string | null;
  ip: string | null;
  browser: string | null;
  system: string | null;
  country: string | null;
  city: string | null;
  network: string | null;
};

/** One visitor or device's check rows, oldest first. */
export type CheckGroup = {
  number: number;
  address: string | null;
  rows: CheckRow[];
};

function groupBy(
  rows: readonly CheckRow[],
  keyOf: (row: CheckRow, address: string) => string
): CheckGroup[] {
  const oldestFirst = [...rows].sort((a, b) => a.received.localeCompare(b.received));
  const byKey = new Map<string, CheckGroup>();
  const groups: CheckGroup[] = [];
  for (const row of oldestFirst) {
    const address = row.ip === null ? null : networkOf(row.ip);
    const key = address === null ? undefined : keyOf(row, address);
    let group = key === undefined ? undefined : byKey.get(key);
    if (!group) {
      group = { number: groups.length + 1, address, rows: [] };
      groups.push(group);
      if (key !== undefined) byKey.set(key, group);
    }
    group.rows.push(row);
  }
  return groups;
}

export function checkVisitorsOf(rows: readonly CheckRow[]): CheckGroup[] {
  return groupBy(rows, (_, address) => address);
}

export function checkDevicesOf(rows: readonly CheckRow[]): CheckGroup[] {
  return groupBy(rows, (row, address) => `${address} ${row.browser} ${row.system}`);
}

/** Identifies each controller kind across rows (ids, name mapped to unique ids, name, or source). */
export function checkControllersOf(rows: readonly CheckRow[]): {
  kindOf(row: CheckRow): string;
  labelOf(kind: string): string;
} {
  const idsByName = new Map<string, Set<string>>();
  for (const { ids, name } of rows) {
    if (ids !== null && name !== null)
      idsByName.set(name, (idsByName.get(name) ?? new Set()).add(ids));
  }
  const kindOf = (row: CheckRow) => {
    if (row.source === 'keyboard') return 'keyboard';
    if (row.ids !== null) return row.ids;
    const ids = row.name === null ? undefined : idsByName.get(row.name);
    if (ids?.size === 1) return [...ids][0];
    return row.name ?? (row.xinput ? 'xinput' : 'unknown');
  };
  const names = new Map<string, string>();
  const unnamed = new Map<string, string>();
  for (const row of [...rows].sort((a, b) => a.received.localeCompare(b.received))) {
    const kind = kindOf(row);
    if (row.source === 'keyboard') {
      if (!names.has(kind)) names.set(kind, 'Keyboard');
    } else if (row.name !== null) {
      if (!names.has(kind)) names.set(kind, row.name);
    } else if (!unnamed.has(kind)) {
      unnamed.set(kind, row.xinput ? 'an XInput pad' : kind);
    }
  }
  return { kindOf, labelOf: (kind) => names.get(kind) ?? unnamed.get(kind) ?? kind };
}

/** Counts how many distinct groups have each value returned by `of`, most first. */
export function checkTally(
  groups: readonly CheckGroup[],
  of: (group: CheckGroup) => string[]
): [string, number][] {
  const counts = new Map<string, number>();
  for (const group of groups) {
    for (const value of new Set(of(group))) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** One distinct player-submitted map for a controller kind and numbering, unverified. */
export type PlayerMap = {
  kind: string;
  numbering: string | null;
  map: string;
  count: number;
  rows: number;
  last: string;
  where: [string, number][];
};

/**
 * Aggregates player-submitted maps from checks and guided captures, grouped by controller kind,
 * numbering, and canonical map JSON. Ordered by total visitors per pad kind (most first), then by
 * visitors agreeing on each map. Rows stripped of IP after 90 days each count as their own group.
 */
export function mapsOf(
  groups: readonly CheckGroup[],
  kindOf: (row: CheckRow) => string
): PlayerMap[] {
  type Bucket = {
    kind: string;
    numbering: string | null;
    map: string;
    groups: Set<CheckGroup>;
    rows: CheckRow[];
  };
  const buckets = new Map<string, Bucket>();
  for (const group of groups) {
    for (const row of group.rows) {
      if (row.map === null) continue;
      const kind = kindOf(row);
      const key = JSON.stringify([kind, row.numbering, row.map]);
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = { kind, numbering: row.numbering, map: row.map, groups: new Set(), rows: [] };
        buckets.set(key, bucket);
      }
      bucket.groups.add(group);
      bucket.rows.push(row);
    }
  }
  const maps: PlayerMap[] = [...buckets.values()].map((bucket) => {
    const on = new Map<string, number>();
    for (const group of bucket.groups) {
      const matching = group.rows.filter(
        (row) =>
          kindOf(row) === bucket.kind &&
          row.numbering === bucket.numbering &&
          row.map === bucket.map
      );
      for (const where of new Set(
        matching.map((row) => `${row.browser ?? '?'} on ${row.system ?? '?'}`)
      )) {
        on.set(where, (on.get(where) ?? 0) + 1);
      }
    }
    return {
      kind: bucket.kind,
      numbering: bucket.numbering,
      map: bucket.map,
      count: bucket.groups.size,
      rows: bucket.rows.length,
      last: bucket.rows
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

/** Parses a JSON array of control keys from `skipped` or `absent`. */
export function parseList(json: string): string[] {
  try {
    const parsed = JSON.parse(json) as unknown;
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
