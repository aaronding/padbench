// `just seen`: how many controllers the website told padbench.com it saw (docs/plan.md, Privacy),
// and since when, then the latest, newest first, from padbench.com's database, or with --local
// from the one `just worker-dev` keeps on this machine. A number prints that many, as
// `just seen 50`; the default is 20. wrangler reads the database, as read.ts says.

import { query, readArgs } from './read.ts';

type Row = {
  received: string;
  source: 'gamepad' | 'webhid';
  ids: string | null;
  name: string | null;
  xinput: 0 | 1;
  /** How many rows there are, and the first one's time, counted before the LIMIT. */
  total: number;
  first: string;
};

const SOURCES = { gamepad: 'Gamepad API', webhid: 'WebHID' };

const { count, local } = readArgs('just seen [count] [--local]', 20);
const results = query<Row>(
  'SELECT received, source, ids, name, xinput, COUNT(*) OVER () AS total,' +
    ` MIN(received) OVER () AS first FROM seen ORDER BY id DESC LIMIT ${count}`,
  local
);

const time = (received: string) => received.slice(0, 16).replace('T', ' ');
if (results.length === 0) {
  console.log('No controllers seen yet.');
} else {
  const { total, first } = results[0];
  console.log(`${total} seen since ${time(first)} UTC. The latest, in UTC:\n`);
}
for (const { received, source, ids, name, xinput } of results) {
  const pad = [ids, name ?? (xinput ? 'an XInput pad' : 'no name')].filter((part) => part !== null);
  console.log(`${time(received)}  ${SOURCES[source].padEnd(11)}  ${pad.join('  ')}`);
}
