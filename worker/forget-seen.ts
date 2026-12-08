// `just forget <ip>`: deletes every controller seen from one IP address (docs/plan.md, Privacy),
// as the developer's own testing leaves them, from padbench.com's database, or with --local from
// the one `just worker-dev` keeps on this machine. It first prints what the address holds: how many
// rows, from when to when, and the places and browsers they name; then asks before it deletes, or
// with --yes does not ask. The feedback table keeps no address, so nothing of it can be chosen
// this way. wrangler reads and writes the database, as read.ts says.

import { createInterface } from 'node:readline/promises';
import { query } from './read.ts';

/** An IPv4 or IPv6 address, as src/seen.ts keeps it: nothing that could end the query's string. */
const ADDRESS = /^[0-9a-f.:]{2,45}$/i;

const FLAGS = ['--local', '--yes'];
const args = process.argv.slice(2);
const addresses = args.filter((arg) => !FLAGS.includes(arg));
if (addresses.length !== 1 || !ADDRESS.test(addresses[0])) {
  console.error('Usage: just forget <ip> [--yes] [--local]');
  process.exit(1);
}
const [ip] = addresses;
const local = args.includes('--local');
const from = `FROM seen WHERE ip = '${ip}'`;

type Held = {
  rows: number;
  first: string | null;
  last: string | null;
  places: string | null;
  browsers: string | null;
};
const [held] = query<Held>(
  'SELECT count(*) AS rows, min(received) AS first, max(received) AS last, ' +
    "group_concat(DISTINCT coalesce(city, '?') || ' ' || coalesce(country, '?')) AS places, " +
    "group_concat(DISTINCT coalesce(browser, '?') || ' on ' || coalesce(system, '?')) AS browsers " +
    from,
  local
);
if (held.rows === 0) {
  console.log(`Nothing seen from ${ip}.`);
  process.exit(0);
}

const time = (received: string | null) => received?.slice(0, 16).replace('T', ' ') ?? '?';
const rows = `${held.rows} row${held.rows === 1 ? '' : 's'}`;
console.log(`${rows} seen from ${ip}, from ${time(held.first)} to ${time(held.last)} UTC.`);
console.log(`  Places:    ${held.places?.split(',').join(', ') ?? '-'}`);
console.log(`  Browsers:  ${held.browsers?.split(',').join(', ') ?? '-'}`);

if (!args.includes('--yes')) {
  const asking = createInterface({ input: process.stdin, output: process.stdout });
  const reply = await asking.question(`Delete ${held.rows === 1 ? 'it' : 'them'}? [y/N] `);
  asking.close();
  if (!/^y(es)?$/i.test(reply.trim())) {
    console.log('Nothing deleted.');
    process.exit(0);
  }
}

query(`DELETE ${from}`, local);
const [{ left }] = query<{ left: number }>(`SELECT count(*) AS left ${from}`, local);
const [{ total }] = query<{ total: number }>('SELECT count(*) AS total FROM seen', local);
if (left > 0) {
  console.error(`${left} of them are still there: the delete did not take.`);
  process.exit(1);
}
console.log(`Deleted ${rows}. ${total} left in all.`);
