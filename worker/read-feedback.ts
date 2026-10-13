// `just feedback`: prints the latest messages the Feedback dialog sent (docs/plan.md, Feedback),
// newest first, from padbench.com's database, or with --local from the one `just worker-dev`
// keeps on this machine. A number prints that many, as `just feedback 50`; the default is 10.
// wrangler reads the database, signed in as `wrangler login` left it or by CLOUDFLARE_API_TOKEN.
// Where it is not signed in, this runs `wrangler login`, which opens the browser, and asks again.

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

type Row = { received: string; message: string; details: string | null };

const args = process.argv.slice(2);
const local = args.includes('--local');
const count = Number(args.find((arg) => /^\d+$/.test(arg)) ?? 10);
if (args.some((arg) => arg !== '--local' && !/^\d+$/.test(arg))) {
  console.error('Usage: just feedback [count] [--local]');
  process.exit(1);
}

// wrangler's own script, run by this Node, so it starts the same way on Windows, macOS and Linux.
const wrangler = fileURLToPath(new URL('node_modules/wrangler/bin/wrangler.js', import.meta.url));
const cwd = fileURLToPath(new URL('.', import.meta.url));
const query = `SELECT received, message, details FROM feedback ORDER BY id DESC LIMIT ${count}`;
const where = local ? '--local' : '--remote';
const ask = () =>
  spawnSync(
    process.execPath,
    [wrangler, 'd1', 'execute', 'padbench', where, '--json', '--command', query],
    { cwd, encoding: 'utf8' }
  );

/** What wrangler says when it has no account to read as: with its output kept to be read, as here,
 * it counts as non-interactive and asks for a token, and otherwise it sends people to its login. */
const NOT_SIGNED_IN =
  /non-interactive environment|wrangler login|not authenticated|authentication error|unable to authenticate/i;

let run = ask();
// A token in the environment is what wrangler reads as first, so a login would not mend it.
if (
  run.status !== 0 &&
  !local &&
  !process.env.CLOUDFLARE_API_TOKEN &&
  NOT_SIGNED_IN.test(run.stdout + run.stderr)
) {
  console.error('wrangler is not signed in to Cloudflare: opening its login in the browser.');
  const login = spawnSync(process.execPath, [wrangler, 'login'], { cwd, stdio: 'inherit' });
  if (login.status === 0) run = ask();
}
if (run.status !== 0) {
  process.stderr.write(run.stdout + run.stderr);
  process.exit(run.status ?? 1);
}

const [{ results }] = JSON.parse(run.stdout) as [{ results: Row[] }];
if (results.length === 0) console.log('No feedback yet.');
for (const { received, message, details } of results) {
  console.log(`\n── ${received.slice(0, 16).replace('T', ' ')} UTC\n`);
  console.log(message);
  if (details !== null) console.log(`\n${details.replace(/^/gm, '    ')}`);
}
