// `just seen`: what the website told padbench.com of the controllers it saw (docs/plan.md, Privacy),
// from padbench.com's database, or with --local from the one `just worker-dev` keeps on this
// machine. By default it groups rows into visitors by IP address (an IPv4 address or an IPv6 /64),
// or with --devices into devices (also split by browser and system), as devices.ts tells them
// apart. It counts the rows, the visitors (new and returned), the devices and the countries; then
// how many visitors each system, browser, country, referrer, controller, source and naming counts,
// a referrer being the site whose link led the visitor to padbench; then the latest visitors,
// newest first, each marked new or returned, with its referrer and its controllers, and how the
// page read each it could not name by its source alone. A number shows that many, and `all` every
// one; the default is 20. --rows lists the latest rows instead, as they were kept, and --csv writes
// them to dist/seen.csv, every one unless a number says otherwise, oldest first, each with its
// visitor's (or device's) number, for a spreadsheet. --days shows the trend instead: how many
// visitors each UTC day saw, how many of them new and how many returned, and how many devices and
// rows, oldest first, every day unless a number says the latest so many, each with a bar as long as
// its visitors; --weeks shows the same by week, each named by its Monday. With either,
// --by=referrer, or country, system, browser, controller or source, shows instead how many of each
// day's or week's visitors count each of the five that most visitors count, and the rest together.
// --unmapped lists the pads the page could not name, those most visitors showed first, each with
// how the page read it and the browsers it was on, and counts rows with unknown naming status.
// --maps lists the maps players' checks made of the pads the page could not name, every one
// unverified, the pads most visitors sent one of first, each map with how many sent it, in which
// numbering, and on which browsers, as JSON a record's map can be written from.
// --since=7 keeps every view to the latest so many UTC days, today among them. Visitors keep their
// numbers, and one first seen before the window counts as returned; across all kept rows, one seen
// on more than one UTC day counts as returned.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  controllersOf,
  devicesOf,
  isReturned,
  readingOf,
  referrerOf,
  since,
  startOf,
  tally,
  trendOf,
  mapsOf,
  unmappedOf,
  visitorsOf,
  type Group,
  type SeenRow
} from './devices.ts';
import { csv, newestRows, readArgs, type Count } from './read.ts';

/** What is kept of each controller seen, in the order the CSV's columns give it, before its
 * visitor's or device's number. Each of `ip` on is null in rows kept before it was. */
const COLUMNS = [
  'received',
  'source',
  'ids',
  'name',
  'xinput',
  'mapping',
  'buttons',
  'axes',
  'named',
  'map',
  'numbering',
  'referrer',
  'ip',
  'browser',
  'system',
  'country',
  'city',
  'network'
] as const;

const SOURCES = { gamepad: 'Gamepad API', webhid: 'WebHID' };

const VIEWS = ['--rows', '--csv', '--days', '--weeks', '--unmapped', '--maps'] as const;
const args = readArgs(
  'just seen [count|all] [--rows | --csv | --unmapped | --maps | --days | --weeks] [--by=referrer|country|' +
    'system|browser|controller|source] [--since=days] [--devices] [--local]',
  [...VIEWS, '--devices'],
  ['--since', '--by']
);
const viewCount = VIEWS.filter((flag) => args.flags.has(flag)).length;
const byDevice = args.flags.has('--devices');
const every = args.flags.has('--weeks') ? 'week' : args.flags.has('--days') ? 'day' : undefined;
const window = args.options.get('--since');
const split = args.options.get('--by');
const SPLITS = ['referrer', 'country', 'system', 'browser', 'controller', 'source'];
// One view at a time, a split only of a trend and by what one can be, and a window of whole days.
if (
  viewCount > 1 ||
  (split !== undefined && (every === undefined || !SPLITS.includes(split))) ||
  (window !== undefined && !/^[1-9]\d*$/.test(window))
)
  args.fail();

// A column a migration has yet to add reads as null.
const kept: SeenRow[] = [];
for (const row of newestRows<Partial<SeenRow>>('seen', args.local)) {
  kept.push(Object.fromEntries(COLUMNS.map((column) => [column, row[column] ?? null])) as SeenRow);
}
// The day the window opens on, and what it holds: visitors and devices are told apart, and the
// controllers named, by every row kept, so that none change with the window.
const from =
  window === undefined
    ? undefined
    : new Date(Date.now() - (Number(window) - 1) * 86_400_000).toISOString().slice(0, 10);
