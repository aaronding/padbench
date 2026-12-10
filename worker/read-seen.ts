// `just seen`: what the website told padbench.com of the controllers it saw (docs/plan.md, Privacy),
// from padbench.com's database, or with --local from the one `just worker-dev` keeps on this
// machine. It counts the rows, the devices that sent them, as devices.ts tells them apart, the
// addresses and the countries; then how many devices each system, browser, country, referrer,
// controller, source and naming counts, a referrer being the site whose link led the device to
// padbench; then the latest devices, newest first, each with its referrer and its controllers, and
// how the page read each it could not name by its source alone. A number shows
// that many, and `all` every one; the default is 20. --rows lists the latest rows instead, as they
// were kept, and --csv writes them to dist/seen.csv, every one unless a number says otherwise,
// oldest first, each with its device's number, for a spreadsheet. --days shows the trend instead:
// how many devices each UTC day saw, how many of them new and how many back, and how many addresses
// and rows, oldest first, every day unless a number says the latest so many, each with a bar as
// long as its devices; --weeks shows the same by week, each named by its Monday. With either,
// --by=referrer, or country, system, browser, controller or source, shows instead how many of each
// day's or week's devices count each of the five that most devices count, and the rest together.
// --unmapped lists the pads the page could not name, those most devices showed first, each with how
// the page read it and the browsers it was on: what to map next. --since=7 keeps every view to the
// latest so many UTC days, today among them; devices keep their numbers, and one first seen before
// is not new. wrangler reads the database, as read.ts says.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  controllersOf,
  devicesOf,
  readingOf,
  referrerOf,
  since,
  startOf,
  tally,
  trendOf,
  unmappedOf,
  type Device,
  type SeenRow
} from './devices.ts';
import { csv, query, readArgs, type Count } from './read.ts';

/** What is kept of each controller seen, in the order the CSV's columns give it, before its
 * device's number. Each of `ip` on is null in rows kept before it was. */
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
  'referrer',
  'ip',
  'browser',
  'system',
  'country',
  'city',
  'network'
] as const;

const SOURCES = { gamepad: 'Gamepad API', webhid: 'WebHID' };

const args = readArgs(
  'just seen [count|all] [--rows | --csv | --unmapped | --days | --weeks] [--by=referrer|country|' +
    'system|browser|controller|source] [--since=days] [--local]',
  ['--rows', '--csv', '--days', '--weeks', '--unmapped'],
  ['--since', '--by']
);
const every = args.flags.has('--weeks') ? 'week' : args.flags.has('--days') ? 'day' : undefined;
const window = args.options.get('--since');
const split = args.options.get('--by');
const SPLITS = ['referrer', 'country', 'system', 'browser', 'controller', 'source'];
// One view at a time, a split only of a trend and by what one can be, and a window of whole days.
if (
  args.flags.size > 1 ||
  (split !== undefined && (every === undefined || !SPLITS.includes(split))) ||
  (window !== undefined && !/^[1-9]\d*$/.test(window))
)
  args.fail();

// Read newest first in pages small enough for Wrangler's buffered JSON output. A descending
// id cursor also keeps new arrivals from shifting rows between pages during the read.
const pageSize = 200;
const kept: SeenRow[] = [];
let before: number | undefined;
for (;;) {
  const where: string = before === undefined ? '' : ` WHERE id < ${before}`;
  const page = query<Partial<SeenRow> & { id: number }>(
    `SELECT * FROM seen${where} ORDER BY id DESC LIMIT ${pageSize}`,
    args.local
  );
  for (const row of page) {
    // A column a migration has yet to add reads as null.
    kept.push(
      Object.fromEntries(COLUMNS.map((column) => [column, row[column] ?? null])) as SeenRow
    );
  }
  if (page.length < pageSize) break;
  before = page[page.length - 1].id;
}
// The day the window opens on, and what it holds: the devices are told apart, and the controllers
// named, by every row kept, so that neither changes with the window.
const from =
  window === undefined
    ? undefined
    : new Date(Date.now() - (Number(window) - 1) * 86_400_000).toISOString().slice(0, 10);
