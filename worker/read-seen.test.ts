import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, describe, it } from 'node:test';

// Exercise the command, including Wrangler's buffered JSON output, using a local SQLite fixture.
describe('the seen reader', () => {
  const dir = mkdtempSync(join(tmpdir(), 'read-seen-'));
  const run = (...args: string[]) =>
    execFileSync(process.execPath, ['read-seen.ts', '--local', ...args], {
      cwd: dir,
      encoding: 'utf8'
    });

  before(() => {
    for (const file of ['read-seen.ts', 'read.ts', 'devices.ts']) {
      copyFileSync(new URL(file, import.meta.url), join(dir, file));
    }
    const bin = join(dir, 'node_modules/wrangler/bin');
    mkdirSync(bin, { recursive: true });
    writeFileSync(
      join(bin, 'wrangler.js'),
      [
        "const { DatabaseSync } = require('node:sqlite');",
        "const db = new DatabaseSync('fixture.db');",
        'const results = db.prepare(process.argv.at(-1)).all();',
        'process.stdout.write(JSON.stringify([{ results }]));'
      ].join('\n')
    );

    const db = new DatabaseSync(join(dir, 'fixture.db'));
    // A table from before the naming column was added. The full JSON result exceeds 1 MiB.
    db.exec(`CREATE TABLE seen (id INTEGER PRIMARY KEY, received TEXT, source TEXT,
      name TEXT, referrer TEXT, ip TEXT)`);
    const insert = db.prepare("INSERT INTO seen VALUES (?, ?, 'gamepad', ?, ?, '192.0.2.1')");
    const now = new Date().toISOString();
    db.exec('BEGIN');
    for (let i = 0; i < 5000; i++) {
      insert.run(
        2 * i + 1,
        i === 0 ? '2000-01-01' : now,
        'P'.repeat(128),
        i === 0 ? 'example.org' : ''
      );
    }
    db.exec('COMMIT');
    db.close();
  });

  after(() => rmSync(dir, { recursive: true, force: true }));

  it('reads all pages and keeps the first referral when filtering by date', () => {
    assert.match(run('1', '--since=7'), /4999 seen[\s\S]+from example\.org/);
  });

  it('reports rows with unknown naming status', () => {
    const output = run('--unmapped');
    assert.match(output, /Unknown naming status for 5000 rows/);
    assert.match(output, /No rows marked unmapped or guessed/);
  });

  for (const every of ['days', 'weeks']) {
    it(`shows zero ${every} when asked for zero`, () => {
      // Keep the trend short even though the first referral was years ago.
      assert.match(run('0', `--${every}`, '--since=7'), new RegExp(`The latest 0 ${every}`));
    });
  }
});
