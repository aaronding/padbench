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
    assert.match(csv.split('\r\n')[0], /,visitor$/);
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

  it('forgets every row seen from one IP address and leaves the rest', () => {
    const db = new DatabaseSync(join(worker, 'fixture.db'));
    for (const column of ['city', 'country', 'browser', 'system']) {
      db.exec(`ALTER TABLE seen ADD COLUMN ${column} TEXT`);
    }
    db.prepare(
      "INSERT INTO seen (id, received, source, name, ip, city, country, browser, system) VALUES (99999, '2026-12-01T00:00:00Z', 'gamepad', 'DualSense', '198.51.100.7', 'Toronto', 'CA', 'Chrome', 'Windows')"
    ).run();
    db.close();

    const output = execFileSync(
      process.execPath,
      ['forget-seen.ts', '198.51.100.7', '--yes', '--local'],
      { cwd: worker, encoding: 'utf8' }
    );
    assert.match(output, /1 row seen from 198\.51\.100\.7/);
    assert.match(output, /Toronto CA/);
    assert.match(output, /Chrome on Windows/);
    assert.match(output, /Deleted 1 row\. 10003 left in all\./);
  });

  it('reads check results, aggregates maps with --maps, and forgets checks by IP', () => {
    const db = new DatabaseSync(join(worker, 'fixture.db'));
    db.exec(readFileSync(new URL('migrations/0008_checks.sql', import.meta.url), 'utf8'));
    const insert = db.prepare(
      'INSERT INTO checks (received, source, ids, name, xinput, mapping, buttons, axes, named,' +
        ' kind, done, total, skipped, absent, map, numbering, details,' +
        ' ip, browser, system, country, city, network)' +
        ' VALUES (?, ?, ?, ?, 0, ?, 12, 6, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    const now = new Date().toISOString();
    insert.run(
      now,
      'gamepad',
      '054c:0ce6',
      'DualSense',
      'standard',
      'source',
      'check',
      18,
      19,
      '["guide"]',
      '[]',
      null,
      null,
      'Controller: DualSense\nCheck of every control: 18 of 19 done',
      '198.51.100.10',
      'Chrome',
      'Windows',
      'US',
      'Seattle',
      'ISP A'
    );
    insert.run(
      now,
      'gamepad',
      '1234:5678',
      'Generic Pad',
      '',
      'capture',
      'map',
      12,
      12,
      '[]',
      '[]',
      '{"map":{"south":"button1"}}',
      'hid',
      'Controller: Generic Pad',
      '198.51.100.11',
      'Edge',
      'Windows',
      'CA',
      'Toronto',
      'ISP B'
    );
    db.close();

    const runChecks = (...args: string[]) =>
      execFileSync(process.execPath, ['read-checks.ts', '--local', ...args], {
        cwd: worker,
        encoding: 'utf8'
      });

    const summary = runChecks();
    assert.match(summary, /2 checks since .+ from 2 visitors with addresses \(1 check, 1 map\)\./);
    assert.match(summary, /DualSense/);
    assert.match(summary, /Skipped: guide/);
    assert.match(summary, /Check of every control: 18 of 19 done/);

    const rowsOut = runChecks('--rows');
    assert.match(rowsOut, /18\/19/);
    assert.match(rowsOut, /mapped/);

    const mapsOut = runChecks('--maps');
    assert.match(mapsOut, /Generic Pad {2}1234:5678/);
    assert.match(
      mapsOut,
      /1 visitor with addresses, 0 rows without, 1 row in all.+in hid numbering/
    );
    assert.match(mapsOut, /\{"map":\{"south":"button1"\}\}/);

    const seenWithChecks = run('seen', '1');
    assert.match(
      seenWithChecks,
      /Checks: 2 checks, 1 map \(latest map .+ UTC\) — run `just checks --maps`\./
    );
    const seenUnmapped = run('seen', '--unmapped');
    assert.match(
      seenUnmapped,
      /Checks: 2 checks, 1 map \(latest map .+ UTC\) — run `just checks --maps`\./
    );

    const forgot = execFileSync(
      process.execPath,
      ['forget-seen.ts', '198.51.100.10', '--yes', '--local'],
      { cwd: worker, encoding: 'utf8' }
    );
    assert.match(forgot, /1 check from 198\.51\.100\.10/);
    assert.match(forgot, /Deleted 1 check\. 1 check left in all\./);

    const forgotMap = execFileSync(
      process.execPath,
      ['forget-seen.ts', '198.51.100.11', '--yes', '--local'],
      { cwd: worker, encoding: 'utf8' }
    );
    assert.match(forgotMap, /Deleted 1 check\. 0 checks left in all\./);
    assert.match(run('seen', '1'), /Checks: none\./);
  });
});

