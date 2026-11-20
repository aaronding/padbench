// What `just feedback` and `just seen` share: their arguments, a count or `all` and --local, a
// query on padbench.com's database, or with --local on the one `just worker-dev` keeps on this
// machine, and rows written as CSV. wrangler reads the database, signed in as `wrangler login` left
// it or by CLOUDFLARE_API_TOKEN. Where it is not signed in, this runs `wrangler login`, which
// opens the browser, and asks again.

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** How many rows a reader reads: a number, or all of them. */
export type Count = number | 'all';

/** What a reader was asked for: how many rows, where a number or `all` was given; whether to read
 * the local database; and which of its own `flags` were given. Anything else prints `usage` and
 * exits. */
export function readArgs(
  usage: string,
  flags: readonly string[] = []
): { count: Count | undefined; local: boolean; flags: Set<string> } {
  const args = process.argv.slice(2);
  const counts = (arg: string) => arg === 'all' || /^\d+$/.test(arg);
  if (!args.every((arg) => arg === '--local' || counts(arg) || flags.includes(arg))) {
    console.error(`Usage: ${usage}`);
    process.exit(1);
  }
  const given = args.find(counts);
  return {
    count: given === undefined || given === 'all' ? given : Number(given),
    local: args.includes('--local'),
    flags: new Set(args.filter((arg) => flags.includes(arg)))
  };
}

/** The end of a query that reads `count` rows: its LIMIT, or nothing for all of them. */
export function limit(count: Count): string {
  return count === 'all' ? '' : ` LIMIT ${count}`;
}

/**
 * Rows as CSV, the header first, as RFC 4180 writes it: a field holding a comma, a quote or a line
 * break in quotes, its quotes doubled, null as an empty field, and every line ended by CR LF. A
 * text a spreadsheet would read as a formula, from =, +, - or @, starts with ' instead, since some
 * of what is kept, as a pad's name, is whatever its sender wrote.
 */
export function csv(
  header: readonly string[],
  rows: readonly (readonly (string | number | null)[])[]
): string {
  const field = (value: string | number | null) => {
    if (value === null) return '';
    const text = typeof value === 'string' && /^[=+\-@\t\r]/.test(value) ? `'${value}` : `${value}`;
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return [header, ...rows].map((row) => `${row.map(field).join(',')}\r\n`).join('');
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
