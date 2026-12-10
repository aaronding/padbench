// `just feedback`: prints the latest messages the Feedback dialog sent (docs/plan.md, Feedback),
// newest first, from padbench.com's database, or with --local from the one `just worker-dev`
// keeps on this machine. A number prints that many, as `just feedback 50`, and `all` every one;
// the default is 10. wrangler reads the database, as read.ts says.

import { newestRows, readArgs } from './read.ts';

type Row = { received: string; message: string; details: string | null };

const { count = 10, local } = readArgs('just feedback [count|all] [--local]');
let printed = false;
for (const { received, message, details } of newestRows<Row>('feedback', local, count)) {
  printed = true;
  console.log(`\n── ${received.slice(0, 16).replace('T', ' ')} UTC\n`);
  console.log(message);
  if (details !== null) console.log(`\n${details.replace(/^/gm, '    ')}`);
}
if (!printed) console.log('No feedback yet.');
