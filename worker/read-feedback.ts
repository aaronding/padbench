// `just feedback`: prints the latest messages the Feedback dialog sent (docs/plan.md, Feedback),
// newest first, from padbench.com's database, or with --local from the one `just worker-dev`
// keeps on this machine. A number prints that many, as `just feedback 50`; the default is 10.
// wrangler reads the database, as read.ts says.

import { query, readArgs } from './read.ts';

type Row = { received: string; message: string; details: string | null };

const { count, local } = readArgs('just feedback [count] [--local]', 10);
const results = query<Row>(
  `SELECT received, message, details FROM feedback ORDER BY id DESC LIMIT ${count}`,
  local
);

if (results.length === 0) console.log('No feedback yet.');
for (const { received, message, details } of results) {
  console.log(`\n── ${received.slice(0, 16).replace('T', ' ')} UTC\n`);
  console.log(message);
  if (details !== null) console.log(`\n${details.replace(/^/gm, '    ')}`);
}