const rows = from === undefined ? kept : kept.filter((row) => row.received >= from);
const allVisitors = visitorsOf(kept);
const allDevices = devicesOf(kept);
const visitors = from === undefined ? allVisitors : since(allVisitors, from);
const devices = from === undefined ? allDevices : since(allDevices, from);
const groups = byDevice ? devices : visitors;
const others = byDevice ? visitors : devices;
const [one, many, Heading] = byDevice
  ? ['device', 'devices', 'Devices']
  : ['visitor', 'visitors', 'Visitors'];
const [otherOne, otherMany, OtherHeading] = byDevice
  ? ['visitor', 'visitors', 'Visitors']
  : ['device', 'devices', 'Devices'];
const controllers = controllersOf(kept);
const within = from === undefined ? '' : ` in the latest ${window} day${window === '1' ? '' : 's'}`;
const groupOf = new Map(groups.flatMap((group) => group.rows.map((row) => [row, group])));
const latest = <T>(list: readonly T[], count: Count): T[] =>
  count === 'all' ? [...list] : list.slice(0, count);

if (args.flags.has('--csv')) {
  const file = fileURLToPath(new URL('../dist/seen.csv', import.meta.url));
  mkdirSync(dirname(file), { recursive: true });
  const chosen = latest(rows, args.count ?? 'all').toReversed();
  const lines = chosen.map((row) => [
    ...COLUMNS.map((column) => row[column]),
    groupOf.get(row)?.number ?? null
  ]);
  // A byte order mark first, so that Excel reads it as UTF-8.
  writeFileSync(file, String.fromCharCode(0xfeff) + csv([...COLUMNS, one], lines));
  console.log(`Wrote ${chosen.length} row${chosen.length === 1 ? '' : 's'} to ${file}`);
  process.exit(0);
}

if (rows.length === 0) {
  console.log(from === undefined ? 'No controllers seen yet.' : `No controllers seen${within}.`);
  process.exit(0);
}

const time = (received: string) => received.slice(0, 16).replace('T', ' ');
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const whereSeen = (row: SeenRow) =>
  row.browser !== null || row.system !== null
    ? `${row.browser ?? '?'} on ${row.system ?? '?'}`
    : '-';
const place = (row: SeenRow) =>
  [row.city, row.country].filter((part) => part !== null).join(', ') || '-';
/** Prints rows of cells, each column as wide as its widest cell, but the last. */
const table = (cells: string[][], indent = '') => {
  const widths = (cells[0] ?? []).map((_, i) => Math.max(...cells.map((row) => row[i].length)));
  return cells.map(
    (row) =>
      indent + row.map((cell, i) => (i < row.length - 1 ? cell.padEnd(widths[i]) : cell)).join('  ')
  );
};

const returned = groups.filter((group) => isReturned(group, from)).length;
const newcomers = groups.length - returned;
const countries = new Set(rows.flatMap((row) => (row.country === null ? [] : [row.country]))).size;
console.log(
  `${rows.length} seen${within}${within && ','} since ${time(rows.at(-1)!.received)} UTC, from ` +
    `${plural(groups.length, one, many)} (${newcomers} new, ${returned} returned)` +
    ` across ${plural(others.length, otherOne, otherMany)}` +
    (countries > 0 ? ` in ${plural(countries, 'country', 'countries')}` : '') +
    '.'
);

const itself = (value: string) => value;
/** What a trend can be split by, each of SPLITS: what a row counts its group for, and what to call that. */
const BY: Record<
  string,
  { of: (group: Group, row: SeenRow) => string | undefined; named: (value: string) => string }
> = {
  // Only those seen since the page sent it.
  referrer: { of: (group) => referrerOf(group), named: itself },
  country: { of: (_, row) => row.country ?? 'unknown', named: itself },
  system: { of: (_, row) => row.system ?? 'unknown', named: itself },
  browser: { of: (_, row) => row.browser ?? 'unknown', named: itself },
  controller: { of: (_, row) => controllers.kindOf(row), named: controllers.labelOf },
  source: { of: (_, row) => SOURCES[row.source], named: itself }
};

