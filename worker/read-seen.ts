// `just seen`: how many controllers the website told padbench.com it saw (docs/plan.md, Privacy),
// since when and from how many addresses, then the latest, newest first, each with the browser and
// system it was seen in and the address it came from, from padbench.com's database, or with
// --local from the one `just worker-dev` keeps on this machine. A number prints that many, as
// `just seen 50`; the default is 20. wrangler reads the database, as read.ts says.

import { query, readArgs } from './read.ts';

type Row = {
  received: string;
  source: 'gamepad' | 'webhid';
  ids: string | null;
  name: string | null;
  xinput: 0 | 1;
  /** Null in rows kept before they were. */
  ip: string | null;
  browser: string | null;
  system: string | null;
  /** How many rows there are, the first one's time, and how many addresses sent them, counted
   * over every row, before the LIMIT. */
  total: number;
  first: string;
  senders: number;
};

const SOURCES = { gamepad: 'Gamepad API', webhid: 'WebHID' };

const { count, local } = readArgs('just seen [count] [--local]', 20);
const results = query<Row>(
  'SELECT received, source, ids, name, xinput, ip, browser, system,' +
    ' COUNT(*) OVER () AS total, MIN(received) OVER () AS first,' +
    ' (SELECT COUNT(DISTINCT ip) FROM seen) AS senders' +
    ` FROM seen ORDER BY id DESC LIMIT ${count}`,
  local
);

const time = (received: string) => received.slice(0, 16).replace('T', ' ');
if (results.length === 0) {
  console.log('No controllers seen yet.');
} else {
  const { total, first, senders } = results[0];
  const from = senders > 0 ? `, from ${senders} IP address${senders === 1 ? '' : 'es'}` : '';
  console.log(`${total} seen since ${time(first)} UTC${from}. The latest, in UTC:\n`);
}

const rows = results.map(({ received, source, ids, name, xinput, ip, browser, system }) => [
  time(received),
  SOURCES[source],
  browser !== null || system !== null ? `${browser ?? '?'} on ${system ?? '?'}` : '-',
  ip ?? '-',
  [ids, name ?? (xinput ? 'an XInput pad' : 'no name')].filter((part) => part !== null).join('  ')
]);
// Each column as wide as its widest cell, but the pad's, the last.
const widths = (rows[0] ?? []).map((_, i) => Math.max(...rows.map((row) => row[i].length)));
for (const row of rows) {
  console.log(
    row.map((cell, i) => (i < row.length - 1 ? cell.padEnd(widths[i]) : cell)).join('  ')
  );
}
