// `just seen`: how many controllers the website told padbench.com it saw (docs/plan.md, Privacy),
// since when, from how many addresses and in how many countries, then the latest, newest first,
// each with the browser and system it was seen in, where it was, and the address it came from,
// from padbench.com's database, or with --local from the one `just worker-dev` keeps on this
// machine. A number prints that many, as `just seen 50`, and `all` every one; the default is 20.
// With --csv, it writes them to dist/seen.csv instead, every one unless a number says otherwise,
// oldest first, for a spreadsheet. wrangler reads the database, as read.ts says.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { csv, limit, query, readArgs } from './read.ts';

/** What is kept of each controller seen, in the order the CSV's columns give it. Each of `ip` on
 * is null in rows kept before it was. */
const COLUMNS = [
  'received',
  'source',
  'ids',
  'name',
  'xinput',
  'ip',
  'browser',
  'system',
  'country',
  'city'
] as const;

type Row = {
  received: string;
  source: 'gamepad' | 'webhid';
  ids: string | null;
  name: string | null;
  xinput: 0 | 1;
  ip: string | null;
  browser: string | null;
  system: string | null;
  country: string | null;
  city: string | null;
  /** How many rows there are, the first one's time, how many addresses sent them and from how many
   * countries, counted over every row, before the LIMIT. */
  total: number;
  first: string;
  senders: number;
  countries: number;
};

const SOURCES = { gamepad: 'Gamepad API', webhid: 'WebHID' };

const args = readArgs('just seen [count|all] [--csv] [--local]', ['--csv']);
const toCsv = args.flags.has('--csv');
const results = query<Row>(
  `SELECT ${COLUMNS.join(', ')}, COUNT(*) OVER () AS total, MIN(received) OVER () AS first,` +
    ' (SELECT COUNT(DISTINCT ip) FROM seen) AS senders,' +
    ' (SELECT COUNT(DISTINCT country) FROM seen) AS countries' +
    ` FROM seen ORDER BY id DESC${limit(args.count ?? (toCsv ? 'all' : 20))}`,
  args.local
);

if (toCsv) {
  const file = fileURLToPath(new URL('../dist/seen.csv', import.meta.url));
  mkdirSync(dirname(file), { recursive: true });
  const rows = results.toReversed().map((row) => COLUMNS.map((column) => row[column]));
  // A byte order mark first, so that Excel reads it as UTF-8.
  writeFileSync(file, String.fromCharCode(0xfeff) + csv(COLUMNS, rows));
  console.log(`Wrote ${results.length} row${results.length === 1 ? '' : 's'} to ${file}`);
  process.exit(0);
}

const time = (received: string) => received.slice(0, 16).replace('T', ' ');
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
if (results.length === 0) {
  console.log('No controllers seen yet.');
} else {
  const { total, first, senders, countries } = results[0];
  const from = senders > 0 ? `, from ${plural(senders, 'IP address', 'IP addresses')}` : '';
  const within = countries > 0 ? ` in ${plural(countries, 'country', 'countries')}` : '';
  console.log(`${total} seen since ${time(first)} UTC${from}${within}. The latest, in UTC:\n`);
}

const rows = results.map((row) => [
  time(row.received),
  SOURCES[row.source],
  row.browser !== null || row.system !== null
    ? `${row.browser ?? '?'} on ${row.system ?? '?'}`
    : '-',
  [row.city, row.country].filter((part) => part !== null).join(', ') || '-',
  row.ip ?? '-',
  [row.ids, row.name ?? (row.xinput ? 'an XInput pad' : 'no name')]
    .filter((part) => part !== null)
    .join('  ')
]);
// Each column as wide as its widest cell, but the pad's, the last.
const widths = (rows[0] ?? []).map((_, i) => Math.max(...rows.map((row) => row[i].length)));
for (const row of rows) {
  console.log(
    row.map((cell, i) => (i < row.length - 1 ? cell.padEnd(widths[i]) : cell)).join('  ')
  );
}