if (every !== undefined) {
  const by = split === undefined ? undefined : BY[split];
  // The five values most groups count, each a column, and the rest together in one.
  const all = by
    ? tally(groups, (group) => group.rows.flatMap((row) => by.of(group, row) ?? []))
    : [];
  const top = all.slice(0, 5).map(([value]) => value);
  const OTHER = '\0other';
  const spans = trendOf(groups, every, {
    other: others,
    by:
      by &&
      ((group, row) => {
        const value = by.of(group, row);
        return value === undefined || top.includes(value) ? value : OTHER;
      })
  });
  const shown =
    args.count === undefined || args.count === 'all'
      ? spans
      : spans.slice(Math.max(0, spans.length - args.count));
  const most = Math.max(...shown.map((span) => span.count));
  // The widest bar is 40 long, and a span that saw any group shows at least one.
  const bar = (n: number) => '#'.repeat(n === 0 ? 0 : Math.max(1, Math.round((n / most) * 40)));
  const current = startOf(new Date().toISOString(), every);
  const [spanOne, spanMany] = every === 'day' ? ['day', 'days'] : ['week', 'weeks'];
  console.log(
    `\n${shown.length === spans.length ? `Every ${spanOne}` : `The latest ${plural(shown.length, spanOne, spanMany)}`}, ` +
      `in UTC, oldest first${every === 'week' ? ', each week from its Monday' : ''}` +
      (by ? `, with how many of its ${many} count each ${split}` : '') +
      ':\n'
  );
  const short = (text: string) => (text.length > 24 ? `${text.slice(0, 23)}…` : text);
  const columns = all.length > top.length ? [...top, OTHER] : top;
  const cells = by
    ? [
        [
          every === 'day' ? 'Day' : 'Week',
          Heading,
          ...columns.map((value) => (value === OTHER ? 'other' : short(by.named(value)))),
          ''
        ],
        ...shown.map((span) => [
          span.start,
          `${span.count}`,
          ...columns.map((value) => `${span.by.get(value) ?? 0}`),
          span.start === current ? 'so far' : ''
        ])
      ]
    : [
        [every === 'day' ? 'Day' : 'Week', Heading, 'New', 'Returned', OtherHeading, 'Rows', ''],
        ...shown.map((span) => [
          span.start,
          `${span.count}`,
          `${span.newcomers}`,
          `${span.count - span.newcomers}`,
          `${span.other}`,
          `${span.rows}`,
          bar(span.count) + (span.start === current ? ' so far' : '')
        ])
      ];
  for (const line of table(cells, '  ')) console.log(line.trimEnd());
  process.exit(0);
}

if (args.flags.has('--unmapped')) {
  const unmapped = unmappedOf(groups, controllers.kindOf);
  const unknown = rows.filter((row) => row.named === null).length;
  if (unknown > 0) console.log(`\nUnknown naming status for ${plural(unknown, 'row', 'rows')}.`);
  if (unmapped.length === 0) {
    console.log(`\nNo rows marked unmapped or guessed${within}.`);
    process.exit(0);
  }
  const shown = latest(unmapped, args.count ?? 20);
  console.log(
    `\n${shown.length === unmapped.length ? 'Every pad' : `The ${shown.length} pads most ${many} showed, of the ${unmapped.length}`} ` +
      `the page could not name, most ${many} first, last seen in UTC:\n`
  );
  const cells = [
    [Heading, 'Rows', 'Last seen', 'Pad', 'On', 'Read as'],
    ...shown.map((pad) => {
      const label = controllers.labelOf(pad.kind);
      return [
        `${pad.count}`,
        `${pad.rows}`,
        time(pad.last),
        /^[0-9a-f]{4}:[0-9a-f]{4}$/.test(pad.kind) && pad.kind !== label
          ? `${label}  ${pad.kind}`
          : label,
        pad.where.map(([where, n]) => `${where} ${n}`).join(', '),
        pad.readings.join('; ')
      ];
    })
  ];
  for (const line of table(cells, '  ')) console.log(line);
  process.exit(0);
}

if (args.flags.has('--maps')) {
  const maps = mapsOf(groups, controllers.kindOf);
  if (maps.length === 0) {
    console.log(`\nNo maps from players' checks${within}.`);
    process.exit(0);
  }
  const shown = latest(maps, args.count ?? 20);
  console.log(
    `\n${shown.length === maps.length ? 'Every map' : `The ${shown.length} maps of the pads most ${many} sent one of, of the ${maps.length}`} ` +
      "players' checks made, last sent in UTC. Each is a player's, unverified: a record takes one " +
      'only marked "unverified": "players" (web/models/README.md).'
  );
  for (const found of shown) {
    const label = controllers.labelOf(found.kind);
    const pad =
      /^[0-9a-f]{4}:[0-9a-f]{4}$/.test(found.kind) && found.kind !== label
        ? `${label}  ${found.kind}`
        : label;
    const numbering = found.numbering
      ? `${found.numbering} numbering`
      : "the browser's own numbering";
    console.log(
      `\n${pad}\n  ${plural(found.count, one, many)}, ${plural(found.rows, 'row', 'rows')}, last ${time(found.last)}, ` +
        `in ${numbering}, on ${found.where.map(([where, n]) => `${where} ${n}`).join(', ')}\n  ${found.map}`
    );
  }
  process.exit(0);
}

