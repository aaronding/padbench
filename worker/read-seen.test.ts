import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, describe, it } from 'node:test';

// Exercise both commands, including Wrangler's buffered JSON output, using a local SQLite fixture.
describe('the database readers', () => {
  const dir = mkdtempSync(join(tmpdir(), 'read-seen-'));
  const worker = join(dir, 'worker');
  const run = (command: 'seen' | 'feedback', ...args: string[]) =>
    execFileSync(process.execPath, [`read-${command}.ts`, '--local', ...args], {
      cwd: worker,
      maxBuffer: 8 * 1024 * 1024,
      encoding: 'utf8'
    });

  before(() => {
    cpSync(new URL('.', import.meta.url), worker, {
      recursive: true,
      filter: (path) => basename(path) !== 'node_modules' && !basename(path).startsWith('.')
    });
    const bin = join(worker, 'node_modules/wrangler/bin');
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

    const db = new DatabaseSync(join(worker, 'fixture.db'));
    // A table from before the naming column was added. The full JSON result exceeds 1 MiB.
    db.exec(`CREATE TABLE seen (id INTEGER PRIMARY KEY, received TEXT, source TEXT,
      name TEXT, referrer TEXT, ip TEXT)`);
    const insert = db.prepare("INSERT INTO seen VALUES (?, ?, 'gamepad', ?, ?, '192.0.2.1')");
    const now = new Date().toISOString();
    db.exec('BEGIN');
    for (let i = 0; i < 10003; i++) {
      insert.run(
        2 * i + 1,
        i === 0 ? '2000-01-01' : now,
        `Pad-${i}`.padEnd(128, 'P'),
        i === 0 ? 'example.org' : ''
      );
    }
    db.exec(
      'CREATE TABLE feedback (id INTEGER PRIMARY KEY, received TEXT, message TEXT, details TEXT)'
    );
    const feedback = db.prepare('INSERT INTO feedback VALUES (?, ?, ?, NULL)');
    for (let i = 0; i < 133; i++) feedback.run(i + 1, now, `Message-${i} ` + 'x'.repeat(9900));
    db.exec('COMMIT');
    db.close();
  });

  after(() => rmSync(dir, { recursive: true, force: true }));

  it('reads all pages and keeps the first referral when filtering by date', () => {
    assert.match(
      run('seen', '1', '--since=7', '--days', '--by=referrer'),
      /10002 seen[\s\S]+example\.org/
    );
  });

  it('exports each sighting exactly once across full pages and a short final page', () => {
    run('seen', '--csv');
    const csv = readFileSync(join(dir, 'dist/seen.csv'), 'utf8');
    const ids = Array.from(csv.matchAll(/,Pad-(\d+)P+,/g), (match) => Number(match[1]));
    assert.deepEqual(
      ids,
      Array.from({ length: 10003 }, (_, i) => i)
    );
  });

  it('reads large feedback pages newest first and honors a count across pages', () => {
    for (const count of ['all', '129']) {
      const output = run('feedback', count);
      const ids = Array.from(output.matchAll(/Message-(\d+) /g), (match) => Number(match[1]));
      assert.deepEqual(
        ids,
        Array.from({ length: count === 'all' ? 133 : 129 }, (_, i) => 132 - i)
      );
    }
    assert.match(run('feedback', '0'), /No feedback yet/);
  });

  it('reports rows with unknown naming status', () => {
    const output = run('seen', '--unmapped');
    assert.match(output, /Unknown naming status for 10003 rows/);
    assert.match(output, /No rows marked unmapped or guessed/);
  });

  for (const every of ['days', 'weeks']) {
    it(`shows zero ${every} when asked for zero`, () => {
      // Keep the trend short even though the first referral was years ago.
      assert.match(
        run('seen', '0', `--${every}`, '--since=7'),
        new RegExp(`The latest 0 ${every}`)
      );
    });
  }
});
