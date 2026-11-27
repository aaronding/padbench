// `just seen`: what the website told padbench.com of the controllers it saw (docs/plan.md, Privacy),
// from padbench.com's database, or with --local from the one `just worker-dev` keeps on this
// machine. It counts the rows, the devices that sent them, as devices.ts tells them apart, the
// addresses and the countries; then how many devices each system, browser, country, referrer,
// controller, source and naming counts, a referrer being the site whose link led the device to
// padbench; then the latest devices, newest first, each with its referrer and its controllers, and
// how the page read each it could not name by its source alone. A number shows
// that many, and `all` every one; the default is 20. --rows lists the latest rows instead, as they
// were kept, and --csv writes them to dist/seen.csv, every one unless a number says otherwise,
// oldest first, each with its device's number, for a spreadsheet. wrangler reads the database, as
// read.ts says.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  controllersOf,
  devicesOf,
  readingOf,
  referrerOf,
  tally,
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

const args = readArgs('just seen [count|all] [--rows] [--csv] [--local]', ['--rows', '--csv']);
// Every row, newest first: devices are made from all of them, and 90 days hold only so many. Read as
// `*`, so a column a migration has yet to add, before a release, reads as null.
const rows = query<Partial<SeenRow>>('SELECT * FROM seen ORDER BY id DESC', args.local).map(
  (row) => Object.fromEntries(COLUMNS.map((column) => [column, row[column] ?? null])) as SeenRow
);
const devices = devicesOf(rows);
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
  console.log('No controllers seen yet.');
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
  `${rows.length} seen since ${time(rows.at(-1)!.received)} UTC, from ` +
    plural(devices.length, 'device', 'devices') +
    (addresses > 0 ? ` at ${plural(addresses, 'IP address', 'IP addresses')}` : '') +
    (countries > 0 ? ` in ${plural(countries, 'country', 'countries')}` : '') +
    '.'
);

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
const controllers = controllersOf(rows);
const summary = (pairs: [string, number][], named: (value: string) => string, shown = 8) => {
  const listed = pairs.slice(0, shown).map(([value, n]) => `${named(value)} ${n}`);
  return pairs.length > shown
    ? `${listed.join(', ')}, and ${pairs.length - shown} more`
    : listed.join(', ');
};
const itself = (value: string) => value;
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
console.log('\nHow many devices each counts:\n');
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