const rows = from === undefined ? kept : kept.filter((row) => row.received >= from);
const devices = from === undefined ? devicesOf(kept) : since(devicesOf(kept), from);
const controllers = controllersOf(kept);
const within = from === undefined ? '' : ` in the latest ${window} day${window === '1' ? '' : 's'}`;
const deviceOf = new Map(devices.flatMap((device) => device.rows.map((row) => [row, device])));
const latest = <T>(list: readonly T[], count: Count): T[] =>
  count === 'all' ? [...list] : list.slice(0, count);

if (args.flags.has('--csv')) {
  const file = fileURLToPath(new URL('../dist/seen.csv', import.meta.url));
  mkdirSync(dirname(file), { recursive: true });
  const chosen = latest(rows, args.count ?? 'all').toReversed();
  const lines = chosen.map((row) => [
    ...COLUMNS.map((column) => row[column]),
    deviceOf.get(row)?.number ?? null
  ]);
  // A byte order mark first, so that Excel reads it as UTF-8.
  writeFileSync(file, String.fromCharCode(0xfeff) + csv([...COLUMNS, 'device'], lines));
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

const addresses = new Set(rows.flatMap((row) => (row.ip === null ? [] : [row.ip]))).size;
const countries = new Set(rows.flatMap((row) => (row.country === null ? [] : [row.country]))).size;
console.log(
  `${rows.length} seen${within}${within && ','} since ${time(rows.at(-1)!.received)} UTC, from ` +
    plural(devices.length, 'device', 'devices') +
    (addresses > 0 ? ` at ${plural(addresses, 'IP address', 'IP addresses')}` : '') +
    (countries > 0 ? ` in ${plural(countries, 'country', 'countries')}` : '') +
    '.'
);

const itself = (value: string) => value;
/** What a trend can be split by, each of SPLITS: what a device's row counts it for, and what to call that. */
const BY: Record<
  string,
  { of: (device: Device, row: SeenRow) => string | undefined; named: (value: string) => string }
> = {
  // Only the devices seen since the page sent it.
  referrer: { of: (device) => referrerOf(device), named: itself },
  country: { of: (_, row) => row.country ?? 'unknown', named: itself },
  system: { of: (_, row) => row.system ?? 'unknown', named: itself },
  browser: { of: (_, row) => row.browser ?? 'unknown', named: itself },
  controller: { of: (_, row) => controllers.kindOf(row), named: controllers.labelOf },
  source: { of: (_, row) => SOURCES[row.source], named: itself }
};

if (every !== undefined) {
  const by = split === undefined ? undefined : BY[split];
  // The five values most devices count, each a column, and the rest together in one.
  const all = by
    ? tally(devices, (device) => device.rows.flatMap((row) => by.of(device, row) ?? []))
    : [];
  const top = all.slice(0, 5).map(([value]) => value);
  const OTHER = '\0other';
  const spans = trendOf(
    devices,
    every,
    by &&
      ((device, row) => {
        const value = by.of(device, row);
        return value === undefined || top.includes(value) ? value : OTHER;
      })
  );
  const shown =
    args.count === undefined || args.count === 'all'
      ? spans
      : spans.slice(Math.max(0, spans.length - args.count));
  const most = Math.max(...shown.map((span) => span.devices));
  // The widest bar is 40 long, and a day that saw any device shows at least one.
  const bar = (n: number) => '#'.repeat(n === 0 ? 0 : Math.max(1, Math.round((n / most) * 40)));
  const current = startOf(new Date().toISOString(), every);
  const [one, many] = every === 'day' ? ['day', 'days'] : ['week', 'weeks'];
  console.log(
    `\n${shown.length === spans.length ? `Every ${one}` : `The latest ${plural(shown.length, one, many)}`}, ` +
      `in UTC, oldest first${every === 'week' ? ', each week from its Monday' : ''}` +
      (by ? `, with how many of its devices count each ${split}` : '') +
      ':\n'
  );
  const short = (text: string) => (text.length > 24 ? `${text.slice(0, 23)}…` : text);
  const columns = all.length > top.length ? [...top, OTHER] : top;
  const cells = by
    ? [
        [
          every === 'day' ? 'Day' : 'Week',
          'Devices',
          ...columns.map((value) => (value === OTHER ? 'other' : short(by.named(value)))),
          ''
        ],
        ...shown.map((span) => [
          span.start,
          `${span.devices}`,
          ...columns.map((value) => `${span.by.get(value) ?? 0}`),
          span.start === current ? 'so far' : ''
        ])
      ]
    : [
        [every === 'day' ? 'Day' : 'Week', 'Devices', 'New', 'Back', 'Addresses', 'Rows', ''],
        ...shown.map((span) => [
          span.start,
          `${span.devices}`,
          `${span.newcomers}`,
          `${span.devices - span.newcomers}`,
          `${span.addresses}`,
          `${span.rows}`,
          bar(span.devices) + (span.start === current ? ' so far' : '')
        ])
      ];
  for (const line of table(cells, '  ')) console.log(line.trimEnd());
  process.exit(0);
}

if (args.flags.has('--unmapped')) {
  const unmapped = unmappedOf(devices, controllers.kindOf);
  const unknown = rows.filter((row) => row.named === null).length;
  if (unknown > 0) console.log(`\nUnknown naming status for ${plural(unknown, 'row', 'rows')}.`);
  if (unmapped.length === 0) {
    console.log(`\nNo rows marked unmapped or guessed${within}.`);
    process.exit(0);
  }
  const shown = latest(unmapped, args.count ?? 20);
  console.log(
    `\n${shown.length === unmapped.length ? 'Every pad' : `The ${shown.length} pads most devices showed, of the ${unmapped.length}`} ` +
      'the page could not name, most devices first, last seen in UTC:\n'
  );
  const cells = [
    ['Devices', 'Rows', 'Last seen', 'Pad', 'On', 'Read as'],
    ...shown.map((pad) => {
      const label = controllers.labelOf(pad.kind);
      return [
        `${pad.devices}`,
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

// How many devices count each, the controllers by their kind, each called by its first name seen.
const newest = (device: Device) => device.rows.at(-1)!;
const summary = (pairs: [string, number][], named: (value: string) => string, shown = 8) => {
  const listed = pairs.slice(0, shown).map(([value, n]) => `${named(value)} ${n}`);
  return pairs.length > shown
    ? `${listed.join(', ')}, and ${pairs.length - shown} more`
    : listed.join(', ');
};
const tallies: [string, [string, number][], (value: string) => string][] = [
  ['Systems', tally(devices, (device) => [newest(device).system ?? 'unknown']), itself],
  ['Browsers', tally(devices, (device) => [newest(device).browser ?? 'unknown']), itself],
  [
    'Countries',
    tally(devices, (device) => device.rows.map((row) => row.country ?? 'unknown')),
    itself
  ],
  [
    'Referrers',
    // Only the devices seen since the page sent it.
    tally(devices, (device) => [referrerOf(device)].filter((from) => from !== undefined)),
    itself
  ],
  [
    'Controllers',
    tally(devices, (device) => device.rows.map(controllers.kindOf)),
    controllers.labelOf
  ],
  ['Sources', tally(devices, (device) => device.rows.map((row) => SOURCES[row.source])), itself],
  ['Named by', tally(devices, (device) => device.rows.map((row) => row.named ?? 'unknown')), itself]
];
console.log(`\nHow many devices each counts${within}:\n`);
const counted = tallies.map(([what, pairs, named]) => [what, summary(pairs, named)]);
for (const line of table(counted, '  ')) console.log(line);

/** When a device was seen, from its first row to its latest, within the day where it can. */
const span = (device: Device) => {
  const [from, to] = [time(device.rows[0].received), time(newest(device).received)];
  if (from === to) return from;
  return from.slice(0, 10) === to.slice(0, 10) ? `${from} to ${to.slice(11)}` : `${from} to ${to}`;
};
const recent = devices.toSorted((a, b) => newest(b).received.localeCompare(newest(a).received));
const shown = latest(recent, args.count ?? 20);
console.log(
  `\n${shown.length === devices.length ? 'Every device' : `The latest ${shown.length} devices`}, ` +
    'newest first, in UTC, each with its controllers:\n'
);
const heads = table(
  shown.map((device) => [
    `#${device.number}`,
    span(device),
    whereSeen(newest(device)),
    place(newest(device)),
    newest(device).network ?? '-',
    device.address ?? '-',
    `from ${referrerOf(device) ?? '?'}`,
    plural(device.rows.length, 'time', 'times')
  ])
);
shown.forEach((device, i) => {
  console.log(heads[i]);
  // Its controllers by kind, each with the sources that read it, and how the page read it where
  // its source alone did not name it.
  const sources = new Map<string, Set<string>>();
  const readings = new Map<string, Set<string>>();
  for (const row of device.rows) {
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