if (args.flags.has('--rows')) {
  console.log('The latest, in UTC:\n');
  const shown = latest(rows, args.count ?? 20).map((row) => [
    time(row.received),
    SOURCES[row.source],
    whereSeen(row),
    place(row),
    row.network ?? '-',
    row.ip ?? '-',
    row.referrer === null ? '-' : `from ${row.referrer || 'none'}`,
    [row.ids, row.name ?? (row.xinput ? 'an XInput pad' : 'no name')]
      .filter((part) => part !== null)
      .join('  '),
    readingOf(row) ?? ''
  ]);
  for (const line of table(shown)) console.log(line);
  process.exit(0);
}

// How many visitors (or devices) count each, the controllers by their kind, each called by its
// first name seen.
const newest = (group: Group) => group.rows.at(-1)!;
const whereGroup = (group: Group) => {
  const seen = [...new Set(group.rows.map(whereSeen).filter((where) => where !== '-'))];
  return seen.length > 0 ? seen.join(', ') : '-';
};
const summary = (pairs: [string, number][], named: (value: string) => string, shown = 8) => {
  const listed = pairs.slice(0, shown).map(([value, n]) => `${named(value)} ${n}`);
  return pairs.length > shown
    ? `${listed.join(', ')}, and ${pairs.length - shown} more`
    : listed.join(', ');
};
const tallies: [string, [string, number][], (value: string) => string][] = [
  ['Systems', tally(groups, (group) => group.rows.map((row) => row.system ?? 'unknown')), itself],
  ['Browsers', tally(groups, (group) => group.rows.map((row) => row.browser ?? 'unknown')), itself],
  [
    'Countries',
    tally(groups, (group) => group.rows.map((row) => row.country ?? 'unknown')),
    itself
  ],
  [
    'Referrers',
    // Only those seen since the page sent it.
    tally(groups, (group) => [referrerOf(group)].filter((from) => from !== undefined)),
    itself
  ],
  [
    'Controllers',
    tally(groups, (group) => group.rows.map(controllers.kindOf)),
    controllers.labelOf
  ],
  ['Sources', tally(groups, (group) => group.rows.map((row) => SOURCES[row.source])), itself],
  ['Named by', tally(groups, (group) => group.rows.map((row) => row.named ?? 'unknown')), itself]
];
console.log(`\nHow many ${many} each counts${within}:\n`);
const counted = tallies.map(([what, pairs, named]) => [what, summary(pairs, named)]);
for (const line of table(counted, '  ')) console.log(line);

/** When a group was seen, from its first row to its latest, within the day where it can. */
const span = (group: Group) => {
  const [from, to] = [time(group.rows[0].received), time(newest(group).received)];
  if (from === to) return from;
  return from.slice(0, 10) === to.slice(0, 10) ? `${from} to ${to.slice(11)}` : `${from} to ${to}`;
};
const recent = groups.toSorted((a, b) => newest(b).received.localeCompare(newest(a).received));
const shown = latest(recent, args.count ?? 20);
console.log(
  `\n${shown.length === groups.length ? `Every ${one}` : `The latest ${shown.length} ${many}`}, ` +
    'newest first, in UTC, each with its controllers:\n'
);
const heads = table(
  shown.map((group) => [
    `#${group.number}`,
    isReturned(group, from) ? 'returned' : 'new',
    span(group),
    whereGroup(group),
    place(newest(group)),
    newest(group).network ?? '-',
    group.address ?? '-',
    `from ${referrerOf(group) ?? '?'}`,
    plural(group.rows.length, 'time', 'times')
  ])
);
shown.forEach((group, i) => {
  console.log(heads[i]);
  // Its controllers by kind, each with the sources that read it, and how the page read it where
  // its source alone did not name it.
  const sources = new Map<string, Set<string>>();
  const readings = new Map<string, Set<string>>();
  for (const row of group.rows) {
    const kind = controllers.kindOf(row);
    sources.set(kind, (sources.get(kind) ?? new Set()).add(SOURCES[row.source]));
    const reading = readingOf(row);
    if (reading) readings.set(kind, (readings.get(kind) ?? new Set()).add(reading));
  }
  for (const [kind, through] of sources) {
    const label = controllers.labelOf(kind);
    const named =
      /^[0-9a-f]{4}:[0-9a-f]{4}$/.test(kind) && kind !== label ? `${label}  ${kind}` : label;
    const read = [...(readings.get(kind) ?? [])].map((reading) => `, ${reading}`).join('');
    console.log(`      ${named}, through ${[...through].join(' and ')}${read}`);
  }
});
