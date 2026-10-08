// `just feedback`: prints the latest messages the Feedback dialog sent (docs/plan.md, Feedback),
// newest first, from padbench.com's database, or with --local from the one `just worker-dev`
// keeps on this machine. A number prints that many, as `just feedback 50`; the default is 10.
// wrangler reads the database, signed in as `wrangler login` left it or by CLOUDFLARE_API_TOKEN.

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

type Row = { received: string; about: string; message: string; details: string | null };

const args = process.argv.slice(2);
const local = args.includes('--local');
const count = Number(args.find((arg) => /^\d+$/.test(arg)) ?? 10);
if (args.some((arg) => arg !== '--local' && !/^\d+$/.test(arg))) {
  console.error('Usage: just feedback [count] [--local]');
  process.exit(1);
}

// wrangler's own script, run by this Node, so it starts the same way on Windows, macOS and Linux.
const wrangler = fileURLToPath(new URL('node_modules/wrangler/bin/wrangler.js', import.meta.url));
const query = `SELECT received, about, message, details FROM feedback ORDER BY id DESC LIMIT ${count}`;
const where = local ? '--local' : '--remote';
const run = spawnSync(
  process.execPath,
  [wrangler, 'd1', 'execute', 'padbench', where, '--json', '--command', query],
  { cwd: fileURLToPath(new URL('.', import.meta.url)), encoding: 'utf8' }
);
if (run.status !== 0) {
  process.stderr.write(run.stdout + run.stderr);
  process.exit(run.status ?? 1);
}

const [{ results }] = JSON.parse(run.stdout) as [{ results: Row[] }];
if (results.length === 0) console.log('No feedback yet.');
for (const { received, about, message, details } of results) {
  const when = `${received.slice(0, 16).replace('T', ' ')} UTC`;
  console.log(`\n── ${when}${about ? ` · ${about.split(',').join(', ')}` : ''}\n`);
  console.log(message);
  if (details !== null) console.log(`\n${details.replace(/^/gm, '    ')}`);
}
