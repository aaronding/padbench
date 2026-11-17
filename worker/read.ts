// What `just feedback` and `just seen` share: their arguments, a count and --local, and a query on
// padbench.com's database, or with --local on the one `just worker-dev` keeps on this machine.
// wrangler reads the database, signed in as `wrangler login` left it or by CLOUDFLARE_API_TOKEN.
// Where it is not signed in, this runs `wrangler login`, which opens the browser, and asks again.

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** How many rows to print, `count` unless a number is given, and whether to read the local
 * database. Anything else prints `usage` and exits. */
export function readArgs(usage: string, count: number): { count: number; local: boolean } {
  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== '--local' && !/^\d+$/.test(arg))) {
    console.error(`Usage: ${usage}`);
    process.exit(1);
  }
  return {
    count: Number(args.find((arg) => /^\d+$/.test(arg)) ?? count),
    local: args.includes('--local')
  };
}

// wrangler's own script, run by this Node, so it starts the same way on Windows, macOS and Linux.
const wrangler = fileURLToPath(new URL('node_modules/wrangler/bin/wrangler.js', import.meta.url));
const cwd = fileURLToPath(new URL('.', import.meta.url));

/** What wrangler says when it has no account to read as: with its output kept to be read, as here,
 * it counts as non-interactive and asks for a token, and otherwise it sends people to its login. */
const NOT_SIGNED_IN =
  /non-interactive environment|wrangler login|not authenticated|authentication error|unable to authenticate/i;

/** The rows `sql` reads. Where wrangler fails, prints what it said and exits. */
export function query<Row>(sql: string, local: boolean): Row[] {
  const where = local ? '--local' : '--remote';
  const ask = () =>
    spawnSync(
      process.execPath,
      [wrangler, 'd1', 'execute', 'padbench', where, '--json', '--command', sql],
      { cwd, encoding: 'utf8' }
    );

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
  return results;
}