describe('visitor grouping and new/returned status in just seen', () => {
  const dir = mkdtempSync(join(tmpdir(), 'read-seen-visitors-'));
  const worker = join(dir, 'worker');
  const run = (...args: string[]) =>
    execFileSync(process.execPath, ['read-seen.ts', '--local', ...args], {
      cwd: worker,
      encoding: 'utf8'
    });

  const day = (daysAgo: number, time = '12:00:00.000Z') =>
    `${new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10)}T${time}`;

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
    db.exec(`CREATE TABLE seen (
      id INTEGER PRIMARY KEY, received TEXT, source TEXT, ids TEXT, name TEXT, xinput INTEGER,
      mapping TEXT, buttons INTEGER, axes INTEGER, named TEXT, referrer TEXT, ip TEXT,
      browser TEXT, system TEXT, country TEXT, city TEXT, network TEXT
    )`);
    const insert = db.prepare(
      'INSERT INTO seen VALUES (?, ?, ?, ?, ?, 0, ?, 16, 4, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    // Visitor #1 (IPv4): first seen 10 days ago on Chrome, returned today on Firefox (2 devices).
    insert.run(
      1,
      day(10, '08:00:00.000Z'),
      'gamepad',
      '054c:0ce6',
      'DualSense',
      'standard',
      'source',
      'reddit.com',
      '192.0.2.1',
      'Chrome',
      'Windows',
      'US',
      'Seattle',
      'ISP A'
    );
    insert.run(
      2,
      day(0, '09:00:00.000Z'),
      'gamepad',
      '054c:0ce6',
      'DualSense',
      'standard',
      'source',
      '',
      '192.0.2.1',
      'Firefox',
      'Windows',
      'US',
      'Seattle',
      'ISP A'
    );
    // Visitor #2 (IPv6 /64): seen twice today with rotated interface suffix, new in all views.
    insert.run(
      3,
      day(0, '10:00:00.000Z'),
      'gamepad',
      '045e:0b12',
      'Xbox Controller',
      'standard',
      'source',
      'google.com',
      '2001:db8:0:1::1',
      'Safari',
      'macOS',
      'CA',
      'Toronto',
      'ISP B'
    );
    insert.run(
      4,
      day(0, '10:30:00.000Z'),
      'webhid',
      '045e:0b12',
      'Xbox Controller',
      'standard',
      'source',
      '',
      '2001:db8:0:1::2',
      'Safari',
      'macOS',
      'CA',
      'Toronto',
      'ISP B'
    );
    db.close();
  });

  after(() => rmSync(dir, { recursive: true, force: true }));

  it('defaults to visitors by IP, showing new and returned counts and per-visitor status', () => {
    const output = run();
    assert.match(output, /4 seen since .+ from 2 visitors \(1 new, 1 returned\) across 3 devices/);
    assert.match(output, /How many visitors each counts:/);
    assert.match(output, /Browsers\s+Chrome 1, Firefox 1, Safari 1/);
    assert.match(output, /#2\s+new\s+.+Safari on macOS.+2001:db8:0:1::\/64/);
    assert.match(output, /#1\s+returned\s+.+Chrome on Windows, Firefox on Windows.+192\.0\.2\.1/);
  });

  it('uses --since window to decide new vs returned in the headline and visitor list', () => {
    const output = run('--since=3');
    assert.match(
      output,
      /3 seen in the latest 3 days, since .+ from 2 visitors \(1 new, 1 returned\) across 2 devices/
    );
    assert.match(output, /#2\s+new\s+.+2001:db8:0:1::\/64/);
    assert.match(output, /#1\s+returned\s+.+192\.0\.2\.1/);
  });

  it('shows visitors, new, returned and devices in --days, and swaps them with --devices', () => {
    const byVisitor = run('--days');
    assert.match(byVisitor, /Day\s+Visitors\s+New\s+Returned\s+Devices\s+Rows/);
    assert.match(byVisitor, new RegExp(`${day(10).slice(0, 10)}\\s+1\\s+1\\s+0\\s+1\\s+1`));
    assert.match(byVisitor, new RegExp(`${day(0).slice(0, 10)}\\s+2\\s+1\\s+1\\s+2\\s+3`));

    const byDevice = run('--days', '--devices');
    assert.match(byDevice, /from 3 devices \(3 new, 0 returned\) across 2 visitors/);
    assert.match(byDevice, /Day\s+Devices\s+New\s+Returned\s+Visitors\s+Rows/);
    // Today's Firefox row on 192.0.2.1 is a new device even though its IP returned.
    assert.match(byDevice, new RegExp(`${day(0).slice(0, 10)}\\s+2\\s+2\\s+0\\s+2\\s+3`));
  });

  it('switches default view and CSV column to devices with --devices', () => {
    const output = run('--devices');
    assert.match(output, /from 3 devices \(3 new, 0 returned\) across 2 visitors/);
    assert.match(output, /How many devices each counts:/);
    assert.match(output, /Every device, newest first/);

    run('--csv', '--devices');
    const csv = readFileSync(join(dir, 'dist/seen.csv'), 'utf8');
    assert.match(csv.split('\r\n')[0], /,device$/);
  });
});
